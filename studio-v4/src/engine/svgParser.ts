import type { Contour, ContourPoint, FontMeta, GlyphData, Vec2 } from '../types/studio';
import {
  contoursToSvgPathD,
  flattenContour,
  getGlyphBounds,
  makeCornerPoint,
  normalizeContoursForCFF,
  pointInPolygon,
  polygonSignedArea
} from './geometry';
import { EXTRA_SYMBOL_NAMES, GLYPH_DEF_MAP, PUNCT_NAMES, resolveTargetBoxKey } from './registry';

/**
 * Resolve single-glyph SVG filenames (Windows-safe + Illustrator script exports) to a glyph registry key.
 * Supports: upper_A.svg, uppercase_B.svg, caps_C.svg, lower_a.svg, lowercase_b.svg, num_0.svg, number_0.svg,
 * lig_fi.svg, u2013.svg, period.svg, emdash.svg, Euro.svg, A.svg, etc.
 */
export function resolveSvgFilenameToKey(filename: string): string | null {
  const base = filename.replace(/\.svg$/i, '').trim();
  if (/^lig_(.+)$/i.test(base)) {
    const seq = base.replace(/^lig_/i, '');
    return resolveTargetBoxKey('lig_' + seq);
  }
  const upperMatch = base.match(/^(?:upper|uppercase|caps)[_-]([A-Za-z])$/i);
  if (upperMatch) return upperMatch[1].toUpperCase();
  const lowerMatch = base.match(/^(?:lower|lowercase|small)[_-]([A-Za-z])$/i);
  if (lowerMatch) return lowerMatch[1].toLowerCase();
  const numMatch = base.match(/^(?:num|number|digit)[_-]([0-9])$/i);
  if (numMatch) return numMatch[1];
  if (/^u([0-9a-f]{4})$/i.test(base)) {
    const ch = String.fromCharCode(parseInt(base.slice(1), 16));
    return resolveTargetBoxKey(ch);
  }
  for (const [ch, nm] of Object.entries(PUNCT_NAMES)) {
    if (nm.toLowerCase() === base.toLowerCase()) return ch;
  }
  for (const [ch, nm] of Object.entries(EXTRA_SYMBOL_NAMES)) {
    if (nm.toLowerCase() === base.toLowerCase()) return resolveTargetBoxKey(ch);
  }
  if (base.length === 1) return resolveTargetBoxKey(base);
  return null;
}

/** 2D affine transform matrix [a, b, c, d, e, f]: x' = a*x + c*y + e, y' = b*x + d*y + f */
type Mat2D = [number, number, number, number, number, number];
const IDENTITY_MAT: Mat2D = [1, 0, 0, 1, 0, 0];

function mulMat(m1: Mat2D, m2: Mat2D): Mat2D {
  return [
    m1[0] * m2[0] + m1[2] * m2[1],
    m1[1] * m2[0] + m1[3] * m2[1],
    m1[0] * m2[2] + m1[2] * m2[3],
    m1[1] * m2[2] + m1[3] * m2[3],
    m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
    m1[1] * m2[4] + m1[3] * m2[5] + m1[5]
  ];
}

function applyMat(m: Mat2D, p: Vec2): Vec2 {
  return {
    x: m[0] * p.x + m[2] * p.y + m[4],
    y: m[1] * p.x + m[3] * p.y + m[5]
  };
}

