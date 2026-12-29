import { describe, expect, it } from 'vitest';
import opentype from 'opentype.js';
import {
  buildSequenceFromGroups,
  FULL_SHEET_GROUPS,
  GROUP_TOKENS,
  NUMSYM_GROUPS,
  parseTargetSequence,
  tokensForRowRole
} from '../engine/presets';
import {
  contoursToSvgPathD,
  makeCornerPoint,
  normalizeContoursForCFF,
  polygonSignedArea,
  reverseContour
} from '../engine/geometry';
import {
  detectDominantItalicAngle,
  extractSubPixelMarchingSquares,
  fitSchneiderBezierContour,
  fitSmoothBezierContour,
  simplifyClosedRDP,
  traceGrayscaleContours
} from '../engine/tracer';
import { ILLUSTRATOR_JSX_FILENAME, ILLUSTRATOR_JSX_SOURCE } from '../engine/illustratorScript';
import { hungarianAssign, recAnalyzeMask } from '../engine/recognizer';
import { buildOpenTypeFont, buildTrueTypeFontBuffer, convertSfntToWoff1 } from '../engine/fontCompiler';
import {
  applyOpticalAutoSpacing,
  computeSmartAutoKerning,
  createDefaultKerningState,
  getGlyphSidebearings,
  resolveEffectiveKerningPairs
} from '../engine/kerning';
import { runEnvatoPreflight } from '../engine/envatoPreflight';
import { unionGlyphContours } from '../engine/booleanOps';
import { adaptProofTextToGlyphs, PROOF_CATEGORIES } from '../engine/spacingTests';
import { synthesizeSmartSymbols } from '../engine/symbolSynth';
import { DEFAULT_META, parseProjectJSON, serializeProjectJSON } from '../engine/projectIO';
import { extractSvgDocumentContours, parseSvgPathToContours, parseSvgStringToGlyph, resolveSvgFilenameToKey } from '../engine/svgParser';
import { extractSvgBoxToFontGlyph, selectSvgContoursForBox } from '../engine/svgSheet';
import { DEFAULT_SLICER_SETTINGS } from '../engine/sheetPipeline';
import { generateMultilingualGlyphs } from '../engine/multilingual';
import { GLYPH_DEFS, resolveTargetBoxKey } from '../engine/registry';
import type { Contour, GlyphData } from '../types/studio';

describe('Preset Modular System (No 40 vs 42 split)', () => {
  it('merges 0-9 + complete 32 symbols (including " and —) into one unified group', () => {
    const seq = buildSequenceFromGroups(NUMSYM_GROUPS);
    const tokens = parseTargetSequence(seq);
    expect(tokens.length).toBe(42);
    expect(tokens).toContain('"');
    expect(tokens).toContain('—');
    expect(tokens).toContain('<');
    expect(tokens).toContain('~');
  });

  it('builds 94-character Full Sheet from modular groups', () => {
    const tokens = parseTargetSequence(buildSequenceFromGroups(FULL_SHEET_GROUPS));
    expect(tokens.length).toBe(94);
    expect(tokens[0]).toBe('A');
    expect(tokens).toContain('z');
    expect(tokens).toContain('9');
    expect(tokens).toContain('—');
  });

  it('respects subset tokens per row role (e.g. A-M only)', () => {
    const subset = tokensForRowRole('upper', 'ABCDEFGHIJKLM'.split(''));
    expect(subset.length).toBe(13);
    expect(tokensForRowRole('ignore', GROUP_TOKENS.upper)).toEqual([]);
  });
});

describe('Hungarian Assignment & Mask Topology', () => {
  it('finds minimum-cost global assignment with dummy columns for extra noise', () => {
    // 3 boxes x 2 candidates + 3 dummy columns (cost 1.1)
    const cost = [
      [0.9, 0.1, 1.1, 1.1, 1.1], // box 0 -> cand 1
      [0.2, 0.8, 1.1, 1.1, 1.1], // box 1 -> cand 0
      [1.5, 1.6, 1.1, 1.1, 1.1]  // box 2 (noise) -> dummy (>= 2)
    ];
    const assign = hungarianAssign(cost);
    expect(assign[0]).toBe(1);
    expect(assign[1]).toBe(0);
    expect(assign[2]).toBeGreaterThanOrEqual(2);
  });

  it('counts 1 hole for a hollow square ring ("0"/"O") and 0 holes for solid square', () => {
    const W = 24, H = 24;
    const ring = new Uint8Array(W * H);
    const solid = new Uint8Array(W * H);
    for (let y = 2; y < 22; y++) {
      for (let x = 2; x < 22; x++) {
        solid[y * W + x] = 1;
        if (x < 6 || x >= 18 || y < 6 || y >= 18) ring[y * W + x] = 1;
      }
    }
    const rRes = recAnalyzeMask(ring, W, H, { x0: 0, x1: W, y0: 0, y1: H })!;
    const sRes = recAnalyzeMask(solid, W, H, { x0: 0, x1: W, y0: 0, y1: H })!;
    expect(rRes.holes).toBe(1);
    expect(rRes.comps).toBe(1);
    expect(sRes.holes).toBe(0);
  });
});

