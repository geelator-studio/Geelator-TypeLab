import type {
  CandidateScope,
  FontMeta,
  GlyphData,
  LabelMode,
  LearnedTemplateBank,
  PresetGroupId,
  RecognitionSummary,
  RowMeta,
  RowRole,
  SerializedTemplate,
  SlicerBox,
  SlicerSettings
} from '../types/studio';
import { getBinaryMask } from './cca';
import { countNodes, drawContoursOnCanvas, getGlyphBounds, median, normalizeContoursForCFF } from './geometry';
import { GROUP_TOKENS, parseTargetSequence, tokensForRowRole } from './presets';
import {
  EXTRA_SYMBOL_NAMES,
  GLYPH_DEFS,
  isLigatureLabel,
  PUNCT_NAMES,
  resolveTargetBoxKey
} from './registry';

export const REC_N = 32;
export const REC_STORAGE_KEY = 'svgfs.recTemplates.v1';
export const REC_MAX_LEARNED_PER_CHAR = 3;
export const REC_UNKNOWN_COST_REF = 1.35;
export const REC_UNKNOWN_COST_CAL = 1.1;
export const REC_CONF_GREEN = 0.6;
export const REC_CONF_AMBER = 0.3;

const REC_REF_VARIANTS = [
  { font: 'bold 150px Arial, Helvetica, sans-serif', sx: 1 },
  { font: 'bold 150px Arial, Helvetica, sans-serif', sx: 0.62 },
  { font: '150px Impact, "Arial Black", sans-serif', sx: 0.8 },
  { font: '800 150px Inter, Arial, sans-serif', sx: 0.66 },
  { font: '700 150px "JetBrains Mono", "Courier New", monospace', sx: 0.72 },
  { font: 'bold 150px Verdana, sans-serif', sx: 0.6 }
];

export interface InkAnalysis {
  inkX0: number;
  inkX1: number;
  inkY0: number;
  inkY1: number;
  iw: number;
  ih: number;
  density: number;
  slant: number;
  comps: number;
  holes: number;
  holeCy: number;
  grid: Float32Array;
}

export interface BoxInkCache extends Partial<InkAnalysis> {
  key: string;
  img: HTMLCanvasElement;
  empty: boolean;
  sheetTop?: number;
  sheetBottom?: number;
}

export interface ShapeFeature {
  G: Float32Array;
  Z: Float32Array;
  P: Float32Array;
  DT: Float32Array;
  inkIdx: Int32Array;
  logAspect: number;
  density: number;
  slant: number;
  comps: number;
  holes: number;
  holeCy: number;
  hRel: number;
  t: number;
  b: number;
  source: 'box' | 'learned' | 'project' | 'ref';
  isLig: boolean;
}

export interface CandidateSpec {
  token: string;
  key: string;
  isLig: boolean;
}

interface RowRef {
  top: number;
  bottom: number;
  h: number;
  maxBottom: number;
}

const recCache = {
  ref: new Map<string, ShapeFeature | null>(),
  refRow: new Map<number, { top: number; bottom: number }>(),
  project: new Map<string, { sig: string; f: ShapeFeature | null }>(),
  learned: new Map<string, ShapeFeature>()
};

export function clearProjectTemplateCache(key?: string): void {
  if (key) recCache.project.delete(key);
  else recCache.project.clear();
}

export function clearLearnedTemplateCache(): void {
  recCache.learned.clear();
}

export function recTokenKey(token: string): string | null {
  const t = (token || '').trim();
  if (!t) return null;
  return resolveTargetBoxKey(t);
}

