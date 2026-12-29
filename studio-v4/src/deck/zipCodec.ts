import pako from 'pako';

export interface ZipEntry {
  name: string;
  data: Uint8Array;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function isAlreadyCompressedName(name: string): boolean {
  return /\.(jpe?g|png|webp|woff2?|zip)$/i.test(name);
}

/**
 * Creates a standard PKZIP v2.0 archive Uint8Array.
 * Uses STORE (method 0) for already-compressed images/fonts (instant 0ms CPU)
 * and DEFLATE (method 8 via pako.deflateRaw) for JSON/SVG/text files.
 */
export function createZipArchive(entries: ZipEntry[]): Uint8Array {
  const encoder = new TextEncoder();
  const prepared = entries.map(entry => {
    const cleanName = entry.name.replace(/^\/+/, '').replace(/\\/g, '/');
    const nameBytes = encoder.encode(cleanName);
    const raw = entry.data;
    const crc = crc32(raw);

    let method = 0;
    let payload = raw;
    if (!isAlreadyCompressedName(cleanName) && raw.length > 64) {
      const deflated = pako.deflateRaw(raw);
      if (deflated.length < raw.length) {
        method = 8;
        payload = deflated;
      }
    }

    return {
      nameBytes,
      method,
      crc,
      compSize: payload.length,
      uncompSize: raw.length,
      payload,
      localOffset: 0
    };
  });

  let localTotal = 0;
  let centralTotal = 0;
  for (const item of prepared) {
    item.localOffset = localTotal;
    localTotal += 30 + item.nameBytes.length + item.compSize;
    centralTotal += 46 + item.nameBytes.length;
  }

  const totalSize = localTotal + centralTotal + 22;
  const out = new Uint8Array(totalSize);
  const dv = new DataView(out.buffer);
  let pos = 0;

  // 1. Local file headers + payloads
  for (const item of prepared) {
    dv.setUint32(pos, 0x04034b50, true); // Local file header signature
    dv.setUint16(pos + 4, 20, true);     // Version needed (2.0)
    dv.setUint16(pos + 6, 0x0800, true); // UTF-8 filename flag
    dv.setUint16(pos + 8, item.method, true);
    dv.setUint16(pos + 10, 0, true);     // Mod time
    dv.setUint16(pos + 12, 0x21, true);  // Mod date
    dv.setUint32(pos + 14, item.crc, true);
    dv.setUint32(pos + 18, item.compSize, true);
    dv.setUint32(pos + 22, item.uncompSize, true);
    dv.setUint16(pos + 26, item.nameBytes.length, true);
    dv.setUint16(pos + 28, 0, true);     // Extra len
    out.set(item.nameBytes, pos + 30);
    out.set(item.payload, pos + 30 + item.nameBytes.length);
    pos += 30 + item.nameBytes.length + item.compSize;
  }

  const centralStart = pos;

  // 2. Central directory headers
  for (const item of prepared) {
    dv.setUint32(pos, 0x02014b50, true); // Central file header signature
    dv.setUint16(pos + 4, 20, true);     // Version made by
    dv.setUint16(pos + 6, 20, true);     // Version needed
    dv.setUint16(pos + 8, 0x0800, true); // UTF-8 flag
    dv.setUint16(pos + 10, item.method, true);
    dv.setUint16(pos + 12, 0, true);
    dv.setUint16(pos + 14, 0x21, true);
    dv.setUint32(pos + 16, item.crc, true);
    dv.setUint32(pos + 20, item.compSize, true);
    dv.setUint32(pos + 24, item.uncompSize, true);
    dv.setUint16(pos + 28, item.nameBytes.length, true);
    dv.setUint16(pos + 30, 0, true);     // Extra len
    dv.setUint16(pos + 32, 0, true);     // Comment len
    dv.setUint16(pos + 34, 0, true);     // Disk number
    dv.setUint16(pos + 36, 0, true);     // Internal attrs
    dv.setUint32(pos + 38, 0, true);     // External attrs
    dv.setUint32(pos + 42, item.localOffset, true);
    out.set(item.nameBytes, pos + 46);
    pos += 46 + item.nameBytes.length;
  }

  // 3. End of central directory record
  dv.setUint32(pos, 0x06054b50, true);
  dv.setUint16(pos + 4, 0, true);
  dv.setUint16(pos + 6, 0, true);
  dv.setUint16(pos + 8, prepared.length, true);
  dv.setUint16(pos + 10, prepared.length, true);
  dv.setUint32(pos + 12, centralTotal, true);
  dv.setUint32(pos + 16, centralStart, true);
  dv.setUint16(pos + 20, 0, true);

  return out;
}

/**
 * Extracts files from a standard PKZIP buffer (supports STORE method 0 & DEFLATE method 8).
 */
export function extractZipArchive(zipBytes: Uint8Array): ZipEntry[] {
  const dv = new DataView(zipBytes.buffer, zipBytes.byteOffset, zipBytes.byteLength);
  const decoder = new TextDecoder('utf-8');
  // Find End of Central Directory (scan backwards from end)
  let eocdPos = -1;
  const minPos = Math.max(0, zipBytes.length - 65557);
  for (let i = zipBytes.length - 22; i >= minPos; i--) {
    if (dv.getUint32(i, true) === 0x06054b50) {
      eocdPos = i;
      break;
    }
  }
  if (eocdPos < 0) {
    throw new Error('File ZIP tidak valid (EOCD tidak ditemukan).');
  }

  const entryCount = dv.getUint16(eocdPos + 10, true);
  let cdPos = dv.getUint32(eocdPos + 16, true);
  const results: ZipEntry[] = [];

  for (let idx = 0; idx < entryCount && cdPos + 46 <= zipBytes.length; idx++) {
    if (dv.getUint32(cdPos, true) !== 0x02014b50) break;
    const method = dv.getUint16(cdPos + 10, true);
    const compSize = dv.getUint32(cdPos + 20, true);
    const nameLen = dv.getUint16(cdPos + 28, true);
    const extraLen = dv.getUint16(cdPos + 30, true);
    const commentLen = dv.getUint16(cdPos + 32, true);
    const localOff = dv.getUint32(cdPos + 42, true);
    const name = decoder.decode(zipBytes.subarray(cdPos + 46, cdPos + 46 + nameLen));
    cdPos += 46 + nameLen + extraLen + commentLen;

    if (name.endsWith('/') || name.includes('__MACOSX')) continue;
    if (localOff + 30 > zipBytes.length) continue;
    if (dv.getUint32(localOff, true) !== 0x04034b50) continue;

    const lNameLen = dv.getUint16(localOff + 26, true);
    const lExtraLen = dv.getUint16(localOff + 28, true);
    const dataStart = localOff + 30 + lNameLen + lExtraLen;
    const compSlice = zipBytes.subarray(dataStart, dataStart + compSize);

    if (method === 0) {
      results.push({ name, data: new Uint8Array(compSlice) });
    } else if (method === 8) {
      results.push({ name, data: pako.inflateRaw(compSlice) });
    }
  }

  return results;
}
