import type { Contour, ContourPoint, FontMeta, GlyphData, RowMeta, SlicerBox, SlicerSettings, TraceStyle, Vec2 } from '../types/studio';
import { getBinaryMask } from './cca';
import { evalCubic, makeCornerPoint, normalizeContoursForCFF, polygonSignedArea } from './geometry';

export interface TracedBitmap {
  loops: Contour[];
  inkMinX: number;
  inkMaxX: number;
  inkMinY: number;
  inkMaxY: number;
  bw: number;
  bh: number;
  cropCanvas: HTMLCanvasElement;
}

export function simplifyClosedRDP(pts: Vec2[], eps: number): Vec2[] {
  if (pts.length <= 4) return pts;
  const idxA = 0;
  let idxB = Math.floor(pts.length / 2);
  let maxD = -1;
  for (let i = 0; i < pts.length; i++) {
    const dx = pts[i].x - pts[0].x, dy = pts[i].y - pts[0].y;
    const d = dx * dx + dy * dy;
    if (d > maxD) { maxD = d; idxB = i; }
  }
  const rdp = (arr: Vec2[]): Vec2[] => {
    if (arr.length <= 2) return arr;
    const a = arr[0], b = arr[arr.length - 1];
    const dx = b.x - a.x, dy = b.y - a.y;
    const lenSq = dx * dx + dy * dy || 1;
    let maxDist = -1, split = 0;
    for (let i = 1; i < arr.length - 1; i++) {
      const t = Math.max(0, Math.min(1, ((arr[i].x - a.x) * dx + (arr[i].y - a.y) * dy) / lenSq));
      const px = a.x + t * dx, py = a.y + t * dy;
      const dist = Math.hypot(arr[i].x - px, arr[i].y - py);
      if (dist > maxDist) { maxDist = dist; split = i; }
    }
    if (maxDist > eps) {
      const left = rdp(arr.slice(0, split + 1));
      const right = rdp(arr.slice(split));
      return left.slice(0, -1).concat(right);
    }
    return [a, b];
  };

  const half1 = pts.slice(idxA, idxB + 1);
  const half2 = pts.slice(idxB).concat([pts[idxA]]);
  const s1 = rdp(half1);
  const s2 = rdp(half2);
  const combined = s1.slice(0, -1).concat(s2.slice(0, -1));
  return combined.length >= 3 ? combined : pts.slice(0, 3);
}

/**
 * Detect dominant italic slant angle (in radians from vertical, e.g. ~14° for italic racing/sport fonts)
 * across a list of simplified polygon contours so tilted stems snap to one uniform crisp slant!
 */
export function detectDominantItalicAngle(contoursPts: Vec2[][]): number | null {
  // Histogram bins from -30° to +30° (excluding near-vertical [-3°, +3°])
  const binWeights = new Float64Array(61);
  let totalStemLen = 0;
  let tiltedLen = 0;

  for (const pts of contoursPts) {
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const a = pts[i], b = pts[(i + 1) % n];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy);
      if (len < 7) continue;
      // Only consider predominantly vertical/slanted stems (|dy| > |dx| * 1.4)
      if (Math.abs(dy) < Math.abs(dx) * 1.4) continue;
      totalStemLen += len;
      // Fold direction so upward & downward stems share the same slant sign (dx / -dy in Y-down image coords)
      const slantDeg = (Math.atan2(dy < 0 ? dx : -dx, Math.abs(dy)) * 180) / Math.PI;
      if (Math.abs(slantDeg) >= 3.5 && Math.abs(slantDeg) <= 29.5) {
        const bin = Math.round(slantDeg) + 30;
        if (bin >= 0 && bin <= 60) {
          binWeights[bin] += len;
          tiltedLen += len;
        }
      }
    }
  }

  if (totalStemLen < 20 || tiltedLen < totalStemLen * 0.35) return null;

  // Smooth 3-bin window to find peak slant bin
  let bestBin = -1;
  let bestScore = 0;
  for (let b = 1; b < 60; b++) {
    const sc = binWeights[b - 1] * 0.5 + binWeights[b] + binWeights[b + 1] * 0.5;
    if (sc > bestScore) {
      bestScore = sc;
      bestBin = b;
    }
  }
  if (bestBin < 0 || bestScore < tiltedLen * 0.45) return null;

  // Weighted average around bestBin
  let num = 0, den = 0;
  for (let b = Math.max(0, bestBin - 2); b <= Math.min(60, bestBin + 2); b++) {
    num += (b - 30) * binWeights[b];
    den += binWeights[b];
  }
  const avgDeg = den > 0 ? num / den : bestBin - 30;
  return (avgDeg * Math.PI) / 180;
}