// --- Mask analysis: 8-connected components, 4-connected holes, moments, 32x32 grid ---
export function recAnalyzeMask(
  mask: Uint8Array,
  w: number,
  h: number,
  core: { x0: number; x1: number; y0: number; y1: number }
): InkAnalysis | null {
  const total = w * h;
  const lab = new Int32Array(total);
  const stack = new Int32Array(total);
  const comps: Array<{ id: number; area: number; x0: number; x1: number; y0: number; y1: number; cx: number; cy: number }> = [];
  let nid = 0;

  for (let i = 0; i < total; i++) {
    if (!mask[i] || lab[i]) continue;
    nid++;
    let top = 0;
    stack[top++] = i;
    lab[i] = nid;
    let area = 0, x0 = w, x1 = -1, y0 = h, y1 = -1, sx = 0, sy = 0;
    while (top > 0) {
      const cur = stack[--top];
      const cy = (cur / w) | 0, cx = cur - cy * w;
      area++; sx += cx; sy += cy;
      if (cx < x0) x0 = cx; if (cx > x1) x1 = cx;
      if (cy < y0) y0 = cy; if (cy > y1) y1 = cy;
      for (let dy = -1; dy <= 1; dy++) {
        const ny = cy + dy;
        if (ny < 0 || ny >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const nx = cx + dx;
          if (nx < 0 || nx >= w) continue;
          const n = ny * w + nx;
          if (mask[n] && !lab[n]) { lab[n] = nid; stack[top++] = n; }
        }
      }
    }
    comps.push({ id: nid, area, x0, x1, y0, y1, cx: sx / area, cy: sy / area });
  }
  if (!comps.length) return null;

  const maxA = Math.max(...comps.map(c => c.area));
  const kx0 = Math.max(0, core.x0 - 1), kx1 = Math.min(w, core.x1 + 1);
  const ky0 = Math.max(0, core.y0 - 1), ky1 = Math.min(h, core.y1 + 1);
  let kept = comps.filter(
    c => c.area >= Math.max(3, maxA * 0.015) && c.cx >= kx0 && c.cx <= kx1 && c.cy >= ky0 && c.cy <= ky1
  );
  if (!kept.length) kept = comps.filter(c => c.area === maxA);
  const keepFlag = new Uint8Array(nid + 1);
  kept.forEach(c => { keepFlag[c.id] = 1; });

  let X0 = w, X1 = -1, Y0 = h, Y1 = -1, inkArea = 0;
  kept.forEach(c => {
    if (c.x0 < X0) X0 = c.x0; if (c.x1 > X1) X1 = c.x1;
    if (c.y0 < Y0) Y0 = c.y0; if (c.y1 > Y1) Y1 = c.y1;
    inkArea += c.area;
  });
  const iw = X1 - X0 + 1, ih = Y1 - Y0 + 1;
  const ink = new Uint8Array(iw * ih);
  let n = 0, sX = 0, sY = 0, sXX = 0, sYY = 0, sXY = 0;
  for (let y = Y0; y <= Y1; y++) {
    for (let x = X0; x <= X1; x++) {
      const l = lab[y * w + x];
      if (l && keepFlag[l]) {
        const lx = x - X0, ly = y - Y0;
        ink[ly * iw + lx] = 1;
        n++; sX += lx; sY += ly; sXX += lx * lx; sYY += ly * ly; sXY += lx * ly;
      }
    }
  }
  const mx = sX / n, my = sY / n;
  const vx = sXX / n - mx * mx, vy = sYY / n - my * my, cov = sXY / n - mx * my;
  const slant = vx > 1e-6 && vy > 1e-6 ? cov / Math.sqrt(vx * vy) : 0;
  const compCount = kept.filter(c => c.area >= inkArea * 0.04).length;

  // Holes: background regions not connected (4-conn) to bbox border
  const bg = new Uint8Array(iw * ih);
  let top = 0;
  const pushBg = (i: number) => { if (!ink[i] && !bg[i]) { bg[i] = 1; stack[top++] = i; } };
  for (let x = 0; x < iw; x++) { pushBg(x); pushBg((ih - 1) * iw + x); }
  for (let y = 0; y < ih; y++) { pushBg(y * iw); pushBg(y * iw + iw - 1); }
  while (top > 0) {
    const cur = stack[--top];
    const cy = (cur / iw) | 0, cx = cur - cy * iw;
    if (cx > 0) pushBg(cur - 1);
    if (cx + 1 < iw) pushBg(cur + 1);
    if (cy > 0) pushBg(cur - iw);
    if (cy + 1 < ih) pushBg(cur + iw);
  }
  const minHole = Math.max(3, iw * ih * 0.004);
  let holes = 0, holeArea = 0, holeCySum = 0;
  for (let i = 0; i < iw * ih; i++) {
    if (ink[i] || bg[i]) continue;
    let area = 0, sumY = 0;
    top = 0; bg[i] = 1; stack[top++] = i;
    while (top > 0) {
      const cur = stack[--top];
      const cy = (cur / iw) | 0, cx = cur - cy * iw;
      area++; sumY += cy;
      if (cx > 0) pushBg(cur - 1);
      if (cx + 1 < iw) pushBg(cur + 1);
      if (cy > 0) pushBg(cur - iw);
      if (cy + 1 < ih) pushBg(cur + iw);
    }
    if (area >= minHole) {
      holes++;
      holeArea += area;
      holeCySum += ((sumY / area) / Math.max(1, ih - 1)) * area;
    }
  }

  return {
    inkX0: X0,
    inkX1: X1 + 1,
    inkY0: Y0,
    inkY1: Y1 + 1,
    iw,
    ih,
    density: n / (iw * ih),
    slant,
    comps: compCount,
    holes,
    holeCy: holes ? holeCySum / holeArea : 0.5,
    grid: recNormalizeGrid(ink, iw, ih)
  };
}

export function recNormalizeGrid(ink: Uint8Array, iw: number, ih: number): Float32Array {
  const N = REC_N;
  let sx = N / iw, sy = N / ih;
  if (sx > sy * 3) sx = sy * 3;
  if (sy > sx * 3) sy = sx * 3;
  const ox = (N - iw * sx) / 2, oy = (N - ih * sy) / 2;
  const G = new Float32Array(N * N);
  const SS = 3;
  for (let gy = 0; gy < N; gy++) {
    for (let gx = 0; gx < N; gx++) {
      let acc = 0;
      for (let sj = 0; sj < SS; sj++) {
        const iy = Math.floor((gy + (sj + 0.5) / SS - oy) / sy);
        if (iy < 0 || iy >= ih) continue;
        for (let si = 0; si < SS; si++) {
          const ix = Math.floor((gx + (si + 0.5) / SS - ox) / sx);
          if (ix >= 0 && ix < iw && ink[iy * iw + ix]) acc++;
        }
      }
      G[gy * N + gx] = acc / (SS * SS);
    }
  }
  return G;
}