describe('Bezier Tracer, Winding Normalizer & SVG Parser', () => {
  it('normalizes outer contour to CCW (+area) and inner hole to CW (-area) while preserving Bezier handles', () => {
    const outerCW: Contour = [
      makeCornerPoint(0, 0),
      makeCornerPoint(0, 500),
      makeCornerPoint(400, 500),
      makeCornerPoint(400, 0)
    ];
    const holeCCW: Contour = [
      makeCornerPoint(100, 100),
      makeCornerPoint(300, 100),
      makeCornerPoint(300, 400),
      makeCornerPoint(100, 400)
    ];
    const norm = normalizeContoursForCFF([outerCW, holeCCW]);
    expect(polygonSignedArea(norm[0])).toBeGreaterThan(0);
    expect(polygonSignedArea(norm[1])).toBeLessThan(0);
  });

  it('fits smooth Bezier handles on curved polylines and keeps sharp corners', () => {
    // 12-point circle -> all smooth nodes with non-null Bezier handles
    const circle = Array.from({ length: 12 }, (_, i) => {
      const a = (i / 12) * Math.PI * 2;
      return { x: 100 + Math.cos(a) * 50, y: 100 + Math.sin(a) * 50 };
    });
    const smooth = fitSmoothBezierContour(circle, 0.28);
    expect(smooth.every(p => p.type === 'smooth' && p.hIn !== null && p.hOut !== null)).toBe(true);

    // 4-point rectangle -> all sharp corners
    const rect = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }];
    const corners = fitSmoothBezierContour(rect, 0.28);
    expect(corners.every(p => p.type === 'corner')).toBe(true);

    const rev = reverseContour(smooth);
    expect(rev.length).toBe(smooth.length);
  });

  it('parses SVG cubic/quadratic curves and Windows-safe filenames', () => {
    const contours = parseSvgPathToContours('M0 0 C20 0 80 0 100 50 L100 100 L0 100 Z');
    expect(contours.length).toBe(1);
    expect(contours[0][0].hOut).not.toBeNull();
    expect(contours[0][1].hIn).not.toBeNull();
    expect(contoursToSvgPathD(contours, 100)).toContain('C');
    expect(resolveSvgFilenameToKey('upper_A.svg')).toBe('A');
    expect(resolveSvgFilenameToKey('lig_fi.svg')).toBe('lig_fi');
    expect(resolveSvgFilenameToKey('emdash.svg')).toBe('—');
  });

  it('simplifies closed polylines with RDP cleanly', () => {
    const pts = [
      { x: 0, y: 0 }, { x: 50, y: 0.2 }, { x: 100, y: 0 },
      { x: 100, y: 50 }, { x: 100, y: 100 }, { x: 0, y: 100 }
    ];
    const simp = simplifyClosedRDP(pts, 1.5);
    expect(simp.length).toBe(4);
  });
});

describe('OpenType GSUB Ligature Compiler, WOFF 1.0, Multilingual & Project JSON Compat', () => {
  const boxGlyph = (w = 300, h = 700): GlyphData => ({
    contours: [[makeCornerPoint(40, 0), makeCornerPoint(40 + w, 0), makeCornerPoint(40 + w, h), makeCornerPoint(40, h)]],
    advanceWidth: w + 80
  });

  it('compiles OTF with GSUB liga table (including Bezier glyph & placeholder base chars) and valid WOFF 1.0', () => {
    const ligKey = resolveTargetBoxKey('lig_ffi')!;
    const ligKey2 = resolveTargetBoxKey('lig_fi')!;
    const bezierGlyph: GlyphData = {
      contours: [fitSmoothBezierContour(
        Array.from({ length: 8 }, (_, i) => {
          const a = (i / 8) * Math.PI * 2;
          return { x: 200 + Math.cos(a) * 140, y: 350 + Math.sin(a) * 240 };
        }),
        0.28
      )],
      advanceWidth: 420
    };
    const glyphs: Record<string, GlyphData> = {
      O: bezierGlyph,
      [ligKey]: boxGlyph(420, 700),
      [ligKey2]: boxGlyph(320, 700)
    };

    const { font, activeLigaCount, ligSequences } = buildOpenTypeFont(glyphs, DEFAULT_META);
    expect(activeLigaCount).toBe(2);
    // Longest ligature must come first ('ffi' before 'fi')
    expect(ligSequences).toEqual(['ffi', 'fi']);

    const sfnt = font.toArrayBuffer();
    const parsed = opentype.parse(sfnt);
    expect(parsed.tables.gsub).toBeTruthy();

    const woff = convertSfntToWoff1(sfnt);
    const magic = String.fromCharCode(...new Uint8Array(woff, 0, 4));
    expect(magic).toBe('wOFF');
    expect(woff.byteLength).toBeLessThan(sfnt.byteLength);
  });

  it('synthesizes multilingual glyphs including cleanly Boolean-unioned slash diacritic (Ø, Ł)', () => {
    const { nextGlyphs, created } = generateMultilingualGlyphs({ O: boxGlyph(), L: boxGlyph(), A: boxGlyph() }, 55, 100);
    expect(created).toBeGreaterThan(10);
    // Solid box + crossing slash is automatically Boolean-unioned into 1 clean outline with > 4 vertices!
    expect(nextGlyphs['Ø'].contours.length).toBe(1);
    expect(nextGlyphs['Ø'].contours[0].length).toBeGreaterThan(4);
    expect(nextGlyphs['Ł'].contours.length).toBe(1);
    expect(nextGlyphs['Ł'].contours[0].length).toBeGreaterThan(4);
  });

  it('round-trips v4.0 JSON and loads legacy NeoCondensed.json format cleanly', () => {
    const legacy = JSON.stringify({
      meta: { familyName: 'NeoCondensed', styleName: 'Bold', unitsPerEm: 1000, ascender: 800, descender: -200, capHeight: 720, xHeight: 520 },
      glyphs: { A: boxGlyph(), 'ň': boxGlyph() }
    });
    const loaded = parseProjectJSON(legacy);
    expect(loaded.meta.family).toBe('NeoCondensed');
    expect(loaded.meta.style).toBe('Bold');
    expect(loaded.glyphs['A']).toBeTruthy();
    expect(loaded.glyphs['ň']).toBeTruthy();

    const { json } = serializeProjectJSON(loaded.meta, loaded.glyphs, { A: [{ g: '0'.repeat(1024), s: [0, 0, 0, 1, 0, 0.5, 1, 0, 1] }] });
    const round = parseProjectJSON(json);
    expect(round.learned?.['A']?.length).toBe(1);
    expect(round.kerning.groups.length).toBeGreaterThanOrEqual(6);
  });
});