export function snapNearHorizontalVertical(
  pts: Vec2[],
  maxDeg: number,
  italicSlantRad: number | null = null
): Vec2[] {
  if (!maxDeg || pts.length < 3) return pts;
  const rad = (maxDeg * Math.PI) / 180;
  const out = pts.map(p => ({ x: p.x, y: p.y }));
  const n = out.length;

  for (let i = 0; i < n; i++) {
    const a = out[i], b = out[(i + 1) % n];
    const dx = b.x - a.x, dy = b.y - a.y;
    const segLen = Math.hypot(dx, dy);
    if (segLen < 3) continue;
    const ang = Math.abs(Math.atan2(Math.abs(dy), Math.abs(dx)));
    if (ang <= rad) {
      const my = (a.y + b.y) * 0.5;
      a.y = my; b.y = my;
    } else if (Math.abs(Math.PI * 0.5 - ang) <= rad) {
      const mx = (a.x + b.x) * 0.5;
      a.x = mx; b.x = mx;
    } else if (italicSlantRad !== null && Math.abs(dy) > Math.abs(dx) * 1.4) {
      // Snap slanted stem to exact shared italic angle
      const curSlant = Math.atan2(dy < 0 ? dx : -dx, Math.abs(dy));
      if (Math.abs(curSlant - italicSlantRad) <= rad) {
        const mx = (a.x + b.x) * 0.5;
        const my = (a.y + b.y) * 0.5;
        const tanS = Math.tan(italicSlantRad);
        a.x = mx - (a.y - my) * tanS;
        b.x = mx - (b.y - my) * tanS;
      }
    }
  }

  const cleaned: Vec2[] = [];
  for (let i = 0; i < out.length; i++) {
    const prev = out[(i - 1 + out.length) % out.length];
    const cur = out[i];
    const next = out[(i + 1) % out.length];
    if (Math.hypot(cur.x - prev.x, cur.y - prev.y) < 1.0) continue;
    const cross = Math.abs((cur.x - prev.x) * (next.y - cur.y) - (cur.y - prev.y) * (next.x - cur.x));
    const d1 = Math.hypot(cur.x - prev.x, cur.y - prev.y);
    const d2 = Math.hypot(next.x - cur.x, next.y - cur.y);
    if (cross / (d1 * d2 || 1) < 0.015) continue;
    cleaned.push(cur);
  }
  return cleaned.length >= 3 ? cleaned : out;
}

/**
 * Convert a simplified closed polyline into a smooth Bezier contour (for Comic, Script, and Serif fonts).
 * Sharp turning corners (< cornerCos) stay crisp 'corner' nodes; gentle curves receive symmetric cubic handles!
 */
export function fitSmoothBezierContour(pts: Vec2[], smoothness = 0.28): Contour {
  const n = pts.length;
  if (n < 3) return pts.map(p => makeCornerPoint(p.x, p.y));

  const cornerThresholdCos = Math.cos((58 * Math.PI) / 180);
  const isCorner: boolean[] = new Array(n).fill(false);

  for (let i = 0; i < n; i++) {
    const prev = pts[(i - 1 + n) % n];
    const cur = pts[i];
    const next = pts[(i + 1) % n];
    const v1x = cur.x - prev.x, v1y = cur.y - prev.y;
    const v2x = next.x - cur.x, v2y = next.y - cur.y;
    const l1 = Math.hypot(v1x, v1y) || 1;
    const l2 = Math.hypot(v2x, v2y) || 1;
    const dot = (v1x * v2x + v1y * v2y) / (l1 * l2);
    if (dot < cornerThresholdCos) isCorner[i] = true;
  }

  return pts.map((cur, i) => {
    const prev = pts[(i - 1 + n) % n];
    const next = pts[(i + 1) % n];
    if (isCorner[i]) {
      return { x: cur.x, y: cur.y, type: 'corner', hIn: null, hOut: null };
    }
    const tx = next.x - prev.x;
    const ty = next.y - prev.y;
    const tLen = Math.hypot(tx, ty) || 1;
    const ux = tx / tLen, uy = ty / tLen;
    const dPrev = Math.hypot(cur.x - prev.x, cur.y - prev.y);
    const dNext = Math.hypot(next.x - cur.x, next.y - cur.y);
    const k = Math.max(0.1, Math.min(0.45, smoothness));
    return {
      x: cur.x,
      y: cur.y,
      type: 'smooth',
      hIn: { x: cur.x - ux * dPrev * k, y: cur.y - uy * dPrev * k },
      hOut: { x: cur.x + ux * dNext * k, y: cur.y + uy * dNext * k }
    };
  });
}

// =====================================================================
// UPGRADE #3: Philip Schneider Least-Squares Cubic Bezier Curve Fitter
// =====================================================================
function normalizeVec(v: Vec2): Vec2 {
  const l = Math.hypot(v.x, v.y) || 1;
  return { x: v.x / l, y: v.y / l };
}

