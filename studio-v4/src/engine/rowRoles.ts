import type { PresetGroupId, RowMeta, RowRole, SlicerBox, SlicerSettings } from '../types/studio';
import { median } from './geometry';
import {
  recComputeBoxFeatures,
  scoreFeatureMeanCostAgainstGroup,
  type ShapeFeature,
  type TemplateContext
} from './recognizer';

export const ROW_ROLE_LABELS: Record<RowRole, { short: string; label: string; color: string; bg: string }> = {
  ignore: { short: 'SKIP', label: 'Abaikan (Judul/Noise)', color: '#fb7185', bg: '#881337' },
  upper: { short: 'A-Z', label: 'Huruf Besar (A-Z)', color: '#38bdf8', bg: '#0c4a6e' },
  lower: { short: 'a-z', label: 'Huruf Kecil (a-z)', color: '#34d399', bg: '#064e3b' },
  numbers: { short: '0-9', label: 'Angka (0-9)', color: '#fbbf24', bg: '#78350f' },
  punct: { short: 'SYM', label: 'Simbol Dasar (32)', color: '#c084fc', bg: '#4c1d95' },
  punctPro: { short: 'PRO', label: 'Simbol Pro & Mata Uang', color: '#f472b6', bg: '#831843' },
  ligatures: { short: 'LIG', label: 'Ligatures', color: '#818cf8', bg: '#312e81' },
  mixed: { short: 'MIX', label: 'Campuran / Bebas', color: '#22d3ee', bg: '#164e63' }
};

export interface RowRoleAutoResult {
  rowMeta: RowMeta[];
  detectedFullSpecimen: boolean;
  recommendedGroups: PresetGroupId[] | null;
}

/**
 * Automatically classifies each row's role (Title/Ignore, A-Z, a-z, 0-9, Simbol, Ligatures, Mixed):
 * - On Full Specimen sheets (like GRANITE RIOT: title + A-M + N-Z + a-m + n-z + 0-9 + symbols),
 *   auto-ignores the oversized top banner row and assigns A-Z / a-z / 0-9 / Simbol roles so
 *   visually identical pairs (O/o/0, C/c, I/l/1/|) never clash across groups!
 * - On smaller / 1-group or 0-9+Simbol sheets, keeps rows as 'mixed' so arbitrary cross-row shuffling
 *   still works with maximum flexibility!
 */