describe('Optical Auto-Spacing, Fontself Kerning Groups & OpenType GPOS/kern Binary', () => {
  const rectGlyph = (w = 320, h = 700, lsb = 40, rsb = 40): GlyphData => ({
    contours: [[
      makeCornerPoint(lsb, 0),
      makeCornerPoint(lsb + w, 0),
      makeCornerPoint(lsb + w, h),
      makeCornerPoint(lsb, h)
    ]],
    advanceWidth: lsb + w + rsb
  });

  // Slanted V-shape: wide at top (y=700), narrow point at bottom (y=0)
  const vShapeGlyph = (h = 700): GlyphData => ({
    contours: [[
      makeCornerPoint(40, h),
      makeCornerPoint(110, h),
      makeCornerPoint(220, 130),
      makeCornerPoint(330, h),
      makeCornerPoint(400, h),
      makeCornerPoint(255, 0),
      makeCornerPoint(185, 0)
    ]],
    advanceWidth: 440
  });

  // Slanted A-shape: narrow apex at top (y=700), wide feet at bottom (y=0)
  const aShapeGlyph = (h = 700): GlyphData => ({
    contours: [[
      makeCornerPoint(40, 0),
      makeCornerPoint(115, 0),
      makeCornerPoint(220, h - 130),
      makeCornerPoint(325, 0),
      makeCornerPoint(400, 0),
      makeCornerPoint(255, h),
      makeCornerPoint(185, h)
    ]],
    advanceWidth: 440
  });

  it('gives slanted v/V tighter optical sidebearings than straight vertical H/n', () => {
    const glyphs: Record<string, GlyphData> = {
      H: rectGlyph(320, 700, 40, 40),
      V: vShapeGlyph(700),
      v: vShapeGlyph(520),
      n: rectGlyph(300, 520, 40, 40)
    };
    const { nextGlyphs, updated } = applyOpticalAutoSpacing(glyphs, DEFAULT_META, 40, 0.7);
    expect(updated).toBe(4);

    const sbH = getGlyphSidebearings(nextGlyphs['H'])!;
    const sbV = getGlyphSidebearings(nextGlyphs['V'])!;
    const sbv = getGlyphSidebearings(nextGlyphs['v'])!;
    const sbn = getGlyphSidebearings(nextGlyphs['n'])!;

    expect(sbH.lsb).toBe(40);
    expect(sbn.lsb).toBe(40);
    expect(sbV.lsb).toBeLessThan(sbH.lsb - 10);
    expect(sbV.rsb).toBeLessThan(sbH.rsb - 10);
    expect(sbv.lsb).toBeLessThan(sbn.lsb - 10);
  });

  it('propagates group kerning from v to w/x/y + accents and respects per-pair overrides', () => {
    const glyphs: Record<string, GlyphData> = {
      v: vShapeGlyph(520),
      w: vShapeGlyph(520),
      x: vShapeGlyph(520),
      y: vShapeGlyph(520),
      a: rectGlyph(300, 520),
      o: rectGlyph(300, 520),
      'á': rectGlyph(300, 520),
      'ý': vShapeGlyph(520)
    };
    const state = createDefaultKerningState();
    state.groupPairs['grp:diag_lower|grp:round_lower'] = -40;
    state.pairOverrides['x|a'] = -15;
    state.pairOverrides['y|o'] = 0;

    const resolved = resolveEffectiveKerningPairs(state, glyphs);
    expect(resolved['v|a']).toBe(-40);
    expect(resolved['w|a']).toBe(-40);
    expect(resolved['y|a']).toBe(-40);
    expect(resolved['v|o']).toBe(-40);
    // Accent inheritance
    expect(resolved['ý|á']).toBe(-40);
    expect(resolved['v|á']).toBe(-40);
    // Exact overrides win!
    expect(resolved['x|a']).toBe(-15);
    expect(resolved['y|o']).toBeUndefined();
  });

  it('computes negative Smart Auto-Kerning for interlocking slanted AV / VA pairs', () => {
    const glyphs: Record<string, GlyphData> = {
      A: aShapeGlyph(700),
      V: vShapeGlyph(700),
      H: rectGlyph(320, 700)
    };
    const autoPairs = computeSmartAutoKerning(glyphs, DEFAULT_META, { targetGap: 75, maxNegativeKern: -140 });
    expect(autoPairs['A|V']).toBeLessThan(-20);
    expect(autoPairs['V|A']).toBeLessThan(-20);
    expect(autoPairs['H|H']).toBeUndefined();
  });

  it('embeds real GPOS (kern) + legacy kern tables alongside GSUB liga and round-trips through opentype.parse & WOFF', () => {
    const ligKey = resolveTargetBoxKey('lig_fi')!;
    const glyphs: Record<string, GlyphData> = {
      A: aShapeGlyph(700),
      V: vShapeGlyph(700),
      v: vShapeGlyph(520),
      w: vShapeGlyph(520),
      a: rectGlyph(300, 520),
      [ligKey]: rectGlyph(360, 700)
    };

    const kerningState = createDefaultKerningState();
    kerningState.groupPairs['grp:diag_lower|grp:round_lower'] = -35;
    kerningState.pairOverrides['A|V'] = -65;

    const resolved = resolveEffectiveKerningPairs(kerningState, glyphs);
    const { sfntBuffer, activeKernCount, activeLigaCount } = buildOpenTypeFont(glyphs, DEFAULT_META, resolved);
    expect(activeLigaCount).toBe(1);
    expect(activeKernCount).toBe(3); // A|V, v|a, w|a

    const parsed = opentype.parse(sfntBuffer);
    expect(parsed.tables.gsub).toBeTruthy();
    expect(parsed.tables.gpos).toBeTruthy();
    expect(parsed.getKerningValue(parsed.charToGlyph('A'), parsed.charToGlyph('V'))).toBe(-65);
    expect(parsed.getKerningValue(parsed.charToGlyph('v'), parsed.charToGlyph('a'))).toBe(-35);
    expect(parsed.getKerningValue(parsed.charToGlyph('w'), parsed.charToGlyph('a'))).toBe(-35);
    expect(parsed.getKerningValue(parsed.charToGlyph('A'), parsed.charToGlyph('A'))).toBe(0);

    // Verify SFNT directory tags are sorted alphabetically
    const dv = new DataView(sfntBuffer);
    const bytes = new Uint8Array(sfntBuffer);
    const numTables = dv.getUint16(4, false);
    const tags: string[] = [];
    for (let i = 0; i < numTables; i++) {
      const o = 12 + i * 16;
      tags.push(String.fromCharCode(bytes[o], bytes[o + 1], bytes[o + 2], bytes[o + 3]));
    }
    expect(tags).toContain('GPOS');
    expect(tags).toContain('kern');
    expect(tags).toContain('GSUB');
    expect([...tags].sort()).toEqual(tags);

    // WOFF 1.0 compression keeps all tables valid
    const woff = convertSfntToWoff1(sfntBuffer);
    expect(String.fromCharCode(...new Uint8Array(woff, 0, 4))).toBe('wOFF');

    // JSON round-trip preserves kerning state
    const { json } = serializeProjectJSON(DEFAULT_META, glyphs, {}, kerningState);
    const reloaded = parseProjectJSON(json);
    expect(reloaded.kerning.groupPairs['grp:diag_lower|grp:round_lower']).toBe(-35);
    expect(reloaded.kerning.pairOverrides['A|V']).toBe(-65);
  });

  it('compiles custom spaceWidth (U+0020) and lineGap (hhea + OS/2 v4 USE_TYPO_METRICS) and round-trips JSON', () => {
    const glyphs: Record<string, GlyphData> = {
      A: aShapeGlyph(700),
      v: vShapeGlyph(520)
    };
    const customMeta = { ...DEFAULT_META, spaceWidth: 210, lineGap: 180 };
    const { sfntBuffer } = buildOpenTypeFont(glyphs, customMeta);
    const parsed = opentype.parse(sfntBuffer);

    expect(parsed.charToGlyph(' ').advanceWidth).toBe(210);
    expect(parsed.tables.hhea.lineGap).toBe(180);
    expect(parsed.tables.os2.version).toBe(4);
    expect(parsed.tables.os2.sTypoLineGap).toBe(180);
    expect((parsed.tables.os2.fsSelection & 0x0080) !== 0).toBe(true);

    const { json } = serializeProjectJSON(customMeta, glyphs, {});
    const reloaded = parseProjectJSON(json);
    expect(reloaded.meta.spaceWidth).toBe(210);
    expect(reloaded.meta.lineGap).toBe(180);
  });
});