export function recDeriveGridFeatures(G: Float32Array): {
  Z: Float32Array;
  P: Float32Array;
  DT: Float32Array;
  inkIdx: Int32Array;
} {
  const N = REC_N;
  const B = new Uint8Array(N * N);
  let any = false, maxI = 0;
  for (let i = 0; i < N * N; i++) {
    if (G[i] >= 0.4) { B[i] = 1; any = true; }
    if (G[i] > G[maxI]) maxI = i;
  }
  if (!any) B[maxI] = 1;

  const Z = new Float32Array(64);
  for (let zy = 0; zy < 8; zy++) {
    for (let zx = 0; zx < 8; zx++) {
      let s = 0;
      for (let y = zy * 4; y < zy * 4 + 4; y++) for (let x = zx * 4; x < zx * 4 + 4; x++) s += G[y * N + x];
      Z[zy * 8 + zx] = s / 16;
    }
  }

  const P = new Float32Array(64);
  for (let k = 0; k < 16; k++) {
    let left = N, right = N, topP = N, bottom = N;
    for (let r = k * 2; r < k * 2 + 2; r++) {
      for (let x = 0; x < N; x++) if (B[r * N + x]) { left = Math.min(left, x); break; }
      for (let x = N - 1; x >= 0; x--) if (B[r * N + x]) { right = Math.min(right, N - 1 - x); break; }
    }
    for (let c = k * 2; c < k * 2 + 2; c++) {
      for (let y = 0; y < N; y++) if (B[y * N + c]) { topP = Math.min(topP, y); break; }
      for (let y = N - 1; y >= 0; y--) if (B[y * N + c]) { bottom = Math.min(bottom, N - 1 - y); break; }
    }
    P[k] = left / N; P[16 + k] = right / N; P[32 + k] = topP / N; P[48 + k] = bottom / N;
  }

  const INF = 1e6;
  const DT = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) DT[i] = B[i] ? 0 : INF;
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const i = y * N + x;
      let d = DT[i];
      if (x > 0) d = Math.min(d, DT[i - 1] + 3);
      if (y > 0) {
        d = Math.min(d, DT[i - N] + 3);
        if (x > 0) d = Math.min(d, DT[i - N - 1] + 4);
        if (x + 1 < N) d = Math.min(d, DT[i - N + 1] + 4);
      }
      DT[i] = d;
    }
  }
  for (let y = N - 1; y >= 0; y--) {
    for (let x = N - 1; x >= 0; x--) {
      const i = y * N + x;
      let d = DT[i];
      if (x + 1 < N) d = Math.min(d, DT[i + 1] + 3);
      if (y + 1 < N) {
        d = Math.min(d, DT[i + N] + 3);
        if (x + 1 < N) d = Math.min(d, DT[i + N + 1] + 4);
        if (x > 0) d = Math.min(d, DT[i + N - 1] + 4);
      }
      DT[i] = d;
    }
  }
  const inkIdx: number[] = [];
  for (let i = 0; i < N * N; i++) {
    DT[i] /= 3;
    if (B[i]) inkIdx.push(i);
  }
  return { Z, P, DT, inkIdx: Int32Array.from(inkIdx) };
}

export function recBuildFeature(
  res: InkAnalysis,
  ref: { top: number; bottom: number } | null | undefined,
  inkTop: number,
  inkBottom: number,
  source: ShapeFeature['source'],
  isLig: boolean
): ShapeFeature {
  const d = recDeriveGridFeatures(res.grid);
  const refTop = ref ? ref.top : inkTop;
  const rowH = Math.max(4, ref ? ref.bottom - ref.top : res.ih);
  return {
    G: res.grid,
    Z: d.Z,
    P: d.P,
    DT: d.DT,
    inkIdx: d.inkIdx,
    logAspect: Math.log(res.ih / res.iw),
    density: res.density,
    slant: res.slant,
    comps: res.comps,
    holes: res.holes,
    holeCy: res.holeCy,
    hRel: res.ih / rowH,
    t: (inkTop - refTop) / rowH,
    b: (inkBottom - refTop) / rowH,
    source,
    isLig
  };
}

export function recCompare(f: ShapeFeature, t: ShapeFeature): number {
  let dZ = 0, dP = 0;
  for (let i = 0; i < 64; i++) {
    dZ += Math.abs(f.Z[i] - t.Z[i]);
    dP += Math.abs(f.P[i] - t.P[i]);
  }
  dZ /= 64;
  dP /= 64;
  let c1 = 0, c2 = 0;
  for (let i = 0; i < f.inkIdx.length; i++) c1 += t.DT[f.inkIdx[i]];
  for (let i = 0; i < t.inkIdx.length; i++) c2 += f.DT[t.inkIdx[i]];
  c1 /= Math.max(1, f.inkIdx.length);
  c2 /= Math.max(1, t.inkIdx.length);
  const dC = ((c1 + c2) * 0.5) / (REC_N * 0.25);

  const strong = t.source !== 'ref';
  const wHole = strong ? 0.45 : 0.22;
  const wComp = t.isLig ? (strong ? 0.2 : 0) : strong ? 0.3 : 0.12;
  const wPos = strong ? 0.6 : 0.35;
  const wA = strong ? 0.35 : 0.22;

  const dA = Math.min(2, Math.abs(f.logAspect - t.logAspect));
  const dH = Math.min(1.5, Math.abs(f.hRel - t.hRel));
  const dPos = Math.min(1.5, (Math.abs(f.t - t.t) + Math.abs(f.b - t.b)) * 0.5);
  const dS = Math.abs(f.slant - t.slant);
  const dD = Math.abs(f.density - t.density);
  let topo =
    wHole * Math.min(2, Math.abs(f.holes - t.holes)) +
    wComp * Math.min(2, Math.abs(f.comps - t.comps));
  if (f.holes > 0 && t.holes > 0) topo += 0.25 * Math.abs(f.holeCy - t.holeCy);

  return 1.0 * dZ + 0.8 * dP + 0.8 * dC + wA * dA + 0.5 * dH + wPos * dPos + 0.3 * dS + 0.3 * dD + topo + (strong ? 0 : 0.04);
}