function parseSvgTransformAttr(raw: string | null): Mat2D {
  if (!raw || !raw.trim()) return IDENTITY_MAT;
  let mat: Mat2D = IDENTITY_MAT;
  const re = /([a-zA-Z]+)\s*\(([^)]*)\)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw)) !== null) {
    const fn = m[1].toLowerCase();
    const nums = (m[2].match(/[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/g) || []).map(Number);
    let step: Mat2D = IDENTITY_MAT;
    if (fn === 'matrix' && nums.length >= 6) {
      step = [nums[0], nums[1], nums[2], nums[3], nums[4], nums[5]];
    } else if (fn === 'translate' && nums.length >= 1) {
      step = [1, 0, 0, 1, nums[0], nums[1] || 0];
    } else if (fn === 'scale' && nums.length >= 1) {
      const sx = nums[0];
      const sy = nums.length >= 2 ? nums[1] : sx;
      step = [sx, 0, 0, sy, 0, 0];
    } else if (fn === 'rotate' && nums.length >= 1) {
      const rad = (nums[0] * Math.PI) / 180;
      const cs = Math.cos(rad);
      const sn = Math.sin(rad);
      if (nums.length >= 3) {
        const cx = nums[1], cy = nums[2];
        step = mulMat(mulMat([1, 0, 0, 1, cx, cy], [cs, sn, -sn, cs, 0, 0]), [1, 0, 0, 1, -cx, -cy]);
      } else {
        step = [cs, sn, -sn, cs, 0, 0];
      }
    } else if (fn === 'skewx' && nums.length >= 1) {
      step = [1, 0, Math.tan((nums[0] * Math.PI) / 180), 1, 0, 0];
    } else if (fn === 'skewy' && nums.length >= 1) {
      step = [1, Math.tan((nums[0] * Math.PI) / 180), 0, 1, 0, 0];
    }
    mat = mulMat(mat, step);
  }
  return mat;
}

/** Convert W3C SVG elliptical arc (A/a) to cubic Bezier segments */
function arcToCubicSegments(
  x1: number,
  y1: number,
  rxIn: number,
  ryIn: number,
  xAxisRotDeg: number,
  largeArcFlag: number,
  sweepFlag: number,
  x2: number,
  y2: number
): Array<{ c1: Vec2; c2: Vec2; end: Vec2 }> {
  let rx = Math.abs(rxIn);
  let ry = Math.abs(ryIn);
  if (rx < 1e-6 || ry < 1e-6 || (Math.abs(x1 - x2) < 1e-6 && Math.abs(y1 - y2) < 1e-6)) {
    return [{ c1: { x: x1, y: y1 }, c2: { x: x2, y: y2 }, end: { x: x2, y: y2 } }];
  }

  const phi = (xAxisRotDeg * Math.PI) / 180;
  const cosPhi = Math.cos(phi);
  const sinPhi = Math.sin(phi);
  const dx2 = (x1 - x2) * 0.5;
  const dy2 = (y1 - y2) * 0.5;
  const x1p = cosPhi * dx2 + sinPhi * dy2;
  const y1p = -sinPhi * dx2 + cosPhi * dy2;

  const rxSq = rx * rx;
  const rySq = ry * ry;
  const x1pSq = x1p * x1p;
  const y1pSq = y1p * y1p;
  const lambda = x1pSq / rxSq + y1pSq / rySq;
  if (lambda > 1) {
    const s = Math.sqrt(lambda);
    rx *= s;
    ry *= s;
  }

  const rx2 = rx * rx;
  const ry2 = ry * ry;
  const num = Math.max(0, rx2 * ry2 - rx2 * y1pSq - ry2 * x1pSq);
  const den = rx2 * y1pSq + ry2 * x1pSq || 1e-9;
  const coef = (largeArcFlag === sweepFlag ? -1 : 1) * Math.sqrt(num / den);
  const cxp = coef * ((rx * y1p) / ry);
  const cyp = coef * (-(ry * x1p) / rx);

  const cx = cosPhi * cxp - sinPhi * cyp + (x1 + x2) * 0.5;
  const cy = sinPhi * cxp + cosPhi * cyp + (y1 + y2) * 0.5;

  const vecAngle = (ux: number, uy: number, vx: number, vy: number) => {
    const dot = ux * vx + uy * vy;
    const len = Math.hypot(ux, uy) * Math.hypot(vx, vy) || 1;
    const ang = Math.acos(Math.max(-1, Math.min(1, dot / len)));
    return ux * vy - uy * vx < 0 ? -ang : ang;
  };

  const ux = (x1p - cxp) / rx;
  const uy = (y1p - cyp) / ry;
  const vx = (-x1p - cxp) / rx;
  const vy = (-y1p - cyp) / ry;
  const theta1 = vecAngle(1, 0, ux, uy);
  let dTheta = vecAngle(ux, uy, vx, vy);
  if (!sweepFlag && dTheta > 0) dTheta -= Math.PI * 2;
  if (sweepFlag && dTheta < 0) dTheta += Math.PI * 2;

  const segs = Math.max(1, Math.ceil(Math.abs(dTheta) / (Math.PI * 0.5)));
  const delta = dTheta / segs;
  const alpha = (4 / 3) * Math.tan(delta * 0.25);
  const out: Array<{ c1: Vec2; c2: Vec2; end: Vec2 }> = [];

  for (let s = 0; s < segs; s++) {
    const t0 = theta1 + s * delta;
    const t1 = t0 + delta;
    const ct0 = Math.cos(t0), st0 = Math.sin(t0);
    const ct1 = Math.cos(t1), st1 = Math.sin(t1);
    const q1x = ct0 - alpha * st0, q1y = st0 + alpha * ct0;
    const q2x = ct1 + alpha * st1, q2y = st1 - alpha * ct1;
    const mapUnit = (px: number, py: number): Vec2 => ({
      x: cx + cosPhi * (rx * px) - sinPhi * (ry * py),
      y: cy + sinPhi * (rx * px) + cosPhi * (ry * py)
    });
    out.push({
      c1: mapUnit(q1x, q1y),
      c2: mapUnit(q2x, q2y),
      end: s === segs - 1 ? { x: x2, y: y2 } : mapUnit(ct1, st1)
    });
  }
  return out;
}

