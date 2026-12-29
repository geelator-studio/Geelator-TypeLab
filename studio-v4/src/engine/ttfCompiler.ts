/**
 * Genuine TrueType (.TTF) binary compiler (sfntVersion = 0x00010000).
 *
 * Converts compiled OpenType CFF SFNT + glyph contours into a 100% spec-compliant TrueType font:
 * - TrueType `glyf` simple glyphs (CW outer / CCW hole winding + adaptive cubic-to-quadratic Bezier conversion)
 * - 32-bit `loca` table (`head.indexToLocFormat = 1`)
 * - TrueType `maxp` v1.0 (32 bytes with accurate maxPoints/maxContours)
 * - `post` v2.0 with glyph name table
 * - Preserves `hhea`, `OS/2` v4, `hmtx`, `cmap`, `name`, `GSUB`, `GPOS`, and `kern` tables!
 * - Recalculates every 32-bit OpenType table checksum and `head.checkSumAdjustment`.
 */
import type { Contour, Vec2 } from '../types/studio';
import { normalizeContoursForCFF, reverseContour } from './geometry';

export interface TtfGlyphSource {
  name: string;
  contours: Contour[];
}

interface TtfPoint {
  x: number;
  y: number;
  onCurve: boolean;
}

function writeU16(arr: number[], v: number): void {
  arr.push((v >>> 8) & 0xff, v & 0xff);
}
function writeI16(arr: number[], v: number): void {
  const u = v < 0 ? 0x10000 + v : v;
  arr.push((u >>> 8) & 0xff, u & 0xff);
}
function writeU32(arr: number[], v: number): void {
  arr.push((v >>> 24) & 0xff, (v >>> 16) & 0xff, (v >>> 8) & 0xff, v & 0xff);
}

/** Adaptive cubic Bezier (p0, c1, c2, p3) -> list of quadratic (offCurve, onCurve) pairs within tolerance */
function cubicToQuadratics(
  p0: Vec2,
  c1: Vec2,
  c2: Vec2,
  p3: Vec2,
  tol = 1.2,
  depth = 0
): Array<{ ctrl: Vec2; end: Vec2 }> {
  // Exact cubic-to-quadratic midpoint error estimate
  const errX = p3.x - 3 * c2.x + 3 * c1.x - p0.x;
  const errY = p3.y - 3 * c2.y + 3 * c1.y - p0.y;
  const err = Math.hypot(errX, errY) / 18;
  if (err <= tol || depth >= 4) {
    const ctrl = {
      x: (3 * (c1.x + c2.x) - (p0.x + p3.x)) * 0.25,
      y: (3 * (c1.y + c2.y) - (p0.y + p3.y)) * 0.25
    };
    return [{ ctrl, end: p3 }];
  }
  // Subdivide at t = 0.5 via de Casteljau
  const m01 = { x: (p0.x + c1.x) * 0.5, y: (p0.y + c1.y) * 0.5 };
  const m12 = { x: (c1.x + c2.x) * 0.5, y: (c1.y + c2.y) * 0.5 };
  const m23 = { x: (c2.x + p3.x) * 0.5, y: (c2.y + p3.y) * 0.5 };
  const q0 = { x: (m01.x + m12.x) * 0.5, y: (m01.y + m12.y) * 0.5 };
  const q1 = { x: (m12.x + m23.x) * 0.5, y: (m12.y + m23.y) * 0.5 };
  const mid = { x: (q0.x + q1.x) * 0.5, y: (q0.y + q1.y) * 0.5 };
  return [
    ...cubicToQuadratics(p0, m01, q0, mid, tol, depth + 1),
    ...cubicToQuadratics(mid, q1, m23, p3, tol, depth + 1)
  ];
}