// --- Template rendering & caching ---
function recRenderTextMask(text: string, vi: number): { res: InkAnalysis | null; baseline: number } {
  const v = REC_REF_VARIANTS[vi];
  const W = Math.ceil(180 + text.length * 150 * v.sx), H = 270, baseline = 195;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#000000';
  ctx.font = v.font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.save();
  ctx.translate(W / 2, baseline);
  ctx.scale(v.sx, 1);
  ctx.fillText(text, 0, 0);
  ctx.restore();
  const mask = getBinaryMask(ctx, W, H, 128, false);
  return { res: recAnalyzeMask(mask, W, H, { x0: 0, x1: W, y0: 0, y1: H }), baseline };
}

function recRefRow(vi: number): { top: number; bottom: number } {
  if (recCache.refRow.has(vi)) return recCache.refRow.get(vi)!;
  const r = recRenderTextMask('H', vi);
  const row = r.res ? { top: r.res.inkY0, bottom: r.baseline } : { top: r.baseline - 108, bottom: r.baseline };
  recCache.refRow.set(vi, row);
  return row;
}

export function recRefTemplate(cand: CandidateSpec, vi: number): ShapeFeature | null {
  const key = vi + '|' + cand.token;
  if (recCache.ref.has(key)) return recCache.ref.get(key)!;
  const r = recRenderTextMask(cand.token, vi);
  const f = r.res ? recBuildFeature(r.res, recRefRow(vi), r.res.inkY0, r.res.inkY1, 'ref', cand.isLig) : null;
  recCache.ref.set(key, f);
  return f;
}

function recProjectTemplate(cand: CandidateSpec, glyphs: Record<string, GlyphData>, meta: FontMeta): ShapeFeature | null {
  const g = glyphs[cand.key];
  if (!g || !g.contours || !g.contours.length) return null;
  const b = getGlyphBounds(g.contours);
  if (!b) return null;
  const capH = meta.capHeight || 720;
  const sig = `${countNodes(g.contours)}|${b.minX},${b.maxX},${b.minY},${b.maxY}|${capH}`;
  const cached = recCache.project.get(cand.key);
  if (cached && cached.sig === sig) return cached.f;

  const s = 160 / capH, pad = 20;
  const minY = Math.min(b.minY, 0), maxY = Math.max(b.maxY, capH);
  const W = Math.max(8, Math.ceil((b.maxX - b.minX) * s + pad * 2));
  const H = Math.max(8, Math.ceil((maxY - minY) * s + pad * 2));
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#000000';
  drawContoursOnCanvas(ctx, normalizeContoursForCFF(g.contours), (fx, fy) => ({
    x: (fx - b.minX) * s + pad,
    y: (maxY - fy) * s + pad
  }));
  ctx.fill('nonzero');
  const mask = getBinaryMask(ctx, W, H, 128, false);
  const res = recAnalyzeMask(mask, W, H, { x0: 0, x1: W, y0: 0, y1: H });
  const row = { top: (maxY - capH) * s + pad, bottom: maxY * s + pad };
  const f = res ? recBuildFeature(res, row, res.inkY0, res.inkY1, 'project', cand.isLig) : null;
  recCache.project.set(cand.key, { sig, f });
  return f;
}

export function recSerializeFeature(f: ShapeFeature): SerializedTemplate {
  let g = '';
  for (let i = 0; i < f.G.length; i++) g += Math.max(0, Math.min(15, Math.round(f.G[i] * 15))).toString(16);
  return {
    g,
    s: [f.logAspect, f.density, f.slant, f.comps, f.holes, f.holeCy, f.hRel, f.t, f.b].map(v => +(+v).toFixed(4))
  };
}

export function recDeserializeTemplate(ser: SerializedTemplate, cand: CandidateSpec): ShapeFeature | null {
  if (!ser || typeof ser.g !== 'string' || ser.g.length !== REC_N * REC_N || !Array.isArray(ser.s) || ser.s.length < 9) {
    return null;
  }
  const ck = cand.key + '|' + ser.s.join(',') + '|' + ser.g;
  if (recCache.learned.has(ck)) return recCache.learned.get(ck)!;
  const G = new Float32Array(REC_N * REC_N);
  for (let i = 0; i < G.length; i++) G[i] = parseInt(ser.g[i], 16) / 15;
  const d = recDeriveGridFeatures(G);
  const [logAspect, density, slant, comps, holes, holeCy, hRel, t, b] = ser.s;
  const f: ShapeFeature = {
    G, Z: d.Z, P: d.P, DT: d.DT, inkIdx: d.inkIdx,
    logAspect, density, slant, comps, holes, holeCy, hRel, t, b,
    source: 'learned',
    isLig: cand.isLig
  };
  recCache.learned.set(ck, f);
  return f;
}

