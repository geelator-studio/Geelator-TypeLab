import opentype from 'opentype.js';
import pako from 'pako';
import type { Contour, FontMeta, GlyphData } from '../types/studio';
import { makeCornerPoint, normalizeContoursForCFF } from './geometry';
import { GLYPH_DEF_MAP, GLYPH_DEFS, PUNCT_NAMES, safePostScriptName } from './registry';
import {
  buildGposKernTableBinary,
  buildKernTableBinary,
  injectSfntTables,
  patchHheaLineGap,
  type GidKernPair
} from './sfntKerning';
import { convertCffSfntToTrueType, type TtfGlyphSource } from './ttfCompiler';

/** Convert Bezier-ready contours to an opentype.Path (supports both straight lines and cubic Beziers!) */
export function contoursToOpentypePath(contours: Contour[]): opentype.Path {
  const path = new opentype.Path();
  const norm = normalizeContoursForCFF(contours);
  norm.forEach(c => {
    if (c.length < 3) return;
    path.moveTo(c[0].x, c[0].y);
    const n = c.length;
    for (let i = 0; i < n; i++) {
      const a = c[i];
      const b = c[(i + 1) % n];
      if (a.hOut || b.hIn) {
        const c1 = a.hOut || a;
        const c2 = b.hIn || b;
        path.curveTo(c1.x, c1.y, c2.x, c2.y, b.x, b.y);
      } else if (i < n - 1) {
        path.lineTo(b.x, b.y);
      }
    }
    path.close();
  });
  return path;
}

export interface CompiledFontResult {
  font: opentype.Font;
  sfntBuffer: ArrayBuffer;
  ttfSources: TtfGlyphSource[];
  activeLigaCount: number;
  ligSequences: string[];
  activeKernCount: number;
}