/** Convert CFF contours (CCW outer / CW hole) to TrueType contours (CW outer / CCW hole) with quadratic points */
function contoursToTrueTypeContours(contours: Contour[]): TtfPoint[][] {
  if (!contours.length) return [];
  // TrueType uses opposite winding from CFF: CW outer (-area), CCW hole (+area)
  const ttContours = normalizeContoursForCFF(contours).map(reverseContour);
  const out: TtfPoint[][] = [];

  for (const c of ttContours) {
    if (c.length < 3) continue;
    const pts: TtfPoint[] = [];
    const n = c.length;
    for (let i = 0; i < n; i++) {
      const a = c[i];
      const b = c[(i + 1) % n];
      const ax = Math.round(a.x);
      const ay = Math.round(a.y);
      if (!pts.length || !pts[pts.length - 1].onCurve || pts[pts.length - 1].x !== ax || pts[pts.length - 1].y !== ay) {
        pts.push({ x: ax, y: ay, onCurve: true });
      }
      if (a.hOut || b.hIn) {
        const c1 = a.hOut || a;
        const c2 = b.hIn || b;
        const quads = cubicToQuadratics(a, c1, c2, b, 1.2, 0);
        for (let qIdx = 0; qIdx < quads.length; qIdx++) {
          const q = quads[qIdx];
          pts.push({ x: Math.round(q.ctrl.x), y: Math.round(q.ctrl.y), onCurve: false });
          // Don't duplicate closing vertex of last segment (contour wraps back to pts[0])
          if (!(i === n - 1 && qIdx === quads.length - 1)) {
            pts.push({ x: Math.round(q.end.x), y: Math.round(q.end.y), onCurve: true });
          }
        }
      }
    }
    if (pts.length >= 3) out.push(pts);
  }

  return out;
}

function encodeSimpleGlyf(ttContours: TtfPoint[][]): { bytes: Uint8Array; pointCount: number; contourCount: number } {
  if (!ttContours.length) {
    return { bytes: new Uint8Array(0), pointCount: 0, contourCount: 0 };
  }

  let xMin = Infinity, yMin = Infinity, xMax = -Infinity, yMax = -Infinity;
  const flatPts: TtfPoint[] = [];
  const endPts: number[] = [];

  ttContours.forEach(c => {
    c.forEach(p => {
      if (p.x < xMin) xMin = p.x;
      if (p.y < yMin) yMin = p.y;
      if (p.x > xMax) xMax = p.x;
      if (p.y > yMax) yMax = p.y;
      flatPts.push(p);
    });
    endPts.push(flatPts.length - 1);
  });

  const out: number[] = [];
  writeI16(out, ttContours.length);
  writeI16(out, Math.round(xMin));
  writeI16(out, Math.round(yMin));
  writeI16(out, Math.round(xMax));
  writeI16(out, Math.round(yMax));
  endPts.forEach(ep => writeU16(out, ep));
  writeU16(out, 0); // instructionLength = 0

  // Flags (1 byte per point: bit 0 = onCurve; all deltas stored as int16)
  for (const p of flatPts) {
    out.push(p.onCurve ? 0x01 : 0x00);
  }
  // X coordinates (int16 deltas)
  let prevX = 0;
  for (const p of flatPts) {
    const dx = p.x - prevX;
    writeI16(out, dx);
    prevX = p.x;
  }
  // Y coordinates (int16 deltas)
  let prevY = 0;
  for (const p of flatPts) {
    const dy = p.y - prevY;
    writeI16(out, dy);
    prevY = p.y;
  }

  // Pad each glyph record to 4-byte boundary for clean 32-bit loca alignment
  while (out.length % 4 !== 0) out.push(0);

  return {
    bytes: Uint8Array.from(out),
    pointCount: flatPts.length,
    contourCount: ttContours.length
  };
}