export interface TemplateContext {
  learned: LearnedTemplateBank;
  glyphs: Record<string, GlyphData>;
  meta: FontMeta;
  useProject: boolean;
  disableLearned?: boolean;
  disableProject?: boolean;
}

export function recGetTemplatesFor(cand: CandidateSpec, ctx: TemplateContext): ShapeFeature[] {
  const out: ShapeFeature[] = [];
  if (!ctx.disableLearned) {
    (ctx.learned[cand.key] || []).forEach(ser => {
      const f = recDeserializeTemplate(ser, cand);
      if (f) out.push(f);
    });
  }
  if (ctx.useProject && !ctx.disableProject && ctx.glyphs[cand.key]) {
    const f = recProjectTemplate(cand, ctx.glyphs, ctx.meta);
    if (f) out.push(f);
  }
  REC_REF_VARIANTS.forEach((_v, vi) => {
    const f = recRefTemplate(cand, vi);
    if (f) out.push(f);
  });
  return out;
}

export function tokensToCandidates(tokens: string[]): CandidateSpec[] {
  const out: CandidateSpec[] = [];
  const seen = new Set<string>();
  tokens.forEach(tok => {
    const t = (tok || '').trim();
    if (!t) return;
    const key = recTokenKey(t);
    if (!key || seen.has(key)) return;
    seen.add(key);
    out.push({ token: t.startsWith('lig_') ? t.slice(4) : t, key, isLig: isLigatureLabel(t) });
  });
  return out;
}

export function getAllCatalogTokens(): string[] {
  return [
    ...GROUP_TOKENS.numbers,
    ...GROUP_TOKENS.upper,
    ...GROUP_TOKENS.lower,
    ...Object.keys(PUNCT_NAMES),
    ...Object.keys(EXTRA_SYMBOL_NAMES).slice(0, 2),
    ...GLYPH_DEFS.filter(d => d.category === 'ligatures').map(d => d.ligatureSeq || d.label)
  ];
}

// --- Per-box ink extraction & row-relative feature computation ---
export function recExtractBoxInk(offCanvas: HTMLCanvasElement, box: SlicerBox, settings: SlicerSettings): BoxInkCache {
  const imgW = offCanvas.width, imgH = offCanvas.height;
  const bx = Math.max(0, Math.floor(box.x)), by = Math.max(0, Math.floor(box.y));
  const bw = Math.max(1, Math.min(imgW - bx, Math.ceil(box.w)));
  const bh = Math.max(1, Math.min(imgH - by, Math.ceil(box.h)));
  const thresh = settings.thresh || 180;
  const invert = settings.invert;
  const key = [bx, by, bw, bh, thresh, invert ? 1 : 0, box.rawLeft ?? '', box.rawRight ?? '', box.rawTop ?? '', box.rawBottom ?? ''].join(',');
  const prev = box._recInk as BoxInkCache | undefined;
  if (prev && prev.key === key && prev.img === offCanvas) return prev;

  const crop = document.createElement('canvas');
  crop.width = bw;
  crop.height = bh;
  const cctx = crop.getContext('2d', { willReadFrequently: true })!;
  cctx.drawImage(offCanvas, bx, by, bw, bh, 0, 0, bw, bh);
  const mask = getBinaryMask(cctx, bw, bh, thresh, invert);
  const core = {
    x0: Math.max(0, (box.rawLeft ?? box.x) - bx),
    x1: Math.min(bw, (box.rawRight ?? box.x + box.w) - bx),
    y0: Math.max(0, (box.rawTop ?? box.y) - by),
    y1: Math.min(bh, (box.rawBottom ?? box.y + box.h) - by)
  };
  const res = recAnalyzeMask(mask, bw, bh, core);
  const out: BoxInkCache = res
    ? Object.assign({}, res, { key, img: offCanvas, empty: false, sheetTop: by + res.inkY0, sheetBottom: by + res.inkY1 })
    : { key, img: offCanvas, empty: true };
  box._recInk = out;
  return out;
}

export function recComputeBoxFeatures(
  offCanvas: HTMLCanvasElement,
  boxes: SlicerBox[],
  settings: SlicerSettings,
  rowRoles?: Map<number, RowRole>
): Array<ShapeFeature | null> {
  const inks = boxes.map(b => recExtractBoxInk(offCanvas, b, settings));
  const rows = new Map<number, BoxInkCache[]>();
  boxes.forEach((b, i) => {
    const ink = inks[i];
    if (!ink || ink.empty) return;
    const r = b.rowIndex ?? 0;
    if (!rows.has(r)) rows.set(r, []);
    rows.get(r)!.push(ink);
  });

  const rowRef = new Map<number, RowRef>();
  const heights: number[] = [];
  rows.forEach((list, r) => {
    const maxH = Math.max(...list.map(k => k.ih!));
    const tall = list.filter(k => k.ih! >= maxH * 0.55);
    const top = median(tall.map(k => k.sheetTop!));
    const bottom = median(tall.map(k => k.sheetBottom!));
    const ref: RowRef = {
      top,
      bottom,
      h: Math.max(4, bottom - top),
      maxBottom: Math.max(...list.map(k => k.sheetBottom!))
    };
    rowRef.set(r, ref);
    if (list.length >= 2 && (!rowRoles || rowRoles.get(r) !== 'ignore')) {
      heights.push(ref.h);
    }
  });
  if (heights.length) {
    const sortedH = [...heights].sort((a, b) => a - b);
    const globalH = sortedH[Math.min(sortedH.length - 1, Math.floor(sortedH.length * 0.75))];
    rowRef.forEach((ref, r) => {
      // Only borrow sheet-wide height for rows that are purely short symbols AND not intentionally scaled down punct rows
      const role = rowRoles?.get(r);
      if (role !== 'punct' && ref.h < globalH * 0.6) {
        ref.bottom = ref.maxBottom;
        ref.top = ref.bottom - globalH;
        ref.h = globalH;
      }
    });
  }

  return boxes.map((b, i) => {
    const ink = inks[i];
    if (!ink || ink.empty) { b._recFeat = null; return null; }
    const f = recBuildFeature(ink as InkAnalysis, rowRef.get(b.rowIndex ?? 0), ink.sheetTop!, ink.sheetBottom!, 'box', false);
    b._recFeat = f;
    return f;
  });
}