/**
 * Full Adobe Illustrator / W3C SVG path `d` parser.
 * Supports M/m, L/l, H/h, V/v, C/c, S/s (smooth cubic!), Q/q, T/t (smooth quadratic!), A/a (elliptical arcs!), Z/z,
 * implicit repeated command arguments, and packed Illustrator arc flags.
 */
export function parseSvgPathToContours(d: string): Contour[] {
  const contours: Contour[] = [];
  let cur: Contour = [];
  let cx = 0, cy = 0, sx = 0, sy = 0;
  let lastCmd = '';
  let lastCtrl: Vec2 | null = null;
  let pos = 0;
  const len = d.length;

  const skipSep = () => {
    while (pos < len && (d[pos] === ' ' || d[pos] === '\t' || d[pos] === '\n' || d[pos] === '\r' || d[pos] === ',')) {
      pos++;
    }
  };

  const hasMoreNumbers = (): boolean => {
    skipSep();
    if (pos >= len) return false;
    const ch = d[pos];
    return (ch >= '0' && ch <= '9') || ch === '+' || ch === '-' || ch === '.';
  };

  const readNumber = (): number => {
    skipSep();
    const slice = d.slice(pos);
    const m = slice.match(/^[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/);
    if (!m) {
      pos++;
      return 0;
    }
    pos += m[0].length;
    return Number(m[0]);
  };

  const readFlag = (): number => {
    skipSep();
    if (pos >= len) return 0;
    const ch = d[pos++];
    return ch === '1' ? 1 : 0;
  };

  const pushCorner = (x: number, y: number) => {
    if (!cur.length || Math.hypot(cur[cur.length - 1].x - x, cur[cur.length - 1].y - y) > 0.05) {
      cur.push({ x, y, type: 'corner', hIn: null, hOut: null });
    }
  };

  const closeCurrent = () => {
    if (cur.length >= 2) {
      const first = cur[0];
      const last = cur[cur.length - 1];
      if (Math.hypot(first.x - last.x, first.y - last.y) < 0.25) {
        if (last.hIn && !first.hIn) first.hIn = last.hIn;
        cur.pop();
      }
    }
    if (cur.length >= 3) contours.push(cur);
    cur = [];
  };

  let cmd = '';
  while (pos < len) {
    skipSep();
    if (pos >= len) break;
    const ch = d[pos];
    if ((ch >= 'A' && ch <= 'Z') || (ch >= 'a' && ch <= 'z')) {
      cmd = ch;
      pos++;
    } else if (!cmd) {
      pos++;
      continue;
    }

    if (cmd === 'Z' || cmd === 'z') {
      closeCurrent();
      cx = sx; cy = sy;
      lastCtrl = null;
      lastCmd = cmd;
      cmd = '';
      continue;
    }

    if (cmd === 'M' || cmd === 'm') {
      closeCurrent();
      const x = readNumber(), y = readNumber();
      cx = cmd === 'm' ? cx + x : x;
      cy = cmd === 'm' ? cy + y : y;
      sx = cx; sy = cy;
      pushCorner(cx, cy);
      lastCtrl = null;
      lastCmd = cmd;
      cmd = cmd === 'm' ? 'l' : 'L';
    } else if (cmd === 'L' || cmd === 'l') {
      const x = readNumber(), y = readNumber();
      cx = cmd === 'l' ? cx + x : x;
      cy = cmd === 'l' ? cy + y : y;
      pushCorner(cx, cy);
      lastCtrl = null;
      lastCmd = cmd;
    } else if (cmd === 'H' || cmd === 'h') {
      const x = readNumber();
      cx = cmd === 'h' ? cx + x : x;
      pushCorner(cx, cy);
      lastCtrl = null;
      lastCmd = cmd;
    } else if (cmd === 'V' || cmd === 'v') {
      const y = readNumber();
      cy = cmd === 'v' ? cy + y : y;
      pushCorner(cx, cy);
      lastCtrl = null;
      lastCmd = cmd;
    } else if (cmd === 'C' || cmd === 'c') {
      const x1 = readNumber(), y1 = readNumber();
      const x2 = readNumber(), y2 = readNumber();
      const x3 = readNumber(), y3 = readNumber();
      const ax1 = cmd === 'c' ? cx + x1 : x1, ay1 = cmd === 'c' ? cy + y1 : y1;
      const ax2 = cmd === 'c' ? cx + x2 : x2, ay2 = cmd === 'c' ? cy + y2 : y2;
      const ax3 = cmd === 'c' ? cx + x3 : x3, ay3 = cmd === 'c' ? cy + y3 : y3;
      if (cur.length) cur[cur.length - 1].hOut = { x: ax1, y: ay1 };
      cur.push({ x: ax3, y: ay3, type: 'smooth', hIn: { x: ax2, y: ay2 }, hOut: null });
      cx = ax3; cy = ay3;
      lastCtrl = { x: ax2, y: ay2 };
      lastCmd = cmd;
    } else if (cmd === 'S' || cmd === 's') {
      const x2 = readNumber(), y2 = readNumber();
      const x3 = readNumber(), y3 = readNumber();
      const prevWasCubic = lastCmd === 'C' || lastCmd === 'c' || lastCmd === 'S' || lastCmd === 's';
      const ax1 = prevWasCubic && lastCtrl ? 2 * cx - lastCtrl.x : cx;
      const ay1 = prevWasCubic && lastCtrl ? 2 * cy - lastCtrl.y : cy;
      const ax2 = cmd === 's' ? cx + x2 : x2, ay2 = cmd === 's' ? cy + y2 : y2;
      const ax3 = cmd === 's' ? cx + x3 : x3, ay3 = cmd === 's' ? cy + y3 : y3;
      if (cur.length) cur[cur.length - 1].hOut = { x: ax1, y: ay1 };
      cur.push({ x: ax3, y: ay3, type: 'smooth', hIn: { x: ax2, y: ay2 }, hOut: null });
      cx = ax3; cy = ay3;
      lastCtrl = { x: ax2, y: ay2 };
      lastCmd = cmd;
    } else if (cmd === 'Q' || cmd === 'q') {
      const x1 = readNumber(), y1 = readNumber();
      const x2 = readNumber(), y2 = readNumber();
      const qx = cmd === 'q' ? cx + x1 : x1, qy = cmd === 'q' ? cy + y1 : y1;
      const ax2 = cmd === 'q' ? cx + x2 : x2, ay2 = cmd === 'q' ? cy + y2 : y2;
      const c1 = { x: cx + (2 / 3) * (qx - cx), y: cy + (2 / 3) * (qy - cy) };
      const c2 = { x: ax2 + (2 / 3) * (qx - ax2), y: ay2 + (2 / 3) * (qy - ay2) };
      if (cur.length) cur[cur.length - 1].hOut = c1;
      cur.push({ x: ax2, y: ay2, type: 'smooth', hIn: c2, hOut: null });
      cx = ax2; cy = ay2;
      lastCtrl = { x: qx, y: qy };
      lastCmd = cmd;
    } else if (cmd === 'T' || cmd === 't') {
      const x2 = readNumber(), y2 = readNumber();
      const prevWasQuad = lastCmd === 'Q' || lastCmd === 'q' || lastCmd === 'T' || lastCmd === 't';
      const qx: number = prevWasQuad && lastCtrl ? 2 * cx - lastCtrl.x : cx;
      const qy: number = prevWasQuad && lastCtrl ? 2 * cy - lastCtrl.y : cy;
      const ax2 = cmd === 't' ? cx + x2 : x2, ay2 = cmd === 't' ? cy + y2 : y2;
      const c1 = { x: cx + (2 / 3) * (qx - cx), y: cy + (2 / 3) * (qy - cy) };
      const c2 = { x: ax2 + (2 / 3) * (qx - ax2), y: ay2 + (2 / 3) * (qy - ay2) };
      if (cur.length) cur[cur.length - 1].hOut = c1;
      cur.push({ x: ax2, y: ay2, type: 'smooth', hIn: c2, hOut: null });
      cx = ax2; cy = ay2;
      lastCtrl = { x: qx, y: qy };
      lastCmd = cmd;
    } else if (cmd === 'A' || cmd === 'a') {
      const rx = readNumber(), ry = readNumber(), rot = readNumber();
      const largeArc = readFlag(), sweep = readFlag();
      const x2 = readNumber(), y2 = readNumber();
      const ax2 = cmd === 'a' ? cx + x2 : x2, ay2 = cmd === 'a' ? cy + y2 : y2;
      const segs = arcToCubicSegments(cx, cy, rx, ry, rot, largeArc, sweep, ax2, ay2);
      for (const seg of segs) {
        if (cur.length) cur[cur.length - 1].hOut = seg.c1;
        cur.push({ x: seg.end.x, y: seg.end.y, type: 'smooth', hIn: seg.c2, hOut: null });
      }
      cx = ax2; cy = ay2;
      lastCtrl = null;
      lastCmd = cmd;
    } else {
      break;
    }

    if (!hasMoreNumbers()) {
      cmd = '';
    }
  }
  closeCurrent();
  return contours;
}

/** Parse simple Illustrator <style> class fill rules (.st0{fill:#FFFFFF;}) */
function parseSvgStyleFills(svgEl: Element): Record<string, string> {
  const classFills: Record<string, string> = {};
  svgEl.querySelectorAll('style').forEach(st => {
    const css = st.textContent || '';
    const blockRe = /([^{}]+)\{([^{}]+)\}/g;
    let m: RegExpExecArray | null;
    while ((m = blockRe.exec(css)) !== null) {
      const selectors = m[1].split(',');
      const body = m[2];
      const fillMatch = body.match(/(?:^|;)\s*fill\s*:\s*([^;]+)/i);
      const dispNone = /display\s*:\s*none/i.test(body);
      if (!fillMatch && !dispNone) continue;
      const fillVal = dispNone ? 'none' : fillMatch![1].trim();
      selectors.forEach(sel => {
        const cls = sel.trim().match(/^\.([A-Za-z0-9_-]+)$/);
        if (cls) classFills[cls[1]] = fillVal;
      });
    }
  });
  return classFills;
}

function parseColorLuminance(rawFill: string | null): 'none' | 'white' | 'ink' {
  if (!rawFill) return 'ink';
  const f = rawFill.trim().toLowerCase();
  if (!f || f === 'black' || f === 'currentcolor') return 'ink';
  if (f === 'none' || f === 'transparent') return 'none';
  if (f === 'white') return 'white';
  const hex3 = f.match(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/);
  if (hex3) {
    const r = parseInt(hex3[1] + hex3[1], 16);
    const g = parseInt(hex3[2] + hex3[2], 16);
    const b = parseInt(hex3[3] + hex3[3], 16);
    return 0.299 * r + 0.587 * g + 0.114 * b > 235 ? 'white' : 'ink';
  }
  const hex6 = f.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/);
  if (hex6) {
    const r = parseInt(hex6[1], 16);
    const g = parseInt(hex6[2], 16);
    const b = parseInt(hex6[3], 16);
    return 0.299 * r + 0.587 * g + 0.114 * b > 235 ? 'white' : 'ink';
  }
  const rgb = f.match(/^rgba?\(\s*([\d.]+)%?\s*[,\s]\s*([\d.]+)%?\s*[,\s]\s*([\d.]+)%?(?:\s*[,/]\s*([\d.]+))?\s*\)$/);
  if (rgb) {
    const a = rgb[4] !== undefined ? Number(rgb[4]) : 1;
    if (a < 0.05) return 'none';
    const r = Number(rgb[1]), g = Number(rgb[2]), b = Number(rgb[3]);
    return 0.299 * r + 0.587 * g + 0.114 * b > 235 ? 'white' : 'ink';
  }
  return 'ink';
}