export function buildOpenTypeFont(
  glyphs: Record<string, GlyphData>,
  meta: FontMeta,
  kerningPairs?: Record<string, number>
): CompiledFontResult {
  const upm = Math.max(256, Number(meta.upm) || 1000);
  const rawAsc = Number(meta.ascender) || 800;
  const rawDesc = Number(meta.descender) || -200;
  const spaceAdv = Math.max(
    40,
    Math.round(
      typeof meta.spaceWidth === 'number' && isFinite(meta.spaceWidth) && meta.spaceWidth > 0
        ? meta.spaceWidth
        : upm * 0.28
    )
  );
  const lineGapOffset = Math.max(-600, Math.min(2000, Math.round(Number(meta.lineGap) || 0)));

  // Cross-platform Enter spacing:
  // - Positive offset -> added via hhea.lineGap & OS/2.sTypoLineGap.
  // - Negative offset -> many renderers clamp negative lineGap to 0, so we tighten effective Typo/hhea ascender & descender
  //   proportionally (with lineGap = 0) while keeping usWinAscent/usWinDescent >= actual glyph extents to prevent ink clipping!
  const baseSpan = Math.max(200, rawAsc + Math.abs(rawDesc));
  const targetSpan = Math.max(Math.round(upm * 0.4), baseSpan + lineGapOffset);
  const ascRatio = Math.max(0.5, Math.min(0.95, rawAsc / baseSpan));
  const effAsc = lineGapOffset >= 0 ? rawAsc : Math.round(targetSpan * ascRatio);
  const effDesc = lineGapOffset >= 0 ? rawDesc : -Math.max(0, targetSpan - effAsc);
  const effLineGap = lineGapOffset >= 0 ? lineGapOffset : 0;

  // 1. .notdef glyph (index 0)
  const nw = Math.round(upm * 0.45), nh = Math.round(rawAsc * 0.85), t = Math.round(upm * 0.05);
  const notdefContours: Contour[] = [
    [makeCornerPoint(40, 0), makeCornerPoint(40 + nw, 0), makeCornerPoint(40 + nw, nh), makeCornerPoint(40, nh)],
    [makeCornerPoint(40 + t, t), makeCornerPoint(40 + t, nh - t), makeCornerPoint(40 + nw - t, nh - t), makeCornerPoint(40 + nw - t, t)]
  ];
  const notdefPath = contoursToOpentypePath(notdefContours);

  const otGlyphs: opentype.Glyph[] = [
    new opentype.Glyph({ name: '.notdef', unicode: 0, advanceWidth: nw + 80, path: notdefPath }),
    new opentype.Glyph({ name: 'space', unicode: 32, advanceWidth: spaceAdv, path: new opentype.Path() })
  ];
  const ttfSources: TtfGlyphSource[] = [
    { name: '.notdef', contours: notdefContours },
    { name: 'space', contours: [] }
  ];

  const charToGid: Record<string, number> = { ' ': 1 };
  const usedNames = new Set<string>(['.notdef', 'space']);
  const uniqueName = (base: string) => {
    let nm = base;
    let idx = 2;
    while (usedNames.has(nm)) nm = base + '_' + idx++;
    usedNames.add(nm);
    return nm;
  };

  // 2. Single-character glyphs
  GLYPH_DEFS.forEach(def => {
    if (def.category === 'ligatures') return;
    const g = glyphs[def.key];
    if (!g || !g.contours || !g.contours.length) return;
    const gid = otGlyphs.length;
    const gName = uniqueName(safePostScriptName(def));
    otGlyphs.push(
      new opentype.Glyph({
        name: gName,
        unicode: def.unicode ?? undefined,
        advanceWidth: Math.max(40, Math.round(g.advanceWidth || 400)),
        path: contoursToOpentypePath(g.contours)
      })
    );
    ttfSources.push({ name: gName, contours: g.contours });
    if (def.char) charToGid[def.char] = gid;
  });

  // 3. Filled ligatures sorted longest-first (ffi before ff/fi) + placeholder base glyphs if missing
  const filledLigatures = GLYPH_DEFS.filter(
    def => def.category === 'ligatures' && glyphs[def.key] && glyphs[def.key].contours.length > 0
  ).sort((a, b) => (b.ligatureSeq || '').length - (a.ligatureSeq || '').length);

  filledLigatures.forEach(def => {
    const seq = def.ligatureSeq || '';
    for (const ch of seq) {
      if (charToGid[ch] === undefined) {
        const code = ch.charCodeAt(0);
        const existingDef = GLYPH_DEF_MAP[ch] || {
          name: PUNCT_NAMES[ch] || (/^[A-Za-z]$/.test(ch) ? ch : 'uni' + code.toString(16).toUpperCase().padStart(4, '0')),
          unicode: code
        };
        const gid = otGlyphs.length;
        const gName = uniqueName(safePostScriptName(existingDef));
        otGlyphs.push(
          new opentype.Glyph({
            name: gName,
            unicode: code,
            advanceWidth: Math.round(upm * 0.35),
            path: new opentype.Path()
          })
        );
        ttfSources.push({ name: gName, contours: [] });
        charToGid[ch] = gid;
      }
    }
  });

  // 4. Add ligature glyphs themselves
  const ligRules: Array<{ seq: string; sub: number[]; by: number }> = [];
  filledLigatures.forEach(def => {
    const g = glyphs[def.key];
    const seq = def.ligatureSeq || '';
    const subGids = seq.split('').map(ch => charToGid[ch]);
    if (subGids.length < 2 || subGids.some(id => id === undefined)) return;

    const ligGid = otGlyphs.length;
    const gName = uniqueName(safePostScriptName(def));
    otGlyphs.push(
      new opentype.Glyph({
        name: gName,
        advanceWidth: Math.max(80, Math.round(g.advanceWidth || 500)),
        path: contoursToOpentypePath(g.contours)
      })
    );
    ttfSources.push({ name: gName, contours: g.contours });
    ligRules.push({ seq, sub: subGids, by: ligGid });
  });

  const font = new opentype.Font({
    familyName: meta.family || 'NeoCondensed',
    styleName: meta.style || 'Regular',
    unitsPerEm: upm,
    ascender: effAsc,
    descender: effDesc,
    designer: meta.designer || 'Studio Designer',
    version: meta.version || '1.000',
    copyright: meta.copyright || '',
    ...(meta.trademark?.trim() ? { trademark: meta.trademark.trim() } : {}),
    ...(meta.manufacturer?.trim() ? { manufacturer: meta.manufacturer.trim() } : {}),
    ...(meta.designerURL?.trim()
      ? { designerURL: meta.designerURL.trim(), manufacturerURL: meta.designerURL.trim() }
      : {}),
    glyphs: otGlyphs
  });

  // Configure OS/2 v4 + USE_TYPO_METRICS (0x0080) & consistent cross-platform Line Gap
  let glyphYMin = effDesc;
  let glyphYMax = effAsc;
  otGlyphs.forEach(g => {
    const bb = g.getBoundingBox();
    if (isFinite(bb.y1) && bb.y1 < glyphYMin) glyphYMin = Math.floor(bb.y1);
    if (isFinite(bb.y2) && bb.y2 > glyphYMax) glyphYMax = Math.ceil(bb.y2);
  });
  const os2Tables = (font.tables as unknown as { os2?: Record<string, number> });
  os2Tables.os2 = {
    ...(os2Tables.os2 || {}),
    version: 4,
    fsSelection: ((os2Tables.os2?.fsSelection ?? 0x0040) | 0x0040 | 0x0080),
    sTypoAscender: effAsc,
    sTypoDescender: effDesc,
    sTypoLineGap: effLineGap,
    usWinAscent: Math.max(0, Math.round(Math.max(glyphYMax, effAsc + Math.round(effLineGap * 0.6)))),
    usWinDescent: Math.max(0, Math.round(Math.max(Math.abs(glyphYMin), Math.abs(effDesc) + Math.round(effLineGap * 0.4))))
  };

  // 5. Register OpenType GSUB 'liga' rules
  let activeLigaCount = 0;
  const subApi = (font as unknown as { substitution?: { add?: (tag: string, rule: { sub: number[]; by: number }) => void } }).substitution;
  if (ligRules.length && subApi && typeof subApi.add === 'function') {
    ligRules.forEach(rule => {
      try {
        subApi.add!('liga', { sub: rule.sub, by: rule.by });
        activeLigaCount++;
      } catch (err) {
        console.warn('GSUB liga add failed for', rule.seq, err);
      }
    });
  }

  // 6. Encode SFNT + inject OpenType GPOS ('kern') & legacy Windows 'kern' tables
  const gidPairs: GidKernPair[] = [];
  if (kerningPairs) {
    Object.entries(kerningPairs).forEach(([pairKey, val]) => {
      const rounded = Math.round(val);
      if (!rounded) return;
      const sep = pairKey.indexOf('|');
      if (sep < 1) return;
      const l = pairKey.slice(0, sep);
      const r = pairKey.slice(sep + 1);
      const gidL = charToGid[l];
      const gidR = charToGid[r];
      if (gidL !== undefined && gidR !== undefined) {
        gidPairs.push({ left: gidL, right: gidR, value: rounded });
      }
    });
  }

  let sfntBuffer = font.toArrayBuffer();
  const extraTables: Record<string, Uint8Array> = {};
  if (effLineGap !== 0) {
    const hheaBytes = patchHheaLineGap(sfntBuffer, effLineGap);
    if (hheaBytes) extraTables['hhea'] = hheaBytes;
  }
  if (gidPairs.length > 0) {
    const gposBytes = buildGposKernTableBinary(gidPairs);
    if (gposBytes) extraTables['GPOS'] = gposBytes;
    const kernBytes = buildKernTableBinary(gidPairs);
    if (kernBytes) extraTables['kern'] = kernBytes;
  }
  if (Object.keys(extraTables).length) {
    sfntBuffer = injectSfntTables(sfntBuffer, extraTables);
  }

  return {
    font,
    sfntBuffer,
    ttfSources,
    activeLigaCount,
    ligSequences: ligRules.map(r => r.seq),
    activeKernCount: gidPairs.length
  };
}