describe('v4.1 Envato Pro Pack: TrueType .TTF, Smart Symbol Synth, 109 Multilingual & Pre-Flight', () => {
  const rectGlyph = (w = 300, h = 700, lsb = 40, rsb = 40): GlyphData => ({
    contours: [[
      makeCornerPoint(lsb, 0),
      makeCornerPoint(lsb + w, 0),
      makeCornerPoint(lsb + w, h),
      makeCornerPoint(lsb, h)
    ]],
    advanceWidth: lsb + w + rsb
  });

  it('compiles a GENUINE TrueType .TTF (0x00010000, glyf + loca + maxp v1.0 + post v2.0 + GPOS + kern + GSUB)', () => {
    const ligKey = resolveTargetBoxKey('lig_fi')!;
    const bezierCircle: GlyphData = {
      contours: [fitSmoothBezierContour(
        Array.from({ length: 8 }, (_, i) => {
          const a = (i / 8) * Math.PI * 2;
          return { x: 200 + Math.cos(a) * 140, y: 350 + Math.sin(a) * 240 };
        }),
        0.28
      )],
      advanceWidth: 420
    };
    const glyphs: Record<string, GlyphData> = {
      A: rectGlyph(320, 700),
      V: rectGlyph(320, 700),
      O: bezierCircle,
      [ligKey]: rectGlyph(380, 700)
    };
    const meta = {
      ...DEFAULT_META,
      spaceWidth: 205,
      lineGap: 140,
      trademark: 'NeoCondensed is a trademark of Geelator TypeLab.',
      manufacturer: 'Geelator TypeLab',
      designerURL: 'https://geelator.com'
    };
    const { ttfBuffer, activeKernCount, activeLigaCount } = buildTrueTypeFontBuffer(glyphs, meta, { 'A|V': -65 });

    expect(activeKernCount).toBe(1);
    expect(activeLigaCount).toBe(1);

    // Must be TrueType sfntVersion 0x00010000 (NOT 'OTTO')!
    const dv = new DataView(ttfBuffer);
    const bytes = new Uint8Array(ttfBuffer);
    expect(dv.getUint32(0, false)).toBe(0x00010000);

    const numTables = dv.getUint16(4, false);
    const tags: string[] = [];
    for (let i = 0; i < numTables; i++) {
      const o = 12 + i * 16;
      tags.push(String.fromCharCode(bytes[o], bytes[o + 1], bytes[o + 2], bytes[o + 3]));
    }
    expect(tags).toContain('glyf');
    expect(tags).toContain('loca');
    expect(tags).toContain('GPOS');
    expect(tags).toContain('GSUB');
    expect(tags).toContain('kern');
    expect(tags).not.toContain('CFF ');
    expect([...tags].sort()).toEqual(tags);

    // Round-trip through opentype.parse()
    const parsed = opentype.parse(ttfBuffer);
    expect(parsed.outlinesFormat).toBe('truetype');
    expect(parsed.charToGlyph(' ').advanceWidth).toBe(205);
    expect(parsed.tables.hhea.lineGap).toBe(140);
    expect(parsed.tables.os2.sTypoLineGap).toBe(140);
    expect(parsed.getKerningValue(parsed.charToGlyph('A'), parsed.charToGlyph('V'))).toBe(-65);
    expect(parsed.charToGlyph('A').path.commands.length).toBeGreaterThanOrEqual(4);
    expect(parsed.charToGlyph('O').path.commands.some(c => c.type === 'Q')).toBe(true);
    // Verify Legal Trademarks (nameID 7), Manufacturer (nameID 8), Designer URL (nameID 12) embedded in binary & JSON
    expect(parsed.names.trademark?.en).toBe('NeoCondensed is a trademark of Geelator TypeLab.');
    expect(parsed.names.manufacturer?.en).toBe('Geelator TypeLab');
    expect(parsed.names.designerURL?.en).toBe('https://geelator.com');
    const jsonRound = parseProjectJSON(serializeProjectJSON(meta, glyphs, {}).json);
    expect(jsonRound.meta.trademark).toBe('NeoCondensed is a trademark of Geelator TypeLab.');
    expect(jsonRound.meta.manufacturer).toBe('Geelator TypeLab');
    expect(jsonRound.meta.designerURL).toBe('https://geelator.com');
  });

  it('synthesizes Envato & friend Pro symbols from existing glyphs without overwriting existing ones', () => {
    const baseGlyphs: Record<string, GlyphData> = {};
    for (const ch of ['-', "'", ',', '.', '!', '?', '<', '>', '+', '=', '/', '%', 'o', 'c', 'C', 'R', 'T', 'M', 'Y', '1', '2', '3', '4']) {
      baseGlyphs[ch] = rectGlyph(180, 500);
    }
    // Custom pre-existing '€' must NOT be overwritten when overwrite=false
    baseGlyphs['€'] = rectGlyph(999, 700);

    const { nextGlyphs, added } = synthesizeSmartSymbols(baseGlyphs, DEFAULT_META);
    expect(added).toBeGreaterThanOrEqual(30);
    expect(nextGlyphs['€'].advanceWidth).toBe(999 + 80); // untouched!
    for (const sym of ['–', '—', '`', '´', '‘', '’', '“', '”', '„', '‚', '‹', '›', '«', '»', '…', '•', '¡', '¿', '±', '×', '÷', '≠', '≤', '≥', '‰', '°', '¢', '©', '®', '™', '¥', '¹', '²', '³', '½', '¼', '¾']) {
      expect(nextGlyphs[sym]?.contours.length, `Expected synthesized symbol ${sym}`).toBeGreaterThan(0);
    }
  });

  it('generates 109 commercial multilingual characters (incl. Æ æ Œ œ ß ª º & Turkish/Central Europe) and passes Envato Pre-Flight', () => {
    const base: Record<string, GlyphData> = {};
    for (const ch of [
      ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
      ...'abcdefghijklmnopqrstuvwxyz',
      ...'0123456789',
      ...GROUP_TOKENS.punct
    ]) {
      base[ch] = rectGlyph(260, ch >= 'a' && ch <= 'z' ? 520 : 700);
    }
    const { nextGlyphs: withSyms } = synthesizeSmartSymbols(base, DEFAULT_META);
    const { nextGlyphs: full, created } = generateMultilingualGlyphs(withSyms, 55, 100);
    expect(created).toBeGreaterThanOrEqual(125);
    for (const ch of [
      'Æ', 'æ', 'Œ', 'œ', 'ß', 'ª', 'º', 'Ğ', 'ğ', 'İ', 'ı', 'Ş', 'ş', 'Ą', 'Đ', 'Ő', 'Ș', 'Ț',
      'Ĺ', 'ĺ', 'Ľ', 'ľ', 'Ń', 'ń', 'Ŕ', 'ŕ', 'Ţ', 'ţ',
      'Ā', 'ā', 'Ē', 'ē', 'Ī', 'ī', 'Ō', 'ō', 'Ū', 'ū'
    ]) {
      expect(full[ch]?.contours.length, `Expected multilingual glyph ${ch}`).toBeGreaterThan(0);
    }

    const report = runEnvatoPreflight(full, DEFAULT_META, 120, 4);
    expect(report.readyForEnvato).toBe(true);
    expect(report.minimumMissing.length).toBe(0);
    expect(report.recommendedMissing.length).toBe(0);
    expect(report.score).toBeGreaterThanOrEqual(95);

    // Registry checks: 38 punctPro slots registered & friend's 17 + ¡ ¿ in punctPro preset
    expect(GLYPH_DEFS.filter(d => d.category === 'punctPro').length).toBe(38);
    expect(GROUP_TOKENS.punctPro.length).toBe(19);
  });

  it('merges overlapping opposite-winding shapes (£, €, ¥, ¢) and preserves split holes (Ø) via Boolean Union', () => {
    // £-like vertical stem (CW, negative area) + 2 overlapping collinear horizontal bars (CCW, positive area)
    const stemCW: Contour = [
      makeCornerPoint(40, 0),
      makeCornerPoint(40, 700),
      makeCornerPoint(120, 700),
      makeCornerPoint(120, 0)
    ];
    const midBarCCW: Contour = [
      makeCornerPoint(40, 300),
      makeCornerPoint(280, 300),
      makeCornerPoint(280, 380),
      makeCornerPoint(40, 380)
    ];
    const botBarCCW: Contour = [
      makeCornerPoint(40, 0),
      makeCornerPoint(280, 0),
      makeCornerPoint(280, 80),
      makeCornerPoint(40, 80)
    ];

    // 1) normalizeContoursForCFF must NOT treat intersecting bars as holes!
    const norm = normalizeContoursForCFF([stemCW, midBarCCW, botBarCCW]);
    expect(norm.every(c => polygonSignedArea(c) > 0)).toBe(true);

    // 2) unionGlyphContours must merge all 3 into ONE single clean outer contour!
    const mergedPound = unionGlyphContours([stemCW, midBarCCW, botBarCCW]);
    expect(mergedPound.length).toBe(1);
    expect(polygonSignedArea(mergedPound[0])).toBeGreaterThan(0);

    // 3) Ø (O with genuine inner hole + crossing slash) must merge into 1 outer + 2 split holes!
    const oOuter: Contour = [makeCornerPoint(40, 0), makeCornerPoint(340, 0), makeCornerPoint(340, 700), makeCornerPoint(40, 700)];
    const oHole: Contour = [makeCornerPoint(120, 120), makeCornerPoint(120, 580), makeCornerPoint(260, 580), makeCornerPoint(260, 120)];
    const slash: Contour = [makeCornerPoint(0, 100), makeCornerPoint(380, 600), makeCornerPoint(350, 640), makeCornerPoint(0, 140)];
    const mergedOSlash = unionGlyphContours([oOuter, oHole, slash]);
    expect(mergedOSlash.length).toBe(3); // 1 outer + 2 split holes
    const positives = mergedOSlash.filter(c => polygonSignedArea(c) > 0);
    const negatives = mergedOSlash.filter(c => polygonSignedArea(c) < 0);
    expect(positives.length).toBe(1);
    expect(negatives.length).toBe(2);
  });

  it('supports negative Enter lineGap (-150u -> tighter cross-platform 850u line span without clipping) & Fontself/thundernixon proof fallback', () => {
    const glyphs: Record<string, GlyphData> = {
      A: rectGlyph(320, 700),
      a: rectGlyph(280, 520),
      e: rectGlyph(280, 520),
      "'": rectGlyph(60, 160)
    };
    const tightMeta = { ...DEFAULT_META, ascender: 800, descender: -200, lineGap: -150 };
    const { sfntBuffer } = buildOpenTypeFont(glyphs, tightMeta);
    const parsed = opentype.parse(sfntBuffer);

    const hheaSpan = parsed.tables.hhea.ascender - parsed.tables.hhea.descender + parsed.tables.hhea.lineGap;
    const typoSpan = parsed.tables.os2.sTypoAscender - parsed.tables.os2.sTypoDescender + parsed.tables.os2.sTypoLineGap;
    expect(hheaSpan).toBe(850);
    expect(typoSpan).toBe(850);
    expect(parsed.tables.os2.usWinAscent).toBeGreaterThanOrEqual(700); // ink never clipped

    const { json } = serializeProjectJSON(tightMeta, glyphs, {});
    expect(parseProjectJSON(json).meta.lineGap).toBe(-150);

    // Proof suite & missing-glyph auto-fallback check
    expect(PROOF_CATEGORIES.length).toBe(6);
    const fb = adaptProofTextToGlyphs('a’e äé', glyphs, true);
    expect(fb.adapted).toBe("a'e ae");
    expect(fb.replacedCount).toBe(3);
  });
});