// --- Hungarian assignment (rows <= cols), O(n^2 m) ---
export function hungarianAssign(cost: number[][]): number[] {
  const n = cost.length;
  if (!n) return [];
  const m = cost[0].length;
  const INF = 1e18;
  const u = new Float64Array(n + 1), v = new Float64Array(m + 1);
  const p = new Int32Array(m + 1), way = new Int32Array(m + 1);
  for (let i = 1; i <= n; i++) {
    p[0] = i;
    let j0 = 0;
    const minv = new Float64Array(m + 1).fill(INF);
    const used = new Uint8Array(m + 1);
    do {
      used[j0] = 1;
      const i0 = p[j0];
      let delta = INF, j1 = 0;
      for (let j = 1; j <= m; j++) {
        if (used[j]) continue;
        const cur = cost[i0 - 1][j - 1] - u[i0] - v[j];
        if (cur < minv[j]) { minv[j] = cur; way[j] = j0; }
        if (minv[j] < delta) { delta = minv[j]; j1 = j; }
      }
      for (let j = 0; j <= m; j++) {
        if (used[j]) { u[p[j]] += delta; v[j] -= delta; }
        else minv[j] -= delta;
      }
      j0 = j1;
    } while (p[j0] !== 0);
    do { const j1 = way[j0]; p[j0] = p[j1]; j0 = j1; } while (j0);
  }
  const ans = new Array<number>(n).fill(-1);
  for (let j = 1; j <= m; j++) if (p[j]) ans[p[j] - 1] = j - 1;
  return ans;
}

export interface RecognizeOptions {
  offCanvas: HTMLCanvasElement;
  boxes: SlicerBox[];
  rowMeta: RowMeta[];
  targetSeq: string;
  settings: SlicerSettings;
  templateCtx: TemplateContext;
}

/**
 * Group-Scoped Hungarian Shape Recognition:
 * - Ignored rows (e.g. "GRANITE RIOT" title header) are cleared & skipped.
 * - Rows with explicit RowRoles (upper / lower / numbers / punct / ligatures) are solved cleanly per role group
 *   so O/o/0 and I/l/1/| never clash on Full Specimen sheets!
 * - Mixed rows are solved against the target sequence (or full catalog if scope === 'all') with overflow fallback.
 */
