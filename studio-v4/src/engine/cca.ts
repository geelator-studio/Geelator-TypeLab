import type { CropRect, SlicerBox, SlicerSettings } from '../types/studio';
import { median } from './geometry';
import { isLigatureLabel } from './registry';

export interface CCAResult {
  boxes: SlicerBox[];
  rowCount: number;
  rowBoxCounts: number[];
  rowHeights: number[];
}

export interface CCAOptions {
  cropRect?: CropRect | null;
  targetTokens?: string[];
  forceLigature?: boolean;
  filename?: string;
  prevLockedBoxes?: SlicerBox[];
}

export function getBinaryMask(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  thresh: number,
  invert: boolean
): Uint8Array {
  const data = ctx.getImageData(0, 0, w, h).data;
  const bin = new Uint8Array(w * h);
  for (let i = 0, p = 0; i < data.length; i += 4, p++) {
    const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    const alpha = data[i + 3];
    const isDark = alpha > 40 && lum < thresh;
    bin[p] = invert ? (isDark ? 0 : 1) : (isDark ? 1 : 0);
  }
  return bin;
}

interface RawComp {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  w: number;
  h: number;
  cx: number;
  cy: number;
  area: number;
}

interface RowBand {
  top: number;
  bottom: number;
  cy: number;
  height: number;
  items: RawComp[];
  allComps: RawComp[];
}

interface BoxGroup {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  w: number;
  h: number;
  cx: number;
  cy: number;
  parts: RawComp[];
}