function buildMaxpV1Table(numGlyphs: number, maxPoints: number, maxContours: number): Uint8Array {
  const out: number[] = [];
  writeU32(out, 0x00010000); // version 1.0 (TrueType)
  writeU16(out, numGlyphs);
  writeU16(out, maxPoints);
  writeU16(out, maxContours);
  writeU16(out, 0); // maxCompositePoints
  writeU16(out, 0); // maxCompositeContours
  writeU16(out, 2); // maxZones
  writeU16(out, 0); // maxTwilightPoints
  writeU16(out, 0); // maxStorage
  writeU16(out, 0); // maxFunctionDefs
  writeU16(out, 0); // maxInstructionDefs
  writeU16(out, 0); // maxStackElements
  writeU16(out, 0); // maxSizeOfInstructions
  writeU16(out, 0); // maxComponentElements
  writeU16(out, 0); // maxComponentDepth
  return Uint8Array.from(out);
}

function buildPostV2Table(glyphNames: string[]): Uint8Array {
  const out: number[] = [];
  writeU32(out, 0x00020000); // version 2.0
  writeU32(out, 0); // italicAngle
  writeI16(out, -100); // underlinePosition
  writeI16(out, 50); // underlineThickness
  writeU32(out, 0); // isFixedPitch
  writeU32(out, 0); // minMemType42
  writeU32(out, 0); // maxMemType42
  writeU32(out, 0); // minMemType1
  writeU32(out, 0); // maxMemType1

  writeU16(out, glyphNames.length);
  const customStrings: string[] = [];
  glyphNames.forEach(rawName => {
    if (rawName === '.notdef') {
      writeU16(out, 0);
    } else if (rawName === 'space') {
      writeU16(out, 3);
    } else {
      const safe = rawName.replace(/[^\x21-\x7e]/g, '_').slice(0, 63) || 'glyph';
      writeU16(out, 258 + customStrings.length);
      customStrings.push(safe);
    }
  });
  customStrings.forEach(str => {
    out.push(str.length & 0xff);
    for (let i = 0; i < str.length; i++) out.push(str.charCodeAt(i) & 0xff);
  });
  return Uint8Array.from(out);
}

function calcTableChecksum(bytes: Uint8Array): number {
  let sum = 0;
  const nLongs = Math.ceil(bytes.length / 4);
  for (let i = 0; i < nLongs; i++) {
    const o = i * 4;
    const b0 = bytes[o] || 0;
    const b1 = bytes[o + 1] || 0;
    const b2 = bytes[o + 2] || 0;
    const b3 = bytes[o + 3] || 0;
    sum = (sum + (((b0 << 24) | (b1 << 16) | (b2 << 8) | b3) >>> 0)) >>> 0;
  }
  return sum >>> 0;
}

/**
 * Convert an OpenType CFF SFNT ArrayBuffer (plus ordered glyph contours matching its GIDs 0..N-1)
 * into a genuine TrueType (.TTF) SFNT ArrayBuffer (`0x00010000`, `glyf`, `loca`, `maxp` v1.0, `post` v2.0).
 */