export function autoAssignRowRoles(
  offCanvas: HTMLCanvasElement,
  boxes: SlicerBox[],
  rowMeta: RowMeta[],
  settings: SlicerSettings,
  templateCtx: TemplateContext,
  activeGroups: PresetGroupId[],
  options: { filename?: string; forceLigature?: boolean } = {}
): RowRoleAutoResult {
  const nextMeta = rowMeta.map(rm => ({ ...rm }));
  if (!nextMeta.length || !boxes.length) {
    return { rowMeta: nextMeta, detectedFullSpecimen: false, recommendedGroups: null };
  }

  const boxesByRow = new Map<number, SlicerBox[]>();
  boxes.forEach(b => {
    const r = b.rowIndex ?? 0;
    if (!boxesByRow.has(r)) boxesByRow.set(r, []);
    boxesByRow.get(r)!.push(b);
  });

  const rowCounts = nextMeta.map(rm => (boxesByRow.get(rm.rowIndex) || []).length);
  const rowHeights = nextMeta.map(rm => rm.rowHeightPx);
  const totalBoxes = boxes.length;

  // 1) Detect oversized top specimen title banner (e.g. "GRANITE RIOT" at R1!)
  if (nextMeta.length >= 4 && !nextMeta[0].manualRole) {
    const otherHeights = rowHeights.slice(1).filter(h => h > 8);
    const medOtherH = median(otherHeights);
    const r0Boxes = boxesByRow.get(nextMeta[0].rowIndex) || [];
    const r0Gaps = r0Boxes.length >= 3
      ? r0Boxes.slice(0, -1).map((b, i) => Math.max(0, r0Boxes[i + 1].x - (b.x + b.w)))
      : [];
    const medGap = r0Gaps.length ? median(r0Gaps) : 0;
    const maxGap = r0Gaps.length ? Math.max(...r0Gaps) : 0;
    const hasWordSpace = medGap > 0 && maxGap > medGap * 2.3;

    const isHugeTitle = medOtherH > 0 && rowHeights[0] > medOtherH * 1.32;
    const isSpacedTitle = medOtherH > 0 && rowHeights[0] > medOtherH * 1.15 && hasWordSpace && r0Boxes.length <= 16;
    if (isHugeTitle || isSpacedTitle) {
      nextMeta[0].role = 'ignore';
      nextMeta[0].autoReason = isHugeTitle ? 'Judul specimen (tinggi >1.32×)' : 'Judul specimen (spasi kata + tinggi)';
    }
  }

  const activeRows = nextMeta.filter(rm => rm.role !== 'ignore');
  const activeBoxCount = activeRows.reduce((s, rm) => s + (boxesByRow.get(rm.rowIndex)?.length || 0), 0);

  // 2) Detect Ligatures sheet (2x4 wide fused glyphs or explicit filename/button)
  if (
    options.forceLigature ||
    /lig|liga/i.test(options.filename || '') ||
    (nextMeta.length === 2 && totalBoxes === 8 && rowCounts[0] === 4 && rowCounts[1] === 4 &&
      median(boxes.map(b => b.w / Math.max(1, b.h))) >= 0.48)
  ) {
    nextMeta.forEach(rm => {
      if (!rm.manualRole) {
        rm.role = 'ligatures';
        rm.autoReason = 'Sheet Ligatures';
      }
    });
    return { rowMeta: nextMeta, detectedFullSpecimen: false, recommendedGroups: ['ligatures'] };
  }

  // 3) Full Specimen detection: >= 5 active rows OR >= 55 active boxes OR user explicitly selected both upper+lower
  const isFullSpecimen =
    activeRows.length >= 5 ||
    activeBoxCount >= 55 ||
    (activeGroups.includes('upper') && activeGroups.includes('lower') && activeRows.length >= 3);

  if (!isFullSpecimen) {
    const fname = options.filename || '';
    let recGroups: PresetGroupId[] | null = null;
    let uniformRole: RowRole = 'mixed';

    if (activeRows.length === 4 && activeBoxCount >= 34 && activeBoxCount <= 46) {
      recGroups = ['numbers', 'punct'];
    } else if (activeBoxCount >= 24 && activeBoxCount <= 28) {
      // Single-alphabet sheet (e.g. 26 letters arranged in 2-4 rows like A-I / J-R / S-Z!)
      if (/lower|kecil|small/i.test(fname)) {
        recGroups = ['lower'];
        uniformRole = 'lower';
      } else if (/upper|besar|caps/i.test(fname)) {
        recGroups = ['upper'];
        uniformRole = 'upper';
      } else {
        const roleMapTemp = new Map<number, RowRole>();
        nextMeta.forEach(rm => roleMapTemp.set(rm.rowIndex, rm.role));
        const allFeats = recComputeBoxFeatures(offCanvas, boxes, settings, roleMapTemp);
        const cUp = scoreFeatureMeanCostAgainstGroup(allFeats, 'upper', templateCtx);
        const cLo = scoreFeatureMeanCostAgainstGroup(allFeats, 'lower', templateCtx);
        const best: 'upper' | 'lower' = cUp <= cLo ? 'upper' : 'lower';
        recGroups = [best];
        uniformRole = best;
      }
    } else if (activeBoxCount === 10 && /num|angka|digit/i.test(fname)) {
      recGroups = ['numbers'];
      uniformRole = 'numbers';
    } else if (activeBoxCount >= 17 && activeBoxCount <= 21 && /pro|currency|mata/i.test(fname)) {
      recGroups = ['punctPro'];
      uniformRole = 'punctPro';
    }

    nextMeta.forEach(rm => {
      if (!rm.manualRole && rm.role !== 'ignore') {
        rm.role = uniformRole;
        rm.autoReason = uniformRole !== 'mixed' ? `Auto (${activeBoxCount} kotak)` : undefined;
      }
    });
    return { rowMeta: nextMeta, detectedFullSpecimen: false, recommendedGroups: recGroups };
  }

  // 4) Full Specimen Row-Role Classification using shape costs + physical height/count cues!
  const roleMapTemp = new Map<number, RowRole>();
  nextMeta.forEach(rm => roleMapTemp.set(rm.rowIndex, rm.role));
  const allFeats = recComputeBoxFeatures(offCanvas, boxes, settings, roleMapTemp);
  const featByBoxId = new Map<number, ShapeFeature | null>();
  boxes.forEach((b, i) => featByBoxId.set(b.id, allFeats[i]));

  const maxActiveH = Math.max(...activeRows.map(rm => rm.rowHeightPx));

  const rowScores = activeRows.map(rm => {
    const rBoxes = boxesByRow.get(rm.rowIndex) || [];
    const rFeats = rBoxes.map(b => featByBoxId.get(b.id) ?? null);
    const validFeats = rFeats.filter((f): f is ShapeFeature => f !== null);

    let cUpper = scoreFeatureMeanCostAgainstGroup(rFeats, 'upper', templateCtx);
    let cLower = scoreFeatureMeanCostAgainstGroup(rFeats, 'lower', templateCtx);
    let cNum = scoreFeatureMeanCostAgainstGroup(rFeats, 'numbers', templateCtx);
    let cPunct = scoreFeatureMeanCostAgainstGroup(rFeats, 'punct', templateCtx);

    // Physical & structural priors:
    const shortRatio = validFeats.length
      ? validFeats.filter(f => f.hRel < 0.52).length / validFeats.length
      : 0;
    const multiPartRatio = validFeats.length
      ? validFeats.filter(f => f.comps >= 2).length / validFeats.length
      : 0;

    // Punctuation row cues: many symbols packed on 1 row, or many short/multi-part marks
    if (rBoxes.length >= 16) cPunct -= 0.25;
    if (shortRatio >= 0.22) cPunct -= 0.18;
    if (multiPartRatio >= 0.18) cPunct -= 0.12;
    if (rm.rowHeightPx < maxActiveH * 0.72) cPunct -= 0.16;

    // Numbers row cues: exactly 10 glyphs (0-9)
    if (rBoxes.length === 10) cNum -= 0.14;
    if (rBoxes.length > 12) cNum += 0.22;

    // Uppercase vs Lowercase height cue (in specimens like GRANITE RIOT, lowercase is ~72-92% of uppercase height)
    if (rm.rowHeightPx >= maxActiveH * 0.92 && rBoxes.length >= 10 && rBoxes.length <= 15) {
      cUpper -= 0.06;
    } else if (rm.rowHeightPx >= maxActiveH * 0.65 && rm.rowHeightPx < maxActiveH * 0.92 && rBoxes.length >= 10 && rBoxes.length <= 15) {
      cLower -= 0.08;
    }

    return { rm, count: rBoxes.length, cUpper, cLower, cNum, cPunct };
  });

  // Assign each non-manual active row its best role
  const detectedGroups = new Set<PresetGroupId>();
  rowScores.forEach(rs => {
    if (rs.rm.manualRole) {
      if (rs.rm.role !== 'ignore' && rs.rm.role !== 'mixed') detectedGroups.add(rs.rm.role);
      return;
    }
    const entries: Array<['upper' | 'lower' | 'numbers' | 'punct', number]> = [
      ['upper', rs.cUpper],
      ['lower', rs.cLower],
      ['numbers', rs.cNum],
      ['punct', rs.cPunct]
    ];
    entries.sort((a, b) => a[1] - b[1]);
    const bestRole = entries[0][0];
    rs.rm.role = bestRole;
    rs.rm.autoReason = `Auto (${rs.count} kotak)`;
    detectedGroups.add(bestRole);
  });

  // Specimen symmetry refinement: pair consecutive 26-letter halves (e.g. R2+R3 = A-M + N-Z, R4+R5 = a-m + n-z)
  // without overlapping pairs, and ensure two distinct 26-letter pairs split cleanly into upper vs lower!
  const letterPairs: Array<{ a: typeof rowScores[number]; b: typeof rowScores[number]; avgUpper: number; avgLower: number; avgH: number }> = [];
  for (let i = 0; i < rowScores.length - 1; i++) {
    const a = rowScores[i], b = rowScores[i + 1];
    if (a.rm.manualRole || b.rm.manualRole) continue;
    const isLetterRole = (r: RowRole) => r === 'upper' || r === 'lower';
    if (a.count + b.count === 26 && Math.abs(a.rm.rowHeightPx - b.rm.rowHeightPx) < maxActiveH * 0.14 && isLetterRole(a.rm.role) && isLetterRole(b.rm.role)) {
      const avgUpper = (a.cUpper + b.cUpper) * 0.5;
      const avgLower = (a.cLower + b.cLower) * 0.5;
      const shared: RowRole = avgUpper <= avgLower ? 'upper' : 'lower';
      a.rm.role = shared;
      b.rm.role = shared;
      letterPairs.push({ a, b, avgUpper, avgLower, avgH: (a.rm.rowHeightPx + b.rm.rowHeightPx) * 0.5 });
      i++; // Do not re-pair b with the next row!
    }
  }
  if (letterPairs.length === 2 && letterPairs[0].a.rm.role === letterPairs[1].a.rm.role) {
    // Two 26-letter pairs (e.g. A-Z and a-z): compare relative upper-vs-lower margin + physical height
    const score0UpperAdv = (letterPairs[0].avgLower - letterPairs[0].avgUpper) + (letterPairs[0].avgH >= letterPairs[1].avgH ? 0.05 : -0.05);
    const score1UpperAdv = (letterPairs[1].avgLower - letterPairs[1].avgUpper) + (letterPairs[1].avgH >= letterPairs[0].avgH ? 0.05 : -0.05);
    const upperPair = score0UpperAdv >= score1UpperAdv ? letterPairs[0] : letterPairs[1];
    const lowerPair = upperPair === letterPairs[0] ? letterPairs[1] : letterPairs[0];
    upperPair.a.rm.role = 'upper'; upperPair.b.rm.role = 'upper';
    lowerPair.a.rm.role = 'lower'; lowerPair.b.rm.role = 'lower';
  }

  const finalGroups = Array.from(
    new Set(
      nextMeta
        .map(rm => rm.role)
        .filter((r): r is PresetGroupId => r !== 'ignore' && r !== 'mixed')
    )
  );

  return {
    rowMeta: nextMeta,
    detectedFullSpecimen: true,
    recommendedGroups: finalGroups.length ? finalGroups : ['upper', 'lower', 'numbers', 'punct']
  };
}