describe('v4.2 Vectorization Upgrade: Illustrator SVG Parser, Sub-Pixel Marching Squares, Schneider Bezier & Italic Snap', () => {
  it('resolves Illustrator uppercase_B.svg / lowercase_a.svg / number_5.svg filenames and returns null for full-sheet names', () => {
    expect(resolveSvgFilenameToKey('uppercase_B.svg')).toBe('B');
    expect(resolveSvgFilenameToKey('lowercase_a.svg')).toBe('a');
    expect(resolveSvgFilenameToKey('caps_Z.svg')).toBe('Z');
    expect(resolveSvgFilenameToKey('small_q.svg')).toBe('q');
    expect(resolveSvgFilenameToKey('number_5.svg')).toBe('5');
    expect(resolveSvgFilenameToKey('digit_0.svg')).toBe('0');
    // Full-sheet filenames must return null so Tab 2 auto-routes them to Tab 1 Lossless Slicer!
    expect(resolveSvgFilenameToKey('uppercase.svg')).toBeNull();
    expect(resolveSvgFilenameToKey('lowercase_sheet.svg')).toBeNull();
    expect(resolveSvgFilenameToKey('font_full.svg')).toBeNull();
  });

  it('parses Illustrator smooth cubic (S/s), smooth quadratic (T/t), and elliptical arcs (A/a with packed flags)', () => {
    // S/s smooth cubic reflection
    const sContours = parseSvgPathToContours('M0 50 C0 10 40 0 50 0 S100 10 100 50 L100 100 L0 100 Z');
    expect(sContours.length).toBe(1);
    expect(sContours[0].length).toBeGreaterThanOrEqual(4);
    expect(sContours[0].some(p => p.hOut !== null && p.hIn !== null)).toBe(true);

    // A/a arc with Illustrator packed flags (00100,50 -> largeArc=0, sweep=0, x=100, y=50)
    const arcContours = parseSvgPathToContours('M50 0 A50 50 0 1150 100 A50 50 0 1150 0 Z');
    expect(arcContours.length).toBe(1);
    expect(arcContours[0].length).toBeGreaterThanOrEqual(4);
    expect(arcContours[0].some(p => p.hOut !== null)).toBe(true);

    // T/t smooth quadratic reflection
    const tContours = parseSvgPathToContours('M0 50 Q25 0 50 50 T100 50 L100 100 L0 100 Z');
    expect(tContours.length).toBe(1);
    expect(tContours[0].some(p => p.hOut !== null)).toBe(true);
  });

  it('extracts watertight sub-pixel Marching Squares contours on an anti-aliased slanted italic bar & snaps dominant italic angle', () => {
    const W = 120, H = 120;
    const field = new Float32Array(W * H);
    // Render an anti-aliased parallelogram slanted at +14 degrees (like racing/sport italic font!)
    const slantTan = Math.tan((14 * Math.PI) / 180);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        // Vertical bounds [18, 102], horizontal bounds shifted by slantTan * (60 - y)
        const cx = 60 + slantTan * (60 - y);
        const dx = Math.abs(x - cx) - 16;
        const dy = Math.abs(y - 60) - 42;
        const sdf = Math.max(dx, dy);
        // Smooth anti-aliased edge over ~1.5px
        const cov = Math.max(0, Math.min(1, 0.5 - sdf / 1.5));
        field[y * W + x] = cov * 255;
      }
    }

    const rawLoops = extractSubPixelMarchingSquares(field, W, H, 128);
    expect(rawLoops.length).toBe(1);
    expect(rawLoops[0].length).toBeGreaterThan(20);

    // Simplified slanted stem detects ~14 deg italic angle cleanly!
    const simp = simplifyClosedRDP(rawLoops[0], 1.2);
    const detectedRad = detectDominantItalicAngle([simp]);
    expect(detectedRad).not.toBeNull();
    const detectedDeg = (detectedRad! * 180) / Math.PI;
    expect(detectedDeg).toBeGreaterThan(11);
    expect(detectedDeg).toBeLessThan(17);

    // Geometric mode snaps the slanted bar cleanly to ~4 corners!
    const geo = traceGrayscaleContours(field, W, H, 128, 1.8, 4, 'geometric', 0.28, true);
    expect(geo).not.toBeNull();
    expect(geo!.loops.length).toBe(1);
    expect(geo!.loops[0].length).toBeLessThanOrEqual(6);
  });

  it('fits smooth Philip Schneider cubic Beziers on an anti-aliased circle while keeping straight rectangles sharp', () => {
    const W = 120, H = 120;
    const circleField = new Float32Array(W * H);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const d = Math.hypot(x - 60, y - 60) - 38;
        const cov = Math.max(0, Math.min(1, 0.5 - d / 1.5));
        circleField[y * W + x] = cov * 255;
      }
    }
    const smooth = traceGrayscaleContours(circleField, W, H, 128, 1.5, 4, 'smooth', 0.28, false);
    expect(smooth).not.toBeNull();
    expect(smooth!.loops.length).toBe(1);
    // Compact Bezier loop (far fewer nodes than dense polygon) WITH real cubic handles
    expect(smooth!.loops[0].length).toBeLessThanOrEqual(16);
    expect(smooth!.loops[0].some(p => p.hOut !== null && p.hIn !== null)).toBe(true);

    // Straight dense square -> Schneider keeps straight corners (no bloated curves)
    const sqPts: Array<{ x: number; y: number }> = [];
    for (let i = 0; i < 20; i++) sqPts.push({ x: i * 5, y: 0 });
    for (let i = 0; i < 20; i++) sqPts.push({ x: 100, y: i * 5 });
    for (let i = 0; i < 20; i++) sqPts.push({ x: 100 - i * 5, y: 100 });
    for (let i = 0; i < 20; i++) sqPts.push({ x: 0, y: 100 - i * 5 });
    const fittedSq = fitSchneiderBezierContour(sqPts, 1.0, 50);
    expect(fittedSq.length).toBe(4);
    expect(fittedSq.every(p => p.type === 'corner')).toBe(true);
  });

  it('ships valid Adobe Illustrator ExtendScript (.jsx) companion source', () => {
    expect(ILLUSTRATOR_JSX_FILENAME).toBe('Export_Glyphs_From_Sheet.jsx');
    expect(ILLUSTRATOR_JSX_SOURCE).toContain('#target illustrator');
    expect(ILLUSTRATOR_JSX_SOURCE).toContain('ExportType.SVG');
    expect(ILLUSTRATOR_JSX_SOURCE).toContain('upper_');
  });

  it('extracts Illustrator SVG documents (stripping white Artboard bg, rescuing white inner holes, applying <g transform>) & converts lossless boxes to CFF glyphs', () => {
    // Minimal lightweight DOMParser shim for Node Vitest (mirrors browser XML DOMParser for <svg>/<style>/<g>/<rect>/<path>/<circle>)
    interface MockEl {
      tagName: string;
      attrs: Record<string, string>;
      children: MockEl[];
      textContent: string;
      getAttribute: (k: string) => string | null;
      querySelector: (sel: string) => MockEl | null;
      querySelectorAll: (sel: string) => MockEl[];
    }
    const makeEl = (tagName: string, attrs: Record<string, string>): MockEl => {
      const el: MockEl = {
        tagName,
        attrs,
        children: [],
        textContent: '',
        getAttribute: k => (k in el.attrs ? el.attrs[k] : null),
        querySelector: sel => el.querySelectorAll(sel)[0] || null,
        querySelectorAll: sel => {
          const out: MockEl[] = [];
          const walk = (n: MockEl) => {
            if (n.tagName.toLowerCase() === sel.toLowerCase()) out.push(n);
            n.children.forEach(walk);
          };
          walk(el);
          return out;
        }
      };
      return el;
    };
    const parseMiniSvg = (xml: string): MockEl => {
      const root = makeEl('document', {});
      const stack: MockEl[] = [root];
      const tokRe = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<\/([A-Za-z0-9:_-]+)\s*>|<([A-Za-z0-9:_-]+)([^>]*?)(\/?)>|([^<]+)/g;
      let m: RegExpExecArray | null;
      while ((m = tokRe.exec(xml)) !== null) {
        if (m[1]) {
          if (stack.length > 1) stack.pop();
        } else if (m[2]) {
          const attrs: Record<string, string> = {};
          const attrRe = /([A-Za-z0-9:_-]+)\s*=\s*"([^"]*)"/g;
          let am: RegExpExecArray | null;
          while ((am = attrRe.exec(m[3])) !== null) attrs[am[1]] = am[2];
          const el = makeEl(m[2], attrs);
          stack[stack.length - 1].children.push(el);
          if (!m[4]) stack.push(el);
        } else if (m[5]) {
          stack[stack.length - 1].textContent += m[5];
        }
      }
      return root;
    };

    const prevDP = (globalThis as Record<string, unknown>).DOMParser;
    (globalThis as Record<string, unknown>).DOMParser = class {
      parseFromString(str: string) {
        return parseMiniSvg(str);
      }
    };

    try {
      // Illustrator SVG with CSS white Artboard bg (.st0), black glyph (.st1), white non-Ignore-White inner hole (.st0), hidden layer, and <g transform>
      const aiSvg = `<?xml version="1.0" encoding="utf-8"?>
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 200">
          <style>.st0{fill:#FFFFFF;} .st1{fill:#000000;}</style>
          <rect class="st0" x="0" y="0" width="400" height="200"/>
          <g style="display:none"><rect class="st1" x="0" y="0" width="50" height="50"/></g>
          <g transform="translate(20, 20)">
            <!-- Letter O with white inner hole (even when Ignore White was NOT ticked in Illustrator!) -->
            <path class="st1" d="M0 0 L100 0 L100 120 L0 120 Z"/>
            <path class="st0" d="M25 25 L75 25 L75 95 L25 95 Z"/>
            <!-- Letter C with smooth cubic Bezier curve -->
            <path class="st1" d="M160 0 C130 0 130 120 160 120 L220 120 L220 95 L170 95 C155 95 155 25 170 25 L220 25 L220 0 Z"/>
          </g>
        </svg>`;

      const extracted = extractSvgDocumentContours(aiSvg);
      expect(extracted).not.toBeNull();
      // Must strip giant white Artboard rect & hidden layer, KEEP outer O + white hole of O + Bezier C = 3 contours!
      expect(extracted!.contours.length).toBe(3);
      expect(extracted!.skippedWhiteCount).toBe(1);

      // Single-glyph parseSvgStringToGlyph normalizes outer CCW (+) and inner hole CW (-) for CFF!
      const singleO = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 140">
        <rect fill="#FFFFFF" x="0" y="0" width="120" height="140"/>
        <path fill="#000" d="M10 10 L110 10 L110 130 L10 130 Z"/>
        <path fill="#fff" d="M35 35 L85 35 L85 105 L35 105 Z"/>
      </svg>`;
      const parsedO = parseSvgStringToGlyph(singleO, DEFAULT_META);
      expect(parsedO).not.toBeNull();
      expect(parsedO!.contours.length).toBe(2);
      expect(parsedO!.contours.filter(c => polygonSignedArea(c) > 0).length).toBe(1);
      expect(parsedO!.contours.filter(c => polygonSignedArea(c) < 0).length).toBe(1);

      // Lossless Full-Sheet box extraction preserves cubic Bezier handles on letter C!
      const svgVectorData = {
        contours: extracted!.contours,
        contourBounds: extracted!.contours.map(c => {
          let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
          c.forEach(p => {
            if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x;
            if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y;
          });
          return { minX, maxX, minY, maxY };
        })
      };
      const boxC = {
        id: 2, rowIndex: 0, x: 145, y: 15, w: 105, h: 130,
        rawLeft: 145, rawRight: 250, rawTop: 15, rawBottom: 145,
        char: 'C', charSource: 'manual' as const, confidence: 1, candidates: [], locked: true
      };
      const selC = selectSvgContoursForBox(svgVectorData, boxC);
      expect(selC).not.toBeNull();
      expect(selC!.loops.length).toBe(1);
      expect(selC!.loops[0].some(p => p.hOut !== null || p.hIn !== null)).toBe(true);

      const glyphC = extractSvgBoxToFontGlyph(
        svgVectorData,
        boxC,
        [{ rowIndex: 0, baselineY: 140, rowHeightPx: 120, manualBaseline: false, role: 'upper', manualRole: true, scaleOverride: null }],
        6.0,
        DEFAULT_META,
        DEFAULT_SLICER_SETTINGS
      );
      expect(glyphC).not.toBeNull();
      expect(glyphC!.contours.length).toBe(1);
      expect(glyphC!.contours[0].some(p => p.hOut !== null || p.hIn !== null)).toBe(true);
      expect(polygonSignedArea(glyphC!.contours[0])).toBeGreaterThan(0);
    } finally {
      if (prevDP === undefined) delete (globalThis as Record<string, unknown>).DOMParser;
      else (globalThis as Record<string, unknown>).DOMParser = prevDP;
    }
  });
});