export function convertCffSfntToTrueType(
  cffSfntBuf: ArrayBuffer,
  glyphSources: TtfGlyphSource[]
): ArrayBuffer {
  const src = new Uint8Array(cffSfntBuf);
  const dv = new DataView(cffSfntBuf);
  const origNum = dv.getUint16(4, false);

  const tableMap = new Map<string, Uint8Array>();
  for (let i = 0; i < origNum; i++) {
    const rec = 12 + i * 16;
    const tag = String.fromCharCode(src[rec], src[rec + 1], src[rec + 2], src[rec + 3]);
    if (tag === 'CFF ' || tag === 'CFF2') continue; // Drop CFF outline table
    const offset = dv.getUint32(rec + 8, false);
    const length = dv.getUint32(rec + 12, false);
    tableMap.set(tag, src.slice(offset, offset + length));
  }

  // Build glyf & 32-bit loca tables for every GID 0..glyphSources.length-1
  const glyfChunks: Uint8Array[] = [];
  const locaOffsets: number[] = [];
  let curGlyfOffset = 0;
  let maxPoints = 0;
  let maxContours = 0;

  for (const gs of glyphSources) {
    locaOffsets.push(curGlyfOffset);
    const ttContours = contoursToTrueTypeContours(gs.contours);
    const enc = encodeSimpleGlyf(ttContours);
    if (enc.pointCount > maxPoints) maxPoints = enc.pointCount;
    if (enc.contourCount > maxContours) maxContours = enc.contourCount;
    if (enc.bytes.length > 0) {
      glyfChunks.push(enc.bytes);
      curGlyfOffset += enc.bytes.length;
    }
  }
  locaOffsets.push(curGlyfOffset);

  const glyfTable = new Uint8Array(Math.max(4, curGlyfOffset));
  let pos = 0;
  glyfChunks.forEach(ch => {
    glyfTable.set(ch, pos);
    pos += ch.length;
  });

  const locaTable = new Uint8Array(locaOffsets.length * 4);
  const ldv = new DataView(locaTable.buffer);
  locaOffsets.forEach((off, idx) => ldv.setUint32(idx * 4, off, false));

  // Patch head: indexToLocFormat = 1 (long 32-bit loca), zero checkSumAdjustment
  const headBytes = tableMap.get('head');
  if (headBytes && headBytes.length >= 52) {
    const hdv = new DataView(headBytes.buffer, headBytes.byteOffset, headBytes.byteLength);
    hdv.setUint32(8, 0, false);
    hdv.setInt16(50, 1, false); // indexToLocFormat = 1 (32-bit)
  }

  tableMap.set('glyf', glyfTable);
  tableMap.set('loca', locaTable);
  tableMap.set('maxp', buildMaxpV1Table(glyphSources.length, maxPoints, maxContours));
  tableMap.set('post', buildPostV2Table(glyphSources.map(g => g.name)));

  const sortedTags = Array.from(tableMap.keys()).sort();
  const numTables = sortedTags.length;
  const maxPow2 = 1 << Math.floor(Math.log2(numTables));
  const searchRange = maxPow2 * 16;
  const entrySelector = Math.floor(Math.log2(numTables));
  const rangeShift = numTables * 16 - searchRange;

  let curOffset = 12 + numTables * 16;
  const records: Array<{ tag: string; data: Uint8Array; checksum: number; offset: number; length: number }> = [];
  sortedTags.forEach(tag => {
    const data = tableMap.get(tag)!;
    const length = data.length;
    const checksum = calcTableChecksum(data);
    records.push({ tag, data, checksum, offset: curOffset, length });
    curOffset += (length + 3) & ~3;
  });

  const outBuf = new ArrayBuffer(curOffset);
  const outBytes = new Uint8Array(outBuf);
  const odv = new DataView(outBuf);

  // TrueType sfntVersion = 0x00010000
  odv.setUint32(0, 0x00010000, false);
  odv.setUint16(4, numTables, false);
  odv.setUint16(6, searchRange, false);
  odv.setUint16(8, entrySelector, false);
  odv.setUint16(10, rangeShift, false);

  let headOffset = -1;
  records.forEach((rec, i) => {
    const rOff = 12 + i * 16;
    for (let c = 0; c < 4; c++) outBytes[rOff + c] = rec.tag.charCodeAt(c);
    odv.setUint32(rOff + 4, rec.checksum, false);
    odv.setUint32(rOff + 8, rec.offset, false);
    odv.setUint32(rOff + 12, rec.length, false);
    outBytes.set(rec.data, rec.offset);
    if (rec.tag === 'head') headOffset = rec.offset;
  });

  if (headOffset >= 0) {
    const wholeChecksum = calcTableChecksum(outBytes);
    const adj = (0xb1b0afba - wholeChecksum) >>> 0;
    odv.setUint32(headOffset + 8, adj, false);
  }

  return outBuf;
}