/** Build a genuine TrueType (.TTF, 0x00010000, glyf + loca + maxp v1.0 + post v2.0 + GSUB + GPOS + kern) buffer */
export function buildTrueTypeFontBuffer(
  glyphs: Record<string, GlyphData>,
  meta: FontMeta,
  kerningPairs?: Record<string, number>
): { ttfBuffer: ArrayBuffer; activeLigaCount: number; activeKernCount: number } {
  const { sfntBuffer, ttfSources, activeLigaCount, activeKernCount } = buildOpenTypeFont(glyphs, meta, kerningPairs);
  const ttfBuffer = convertCffSfntToTrueType(sfntBuffer, ttfSources);
  return { ttfBuffer, activeLigaCount, activeKernCount };
}

export function convertSfntToWoff1(sfntArrayBuffer: ArrayBuffer): ArrayBuffer {
  const src = new Uint8Array(sfntArrayBuffer);
  const dv = new DataView(sfntArrayBuffer);
  const flavor = dv.getUint32(0, false);
  const numTables = dv.getUint16(4, false);

  const tables: Array<{
    tag: number;
    checksum: number;
    origLength: number;
    compLength: number;
    data: Uint8Array;
    woffOffset: number;
  }> = [];
  let totalSfntSize = 12 + numTables * 16;

  for (let i = 0; i < numTables; i++) {
    const recOff = 12 + i * 16;
    const tag = dv.getUint32(recOff, false);
    const checksum = dv.getUint32(recOff + 4, false);
    const offset = dv.getUint32(recOff + 8, false);
    const length = dv.getUint32(recOff + 12, false);
    const rawBytes = src.subarray(offset, offset + length);
    const deflated = pako.deflate(rawBytes);
    const data = deflated.length < length ? deflated : rawBytes;
    tables.push({ tag, checksum, origLength: length, compLength: data.length, data, woffOffset: 0 });
    totalSfntSize += (length + 3) & ~3;
  }

  const headerSize = 44;
  const dirSize = numTables * 20;
  let curOff = headerSize + dirSize;
  tables.forEach(t => {
    t.woffOffset = curOff;
    curOff += (t.compLength + 3) & ~3;
  });
  const totalWoffLen = curOff;

  const out = new ArrayBuffer(totalWoffLen);
  const odv = new DataView(out);
  const outBytes = new Uint8Array(out);

  odv.setUint32(0, 0x774f4646, false); // 'wOFF'
  odv.setUint32(4, flavor, false);
  odv.setUint32(8, totalWoffLen, false);
  odv.setUint16(12, numTables, false);
  odv.setUint16(14, 0, false);
  odv.setUint32(16, totalSfntSize, false);
  odv.setUint16(20, 1, false);
  odv.setUint16(22, 0, false);
  odv.setUint32(24, 0, false);
  odv.setUint32(28, 0, false);
  odv.setUint32(32, 0, false);
  odv.setUint32(36, 0, false);
  odv.setUint32(40, 0, false);

  tables.forEach((t, i) => {
    const dOff = headerSize + i * 20;
    odv.setUint32(dOff, t.tag, false);
    odv.setUint32(dOff + 4, t.woffOffset, false);
    odv.setUint32(dOff + 8, t.compLength, false);
    odv.setUint32(dOff + 12, t.origLength, false);
    odv.setUint32(dOff + 16, t.checksum, false);
    outBytes.set(t.data, t.woffOffset);
  });

  return out;
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export async function compileAndLoadLiveFont(
  glyphs: Record<string, GlyphData>,
  meta: FontMeta,
  kerningPairs?: Record<string, number>
): Promise<{ activeLigaCount: number; ligSequences: string[]; activeKernCount: number }> {
  const keys = Object.keys(glyphs);
  if (!keys.length) return { activeLigaCount: 0, ligSequences: [], activeKernCount: 0 };

  const { sfntBuffer, activeLigaCount, ligSequences, activeKernCount } = buildOpenTypeFont(glyphs, meta, kerningPairs);

  for (const existing of Array.from(document.fonts)) {
    if (existing.family === 'StudioLiveFont') {
      document.fonts.delete(existing);
    }
  }
  const face = new FontFace('StudioLiveFont', sfntBuffer);
  await face.load();
  document.fonts.add(face);
  return { activeLigaCount, ligSequences, activeKernCount };
}

export function exportFontBinary(
  format: 'otf' | 'ttf' | 'woff',
  glyphs: Record<string, GlyphData>,
  meta: FontMeta,
  kerningPairs?: Record<string, number>
): { filename: string; activeLigaCount: number; activeKernCount: number } {
  const { sfntBuffer, ttfSources, activeLigaCount, activeKernCount } = buildOpenTypeFont(glyphs, meta, kerningPairs);
  const safeBase = `${meta.family || 'NeoCondensed'}-${meta.style || 'Regular'}`.replace(/[^A-Za-z0-9_-]+/g, '_');

  if (format === 'woff') {
    const woffBuf = convertSfntToWoff1(sfntBuffer);
    const filename = `${safeBase}.woff`;
    downloadBlob(new Blob([woffBuf], { type: 'font/woff' }), filename);
    return { filename, activeLigaCount, activeKernCount };
  }
  if (format === 'ttf') {
    const ttfBuf = convertCffSfntToTrueType(sfntBuffer, ttfSources);
    const filename = `${safeBase}.ttf`;
    downloadBlob(new Blob([ttfBuf], { type: 'font/ttf' }), filename);
    return { filename, activeLigaCount, activeKernCount };
  }
  const filename = `${safeBase}.otf`;
  downloadBlob(new Blob([sfntBuffer], { type: 'font/otf' }), filename);
  return { filename, activeLigaCount, activeKernCount };
}
