/**
 * Exact Boolean Union (Pathfinder Unite / Remove Overlap) for font glyph contours.
 *
 * Uses `polygon-clipping` (exact Martinez-Rueda-Feito algorithm) so overlapping shapes
 * (e.g., £, €, ¥, ¢, ≠, Ø, Ł, Đ, or manually combined shapes in Node Editor) merge into
 * clean non-overlapping outlines with zero internal lines and zero hollow intersection holes —
 * even when edges are collinear or shapes contain inner holes (like O + / -> Ø, or © / ®)!
 */
import polygonClipping, { type Polygon as PcPolygon, type Ring as PcRing } from 'polygon-clipping';
import type { Contour, Vec2 } from '../types/studio';
import {
  flattenContour,
  hasBezierCurves,
  makeCornerPoint,
  normalizeContoursForCFF,
  pointInPolygon,
  polygonSignedArea
} from './geometry';
import { fitSmoothBezierContour } from './tracer';

interface ContourInfo {
  idx: number;
  contour: Contour;
  flat: Vec2[];
  hasCurves: boolean;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  area: number;
  absArea: number;
}

function strictlyInside(inner: ContourInfo, outer: ContourInfo): boolean {
  if (outer.absArea <= inner.absArea * 1.01) return false;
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
    const mid = { x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5 };
    tested++;
    if (pointInPolygon(mid, outer.flat)) insideCount++;
  }
  return tested > 0 && insideCount / tested >= 0.85;
}

function toPcRing(pts: Vec2[]): PcRing {
  const ring: PcRing = pts.map(p => [p.x, p.y]);
  if (ring.length > 0) {
    const first = ring[0];
    const last = ring[ring.length - 1];
    if (first[0] !== last[0] || first[1] !== last[1]) {
      ring.push([first[0], first[1]]);
    }
  }
  return ring;
}

/** Remove duplicate adjacent points and redundant collinear midpoints along straight edges */
function simplifyCollinear(pts: Vec2[], tol = 0.6): Vec2[] {
  const dedup: Vec2[] = [];
  for (const p of pts) {
    const rx = Math.round(p.x);
    const ry = Math.round(p.y);
    if (!dedup.length || Math.hypot(dedup[dedup.length - 1].x - rx, dedup[dedup.length - 1].y - ry) > 0.5) {
      dedup.push({ x: rx, y: ry });
    }
  }
  if (dedup.length > 1 && Math.hypot(dedup[0].x - dedup[dedup.length - 1].x, dedup[0].y - dedup[dedup.length - 1].y) <= 0.5) {
    dedup.pop();
  }
  if (dedup.length <= 3) return dedup;

  let cur = dedup;
  let changed = true;
  while (changed && cur.length > 3) {
    changed = false;
    const next: Vec2[] = [];
    const n = cur.length;
    for (let i = 0; i < n; i++) {
      const prev = cur[(i - 1 + n) % n];
      const curr = cur[i];
      const nxt = cur[(i + 1) % n];
      const dx = nxt.x - prev.x;
      const dy = nxt.y - prev.y;
      const len = Math.hypot(dx, dy);
      if (len < 1e-4) {
        changed = true;
        continue;
      }
      // Perpendicular distance from curr to segment prev->nxt
      const dist = Math.abs((curr.x - prev.x) * dy - (curr.y - prev.y) * dx) / len;
      // Only remove if curr actually lies between prev and nxt (dot > 0)
      const dot = (curr.x - prev.x) * (nxt.x - curr.x) + (curr.y - prev.y) * (nxt.y - curr.y);
      if (dist <= tol && dot >= 0) {
        changed = true;
        continue;
      }
      next.push(curr);
    }
    cur = next;
  }
  return cur;
}

function boxesOverlap(a: { minX: number; maxX: number; minY: number; maxY: number }, b: { minX: number; maxX: number; minY: number; maxY: number }): boolean {
  return !(a.maxX < b.minX - 1 || b.maxX < a.minX - 1 || a.maxY < b.minY - 1 || b.maxY < a.minY - 1);
}

/**
 * Boolean Union (Remove Overlap / Merge Shapes) across all solid shapes in a glyph.
 * - Preserves genuine inner holes (e.g. O + / -> Ø keeps the two split holes cleanly).
 * - Preserves untouched non-overlapping curved Bezier contours losslessly.
 * - Outputs CFF-normalized contours (CCW outer / CW hole) with zero redundant collinear nodes.
 */