export function recognizeBoxesByShape(opts: RecognizeOptions): RecognitionSummary {
  const t0 = performance.now();
  const { offCanvas, boxes, rowMeta, targetSeq, settings, templateCtx } = opts;
  const mode: LabelMode = settings.labelMode;
  const scope: CandidateScope = settings.candidateScope;

  if (!boxes.length) {
    return {
      mode, total: 0, active: 0, ignored: 0, green: 0, amber: 0, red: 0, unknown: 0,
      locked: 0, missing: [], extraDetected: [], candCount: 0, elapsedMs: 0
    };
  }

  const roleByRow = new Map<number, RowRole>();
  rowMeta.forEach(rm => roleByRow.set(rm.rowIndex, rm.role));

  const feats = recComputeBoxFeatures(offCanvas, boxes, settings, roleByRow);
  const seqTokens = parseTargetSequence(targetSeq);
  const seqIndex = new Map<string, number>();
  seqTokens.forEach((tok, i) => {
    const k = recTokenKey(tok);
    if (k && !seqIndex.has(k)) seqIndex.set(k, i);
  });

  // Separate ignored rows, locked boxes, and free boxes grouped by RowRole
  let ignored = 0;
  let lockedCount = 0;
  const lockedKeys = new Set<string>();
  const roleGroups = new Map<Exclude<RowRole, 'ignore'>, number[]>();

  boxes.forEach((b, idx) => {
    const role = roleByRow.get(b.rowIndex ?? 0) || 'mixed';
    if (role === 'ignore') {
      ignored++;
      if (!b.locked) {
        b.char = '';
        b.charSource = null;
        b.confidence = null;
        b.candidates = [];
      }
      return;
    }
    if (b.locked && (b.char || '').trim()) {
      lockedCount++;
      const k = recTokenKey(b.char);
      if (k) lockedKeys.add(k);
      return;
    }
    const gKey = scope === 'all' ? 'mixed' : role;
    if (!roleGroups.has(gKey)) roleGroups.set(gKey, []);
    roleGroups.get(gKey)!.push(idx);
  });

  const globalUsedKeys = new Set<string>(lockedKeys);
  const allMissing: string[] = [];
  const allExtras: string[] = [];
  let green = 0, amber = 0, red = 0, unknown = 0, totalCands = 0;

  // Solve each role group independently (e.g., upper rows vs A-Z, lower rows vs a-z, numbers vs 0-9, punct vs 32 symbols)
  roleGroups.forEach((groupBoxIndices, groupRole) => {
    const rawTokens =
      scope === 'all'
        ? [...seqTokens, ...getAllCatalogTokens()]
        : tokensForRowRole(groupRole, seqTokens);
    const allGroupCands = tokensToCandidates(rawTokens);
    const freeCands = allGroupCands.filter(c => !globalUsedKeys.has(c.key));
    totalCands += freeCands.length;

    const tplBank = freeCands.map(c => recGetTemplatesFor(c, templateCtx));
    const n = groupBoxIndices.length;
    const m = freeCands.length;

    const costRows = groupBoxIndices.map((bi, localPos) => {
      const f = feats[bi];
      const row = new Array<number>(m);
      for (let j = 0; j < m; j++) {
        let best = 9;
        if (f) {
          for (const t of tplBank[j]) {
            const c = recCompare(f, t);
            if (c < best) best = c;
          }
        }
        if (mode === 'hybrid' && f) {
          const refPos = groupRole === 'mixed'
            ? (seqIndex.get(freeCands[j].key) ?? localPos)
            : j;
          const boxPos = groupRole === 'mixed' ? bi : localPos;
          best += 0.06 * Math.min(1, Math.abs(refPos - boxPos) / 2);
        }
        row[j] = best;
      }
      return row;
    });

    const hasStrong = tplBank.some(list => list.some(t => t.source !== 'ref'));
    const unknownCost = hasStrong ? REC_UNKNOWN_COST_CAL : REC_UNKNOWN_COST_REF;
    const matrix = costRows.map(row => row.concat(new Array<number>(n).fill(unknownCost)));
    const assign = n ? hungarianAssign(matrix) : [];

    const groupUsedKeys = new Set<string>();
    const overflowIdx: number[] = [];

    groupBoxIndices.forEach((bi, rowI) => {
      const b = boxes[bi];
      const row = costRows[rowI];
      const j = assign[rowI];
      b.charSource = 'shape';
      b.candidates = row
        .map((c, jj) => ({ jj, c }))
        .filter(r => r.c < 9)
        .sort((a, b2) => a.c - b2.c)
        .slice(0, 3)
        .map(r => ({ char: freeCands[r.jj].token, cost: +r.c.toFixed(3) }));

      if (j === undefined || j < 0 || j >= m || !feats[bi]) {
        b.char = '';
        b.confidence = 0;
        unknown++;
        if (feats[bi]) overflowIdx.push(bi);
        return;
      }
      const cost = row[j];
      let alt = Infinity;
      for (let jj = 0; jj < m; jj++) if (jj !== j && row[jj] < alt) alt = row[jj];
      if (!isFinite(alt)) alt = cost + 0.3;
      const confM = Math.max(0, Math.min(1, (alt - cost) / 0.1));
      const confA = Math.max(0, Math.min(1, (0.9 - cost) / 0.6));
      b.char = freeCands[j].token;
      b.confidence = +(0.75 * confM + 0.25 * confA).toFixed(3);
      groupUsedKeys.add(freeCands[j].key);
      globalUsedKeys.add(freeCands[j].key);
      if (b.confidence >= REC_CONF_GREEN) green++;
      else if (b.confidence >= REC_CONF_AMBER) amber++;
      else red++;
    });

    // Secondary overflow pass when user added extra symbols beyond the active target count (n > m)
    if (scope === 'target' && n > m && overflowIdx.length) {
      const extraCands = tokensToCandidates(getAllCatalogTokens()).filter(c => !globalUsedKeys.has(c.key));
      if (extraCands.length) {
        const exBank = extraCands.map(c => recGetTemplatesFor(c, templateCtx));
        const exRows = overflowIdx.map(bi => {
          const f = feats[bi];
          return exBank.map(list => {
            let best = 9;
            if (f) for (const t of list) { const c = recCompare(f, t); if (c < best) best = c; }
            return best;
          });
        });
        const exMat = exRows.map(row => row.concat(new Array<number>(overflowIdx.length).fill(REC_UNKNOWN_COST_REF)));
        const exAssign = hungarianAssign(exMat);
        overflowIdx.forEach((bi, ri) => {
          const b = boxes[bi];
          const row = exRows[ri];
          const j = exAssign[ri];
          const topEx = row
            .map((c, jj) => ({ jj, c }))
            .filter(r => r.c < 9)
            .sort((a, b2) => a.c - b2.c)
            .slice(0, 3)
            .map(r => ({ char: extraCands[r.jj].token, cost: +r.c.toFixed(3) }));
          if (topEx.length) b.candidates = topEx;
          if (j === undefined || j < 0 || j >= extraCands.length) return;
          const cost = row[j];
          let alt = Infinity;
          for (let jj = 0; jj < extraCands.length; jj++) if (jj !== j && row[jj] < alt) alt = row[jj];
          if (!isFinite(alt)) alt = cost + 0.3;
          const confM = Math.max(0, Math.min(1, (alt - cost) / 0.1));
          const confA = Math.max(0, Math.min(1, (0.9 - cost) / 0.6));
          b.char = extraCands[j].token;
          b.confidence = +(0.75 * confM + 0.25 * confA).toFixed(3);
          globalUsedKeys.add(extraCands[j].key);
          allExtras.push(b.char);
          unknown = Math.max(0, unknown - 1);
          if (b.confidence >= REC_CONF_GREEN) green++;
          else if (b.confidence >= REC_CONF_AMBER) amber++;
          else red++;
        });
      }
    }

    if (scope === 'target') {
      freeCands.forEach(c => {
        if (!groupUsedKeys.has(c.key)) allMissing.push(c.token);
      });
    }
  });

  const elapsedMs = Math.round(performance.now() - t0);
  return {
    mode,
    total: boxes.length,
    active: boxes.length - ignored,
    ignored,
    green,
    amber,
    red,
    unknown,
    locked: lockedCount,
    missing: allMissing,
    extraDetected: allExtras,
    candCount: totalCands,
    elapsedMs
  };
}