function makeEllipseBezierContour(cx: number, cy: number, rx: number, ry: number): Contour {
  const kx = rx * 0.55228475;
  const ky = ry * 0.55228475;
  return [
    { x: cx + rx, y: cy, type: 'smooth', hIn: { x: cx + rx, y: cy - ky }, hOut: { x: cx + rx, y: cy + ky } },
    { x: cx, y: cy + ry, type: 'smooth', hIn: { x: cx + kx, y: cy + ry }, hOut: { x: cx - kx, y: cy + ry } },
    { x: cx - rx, y: cy, type: 'smooth', hIn: { x: cx - rx, y: cy + ky }, hOut: { x: cx - rx, y: cy - ky } },
    { x: cx, y: cy - ry, type: 'smooth', hIn: { x: cx - kx, y: cy - ry }, hOut: { x: cx + kx, y: cy - ry } }
  ];
}

export interface ExtractedSvgDocument {
  /** Ink contours in SVG user coordinates (Y-down), with all <g>/element transforms applied and white backgrounds stripped! */
  contours: Contour[];
  viewBox: { x: number; y: number; w: number; h: number };
  skippedWhiteCount: number;
}

/**
 * Extract ALL vector contours from an Adobe Illustrator / Figma / Inkscape SVG document.
 * Handles nested `<g transform="...">`, CSS `<style>` fill classes, white Artboard background removal,
 * `<path>` (including S/s, T/t, A/a), `<polygon>`, `<polyline>`, `<rect>`, `<circle>`, `<ellipse>`.
 */
