import type { FontMeta, RowMeta, ScaleMode, SlicerBox } from '../types/studio';
import { median } from './geometry';

const DESCENDER_SET = new Set(['g', 'j', 'p', 'q', 'y', 'Q', ',', ';', '$', '(', ')', '[', ']', '{', '}', '_']);
const FLOAT_SET = new Set(['^', '*', '+', '-', '=', '"', "'", '—', '–', '<', '>', '~', '`']);
const XHEIGHT_SET = new Set(['a', 'c', 'e', 'm', 'n', 'o', 'r', 's', 'u', 'v', 'w', 'x', 'z']);
const ASCENDER_SET = new Set(['b', 'd', 'f', 'h', 'k', 'l', 't']);

function hasDescenderChar(s: string): boolean {
  if (!s) return false;
  const seq = s.startsWith('lig_') ? s.slice(4) : s;
  return seq.length === 1 ? DESCENDER_SET.has(seq) : /[gjpqyQ]/.test(seq);
}

export interface SheetMetricsResult {
  rowMeta: RowMeta[];
  unifiedScale: number | null;
}

/**
 * Computes per-row baselines, row heights, global unified scale, AND smart per-group scale overrides
 * (so a physically smaller punctuation row in a Full Specimen like GRANITE RIOT scales cleanly to CapHeight).
 */
export function computeSheetMetrics(
  boxes: SlicerBox[],
  prevRowMeta: RowMeta[],
  meta: FontMeta,
  scaleMode: ScaleMode,
  preserveManual = true
): SheetMetricsResult {
  if (!boxes.length) {
    return { rowMeta: [], unifiedScale: null };
  }

  const prevByRow: Record<number, RowMeta> = {};
  prevRowMeta.forEach(rm => { prevByRow[rm.rowIndex] = rm; });

  const rowMap = new Map<number, SlicerBox[]>();
  boxes.forEach(b => {
    const r = b.rowIndex ?? 0;
    if (!rowMap.has(r)) rowMap.set(r, []);
    rowMap.get(r)!.push(b);
  });

  const rowMeta: RowMeta[] = [];
  const rowIndices = Array.from(rowMap.keys()).sort((a, b) => a - b);

  rowIndices.forEach(rIdx => {
    const rBoxes = rowMap.get(rIdx)!;
    const prev = prevByRow[rIdx];
    let baselineY: number;
    if (preserveManual && prev && prev.manualBaseline) {
      baselineY = prev.baselineY;
    } else {
      const baseAnchors = rBoxes.filter(b => !hasDescenderChar(b.char) && !FLOAT_SET.has(b.char));
      const nonDesc = rBoxes.filter(b => !hasDescenderChar(b.char));
      const pool = baseAnchors.length >= 2 ? baseAnchors : nonDesc.length >= 2 ? nonDesc : rBoxes;
      baselineY = median(pool.map(b => b.rawBottom ?? b.y + b.h));
    }

    const tallHeights = rBoxes.map(b => (b.rawBottom ?? b.y + b.h) - (b.rawTop ?? b.y)).sort((a, b) => a - b);
    const rowHeightPx = tallHeights[Math.min(tallHeights.length - 1, Math.floor(tallHeights.length * 0.75))] || 10;

    rowMeta.push({
      rowIndex: rIdx,
      baselineY,
      manualBaseline: !!(preserveManual && prev && prev.manualBaseline),
      role: prev ? prev.role : 'mixed',
      manualRole: !!(prev && prev.manualRole),
      autoReason: prev?.autoReason,
      rowHeightPx,
      scaleOverride: null
    });
  });

  const metaByRow: Record<number, RowMeta> = {};
  rowMeta.forEach(rm => { metaByRow[rm.rowIndex] = rm; });

  const capH = meta.capHeight || 720;
  const xH = meta.xHeight || 520;
  const scaleCandidates: number[] = [];

  boxes.forEach(b => {
    const rm = metaByRow[b.rowIndex ?? 0];
    if (rm && rm.role === 'ignore') return;
    const topY = b.rawTop ?? b.y;
    const hPx = (rm ? rm.baselineY : b.y + b.h) - topY;
    if (hPx < 8) return;

    const ch = (b.char || '').trim();
    if (!ch) return;
    if (ch.length === 1) {
      if (XHEIGHT_SET.has(ch)) scaleCandidates.push(xH / hPx);
      else if ((ch >= 'A' && ch <= 'Z') || (ch >= '0' && ch <= '9') || ASCENDER_SET.has(ch)) {
        scaleCandidates.push(capH / hPx);
      }
    } else {
      const seq = ch.startsWith('lig_') ? ch.slice(4) : ch;
      const hasTall = seq.split('').some(c => (c >= 'A' && c <= 'Z') || ASCENDER_SET.has(c));
      const allX = seq.split('').every(c => XHEIGHT_SET.has(c));
      if (hasTall) scaleCandidates.push(capH / hPx);
      else if (allX) scaleCandidates.push(xH / hPx);
    }
  });

  if (!scaleCandidates.length) {
    boxes.forEach(b => {
      const rm = metaByRow[b.rowIndex ?? 0];
      if (rm && rm.role === 'ignore') return;
      const hPx = (b.rawBottom ?? b.y + b.h) - (b.rawTop ?? b.y);
      if (hPx > 10) scaleCandidates.push(capH / hPx);
    });
  }

  const unifiedScale = scaleCandidates.length ? median(scaleCandidates) : null;

  // Smart Per-Group Scale: if a symbol/punctuation row is physically much smaller than letter/number rows
  // (like R7 in GRANITE RIOT), compute a dedicated scaleOverride for that row so traced punctuation isn't tiny!
  if (scaleMode === 'perGroup' && unifiedScale) {
    const mainRows = rowMeta.filter(rm => rm.role === 'upper' || rm.role === 'numbers' || rm.role === 'mixed');
    const refCapPx = mainRows.length ? median(mainRows.map(rm => rm.rowHeightPx)) : capH / unifiedScale;

    rowMeta.forEach(rm => {
      if (rm.role === 'punct' && rm.rowHeightPx < refCapPx * 0.72 && rm.rowHeightPx > 8) {
        const rBoxes = rowMap.get(rm.rowIndex) || [];
        const tallPunct = rBoxes
          .map(b => (b.rawBottom ?? b.y + b.h) - (b.rawTop ?? b.y))
          .sort((a, b) => b - a);
        const punctCapPx = tallPunct[Math.min(tallPunct.length - 1, Math.floor(tallPunct.length * 0.2))] || rm.rowHeightPx;
        if (punctCapPx > 8) {
          rm.scaleOverride = capH / punctCapPx;
        }
      }
    });
  }

  return { rowMeta, unifiedScale };
}