function fitCubicSegmentRecursive(
  d: Vec2[],
  tHat1: Vec2,
  tHat2: Vec2,
  maxErr: number,
  depth = 0
): Array<{ c1: Vec2 | null; c2: Vec2 | null; end: Vec2 }> {
  const n = d.length;
  const p0 = d[0];
  const p3 = d[n - 1];
  if (n <= 2) {
    return [{ c1: null, c2: null, end: p3 }];
  }

  // Straight-line fast path: keeps flat stems 100% crisp with zero wobble!
  const lineDx = p3.x - p0.x, lineDy = p3.y - p0.y;
  const lineLenSq = lineDx * lineDx + lineDy * lineDy || 1;
  let maxLineDev = 0;
  for (let i = 1; i < n - 1; i++) {
    const t = Math.max(0, Math.min(1, ((d[i].x - p0.x) * lineDx + (d[i].y - p0.y) * lineDy) / lineLenSq));
    const px = p0.x + t * lineDx, py = p0.y + t * lineDy;
    const dev = Math.hypot(d[i].x - px, d[i].y - py);
    if (dev > maxLineDev) maxLineDev = dev;
  }
  if (maxLineDev <= Math.max(0.45, maxErr * 0.55)) {
    return [{ c1: null, c2: null, end: p3 }];
  }

  // Chord-length parameterization u[i] in [0, 1]
  const u = new Float64Array(n);
  let totalLen = 0;
  for (let i = 1; i < n; i++) {
    totalLen += Math.hypot(d[i].x - d[i - 1].x, d[i].y - d[i - 1].y);
    u[i] = totalLen;
  }
  if (totalLen < 1e-4) return [{ c1: null, c2: null, end: p3 }];
  for (let i = 1; i < n; i++) u[i] /= totalLen;

  // Least-squares matrix C and RHS X (Schneider 1990)
  let c00 = 0, c01 = 0, c11 = 0, x0 = 0, x1 = 0;
  for (let i = 0; i < n; i++) {
    const t = u[i], mt = 1 - t;
    const b0 = mt * mt * mt;
    const b1 = 3 * mt * mt * t;
    const b2 = 3 * mt * t * t;
    const b3 = t * t * t;
    const a1x = tHat1.x * b1, a1y = tHat1.y * b1;
    const a2x = tHat2.x * b2, a2y = tHat2.y * b2;
    c00 += a1x * a1x + a1y * a1y;
    c01 += a1x * a2x + a1y * a2y;
    c11 += a2x * a2x + a2y * a2y;
    const tmpX = d[i].x - (p0.x * (b0 + b1) + p3.x * (b2 + b3));
    const tmpY = d[i].y - (p0.y * (b0 + b1) + p3.y * (b2 + b3));
    x0 += a1x * tmpX + a1y * tmpY;
    x1 += a2x * tmpX + a2y * tmpY;
  }

  const det = c00 * c11 - c01 * c01;
  const segDist = Math.hypot(lineDx, lineDy);
  let alpha1 = segDist / 3;
  let alpha2 = segDist / 3;
  if (Math.abs(det) > 1e-6) {
    const a1 = (x0 * c11 - x1 * c01) / det;
    const a2 = (c00 * x1 - c01 * x0) / det;
    const eps = 1e-4 * segDist;
    if (a1 >= eps && a2 >= eps && a1 <= segDist * 1.5 && a2 <= segDist * 1.5) {
      alpha1 = a1;
      alpha2 = a2;
    }
  }

  const c1: Vec2 = { x: p0.x + tHat1.x * alpha1, y: p0.y + tHat1.y * alpha1 };
  const c2: Vec2 = { x: p3.x + tHat2.x * alpha2, y: p3.y + tHat2.y * alpha2 };

  // Measure worst error & split index
  let worstErr = 0;
  let splitIdx = Math.floor(n / 2);
  for (let i = 1; i < n - 1; i++) {
    const q = evalCubic(p0, c1, c2, p3, u[i]);
    const err = Math.hypot(d[i].x - q.x, d[i].y - q.y);
    if (err > worstErr) {
      worstErr = err;
      splitIdx = i;
    }
  }

  if (worstErr <= maxErr || depth >= 4 || n <= 5) {
    return [{ c1, c2, end: p3 }];
  }

  splitIdx = Math.max(2, Math.min(n - 3, splitIdx));
  const vLeft = { x: d[splitIdx - 1].x - d[splitIdx].x, y: d[splitIdx - 1].y - d[splitIdx].y };
  const vRight = { x: d[splitIdx].x - d[splitIdx + 1].x, y: d[splitIdx].y - d[splitIdx + 1].y };
  const tCenter = normalizeVec({ x: vLeft.x + vRight.x, y: vLeft.y + vRight.y });
  const tRightStart = { x: -tCenter.x, y: -tCenter.y };

  return [
    ...fitCubicSegmentRecursive(d.slice(0, splitIdx + 1), tHat1, tCenter, maxErr, depth + 1),
    ...fitCubicSegmentRecursive(d.slice(splitIdx), tRightStart, tHat2, maxErr, depth + 1)
  ];
}