export function assignLabelsByPosition(boxes: SlicerBox[], rowMeta: RowMeta[], targetSeq: string): void {
  const seq = parseTargetSequence(targetSeq);
  const roleByRow = new Map<number, RowRole>();
  rowMeta.forEach(rm => roleByRow.set(rm.rowIndex, rm.role));
  let cursor = 0;
  boxes.forEach(b => {
    const role = roleByRow.get(b.rowIndex ?? 0) || 'mixed';
    if (role === 'ignore') {
      if (!b.locked) {
        b.char = '';
        b.charSource = null;
        b.confidence = null;
        b.candidates = [];
      }
      return;
    }
    if (b.locked) { cursor++; return; }
    b.char = cursor < seq.length ? seq[cursor] : '';
    cursor++;
    b.charSource = 'position';
    b.confidence = null;
    b.candidates = [];
  });
}

export function learnFromBoxes(
  offCanvas: HTMLCanvasElement,
  boxes: SlicerBox[],
  settings: SlicerSettings,
  learned: LearnedTemplateBank,
  opts: { force?: boolean; rowMeta?: RowMeta[] } = {}
): { learned: LearnedTemplateBank; count: number } {
  const roleByRow = new Map<number, RowRole>();
  (opts.rowMeta || []).forEach(rm => roleByRow.set(rm.rowIndex, rm.role));

  const need = boxes.filter(b => {
    if (roleByRow.get(b.rowIndex ?? 0) === 'ignore') return false;
    return (
      (b.char || '').trim() &&
      (opts.force || b.locked || (b.charSource === 'shape' && (b.confidence ?? 0) >= REC_CONF_GREEN))
    );
  });
  if (!need.length) return { learned, count: 0 };

  recComputeBoxFeatures(offCanvas, boxes, settings, roleByRow);
  const next: LearnedTemplateBank = { ...learned };
  let count = 0;
  need.forEach(b => {
    const f = b._recFeat as ShapeFeature | null | undefined;
    const key = recTokenKey(b.char);
    if (!f || !key) return;
    const ser = recSerializeFeature(f);
    const list = (next[key] || []).filter(s => s.g !== ser.g);
    list.unshift(ser);
    next[key] = list.slice(0, REC_MAX_LEARNED_PER_CHAR);
    count++;
  });
  return { learned: next, count };
}

export function loadLearnedFromStorage(): LearnedTemplateBank {
  try {
    const raw = localStorage.getItem(REC_STORAGE_KEY);
    if (!raw) return {};
    const obj = JSON.parse(raw);
    return obj && typeof obj === 'object' ? (obj as LearnedTemplateBank) : {};
  } catch {
    return {};
  }
}

export function persistLearnedToStorage(learned: LearnedTemplateBank): void {
  try {
    localStorage.setItem(REC_STORAGE_KEY, JSON.stringify(learned));
  } catch {
    /* ignore storage quota errors */
  }
}

export function getBoxConfidenceLevel(b: SlicerBox, rowRole?: RowRole): 'ignored' | 'locked' | 'green' | 'amber' | 'red' | 'unknown' | null {
  if (rowRole === 'ignore') return 'ignored';
  if (b.locked) return 'locked';
  if (b.charSource !== 'shape') return null;
  if (!(b.char || '').trim()) return 'unknown';
  const c = b.confidence ?? 0;
  return c >= REC_CONF_GREEN ? 'green' : c >= REC_CONF_AMBER ? 'amber' : 'red';
}

export function scoreFeatureMeanCostAgainstGroup(
  features: Array<ShapeFeature | null>,
  group: Exclude<PresetGroupId, 'ligatures'>,
  templateCtx: TemplateContext
): number {
  const valid = features.filter((f): f is ShapeFeature => f !== null);
  if (!valid.length) return 9;
  const cands = tokensToCandidates(GROUP_TOKENS[group]);
  const bank = cands.map(c => recGetTemplatesFor(c, templateCtx));
  let sum = 0;
  valid.forEach(f => {
    let best = 9;
    for (let j = 0; j < bank.length; j++) {
      for (const t of bank[j]) {
        const c = recCompare(f, t);
        if (c < best) best = c;
      }
    }
    sum += best;
  });
  return sum / valid.length;
}