export function extractSvgDocumentContours(svgText: string): ExtractedSvgDocument | null {
  const parser = new DOMParser();
  const doc = parser.parseFromString(svgText, 'image/svg+xml');
  const svg = doc.querySelector('svg');
  if (!svg) return null;

  const classFills = parseSvgStyleFills(svg);
  const inkContours: Contour[] = [];
  const whiteContours: Contour[] = [];
  const allContoursFallback: Contour[] = [];
  let skippedWhiteCount = 0;

  const SKIP_TAGS = new Set(['defs', 'clippath', 'mask', 'symbol', 'pattern', 'marker', 'title', 'desc', 'metadata', 'style']);

  const isElementHidden = (el: Element): boolean => {
    const inlineStyle = el.getAttribute('style') || '';
    if (/display\s*:\s*none/i.test(inlineStyle) || /visibility\s*:\s*hidden/i.test(inlineStyle)) return true;
    if (el.getAttribute('display') === 'none' || el.getAttribute('visibility') === 'hidden') return true;
    const opAttr = el.getAttribute('opacity');
    if (opAttr !== null && Number(opAttr) < 0.05) return true;
    const clsAttr = el.getAttribute('class') || '';
    for (const c of clsAttr.split(/\s+/)) {
      if (c && classFills[c] === 'none' && el.tagName.toLowerCase() === 'g') return true;
    }
    return false;
  };

  const resolveFill = (el: Element, inheritedFill: string | null): string | null => {
    const inlineStyle = el.getAttribute('style') || '';
    const opAttr = el.getAttribute('fill-opacity');
    if (opAttr !== null && Number(opAttr) < 0.05) return 'none';

    const styleFill = inlineStyle.match(/(?:^|;)\s*fill\s*:\s*([^;]+)/i);
    if (styleFill) return styleFill[1].trim();
    const fillAttr = el.getAttribute('fill');
    if (fillAttr) return fillAttr.trim();
    const clsAttr = el.getAttribute('class') || '';
    for (const c of clsAttr.split(/\s+/)) {
      if (c && classFills[c]) return classFills[c];
    }
    return inheritedFill;
  };

  const applyMatToContour = (c: Contour, mat: Mat2D): Contour =>
    c.map((p): ContourPoint => {
      const mp = applyMat(mat, p);
      return {
        x: mp.x,
        y: mp.y,
        type: p.type,
        hIn: p.hIn ? applyMat(mat, p.hIn) : null,
        hOut: p.hOut ? applyMat(mat, p.hOut) : null
      };
    });

  const walk = (el: Element, parentMat: Mat2D, parentFill: string | null) => {
    const tag = el.tagName.toLowerCase();
    if (SKIP_TAGS.has(tag)) return;
    if (isElementHidden(el)) return;
    const mat = mulMat(parentMat, parseSvgTransformAttr(el.getAttribute('transform')));
    const fill = resolveFill(el, parentFill);
    const fillKind = parseColorLuminance(fill);
    if (fillKind === 'none' && tag !== 'svg' && tag !== 'g') return;

    const extracted: Contour[] = [];
    if (tag === 'path') {
      const d = el.getAttribute('d') || '';
      parseSvgPathToContours(d).forEach(c => { if (c.length >= 3) extracted.push(c); });
    } else if (tag === 'polygon' || tag === 'polyline') {
      const nums = (el.getAttribute('points') || '').trim().split(/[\s,]+/).map(Number);
      const pts: Contour = [];
      for (let i = 0; i + 1 < nums.length; i += 2) {
        if (!isNaN(nums[i]) && !isNaN(nums[i + 1])) pts.push(makeCornerPoint(nums[i], nums[i + 1]));
      }
      if (pts.length >= 3) extracted.push(pts);
    } else if (tag === 'rect') {
      const x = parseFloat(el.getAttribute('x') || '0') || 0;
      const y = parseFloat(el.getAttribute('y') || '0') || 0;
      const w = parseFloat(el.getAttribute('width') || '0') || 0;
      const h = parseFloat(el.getAttribute('height') || '0') || 0;
      if (w > 0 && h > 0) {
        extracted.push([
          makeCornerPoint(x, y),
          makeCornerPoint(x + w, y),
          makeCornerPoint(x + w, y + h),
          makeCornerPoint(x, y + h)
        ]);
      }
    } else if (tag === 'circle') {
      const cx = parseFloat(el.getAttribute('cx') || '0') || 0;
      const cy = parseFloat(el.getAttribute('cy') || '0') || 0;
      const r = parseFloat(el.getAttribute('r') || '0') || 0;
      if (r > 0) extracted.push(makeEllipseBezierContour(cx, cy, r, r));
    } else if (tag === 'ellipse') {
      const cx = parseFloat(el.getAttribute('cx') || '0') || 0;
      const cy = parseFloat(el.getAttribute('cy') || '0') || 0;
      const rx = parseFloat(el.getAttribute('rx') || '0') || 0;
      const ry = parseFloat(el.getAttribute('ry') || '0') || 0;
      if (rx > 0 && ry > 0) extracted.push(makeEllipseBezierContour(cx, cy, rx, ry));
    }

    if (extracted.length) {
      const transformed = extracted.map(c => applyMatToContour(c, mat));
      transformed.forEach(c => allContoursFallback.push(c));
      if (fillKind === 'white') {
        transformed.forEach(c => whiteContours.push(c));
      } else {
        transformed.forEach(c => inkContours.push(c));
      }
    }

    for (let i = 0; i < el.children.length; i++) {
      walk(el.children[i], mat, fill);
    }
  };

  walk(svg, IDENTITY_MAT, null);

  // Rescue white inner-counter holes (e.g. Illustrator Image Trace without "Ignore White" ticked!),
  // while cleanly stripping white Artboard backgrounds!
  if (inkContours.length > 0 && whiteContours.length > 0) {
    const inkInfos = inkContours.map(c => {
      const flat = flattenContour(c, 6);
      const b = getGlyphBounds([c])!;
      return { flat, b, area: Math.abs(polygonSignedArea(flat)) };
    });
    const inkGlobalB = getGlyphBounds(inkContours)!;

    for (const wc of whiteContours) {
      const wb = getGlyphBounds([wc]);
      if (!wb) { skippedWhiteCount++; continue; }
      if (wb.width >= inkGlobalB.width * 0.72 && wb.height >= inkGlobalB.height * 0.72) {
        skippedWhiteCount++;
        continue;
      }
      const wFlat = flattenContour(wc, 6);
      const wArea = Math.abs(polygonSignedArea(wFlat));
      if (wArea < 4) { skippedWhiteCount++; continue; }

      const isAlreadyDuplicate = inkInfos.some(
        inf =>
          Math.abs(inf.b.minX - wb.minX) < 2 &&
          Math.abs(inf.b.maxX - wb.maxX) < 2 &&
          Math.abs(inf.b.minY - wb.minY) < 2 &&
          Math.abs(inf.b.maxY - wb.maxY) < 2
      );
      if (isAlreadyDuplicate) { skippedWhiteCount++; continue; }

      const insideAnInkContour = inkInfos.some(inf => {
        if (inf.area <= wArea * 1.05) return false;
        if (wb.minX < inf.b.minX - 1 || wb.maxX > inf.b.maxX + 1 || wb.minY < inf.b.minY - 1 || wb.maxY > inf.b.maxY + 1) {
          return false;
        }
        const stride = Math.max(1, Math.floor(wFlat.length / 8));
        let hits = 0, tested = 0;
        for (let i = 0; i < wFlat.length; i += stride) {
          tested++;
          if (pointInPolygon(wFlat[i], inf.flat)) hits++;
        }
        return tested > 0 && hits / tested >= 0.75;
      });

      if (insideAnInkContour) {
        inkContours.push(wc);
      } else {
        skippedWhiteCount++;
      }
    }
  } else {
    skippedWhiteCount += whiteContours.length;
  }

  const finalContours = inkContours.length > 0 ? inkContours : allContoursFallback;
  if (!finalContours.length) return null;

  const b = getGlyphBounds(finalContours)!;
  const vbRaw = (svg.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
  let viewBox = { x: b.minX - 10, y: b.minY - 10, w: b.width + 20, h: b.height + 20 };
  if (vbRaw.length === 4 && vbRaw.every(isFinite) && vbRaw[2] > 0 && vbRaw[3] > 0) {
    viewBox = { x: vbRaw[0], y: vbRaw[1], w: vbRaw[2], h: vbRaw[3] };
  }

  // Also strip any giant background rectangle matching >= 92% of the entire SVG viewBox!
  const filtered = finalContours.filter(c => {
    const cb = getGlyphBounds([c]);
    if (!cb) return false;
    const isFullBgRect =
      c.length === 4 &&
      cb.width >= viewBox.w * 0.92 &&
      cb.height >= viewBox.h * 0.92 &&
      finalContours.length > 1;
    if (isFullBgRect) {
      skippedWhiteCount++;
      return false;
    }
    return true;
  });

  const outContours = filtered.length > 0 ? filtered : finalContours;
  return { contours: outContours, viewBox, skippedWhiteCount };
}

export function parseSvgStringToGlyph(svgText: string, meta: Pick<FontMeta, 'capHeight'>): GlyphData | null {
  const doc = extractSvgDocumentContours(svgText);
  if (!doc || !doc.contours.length) return null;

  const b = getGlyphBounds(doc.contours);
  if (!b || b.height < 0.001) return null;
  const targetH = meta.capHeight || 720;
  const s = targetH / b.height;
  const lsb = 40;
  const mapPt = (px: number, py: number) => ({
    x: Math.round((px - b.minX) * s + lsb),
    y: Math.round((b.maxY - py) * s)
  });

  const rawContours: Contour[] = doc.contours.map(c =>
    c.map((p): ContourPoint => {
      const mp = mapPt(p.x, p.y);
      return {
        x: mp.x,
        y: mp.y,
        type: p.type,
        hIn: p.hIn ? mapPt(p.hIn.x, p.hIn.y) : null,
        hOut: p.hOut ? mapPt(p.hOut.x, p.hOut.y) : null
      };
    })
  );
  const contours = normalizeContoursForCFF(rawContours);
  if (!contours.length) return null;

  return {
    contours,
    advanceWidth: Math.max(120, Math.round(b.width * s + lsb * 2))
  };
}

export function buildSingleGlyphSvg(key: string, glyph: GlyphData, meta: FontMeta): { svg: string; filename: string } {
  const upm = meta.upm || 1000;
  const asc = meta.ascender || 800;
  const d = contoursToSvgPathD(glyph.contours, asc);
  const svg = `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${glyph.advanceWidth} ${upm}">\n  <path d="${d}" fill="#000000" fill-rule="nonzero"/>\n</svg>`;
  const def = GLYPH_DEF_MAP[key];
  const filename = (def ? def.name : 'glyph') + '.svg';
  return { svg, filename };
}