/**
 * Fit an Illustrator/Potrace-grade mixed sharp-corner + Schneider cubic Bezier contour onto a dense sub-pixel loop.
 */
export function fitSchneiderBezierContour(densePts: Vec2[], errTol: number, cornerAngleDeg = 52): Contour {
  const n = densePts.length;
  if (n < 4) return densePts.map(p => makeCornerPoint(p.x, p.y));

  // Multi-scale corner detection (robust against tiny pixel ripples while preserving real font spurs!)
  const win = Math.max(2, Math.min(5, Math.floor(n / 14)));
  const cornerCos = Math.cos((cornerAngleDeg * Math.PI) / 180);
  const scores = new Float64Array(n).fill(1);

  for (let i = 0; i < n; i++) {
    const pPrev = densePts[(i - win + n) % n];
    const pCur = densePts[i];
    const pNext = densePts[(i + win) % n];
    const v1x = pCur.x - pPrev.x, v1y = pCur.y - pPrev.y;
    const v2x = pNext.x - pCur.x, v2y = pNext.y - pCur.y;
    const l1 = Math.hypot(v1x, v1y) || 1;
    const l2 = Math.hypot(v2x, v2y) || 1;
    scores[i] = (v1x * v2x + v1y * v2y) / (l1 * l2);
  }

  // Non-maximum suppression around local sharpest corner peaks (lowest cosine)
  const cornerIndices: number[] = [];
  for (let i = 0; i < n; i++) {
    if (scores[i] >= cornerCos) continue;
    let isLocalMin = true;
    for (let d = -win; d <= win; d++) {
      if (d === 0) continue;
      if (scores[(i + d + n) % n] < scores[i]) {
        isLocalMin = false;
        break;
      }
    }
    if (isLocalMin) cornerIndices.push(i);
  }

  // Pure smooth closed loop (like circle/O without sharp corners): split at 2 opposite extrema
  if (cornerIndices.length === 0) {
    let idxMinX = 0, idxMaxX = 0;
    for (let i = 1; i < n; i++) {
      if (densePts[i].x < densePts[idxMinX].x) idxMinX = i;
      if (densePts[i].x > densePts[idxMaxX].x) idxMaxX = i;
    }
    if (idxMinX !== idxMaxX) {
      cornerIndices.push(Math.min(idxMinX, idxMaxX), Math.max(idxMinX, idxMaxX));
    } else {
      cornerIndices.push(0, Math.floor(n / 2));
    }
  } else if (cornerIndices.length === 1) {
    cornerIndices.push((cornerIndices[0] + Math.floor(n / 2)) % n);
    cornerIndices.sort((a, b) => a - b);
  }

  const out: Contour = [];
  const numRuns = cornerIndices.length;

  for (let r = 0; r < numRuns; r++) {
    const startIdx = cornerIndices[r];
    const endIdx = cornerIndices[(r + 1) % numRuns];
    const run: Vec2[] = [];
    let idx = startIdx;
    while (true) {
      run.push(densePts[idx]);
      if (idx === endIdx) break;
      idx = (idx + 1) % n;
      if (run.length > n + 1) break;
    }
    if (run.length < 2) continue;

    const kEnd = Math.min(3, run.length - 1);
    const tHat1 = normalizeVec({ x: run[kEnd].x - run[0].x, y: run[kEnd].y - run[0].y });
    const tHat2 = normalizeVec({ x: run[run.length - 1 - kEnd].x - run[run.length - 1].x, y: run[run.length - 1 - kEnd].y - run[run.length - 1].y });
    const segs = fitCubicSegmentRecursive(run, tHat1, tHat2, Math.max(0.55, errTol), 0);

    if (!out.length) {
      out.push({ x: run[0].x, y: run[0].y, type: 'corner', hIn: null, hOut: null });
    }
    for (let s = 0; s < segs.length; s++) {
      const seg = segs[s];
      out[out.length - 1].hOut = seg.c1;
      const isFinalClosingSeg = r === numRuns - 1 && s === segs.length - 1;
      if (isFinalClosingSeg) {
        out[0].hIn = seg.c2;
      } else {
        out.push({
          x: seg.end.x,
          y: seg.end.y,
          type: s === segs.length - 1 ? 'corner' : 'smooth',
          hIn: seg.c2,
          hOut: null
        });
      }
    }
  }

  return out.length >= 3 ? out : densePts.slice(0, 3).map(p => makeCornerPoint(p.x, p.y));
}

