/**
 * Spec-compliant OpenType GPOS (LookupType 2 PairPos Format 1, 'kern' feature under DFLT & latn)
 * + legacy Windows 'kern' (Format 0) binary builders and SFNT table injector.
 *
 * Ensures kerning works universally across Chrome/Edge/Firefox (HarfBuzz), Windows DirectWrite,
 * macOS CoreText, Adobe Illustrator/Photoshop, Figma, and CorelDraw — in OTF, TTF, WOFF, & Live Preview!
 */

export interface GidKernPair {
  left: number;
  right: number;
  value: number;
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
function writeTag(arr: number[], tag: string): void {
  for (let i = 0; i < 4; i++) arr.push(tag.charCodeAt(i) & 0xff);
}

/** Build legacy Windows `kern` table (Version 0, Format 0 subtable) */
export function buildKernTableBinary(pairs: GidKernPair[]): Uint8Array | null {
  const dedup = new Map<string, GidKernPair>();
  pairs.forEach(p => {
    const val = Math.max(-32768, Math.min(32767, Math.round(p.value)));
    if (p.left < 0 || p.right < 0 || val === 0) return;
    dedup.set(`${p.left}|${p.right}`, { left: p.left, right: p.right, value: val });
  });
  const valid = Array.from(dedup.values()).sort((a, b) => (a.left - b.left) || (a.right - b.right));

  if (!valid.length) return null;
  // Format 0 length is uint16 (max 65535 bytes -> max 10920 pairs)
  const capped = valid.slice(0, 10900);
  const nPairs = capped.length;
  const maxPow2 = 1 << Math.floor(Math.log2(nPairs));
  const searchRange = 6 * maxPow2;
  const entrySelector = Math.floor(Math.log2(nPairs));
  const rangeShift = 6 * nPairs - searchRange;
  const subtableLength = 14 + nPairs * 6;

  const out: number[] = [];
  // kern header
  writeU16(out, 0); // version
  writeU16(out, 1); // nTables
  // subtable header (14 bytes)
  writeU16(out, 0); // subtable version
  writeU16(out, subtableLength);
  writeU16(out, 0x0001); // coverage: horizontal + format 0
  writeU16(out, nPairs);
  writeU16(out, searchRange);
  writeU16(out, entrySelector);
  writeU16(out, rangeShift);

  for (const p of capped) {
    writeU16(out, p.left);
    writeU16(out, p.right);
    writeI16(out, p.value);
  }
  return Uint8Array.from(out);
}

/** Build a single PairPosFormat1 subtable for a chunk of left-glyph buckets (guaranteed < 65KB) */
function buildPairPosFormat1Subtable(
  buckets: Array<{ left: number; pairs: Array<{ right: number; value: number }> }>
): Uint8Array {
  const pairSetCount = buckets.length;
  const headerSize = 10 + pairSetCount * 2;
  const coverageSize = 4 + pairSetCount * 2;
  const coverageOffset = headerSize;

  let curOffset = headerSize + coverageSize;
  const pairSetOffsets: number[] = [];
  buckets.forEach(b => {
    pairSetOffsets.push(curOffset);
    curOffset += 2 + b.pairs.length * 4;
  });

  const out: number[] = [];
  writeU16(out, 1); // posFormat = 1
  writeU16(out, coverageOffset);
  writeU16(out, 0x0004); // valueFormat1 = XAdvance (int16)
  writeU16(out, 0x0000); // valueFormat2 = none
  writeU16(out, pairSetCount);
  pairSetOffsets.forEach(off => writeU16(out, off));

  // CoverageFormat1 (sorted left glyph IDs)
  writeU16(out, 1);
  writeU16(out, pairSetCount);
  buckets.forEach(b => writeU16(out, b.left));

  // PairSet tables (each sorted by secondGlyph)
  buckets.forEach(b => {
    writeU16(out, b.pairs.length);
    b.pairs.forEach(p => {
      writeU16(out, p.right);
      writeI16(out, p.value);
    });
  });

  return Uint8Array.from(out);
}

/** Build OpenType `GPOS` table (v1.0) with `kern` feature under `DFLT` & `latn` scripts */
export function buildGposKernTableBinary(pairs: GidKernPair[]): Uint8Array | null {
  const byLeft = new Map<number, Map<number, number>>();
  pairs.forEach(p => {
    const val = Math.max(-32768, Math.min(32767, Math.round(p.value)));
    if (p.left < 0 || p.right < 0 || val === 0) return;
    let m = byLeft.get(p.left);
    if (!m) { m = new Map(); byLeft.set(p.left, m); }
    m.set(p.right, val);
  });

  if (!byLeft.size) return null;

  const allBuckets = Array.from(byLeft.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([left, rm]) => ({
      left,
      pairs: Array.from(rm.entries())
        .sort((a, b) => a[0] - b[0])
        .map(([right, value]) => ({ right, value }))
    }));

  // Chunk into subtables so each PairPosFormat1 stays well below 64KB uint16 offset limit
  const subtables: Uint8Array[] = [];
  let curChunk: typeof allBuckets = [];
  let estBytes = 14;
  for (const b of allBuckets) {
    const addBytes = 6 + b.pairs.length * 4;
    if (curChunk.length && estBytes + addBytes > 56000) {
      subtables.push(buildPairPosFormat1Subtable(curChunk));
      curChunk = [];
      estBytes = 14;
    }
    curChunk.push(b);
    estBytes += addBytes;
  }
  if (curChunk.length) subtables.push(buildPairPosFormat1Subtable(curChunk));

  // ScriptList: DFLT + latn, both pointing to a single shared ScriptTable (with DefaultLangSys -> Feature 0)
  // Layout of ScriptList:
  //   0..2: scriptCount = 2
  //   2..8: 'DFLT', offset = 14
  //   8..14: 'latn', offset = 14
  //   14..18: ScriptTable (defaultLangSysOffset = 4, langSysCount = 0)
  //   18..26: LangSysTable (lookupOrder=0, reqFeatureIndex=0xFFFF, featureIndexCount=1, featureIndices=[0])
  const scriptList: number[] = [];
  writeU16(scriptList, 2);
  writeTag(scriptList, 'DFLT'); writeU16(scriptList, 14);
  writeTag(scriptList, 'latn'); writeU16(scriptList, 14);
  writeU16(scriptList, 4); // defaultLangSysOffset relative to ScriptTable (14) -> 18
  writeU16(scriptList, 0); // langSysCount
  writeU16(scriptList, 0); // lookupOrder
  writeU16(scriptList, 0xffff); // requiredFeatureIndex (none)
  writeU16(scriptList, 1); // featureIndexCount
  writeU16(scriptList, 0); // featureIndices[0] = 0 ('kern')

  // FeatureList: 1 feature ('kern') -> FeatureTable -> lookupListIndices = [0]
  //   0..2: featureCount = 1
  //   2..8: 'kern', offset = 8
  //   8..14: FeatureTable (featureParams=0, lookupIndexCount=1, lookupListIndices=[0])
  const featureList: number[] = [];
  writeU16(featureList, 1);
  writeTag(featureList, 'kern'); writeU16(featureList, 8);
  writeU16(featureList, 0);
  writeU16(featureList, 1);
  writeU16(featureList, 0);

  // LookupList: 1 lookup (LookupType = 2 PairPos)
  //   0..2: lookupCount = 1
  //   2..4: lookupOffset[0] = 4
  //   4.. : LookupTable (type=2, flag=0, subTableCount=k, subtableOffsets[k], subtable bytes...)
  const lookupHeaderLen = 6 + subtables.length * 2;
  const subtableOffsets: number[] = [];
  let sOff = lookupHeaderLen;
  subtables.forEach(st => {
    subtableOffsets.push(sOff);
    sOff += st.length;
  });

  const lookupList: number[] = [];
  writeU16(lookupList, 1);
  writeU16(lookupList, 4);
  writeU16(lookupList, 2); // LookupType 2: Pair Adjustment
  writeU16(lookupList, 0); // LookupFlag = 0
  writeU16(lookupList, subtables.length);
  subtableOffsets.forEach(o => writeU16(lookupList, o));

  const gposHeaderLen = 10;
  const scriptListOff = gposHeaderLen;
  const featureListOff = scriptListOff + scriptList.length;
  const lookupListOff = featureListOff + featureList.length;
  const totalSubBytes = subtables.reduce((s, st) => s + st.length, 0);
  const totalLen = lookupListOff + lookupList.length + totalSubBytes;

  const out = new Uint8Array(totalLen);
  const dv = new DataView(out.buffer);
  dv.setUint16(0, 1, false); // majorVersion
  dv.setUint16(2, 0, false); // minorVersion
  dv.setUint16(4, scriptListOff, false);
  dv.setUint16(6, featureListOff, false);
  dv.setUint16(8, lookupListOff, false);
  out.set(scriptList, scriptListOff);
  out.set(featureList, featureListOff);
  out.set(lookupList, lookupListOff);
  let pos = lookupListOff + lookupList.length;
  subtables.forEach(st => {
    out.set(st, pos);
    pos += st.length;
  });

  return out;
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
 * Extract the existing 'hhea' table from an SFNT buffer and set its int16 lineGap field (byte offset 8).
 * Pass the returned bytes into injectSfntTables(sfntBuf, { hhea }) so checksums & head.checkSumAdjustment stay valid.
 */
export function patchHheaLineGap(sfntBuf: ArrayBuffer, lineGap: number): Uint8Array | null {
  const src = new Uint8Array(sfntBuf);
  const dv = new DataView(sfntBuf);
  const numTables = dv.getUint16(4, false);
  for (let i = 0; i < numTables; i++) {
    const rec = 12 + i * 16;
    const tag = String.fromCharCode(src[rec], src[rec + 1], src[rec + 2], src[rec + 3]);
    if (tag === 'hhea') {
      const offset = dv.getUint32(rec + 8, false);
      const length = dv.getUint32(rec + 12, false);
      if (length < 10) return null;
      const copy = src.slice(offset, offset + length);
      const hdv = new DataView(copy.buffer, copy.byteOffset, copy.byteLength);
      const clamped = Math.max(-32768, Math.min(32767, Math.round(lineGap)));
      hdv.setInt16(8, clamped, false);
      return copy;
    }
  }
  return null;
}

/**
 * Inject or replace OpenType tables (such as 'GPOS' and 'kern') into an SFNT ArrayBuffer,
 * re-sorting table records alphabetically and recalculating every checksum + head.checkSumAdjustment!
 */
export function injectSfntTables(sfntBuf: ArrayBuffer, extraTables: Record<string, Uint8Array>): ArrayBuffer {
  const tagsToAdd = Object.keys(extraTables).filter(k => k.length === 4 && extraTables[k]?.length > 0);
  if (!tagsToAdd.length) return sfntBuf;

  const src = new Uint8Array(sfntBuf);
  const dv = new DataView(sfntBuf);
  const flavor = dv.getUint32(0, false);
  const origNum = dv.getUint16(4, false);

  const tableMap = new Map<string, Uint8Array>();
  for (let i = 0; i < origNum; i++) {
    const rec = 12 + i * 16;
    const tag = String.fromCharCode(src[rec], src[rec + 1], src[rec + 2], src[rec + 3]);
    const offset = dv.getUint32(rec + 8, false);
    const length = dv.getUint32(rec + 12, false);
    tableMap.set(tag, src.slice(offset, offset + length));
  }

  tagsToAdd.forEach(tag => tableMap.set(tag, extraTables[tag]));

  // Zero out head.checkSumAdjustment before computing checksums
  const headBytes = tableMap.get('head');
  if (headBytes && headBytes.length >= 12) {
    headBytes[8] = 0; headBytes[9] = 0; headBytes[10] = 0; headBytes[11] = 0;
  }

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

  odv.setUint32(0, flavor, false);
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