export function unionGlyphContours(contours: Contour[]): Contour[] {
  const valid = (contours || []).filter(c => c && c.length >= 3);
  if (valid.length <= 1) return normalizeContoursForCFF(valid);

  const infos: ContourInfo[] = valid.map((c, idx) => {
    const curves = hasBezierCurves([c]);
    const flat = curves ? flattenContour(c, 12) : c.map(p => ({ x: Math.round(p.x), y: Math.round(p.y) }));
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    flat.forEach(p => {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    });
    const area = polygonSignedArea(flat);
    return { idx, contour: c, flat, hasCurves: curves, minX, maxX, minY, maxY, area, absArea: Math.abs(area) };
  });

  // Compute strict containment depth & immediate parent (smallest strictly-containing contour)
  const depths = new Array<number>(infos.length).fill(0);
  const parents = new Array<number>(infos.length).fill(-1);
  for (let i = 0; i < infos.length; i++) {
    let bestParent = -1;
    let bestArea = Infinity;
    for (let j = 0; j < infos.length; j++) {
      if (i === j) continue;
      if (strictlyInside(infos[i], infos[j])) {
        depths[i]++;
        if (infos[j].absArea < bestArea) {
          bestArea = infos[j].absArea;
          bestParent = j;
        }
      }
    }
    parents[i] = bestParent;
  }

  // Group every solid outer contour (even depth) with its direct holes (odd depth whose parent is this solid)
  interface SolidShape {
    outer: ContourInfo;
    holes: ContourInfo[];
    hasCurves: boolean;
  }
  const shapes: SolidShape[] = [];
  for (let i = 0; i < infos.length; i++) {
    if (depths[i] % 2 !== 0) continue; // skip holes here; attached below
    const holes = infos.filter((_, hIdx) => depths[hIdx] === depths[i] + 1 && parents[hIdx] === i);
    shapes.push({
      outer: infos[i],
      holes,
      hasCurves: infos[i].hasCurves || holes.some(h => h.hasCurves)
    });
  }

  if (shapes.length <= 1) {
    return normalizeContoursForCFF(valid);
  }

  // Cluster shapes into connected overlap components so isolated Bezier shapes (like © outer ring + C) stay 100% lossless!
  const visited = new Array<boolean>(shapes.length).fill(false);
  const resultContours: Contour[] = [];

  for (let i = 0; i < shapes.length; i++) {
    if (visited[i]) continue;
    const comp: SolidShape[] = [];
    const queue = [i];
    visited[i] = true;
    while (queue.length) {
      const cur = queue.shift()!;
      comp.push(shapes[cur]);
      for (let j = 0; j < shapes.length; j++) {
        if (!visited[j] && boxesOverlap(shapes[cur].outer, shapes[j].outer)) {
          visited[j] = true;
          queue.push(j);
        }
      }
    }

    if (comp.length === 1) {
      // No overlap with any other solid shape -> preserve exact original contours (including exact Bezier handles!)
      resultContours.push(comp[0].outer.contour);
      comp[0].holes.forEach(h => resultContours.push(h.contour));
      continue;
    }

    // Run exact Boolean Union across this overlapping cluster
    const pcPolys: PcPolygon[] = comp.map(sh => [
      toPcRing(sh.outer.flat),
      ...sh.holes.map(h => toPcRing(h.flat))
    ]);
    const clusterHadCurves = comp.some(sh => sh.hasCurves);

    try {
      const [first, ...rest] = pcPolys;
      const merged = polygonClipping.union([first], ...rest.map(p => [p]));
      for (const poly of merged) {
        for (const ring of poly) {
          const rawPts: Vec2[] = ring.slice(0, -1).map(([x, y]) => ({ x, y }));
          const clean = simplifyCollinear(rawPts, 0.75);
          if (clean.length < 3) continue;
          if (clusterHadCurves) {
            resultContours.push(fitSmoothBezierContour(clean, 0.25));
          } else {
            resultContours.push(clean.map(p => makeCornerPoint(p.x, p.y)));
          }
        }
      }
    } catch (err) {
      console.warn('Boolean union fallback:', err);
      comp.forEach(sh => {
        resultContours.push(sh.outer.contour);
        sh.holes.forEach(h => resultContours.push(h.contour));
      });
    }
  }

  return normalizeContoursForCFF(resultContours);
}