// =====================================================================
// UPGRADE #3: Sub-Pixel Marching Squares on Continuous Grayscale Field
// =====================================================================
/**
 * Extract sub-pixel accurate closed vector loops from a continuous grayscale ink field (`0..255`, higher = more ink).
 * Uses linear edge interpolation along Marching Squares cells keyed by exact topological edge IDs,
 * eliminating the 1px pixel staircase on slanted/italic edges and curves!
 */
export function extractSubPixelMarchingSquares(
  inkField: Float32Array,
  w: number,
  h: number,
  isoLevel: number
): Vec2[][] {
  // Padded (w + 2) x (h + 2) grid with light noise-suppression kernel [1,2,1; 2,12,2; 1,2,1]/24
  const pw = w + 2;
  const ph = h + 2;
  const grid = new Float32Array(pw * ph);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sum = inkField[y * w + x] * 12;
      let wt = 12;
      if (x > 0) { sum += inkField[y * w + x - 1] * 2; wt += 2; }
      if (x + 1 < w) { sum += inkField[y * w + x + 1] * 2; wt += 2; }
      if (y > 0) { sum += inkField[(y - 1) * w + x] * 2; wt += 2; }
      if (y + 1 < h) { sum += inkField[(y + 1) * w + x] * 2; wt += 2; }
      if (x > 0 && y > 0) { sum += inkField[(y - 1) * w + x - 1]; wt += 1; }
      if (x + 1 < w && y > 0) { sum += inkField[(y - 1) * w + x + 1]; wt += 1; }
      if (x > 0 && y + 1 < h) { sum += inkField[(y + 1) * w + x - 1]; wt += 1; }
      if (x + 1 < w && y + 1 < h) { sum += inkField[(y + 1) * w + x + 1]; wt += 1; }
      grid[(y + 1) * pw + (x + 1)] = sum / wt;
    }
  }

  // Unique integer ID per grid edge: horizontal edges (0..pw*ph-1), vertical edges (pw*ph + ...)
  const strideV = pw * ph;
  const hEdgeId = (gx: number, gy: number) => gy * pw + gx;
  const vEdgeId = (gx: number, gy: number) => strideV + gy * pw + gx;

  const edgePos = new Map<number, Vec2>();
  const nextEdge = new Map<number, number[]>();

  const interp = (vA: number, vB: number): number => {
    const den = vB - vA;
    if (Math.abs(den) < 1e-5) return 0.5;
    return Math.max(0.02, Math.min(0.98, (isoLevel - vA) / den));
  };

  const addSeg = (fromId: number, fromPt: Vec2, toId: number, toPt: Vec2) => {
    if (!edgePos.has(fromId)) edgePos.set(fromId, fromPt);
    if (!edgePos.has(toId)) edgePos.set(toId, toPt);
    let arr = nextEdge.get(fromId);
    if (!arr) { arr = []; nextEdge.set(fromId, arr); }
    arr.push(toId);
  };

  // Standard Marching Squares directed segments (ink on RIGHT of directed segment in Y-down coordinates)
  for (let gy = 0; gy < ph - 1; gy++) {
    const row0 = gy * pw;
    const row1 = (gy + 1) * pw;
    for (let gx = 0; gx < pw - 1; gx++) {
      const v0 = grid[row0 + gx];         // TL
      const v1 = grid[row0 + gx + 1];     // TR
      const v2 = grid[row1 + gx + 1];     // BR
      const v3 = grid[row1 + gx];         // BL
      const mask =
        (v0 >= isoLevel ? 8 : 0) |
        (v1 >= isoLevel ? 4 : 0) |
        (v2 >= isoLevel ? 2 : 0) |
        (v3 >= isoLevel ? 1 : 0);
      if (mask === 0 || mask === 15) continue;

      // Pixel-center coordinates mapped back into 0..w, 0..h (padded cell (gx,gy) spans [gx-0.5, gx+0.5])
      const tId = hEdgeId(gx, gy);
      const rId = vEdgeId(gx + 1, gy);
      const bId = hEdgeId(gx, gy + 1);
      const lId = vEdgeId(gx, gy);

      const ptT = (): Vec2 => ({ x: gx - 0.5 + interp(v0, v1), y: gy - 0.5 });
      const ptR = (): Vec2 => ({ x: gx + 0.5, y: gy - 0.5 + interp(v1, v2) });
      const ptB = (): Vec2 => ({ x: gx - 0.5 + interp(v3, v2), y: gy + 0.5 });
      const ptL = (): Vec2 => ({ x: gx - 0.5, y: gy - 0.5 + interp(v0, v3) });

      switch (mask) {
        case 1:  addSeg(bId, ptB(), lId, ptL()); break;
        case 2:  addSeg(rId, ptR(), bId, ptB()); break;
        case 3:  addSeg(rId, ptR(), lId, ptL()); break;
        case 4:  addSeg(tId, ptT(), rId, ptR()); break;
        case 5: {
          const vc = (v0 + v1 + v2 + v3) * 0.25;
          if (vc >= isoLevel) {
            addSeg(tId, ptT(), lId, ptL());
            addSeg(bId, ptB(), rId, ptR());
          } else {
            addSeg(tId, ptT(), rId, ptR());
            addSeg(bId, ptB(), lId, ptL());
          }
          break;
        }
        case 6:  addSeg(tId, ptT(), bId, ptB()); break;
        case 7:  addSeg(tId, ptT(), lId, ptL()); break;
        case 8:  addSeg(lId, ptL(), tId, ptT()); break;
        case 9:  addSeg(bId, ptB(), tId, ptT()); break;
        case 10: {
          const vc = (v0 + v1 + v2 + v3) * 0.25;
          if (vc >= isoLevel) {
            addSeg(lId, ptL(), bId, ptB());
            addSeg(rId, ptR(), tId, ptT());
          } else {
            addSeg(lId, ptL(), tId, ptT());
            addSeg(rId, ptR(), bId, ptB());
          }
          break;
        }
        case 11: addSeg(rId, ptR(), tId, ptT()); break;
        case 12: addSeg(lId, ptL(), rId, ptR()); break;
        case 13: addSeg(bId, ptB(), rId, ptR()); break;
        case 14: addSeg(lId, ptL(), bId, ptB()); break;
      }
    }
  }

  // Chain edges into closed loops
  const used = new Set<number>();
  const loops: Vec2[][] = [];

  for (const startId of nextEdge.keys()) {
    if (used.has(startId)) continue;
    const pts: Vec2[] = [];
    let cur = startId;
    let guard = 0;
    while (!used.has(cur) && guard < 200000) {
      guard++;
      used.add(cur);
      const p = edgePos.get(cur);
      if (p) pts.push(p);
      const outs = nextEdge.get(cur);
      if (!outs || !outs.length) break;
      const nxt = outs.find(id => !used.has(id));
      if (nxt === undefined) break;
      cur = nxt;
    }
    if (pts.length >= 4 && Math.abs(polygonSignedArea(pts)) >= 12) {
      // Match traceBitmapContours Y-down orientation (outer = CW, hole = CCW -> becomes CFF outer CCW after Y-flip)
      pts.reverse();
      loops.push(pts);
    }
  }

  return loops;
}