export function runCCADetection(
  offCanvas: HTMLCanvasElement,
  settings: SlicerSettings,
  options: CCAOptions = {}
): CCAResult {
  const fullW = offCanvas.width;
  const fullH = offCanvas.height;

  // Apply optional Crop ROI
  const roi = options.cropRect
    ? {
        x: Math.max(0, Math.floor(options.cropRect.x)),
        y: Math.max(0, Math.floor(options.cropRect.y)),
        w: Math.max(16, Math.min(fullW - Math.max(0, Math.floor(options.cropRect.x)), Math.ceil(options.cropRect.w))),
        h: Math.max(16, Math.min(fullH - Math.max(0, Math.floor(options.cropRect.y)), Math.ceil(options.cropRect.h)))
      }
    : { x: 0, y: 0, w: fullW, h: fullH };

  // Higher working resolution (2200px) preserves tight gaps on dense Full Specimen sheets (e.g. R7 punctuation)
  const maxDim = 2200;
  const ds = Math.max(roi.w, roi.h) > maxDim ? maxDim / Math.max(roi.w, roi.h) : 1;
  const sw = Math.max(1, Math.round(roi.w * ds));
  const sh = Math.max(1, Math.round(roi.h * ds));

  const tmp = document.createElement('canvas');
  tmp.width = sw;
  tmp.height = sh;
  const workCtx = tmp.getContext('2d', { willReadFrequently: true })!;
  workCtx.drawImage(offCanvas, roi.x, roi.y, roi.w, roi.h, 0, 0, sw, sh);

  const bin = getBinaryMask(workCtx, sw, sh, settings.thresh || 180, settings.invert);
  const visited = new Uint8Array(sw * sh);
  const stack = new Int32Array(sw * sh);
  const scaledMinArea = Math.max(4, Math.round((settings.minArea || 25) * ds * ds));
  const rawComps: RawComp[] = [];

  // 1) Extract 4-connected ink components
  for (let y = 0; y < sh; y++) {
    const rowOff = y * sw;
    for (let x = 0; x < sw; x++) {
      const idx = rowOff + x;
      if (!bin[idx] || visited[idx]) continue;

      let top = 0;
      stack[top++] = idx;
      visited[idx] = 1;
      let minX = x, maxX = x, minY = y, maxY = y, area = 0;

      while (top > 0) {
        const cur = stack[--top];
        const cy = (cur / sw) | 0;
        const cx = cur - cy * sw;
        area++;
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;

        if (cx > 0) { const n = cur - 1; if (bin[n] && !visited[n]) { visited[n] = 1; stack[top++] = n; } }
        if (cx + 1 < sw) { const n = cur + 1; if (bin[n] && !visited[n]) { visited[n] = 1; stack[top++] = n; } }
        if (cy > 0) { const n = cur - sw; if (bin[n] && !visited[n]) { visited[n] = 1; stack[top++] = n; } }
        if (cy + 1 < sh) { const n = cur + sw; if (bin[n] && !visited[n]) { visited[n] = 1; stack[top++] = n; } }
      }

      if (area >= scaledMinArea) {
        const ox0 = roi.x + minX / ds;
        const oy0 = roi.y + minY / ds;
        const ox1 = roi.x + (maxX + 1) / ds;
        const oy1 = roi.y + (maxY + 1) / ds;
        const cw = ox1 - ox0;
        const ch = oy1 - oy0;
        // Reject full-frame border / rounded specimen card border artifacts
        if (cw > roi.w * 0.92 && ch > roi.h * 0.92) continue;
        // Reject tiny frame corner slivers hugging image edges
        rawComps.push({
          x0: ox0,
          y0: oy0,
          x1: ox1,
          y1: oy1,
          w: cw,
          h: ch,
          cx: (ox0 + ox1) * 0.5,
          cy: (oy0 + oy1) * 0.5,
          area: area / (ds * ds)
        });
      }
    }
  }

  if (!rawComps.length) {
    return { boxes: [], rowCount: 0, rowBoxCounts: [], rowHeights: [] };
  }

  // 2) Cluster into Row Bands — resilient to huge title headers (like GRANITE RIOT) AND short bottom symbol rows!
  // Use 75th-percentile height instead of raw maxH so an oversized header row never hides normal/short glyph rows!
  const sortedHeights = rawComps.map(c => c.h).sort((a, b) => a - b);
  const refH = sortedHeights[Math.min(sortedHeights.length - 1, Math.floor(sortedHeights.length * 0.78))];
  let anchors = rawComps.filter(c => c.h >= refH * 0.45);
  if (anchors.length < 2) anchors = rawComps;

  let rowBands: RowBand[] = [];

  if (settings.forcedRows !== 'auto') {
    const k = Math.max(1, Math.min(Number(settings.forcedRows), anchors.length));
    const ys = anchors.map(a => a.cy).sort((a, b) => a - b);
    let centers: number[] = [];
    for (let i = 0; i < k; i++) {
      centers.push(ys[Math.floor(((i + 0.5) * ys.length) / k)]);
    }
    for (let iter = 0; iter < 15; iter++) {
      const groups: RawComp[][] = Array.from({ length: k }, () => []);
      anchors.forEach(a => {
        let best = 0, bestD = Infinity;
        centers.forEach((c, idx) => { const d = Math.abs(a.cy - c); if (d < bestD) { bestD = d; best = idx; } });
        groups[best].push(a);
      });
      centers = centers.map((c, idx) =>
        groups[idx].length ? groups[idx].reduce((s, a) => s + a.cy, 0) / groups[idx].length : c
      );
    }
    centers.sort((a, b) => a - b);
    rowBands = centers.map(c => ({ top: c, bottom: c, cy: c, height: 10, items: [], allComps: [] }));
    anchors.forEach(a => {
      let best = 0, bestD = Infinity;
      rowBands.forEach((b, idx) => { const d = Math.abs(a.cy - b.cy); if (d < bestD) { bestD = d; best = idx; } });
      rowBands[best].items.push(a);
    });
    rowBands = rowBands.filter(b => b.items.length > 0);
  } else {
    const sortedAnchors = [...anchors].sort((a, b) => a.cy - b.cy);
    const medAnchorH = median(sortedAnchors.map(a => a.h));
    sortedAnchors.forEach(a => {
      let matched: RowBand | null = null;
      for (const band of rowBands) {
        const ov = Math.min(band.bottom, a.y1) - Math.max(band.top, a.y0);
        const minH = Math.min(band.bottom - band.top, a.h);
        const cyDiff = Math.abs(a.cy - band.cy);
        if (ov > minH * 0.28 || cyDiff < Math.min(medAnchorH, a.h) * 0.52) {
          matched = band;
          break;
        }
      }
      if (!matched) {
        rowBands.push({ top: a.y0, bottom: a.y1, cy: a.cy, height: a.h, items: [a], allComps: [] });
      } else {
        matched.items.push(a);
        matched.top = Math.min(matched.top, a.y0);
        matched.bottom = Math.max(matched.bottom, a.y1);
        matched.cy = median(matched.items.map(it => it.cy));
      }
    });

    // Orphan-row rescue: catch short rows (e.g. a small bottom punctuation row in Full Specimen!)
    const nonAnchors = rawComps.filter(c => c.h < refH * 0.45 && c.h >= refH * 0.08);
    const orphans = nonAnchors.filter(c =>
      rowBands.every(band => c.y0 > band.bottom + medAnchorH * 0.16 || c.y1 < band.top - medAnchorH * 0.16)
    );
    if (orphans.length >= 2) {
      orphans.sort((a, b) => a.cy - b.cy);
      const extraBands: RowBand[] = [];
      orphans.forEach(o => {
        const m = extraBands.find(eb => Math.abs(o.cy - eb.cy) < Math.max(medAnchorH * 0.45, o.h * 1.4));
        if (!m) {
          extraBands.push({ top: o.y0, bottom: o.y1, cy: o.cy, height: o.h, items: [o], allComps: [] });
        } else {
          m.items.push(o);
          m.top = Math.min(m.top, o.y0);
          m.bottom = Math.max(m.bottom, o.y1);
          m.cy = median(m.items.map(it => it.cy));
        }
      });
      extraBands.forEach(eb => {
        if (eb.items.length >= 2) rowBands.push(eb);
      });
    }
  }

  rowBands.sort((a, b) => a.cy - b.cy);
  rowBands.forEach(b => {
    b.top = Math.min(...b.items.map(it => it.y0));
    b.bottom = Math.max(...b.items.map(it => it.y1));
    b.height = Math.max(10, b.bottom - b.top);
    b.cy = (b.top + b.bottom) * 0.5;
    b.allComps = [];
  });

  const splitYs: number[] = [];
  for (let r = 0; r < rowBands.length - 1; r++) {
    const gapMid =
      rowBands[r].bottom < rowBands[r + 1].top
        ? (rowBands[r].bottom + rowBands[r + 1].top) * 0.5
        : (rowBands[r].cy + rowBands[r + 1].cy) * 0.5;
    splitYs.push(gapMid);
  }

  rawComps.forEach(c => {
    let rIdx = 0;
    for (let r = 0; r < splitYs.length; r++) {
      if (c.cy > splitYs[r]) rIdx = r + 1;
    }
    rowBands[rIdx].allComps.push(c);
  });

  const tokens = options.targetTokens || [];
  const seqHasLigatures =
    !!options.forceLigature ||
    /lig|liga/i.test(options.filename || '') ||
    (tokens.length > 0 && tokens.every(tok => isLigatureLabel(tok)));

  // 3) Within each row band, merge multi-part glyphs (! ? % = : ; i j ") and optional ligature pairs
  const pad = settings.padBox ?? 6;
  const finalBoxes: SlicerBox[] = [];
  const rowBoxCounts: number[] = [];
  const rowHeights: number[] = [];
  let boxIdCounter = 1;

  rowBands.forEach((band, rIdx) => {
    const comps = [...band.allComps].sort((a, b) => a.x0 - b.x0);
    const groups: BoxGroup[] = comps.map(c => ({
      x0: c.x0,
      y0: c.y0,
      x1: c.x1,
      y1: c.y1,
      w: c.w,
      h: c.h,
      cx: c.cx,
      cy: c.cy,
      parts: [c]
    }));

    const recalc = (g: BoxGroup) => {
      g.w = g.x1 - g.x0;
      g.h = g.y1 - g.y0;
      g.cx = (g.x0 + g.x1) * 0.5;
      g.cy = (g.y0 + g.y1) * 0.5;
    };

    let merged = true;
    while (merged) {
      merged = false;
      for (let i = 0; i < groups.length; i++) {
        for (let j = i + 1; j < groups.length; j++) {
          const A = groups[i], B = groups[j];
          const xOv = Math.min(A.x1, B.x1) - Math.max(A.x0, B.x0);
          const minW = Math.min(A.w, B.w);
          const xGap = Math.max(B.x0 - A.x1, A.x0 - B.x1);
          const yOv = Math.min(A.y1, B.y1) - Math.max(A.y0, B.y0);

          let shouldMerge = false;

          // Case 1: Vertically stacked parts sharing horizontal footprint (! ? i j : ; = %)
          if (xOv > 0 && (xOv >= minW * 0.22 || Math.abs(A.cx - B.cx) <= Math.max(6, minW * 0.45))) {
            shouldMerge = true;
          }

          // Case 2: Percent (%) dots sitting slightly beside tall diagonal slash
          const aSmall = A.h < band.height * 0.36 && A.w < band.height * 0.36;
          const bSmall = B.h < band.height * 0.36 && B.w < band.height * 0.36;
          const aTall = A.h > band.height * 0.65;
          const bTall = B.h > band.height * 0.65;
          if ((aSmall && bTall) || (bSmall && aTall)) {
            const small = aSmall ? A : B;
            const tall = aTall ? A : B;
            if (xGap <= band.height * 0.08 && small.y0 >= tall.y0 - band.height * 0.25 && small.y1 <= tall.y1 + band.height * 0.25) {
              if (xOv > -band.height * 0.04 && (small.cy < tall.y0 + tall.h * 0.45 || xOv > 0)) {
                shouldMerge = true;
              }
            }
          }

          // Case 3: Double quote (") — two identical small high-floating strokes side-by-side
          if (aSmall && bSmall && yOv > Math.min(A.h, B.h) * 0.5) {
            const bothHigh = A.y1 < band.top + band.height * 0.55 && B.y1 < band.top + band.height * 0.55;
            if (bothHigh && xGap >= 0 && xGap <= Math.max(A.w, B.w) * 1.15 && xGap <= band.height * 0.22) {
              shouldMerge = true;
            }
          }

          if (shouldMerge) {
            A.x0 = Math.min(A.x0, B.x0);
            A.y0 = Math.min(A.y0, B.y0);
            A.x1 = Math.max(A.x1, B.x1);
            A.y1 = Math.max(A.y1, B.y1);
            A.parts = A.parts.concat(B.parts);
            recalc(A);
            groups.splice(j, 1);
            merged = true;
            break;
          }
        }
        if (merged) break;
      }
    }

    // Case 4 (Ligatures Mode): Merge tight intra-ligature gaps via bimodal gap jump
    groups.sort((a, b) => a.x0 - b.x0);
    if (seqHasLigatures && settings.ligatureMerge && groups.length >= 3) {
      const gaps: number[] = [];
      for (let i = 0; i < groups.length - 1; i++) {
        gaps.push(Math.max(0, groups[i + 1].x0 - groups[i].x1));
      }
      const sortedGaps = [...gaps].sort((a, b) => a - b);
      const minG = sortedGaps[0];
      const maxG = sortedGaps[sortedGaps.length - 1];
      let bestJumpRatio = 1, splitThresh = -1;
      for (let i = 0; i < sortedGaps.length - 1; i++) {
        const lo = sortedGaps[i], hi = sortedGaps[i + 1];
        const ratio = hi / Math.max(2, lo);
        if (hi > band.height * 0.14 && lo <= band.height * 0.24 && ratio > bestJumpRatio && ratio >= 2.2) {
          bestJumpRatio = ratio;
          splitThresh = (lo + hi) * 0.5;
        }
      }
      if (splitThresh > 0 && maxG > minG * 2.2) {
        let k = 0;
        while (k < groups.length - 1) {
          const gGap = groups[k + 1].x0 - groups[k].x1;
          if (gGap < splitThresh) {
            const A = groups[k], B = groups[k + 1];
            A.x0 = Math.min(A.x0, B.x0);
            A.y0 = Math.min(A.y0, B.y0);
            A.x1 = Math.max(A.x1, B.x1);
            A.y1 = Math.max(A.y1, B.y1);
            A.parts = A.parts.concat(B.parts);
            recalc(A);
            groups.splice(k + 1, 1);
          } else {
            k++;
          }
        }
      }
    }

    groups.sort((a, b) => a.x0 - b.x0);
    rowBoxCounts.push(groups.length);
    rowHeights.push(band.height);

    // Clamp adaptive padding on tight rows so neighboring glyphs don't bleed into box crops
    const medGap = groups.length >= 2
      ? median(groups.slice(0, -1).map((g, idx) => Math.max(0, groups[idx + 1].x0 - g.x1)))
      : pad * 2;
    const effPad = Math.max(1, Math.min(pad, Math.floor(medGap * 0.45) || 2));

    groups.forEach(g => {
      const bx = Math.max(0, Math.floor(g.x0 - effPad));
      const by = Math.max(0, Math.floor(g.y0 - effPad));
      const bx1 = Math.min(fullW, Math.ceil(g.x1 + effPad));
      const by1 = Math.min(fullH, Math.ceil(g.y1 + effPad));
      finalBoxes.push({
        id: boxIdCounter++,
        rowIndex: rIdx,
        x: bx,
        y: by,
        w: Math.max(6, bx1 - bx),
        h: Math.max(6, by1 - by),
        rawTop: g.y0,
        rawBottom: g.y1,
        rawLeft: g.x0,
        rawRight: g.x1,
        char: '',
        charSource: null,
        confidence: null,
        candidates: [],
        locked: false
      });
    });
  });

  // Preserve manually locked labels when re-running CCA on the same image
  if (options.prevLockedBoxes && options.prevLockedBoxes.length) {
    const usedPrev = new Set<number>();
    finalBoxes.forEach(nb => {
      let bestIdx = -1, bestIoU = 0.35;
      options.prevLockedBoxes!.forEach((pb, pi) => {
        if (usedPrev.has(pi)) return;
        const ox = Math.min(nb.x + nb.w, pb.x + pb.w) - Math.max(nb.x, pb.x);
        const oy = Math.min(nb.y + nb.h, pb.y + pb.h) - Math.max(nb.y, pb.y);
        if (ox <= 0 || oy <= 0) return;
        const inter = ox * oy;
        const union = nb.w * nb.h + pb.w * pb.h - inter;
        const iou = inter / Math.max(1, union);
        if (iou > bestIoU) { bestIoU = iou; bestIdx = pi; }
      });
      if (bestIdx >= 0) {
        const pb = options.prevLockedBoxes![bestIdx];
        usedPrev.add(bestIdx);
        nb.char = pb.char;
        nb.locked = true;
        nb.charSource = 'manual';
        nb.confidence = 1;
      }
    });
  }

  return {
    boxes: finalBoxes,
    rowCount: rowBands.length,
    rowBoxCounts,
    rowHeights
  };
}
