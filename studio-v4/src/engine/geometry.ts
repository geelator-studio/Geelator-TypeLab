import type { Contour, ContourPoint, FontMeta, GlyphData, Vec2 } from '../types/studio';

export interface Bounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  width: number;
  height: number;
}

export function median(arr: number[]): number {
  if (!arr.length) return 0;
  const s = [...arr].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) * 0.5;
}

export function makeCornerPoint(x: number, y: number): ContourPoint {
  return { x: Math.round(x), y: Math.round(y), type: 'corner', hIn: null, hOut: null };
}

export function clonePoint(p: ContourPoint): ContourPoint {
  return {
    x: p.x,
    y: p.y,
    type: p.type || 'corner',
    hIn: p.hIn ? { x: p.hIn.x, y: p.hIn.y } : null,
    hOut: p.hOut ? { x: p.hOut.x, y: p.hOut.y } : null
  };
}

export function cloneContours(contours: Contour[]): Contour[] {
  return (contours || []).map(c => c.map(clonePoint));
}

export function countNodes(contours: Contour[]): number {
  return (contours || []).reduce((acc, c) => acc + c.length, 0);
}

export function hasBezierCurves(contours: Contour[]): boolean {
  return (contours || []).some(c => c.some(p => p.hIn !== null || p.hOut !== null));
}

export function evalCubic(p0: Vec2, p1: Vec2, p2: Vec2, p3: Vec2, t: number): Vec2 {
  const mt = 1 - t;
  const mt2 = mt * mt;
  const t2 = t * t;
  return {
    x: mt2 * mt * p0.x + 3 * mt2 * t * p1.x + 3 * mt * t2 * p2.x + t2 * t * p3.x,
    y: mt2 * mt * p0.y + 3 * mt2 * t * p1.y + 3 * mt * t2 * p2.y + t2 * t * p3.y
  };
}

/** Flatten a Bezier contour into dense polyline samples for accurate bounds, winding, and hit-testing */
export function flattenContour(c: Contour, stepsPerCurve = 8): Vec2[] {
  const pts: Vec2[] = [];
  const n = c.length;
  if (!n) return pts;
  for (let i = 0; i < n; i++) {
    const a = c[i];
    const b = c[(i + 1) % n];
    pts.push({ x: a.x, y: a.y });
    if (a.hOut || b.hIn) {
      const c1 = a.hOut || { x: a.x, y: a.y };
      const c2 = b.hIn || { x: b.x, y: b.y };
      for (let s = 1; s < stepsPerCurve; s++) {
        pts.push(evalCubic(a, c1, c2, b, s / stepsPerCurve));
      }
    }
  }
  return pts;
}

export function getGlyphBounds(contours: Contour[]): Bounds | null {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  (contours || []).forEach(c => {
    const samples = flattenContour(c, 8);
    samples.forEach(p => {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    });
  });
  if (!isFinite(minX)) return null;
  return { minX, maxX, minY, maxY, width: maxX - minX, height: maxY - minY };
}

export function polygonSignedArea(pts: Vec2[]): number {
  let area = 0;
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    area += a.x * b.y - b.x * a.y;
  }
  return area * 0.5;
}