/**
 * High-precision Sub-Pixel Grayscale Tracer (Marching Squares + Schneider Bezier / Geometric + Italic Angle Snap).
 */
export function traceGrayscaleContours(
  inkField: Float32Array,
  w: number,
  h: number,
  isoLevel: number,
  rdpEps: number,
  snapDeg: number,
  traceStyle: TraceStyle = 'geometric',
  curveSmoothness = 0.28,
  italicSnap = true
): { loops: Contour[]; inkMinX: number; inkMaxX: number; inkMinY: number; inkMaxY: number } | null {
  const rawLoops = extractSubPixelMarchingSquares(inkField, w, h, isoLevel);
  if (!rawLoops.length) return null;

  let inkMinX = Infinity, inkMaxX = -Infinity, inkMinY = Infinity, inkMaxY = -Infinity;
  rawLoops.forEach(loop => {
    loop.forEach(p => {
      if (p.x < inkMinX) inkMinX = p.x;
      if (p.x > inkMaxX) inkMaxX = p.x;
      if (p.y < inkMinY) inkMinY = p.y;
      if (p.y > inkMaxY) inkMaxY = p.y;
    });
  });

  if (!isFinite(inkMinX)) return null;

  if (traceStyle === 'geometric') {
    const simplified = rawLoops
      .map(pts => simplifyClosedRDP(pts, Math.max(0.4, rdpEps * 0.85)))
      .filter(s => s.length >= 3);
    const italicRad = italicSnap ? detectDominantItalicAngle(simplified) : null;
    const loops: Contour[] = simplified
      .map(s => snapNearHorizontalVertical(s, snapDeg, italicRad))
      .filter(s => s.length >= 3)
      .map(s => s.map(p => ({ x: p.x, y: p.y, type: 'corner' as const, hIn: null, hOut: null })));
    return loops.length ? { loops, inkMinX, inkMaxX, inkMinY, inkMaxY } : null;
  }

  // Smooth Bezier mode: Schneider Least-Squares Cubic Bezier Fitter directly on dense sub-pixel loops!
  const cornerAngleDeg = Math.round(40 + (1 - Math.max(0.1, Math.min(0.45, curveSmoothness))) * 26);
  const errTol = Math.max(0.6, rdpEps * 0.78);
  const loops: Contour[] = rawLoops
    .map(pts => fitSchneiderBezierContour(pts, errTol, cornerAngleDeg))
    .filter(c => c.length >= 3);

  return loops.length ? { loops, inkMinX, inkMaxX, inkMinY, inkMaxY } : null;
}

interface DirectedEdge {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  used: boolean;
}

export function traceBitmapContours(
  bin: Uint8Array,
  w: number,
  h: number,
  rdpEps: number,
  snapDeg: number,
  traceStyle: TraceStyle = 'geometric',
  curveSmoothness = 0.28,
  italicSnap = true
): { loops: Contour[]; inkMinX: number; inkMaxX: number; inkMinY: number; inkMaxY: number } | null {
  const edgeMap = new Map<number, DirectedEdge[]>();
  const keyOf = (x: number, y: number) => (y << 16) | x;
  const addEdge = (x1: number, y1: number, x2: number, y2: number) => {
    const k = keyOf(x1, y1);
    let list = edgeMap.get(k);
    if (!list) { list = []; edgeMap.set(k, list); }
    list.push({ x1, y1, x2, y2, used: false });
  };

  let inkMinX = w, inkMaxX = 0, inkMinY = h, inkMaxY = 0, hasInk = false;

  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      if (!bin[row + x]) continue;
      hasInk = true;
      if (x < inkMinX) inkMinX = x;
      if (x + 1 > inkMaxX) inkMaxX = x + 1;
      if (y < inkMinY) inkMinY = y;
      if (y + 1 > inkMaxY) inkMaxY = y + 1;

      if (y === 0 || !bin[row - w + x]) addEdge(x, y, x + 1, y);
      if (x + 1 === w || !bin[row + x + 1]) addEdge(x + 1, y, x + 1, y + 1);
      if (y + 1 === h || !bin[row + w + x]) addEdge(x + 1, y + 1, x, y + 1);
      if (x === 0 || !bin[row + x - 1]) addEdge(x, y + 1, x, y);
    }
  }

  if (!hasInk) return null;

  const rawSimplified: Vec2[][] = [];
  for (const list of edgeMap.values()) {
    for (const startEdge of list) {
      if (startEdge.used) continue;
      const pts: Vec2[] = [];
      let cur: DirectedEdge | undefined = startEdge;
      let guard = 0;
      while (cur && !cur.used && guard < 200000) {
        guard++;
        cur.used = true;
        pts.push({ x: cur.x1, y: cur.y1 });
        const nextList = edgeMap.get(keyOf(cur.x2, cur.y2));
        if (!nextList) break;
        const avail = nextList.filter(e => !e.used);
        if (!avail.length) break;
        if (avail.length === 1) {
          cur = avail[0];
        } else {
          const dx: number = cur.x2 - cur.x1;
          const dy: number = cur.y2 - cur.y1;
          const rx: number = -dy;
          const ry: number = dx;
          const rightTurn: DirectedEdge | undefined = avail.find(e => e.x2 - e.x1 === rx && e.y2 - e.y1 === ry);
          cur = rightTurn || avail[0];
        }
      }

      if (pts.length >= 4) {
        const compact: Vec2[] = [];
        for (let i = 0; i < pts.length; i++) {
          const p0 = pts[(i - 1 + pts.length) % pts.length];
          const p1 = pts[i];
          const p2 = pts[(i + 1) % pts.length];
          if ((p1.x - p0.x) * (p2.y - p1.y) !== (p1.y - p0.y) * (p2.x - p1.x)) {
            compact.push(p1);
          }
        }
        if (compact.length < 3) continue;
        if (Math.abs(polygonSignedArea(compact)) < 12) continue;
        const simp = simplifyClosedRDP(compact, rdpEps);
        if (simp.length >= 3) rawSimplified.push(simp);
      }
    }
  }

  const italicRad = traceStyle === 'geometric' && italicSnap ? detectDominantItalicAngle(rawSimplified) : null;
  const loops: Contour[] = [];
  for (const simp of rawSimplified) {
    if (traceStyle === 'geometric') {
      const snapped = snapNearHorizontalVertical(simp, snapDeg, italicRad);
      if (snapped.length >= 3) {
        loops.push(snapped.map(p => ({ x: p.x, y: p.y, type: 'corner', hIn: null, hOut: null })));
      }
    } else {
      loops.push(fitSmoothBezierContour(simp, curveSmoothness));
    }
  }

  return { loops, inkMinX, inkMaxX, inkMinY, inkMaxY };
}