export function pointInPolygon(pt: Vec2, poly: Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x, yi = poly[i].y;
    const xj = poly[j].x, yj = poly[j].y;
    const intersect = (yi > pt.y) !== (yj > pt.y) && pt.x < ((xj - xi) * (pt.y - yi)) / ((yj - yi) || 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/** Reverse a contour while correctly swapping each node's hIn and hOut handles! */
export function reverseContour(c: Contour): Contour {
  return [...c].reverse().map(p => ({
    x: p.x,
    y: p.y,
    type: p.type,
    hIn: p.hOut ? { x: p.hOut.x, y: p.hOut.y } : null,
    hOut: p.hIn ? { x: p.hIn.x, y: p.hIn.y } : null
  }));
}

/** Returns true only when `inner` is genuinely contained inside `outer` (not merely intersecting/crossing it!) */
function isContourStrictlyInside(
  inner: { flat: Vec2[]; minX: number; maxX: number; minY: number; maxY: number; area: number },
  outer: { flat: Vec2[]; minX: number; maxX: number; minY: number; maxY: number; area: number }
): boolean {
  if (Math.abs(outer.area) <= Math.abs(inner.area) * 1.01) return false;
  if (
    inner.minX < outer.minX - 2 ||
    inner.maxX > outer.maxX + 2 ||
    inner.minY < outer.minY - 2 ||
    inner.maxY > outer.maxY + 2
  ) {
    return false;
  }
  const n = inner.flat.length;
  if (n < 3) return false;
  let insideCount = 0;
  let tested = 0;
  const stride = Math.max(1, Math.floor(n / 16));
  for (let i = 0; i < n; i += stride) {
    const a = inner.flat[i];
    const b = inner.flat[(i + 1) % n];
    // Test edge midpoint to avoid false boundary hits when two shapes touch collinearly
    const mid = { x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5 };
    tested++;
    if (pointInPolygon(mid, outer.flat)) insideCount++;
  }
  return tested > 0 && insideCount / tested >= 0.85;
}

/** Normalize contour winding to CFF standard: outer solid = CCW (+area), inner hole = CW (-area) */
export function normalizeContoursForCFF(contours: Contour[]): Contour[] {
  const valid = (contours || []).filter(c => c && c.length >= 3);
  if (!valid.length) return [];

  const infos = valid.map(c => {
    const flat = flattenContour(c, 8);
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    flat.forEach(p => {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    });
    const area = polygonSignedArea(flat);
    return { c, flat, minX, maxX, minY, maxY, area };
  });

  return infos.map((info, idx) => {
    let depth = 0;
    for (let j = 0; j < infos.length; j++) {
      if (j === idx) continue;
      if (isContourStrictlyInside(info, infos[j])) depth++;
    }
    const wantPositive = depth % 2 === 0;
    const pts = info.c.map(p => ({
      x: Math.round(p.x),
      y: Math.round(p.y),
      type: p.type || 'corner',
      hIn: p.hIn ? { x: Math.round(p.hIn.x), y: Math.round(p.hIn.y) } : null,
      hOut: p.hOut ? { x: Math.round(p.hOut.x), y: Math.round(p.hOut.y) } : null
    }));
    if ((wantPositive && info.area < 0) || (!wantPositive && info.area > 0)) {
      return reverseContour(pts);
    }
    return pts;
  });
}

/** Convert a Bezier-ready glyph into an SVG path string (in Y-down SVG coordinates with optional yOffset) */
export function contoursToSvgPathD(contours: Contour[], yFlipOrigin = 0): string {
  return (contours || [])
    .filter(c => c.length >= 2)
    .map(c => {
      const n = c.length;
      const parts: string[] = [`M${c[0].x} ${yFlipOrigin - c[0].y}`];
      for (let i = 0; i < n; i++) {
        const a = c[i];
        const b = c[(i + 1) % n];
        if (a.hOut || b.hIn) {
          const c1 = a.hOut || a;
          const c2 = b.hIn || b;
          parts.push(`C${c1.x} ${yFlipOrigin - c1.y} ${c2.x} ${yFlipOrigin - c2.y} ${b.x} ${yFlipOrigin - b.y}`);
        } else if (i < n - 1) {
          parts.push(`L${b.x} ${yFlipOrigin - b.y}`);
        }
      }
      return parts.join(' ') + ' Z';
    })
    .join(' ');
}

export function drawContoursOnCanvas(
  ctx: CanvasRenderingContext2D,
  contours: Contour[],
  toScreen: (fx: number, fy: number) => Vec2
): void {
  ctx.beginPath();
  contours.forEach(c => {
    if (c.length < 2) return;
    const s0 = toScreen(c[0].x, c[0].y);
    ctx.moveTo(s0.x, s0.y);
    const n = c.length;
    for (let i = 0; i < n; i++) {
      const a = c[i];
      const b = c[(i + 1) % n];
      const sb = toScreen(b.x, b.y);
      if (a.hOut || b.hIn) {
        const c1 = toScreen((a.hOut || a).x, (a.hOut || a).y);
        const c2 = toScreen((b.hIn || b).x, (b.hIn || b).y);
        ctx.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, sb.x, sb.y);
      } else {
        ctx.lineTo(sb.x, sb.y);
      }
    }
    ctx.closePath();
  });
}

export function getMiniSvgViewBox(glyph: GlyphData, meta: Pick<FontMeta, 'ascender' | 'descender'>): { viewBox: string; d: string } | null {
  if (!glyph || !glyph.contours.length) return null;
  const b = getGlyphBounds(glyph.contours);
  if (!b) return null;
  const pad = 60;
  const minX = Math.min(0, b.minX) - pad;
  const maxX = Math.max(glyph.advanceWidth || 500, b.maxX) + pad;
  const minY = Math.min(meta.descender, b.minY) - pad;
  const maxY = Math.max(meta.ascender, b.maxY) + pad;
  const vw = Math.max(200, maxX - minX);
  const vh = Math.max(200, maxY - minY);
  const norm = normalizeContoursForCFF(glyph.contours);
  return {
    viewBox: `${minX} ${-maxY} ${vw} ${vh}`,
    d: contoursToSvgPathD(norm, 0)
  };
}