function getContinuousInkField(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  invert: boolean
): Float32Array {
  const data = ctx.getImageData(0, 0, w, h).data;
  const field = new Float32Array(w * h);
  for (let i = 0, p = 0; i < field.length; i++, p += 4) {
    const a = data[p + 3] / 255;
    const lum = (0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2]) * a + 255 * (1 - a);
    field[i] = invert ? lum : 255 - lum;
  }
  return field;
}

export function traceBoxRaw(
  offCanvas: HTMLCanvasElement,
  box: SlicerBox,
  settings: SlicerSettings
): TracedBitmap | null {
  const imgW = offCanvas.width;
  const imgH = offCanvas.height;
  const bx = Math.max(0, Math.floor(box.x));
  const by = Math.max(0, Math.floor(box.y));
  const bw = Math.max(1, Math.min(imgW - bx, Math.ceil(box.w)));
  const bh = Math.max(1, Math.min(imgH - by, Math.ceil(box.h)));

  const cropCanvas = document.createElement('canvas');
  cropCanvas.width = bw;
  cropCanvas.height = bh;
  const cctx = cropCanvas.getContext('2d', { willReadFrequently: true })!;
  cctx.drawImage(offCanvas, bx, by, bw, bh, 0, 0, bw, bh);

  const thresh = settings.thresh || 180;
  const useSubpixel = settings.subpixelTrace !== false;

  if (useSubpixel) {
    const inkField = getContinuousInkField(cctx, bw, bh, settings.invert);
    const isoLevel = settings.invert ? thresh : 255 - thresh;
    const traced = traceGrayscaleContours(
      inkField,
      bw,
      bh,
      isoLevel,
      settings.rdpEps || 1.8,
      settings.snapHV ?? 4,
      settings.traceStyle || 'geometric',
      settings.curveSmoothness ?? 0.28,
      settings.italicSnap !== false
    );
    if (traced && traced.loops.length) {
      return { ...traced, bw, bh, cropCanvas };
    }
  }

  const bin = getBinaryMask(cctx, bw, bh, thresh, settings.invert);
  const traced = traceBitmapContours(
    bin,
    bw,
    bh,
    settings.rdpEps || 1.8,
    settings.snapHV ?? 4,
    settings.traceStyle || 'geometric',
    settings.curveSmoothness ?? 0.28,
    settings.italicSnap !== false
  );
  return traced ? { ...traced, bw, bh, cropCanvas } : null;
}

export function traceBoxToFontGlyph(
  offCanvas: HTMLCanvasElement,
  box: SlicerBox,
  rowMeta: RowMeta[],
  unifiedScale: number | null,
  meta: FontMeta,
  settings: SlicerSettings
): GlyphData | null {
  const traced = traceBoxRaw(offCanvas, box, settings);
  if (!traced || !traced.loops.length) return null;

  const lsbDef = settings.lsbDef ?? 40;
  const rsbDef = settings.rsbDef ?? 40;
  const rm = rowMeta.find(r => r.rowIndex === (box.rowIndex ?? 0));

  let scale: number;
  let baselineImgY: number;

  if (settings.scaleMode !== 'perBox' && unifiedScale) {
    scale = (settings.scaleMode === 'perGroup' && rm?.scaleOverride) ? rm.scaleOverride : unifiedScale;
    baselineImgY = rm ? rm.baselineY : box.y + traced.inkMaxY;
  } else {
    const ch = (box.char || '').trim();
    const seq = ch.startsWith('lig_') ? ch.slice(4) : ch;
    const isPureXLower = seq.length > 0 && seq.split('').every(c => 'acemnorsuvwxz'.includes(c));
    const targetH = isPureXLower ? (meta.xHeight || 520) : (meta.capHeight || 720);
    const inkH = Math.max(10, traced.inkMaxY - traced.inkMinY);
    scale = targetH / inkH;
    baselineImgY = box.y + traced.inkMaxY;
  }

  const mapPt = (px: number, py: number): Vec2 => ({
    x: Math.round((px - traced.inkMinX) * scale + lsbDef),
    y: Math.round((baselineImgY - (box.y + py)) * scale)
  });

  const rawContours: Contour[] = traced.loops.map(loop =>
    loop.map((pt): ContourPoint => {
      const p = mapPt(pt.x, pt.y);
      return {
        x: p.x,
        y: p.y,
        type: pt.type,
        hIn: pt.hIn ? mapPt(pt.hIn.x, pt.hIn.y) : null,
        hOut: pt.hOut ? mapPt(pt.hOut.x, pt.hOut.y) : null
      };
    })
  );
  const contours = normalizeContoursForCFF(rawContours);
  if (!contours.length) return null;

  const inkW = (traced.inkMaxX - traced.inkMinX) * scale;
  const advanceWidth = Math.max(120, Math.round(inkW + lsbDef + rsbDef));
  return { contours, advanceWidth };
}
