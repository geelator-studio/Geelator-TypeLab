import type { FontMeta, GlyphData, KerningGroup, KerningState } from '../types/studio';
import { cloneContours, flattenContour, getGlyphBounds } from './geometry';
import { MULTILINGUAL_RECIPES } from './registry';

export const DEFAULT_KERNING_GROUPS: KerningGroup[] = [
  { id: 'diag_lower', name: 'Miring Kecil (v w x y)', members: ['v', 'w', 'x', 'y'] },
  { id: 'diag_upper', name: 'Miring Besar (V W X Y)', members: ['V', 'W', 'X', 'Y'] },
  { id: 'tri_upper', name: 'Segitiga / T (A T L F P)', members: ['A', 'T', 'L', 'F', 'P'] },
  { id: 'round_lower', name: 'Bulat Kecil (o c e a d q)', members: ['o', 'c', 'e', 'a', 'd', 'q'] },
  { id: 'round_upper', name: 'Bulat Besar (O C G Q D)', members: ['O', 'C', 'G', 'Q', 'D'] },
  { id: 'straight_lower', name: 'Lurus Kecil (n m h u r)', members: ['n', 'm', 'h', 'u', 'r'] },
  { id: 'straight_upper', name: 'Lurus Besar (H I M N E)', members: ['H', 'I', 'M', 'N', 'E'] },
  { id: 'punct_low', name: 'Titik & Koma (. ,)', members: ['.', ','] }
];

export const COMMON_KERNING_PAIRS: string[] = [
  'va', 'vo', 've', 'vu', 'v.', 'v,',
  'wa', 'wo', 'we', 'wu', 'w.', 'w,',
  'ya', 'yo', 'ye', 'yu', 'y.', 'y,',
  'xa', 'xo', 'xe', 'ov', 'ow', 'ox', 'oy',
  'av', 'aw', 'ay', 'ev', 'ew', 'ey',
  'AV', 'VA', 'AW', 'WA', 'AY', 'YA', 'AT', 'TA',
  'To', 'Ta', 'Te', 'Tr', 'Ty', 'Tu', 'Tv', 'Tw',
  'Va', 'Vo', 'Ve', 'Wa', 'Wo', 'We', 'Ya', 'Yo', 'Ye',
  'LT', 'LV', 'LW', 'LY', 'FA', 'PA', 'P.', 'F.', 'V.', 'W.', 'Y.',
  'Ko', 'Ke', 'Ky', 'ro', 'ry', 'rv', 'rw', 'r.', '74', '17'
];

export function createDefaultKerningState(): KerningState {
  return {
    groups: DEFAULT_KERNING_GROUPS.map(g => ({ ...g, members: [...g.members] })),
    groupPairs: {},
    pairOverrides: {}
  };
}

// Map accented Latin-Extended characters back to their base character so accents inherit kerning automatically!
const ACCENT_TO_BASE: Record<string, string> = {};
const BASE_TO_ACCENTS: Record<string, string[]> = {};
MULTILINGUAL_RECIPES.forEach(([acc, base]) => {
  ACCENT_TO_BASE[acc] = base;
  (BASE_TO_ACCENTS[base] ||= []).push(acc);
});

export function getBaseCharForKerning(ch: string): string {
  return ACCENT_TO_BASE[ch] || ch;
}

export interface GlyphEdgeProfile {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  advanceWidth: number;
  slices: number;
  yStart: number;
  yStep: number;
  leftEdge: Float64Array;
  rightEdge: Float64Array;
  /** 0 = completely straight vertical edge, ~0.3-0.6 = strongly slanted/open (like v, w, x, y, A, T) */
  leftOpenness: number;
  rightOpenness: number;
}

/**
 * Scans a glyph's actual contour silhouette (polygons & flattened Bezier curves) across horizontal bands.
 * Powers both Optical Auto-Spacing and Fontself-style Smart Auto-Kerning!
 */
export function computeGlyphEdgeProfile(
  glyph: GlyphData,
  meta: Pick<FontMeta, 'ascender' | 'descender'>,
  slices = 36
): GlyphEdgeProfile | null {
  const b = getGlyphBounds(glyph.contours);
  if (!b || b.width < 1 || b.height < 1) return null;

  const yStart = Math.min(meta.descender ?? -200, b.minY);
  const yEnd = Math.max(meta.ascender ?? 800, b.maxY);
  const yStep = Math.max(1, (yEnd - yStart) / slices);

  const leftEdge = new Float64Array(slices).fill(Infinity);
  const rightEdge = new Float64Array(slices).fill(-Infinity);

  glyph.contours.forEach(c => {
    const flat = flattenContour(c, 8);
    const n = flat.length;
    if (n < 2) return;
    for (let i = 0; i < n; i++) {
      const p0 = flat[i];
      const p1 = flat[(i + 1) % n];
      const yMin = Math.min(p0.y, p1.y);
      const yMax = Math.max(p0.y, p1.y);
      const s0 = Math.max(0, Math.floor((yMin - yStart) / yStep));
      const s1 = Math.min(slices - 1, Math.floor((yMax - yStart) / yStep));
      for (let s = s0; s <= s1; s++) {
        const yMid = yStart + (s + 0.5) * yStep;
        let xHit: number | null = null;
        if (Math.abs(p1.y - p0.y) < 1e-6) {
          if (Math.abs(yMid - p0.y) <= yStep * 0.55) {
            if (p0.x < leftEdge[s]) leftEdge[s] = p0.x;
            if (p1.x < leftEdge[s]) leftEdge[s] = p1.x;
            if (p0.x > rightEdge[s]) rightEdge[s] = p0.x;
            if (p1.x > rightEdge[s]) rightEdge[s] = p1.x;
          }
          continue;
        }
        const t = (yMid - p0.y) / (p1.y - p0.y);
        if (t >= -0.05 && t <= 1.05) {
          const ct = Math.max(0, Math.min(1, t));
          xHit = p0.x + ct * (p1.x - p0.x);
        } else {
          // Also include endpoints falling inside this slice
          if (p0.y >= yStart + s * yStep && p0.y <= yStart + (s + 1) * yStep) xHit = p0.x;
        }
        if (xHit !== null) {
          if (xHit < leftEdge[s]) leftEdge[s] = xHit;
          if (xHit > rightEdge[s]) rightEdge[s] = xHit;
        }
      }
    }
  });

  // Measure left & right optical openness (how indented the ink edge is relative to outer bbox)
  let validSlices = 0;
  let leftIndentSum = 0;
  let rightIndentSum = 0;
  const invW = 1 / Math.max(40, b.width);

  for (let s = 0; s < slices; s++) {
    if (!isFinite(leftEdge[s]) || !isFinite(rightEdge[s])) continue;
    validSlices++;
    leftIndentSum += Math.min(0.65, Math.max(0, (leftEdge[s] - b.minX) * invW));
    rightIndentSum += Math.min(0.65, Math.max(0, (b.maxX - rightEdge[s]) * invW));
  }

  return {
    minX: b.minX,
    maxX: b.maxX,
    minY: b.minY,
    maxY: b.maxY,
    advanceWidth: glyph.advanceWidth || Math.round(b.maxX + 40),
    slices,
    yStart,
    yStep,
    leftEdge,
    rightEdge,
    leftOpenness: validSlices ? leftIndentSum / validSlices : 0,
    rightOpenness: validSlices ? rightIndentSum / validSlices : 0
  };
}

/**
 * Shift a glyph's LSB and RSB cleanly (preserving Bezier handles!).
 */
export function setGlyphSidebearings(glyph: GlyphData, newLsb: number, newRsb: number): GlyphData {
  const b = getGlyphBounds(glyph.contours);
  if (!b) return glyph;
  const dx = Math.round(newLsb - b.minX);
  const nextContours = cloneContours(glyph.contours);
  nextContours.forEach(c =>
    c.forEach(p => {
      p.x += dx;
      if (p.hIn) p.hIn.x += dx;
      if (p.hOut) p.hOut.x += dx;
    })
  );
  const adv = Math.max(60, Math.round(b.width + newLsb + newRsb));
  return { contours: nextContours, advanceWidth: adv };
}

export function getGlyphSidebearings(glyph: GlyphData): { lsb: number; rsb: number; width: number } | null {
  const b = getGlyphBounds(glyph.contours);
  if (!b) return null;
  const lsb = Math.round(b.minX);
  const rsb = Math.round((glyph.advanceWidth || b.maxX) - b.maxX);
  return { lsb, rsb, width: Math.round(b.width) };
}

/**
 * Global Optical Auto-Spacing (Fontself "Smart Metrics" style):
 * Tightens LSB/RSB proportionally to contour openness so diagonal letters (v, w, x, y, V, W, X, Y, A, T)
 * automatically sit optically balanced next to vertical letters (H, n, m) and round letters (O, o)!
 */
export function applyOpticalAutoSpacing(
  glyphs: Record<string, GlyphData>,
  meta: FontMeta,
  baseSidebearing: number,
  diagonalTightness = 0.65 // 0 = uniform box spacing, 0.65 = natural optical tightening, 1.0 = very tight
): { nextGlyphs: Record<string, GlyphData>; updated: number } {
  const nextGlyphs: Record<string, GlyphData> = {};
  let updated = 0;

  Object.entries(glyphs).forEach(([key, g]) => {
    const prof = computeGlyphEdgeProfile(g, meta, 36);
    if (!prof) {
      nextGlyphs[key] = g;
      return;
    }
    // Straight letters have openness ~0.0 -> factor ~1.0; round ~0.06 -> factor ~0.85; diagonal v/w/x/y/A/T ~0.15-0.30 -> factor ~0.25-0.55
    const leftFactor = Math.max(0.15, 1 - Math.min(0.85, prof.leftOpenness * 3.1 * diagonalTightness));
    const rightFactor = Math.max(0.15, 1 - Math.min(0.85, prof.rightOpenness * 3.1 * diagonalTightness));
    const lsb = Math.round(baseSidebearing * leftFactor);
    const rsb = Math.round(baseSidebearing * rightFactor);
    nextGlyphs[key] = setGlyphSidebearings(g, lsb, rsb);
    updated++;
  });

  return { nextGlyphs, updated };
}

/**
 * Find the KerningGroup containing a given character (falling back to base char for accents).
 */
export function findGroupForChar(groups: KerningGroup[], ch: string): KerningGroup | null {
  const base = getBaseCharForKerning(ch);
  return groups.find(g => g.members.includes(ch) || g.members.includes(base)) || null;
}

/**
 * Expand a group/char side key ("grp:diag_lower" or "ch:A") into concrete character keys present in glyphs,
 * automatically including accented variants (e.g. A -> À Á Â Ã Ä Å).
 */
function expandSideToken(token: string, groups: KerningGroup[], glyphs: Record<string, GlyphData>): string[] {
  const bases: string[] = [];
  if (token.startsWith('grp:')) {
    const gid = token.slice(4);
    const grp = groups.find(g => g.id === gid);
    if (grp) bases.push(...grp.members);
  } else if (token.startsWith('ch:')) {
    bases.push(token.slice(3));
  } else {
    bases.push(token);
  }

  const out: string[] = [];
  const seen = new Set<string>();
  bases.forEach(b => {
    if (glyphs[b] && !seen.has(b)) {
      seen.add(b);
      out.push(b);
    }
    (BASE_TO_ACCENTS[b] || []).forEach(acc => {
      if (glyphs[acc] && !seen.has(acc)) {
        seen.add(acc);
        out.push(acc);
      }
    });
  });
  return out;
}

/**
 * Resolve ALL effective concrete kerning pairs ("L|R" -> value) from groupPairs + pairOverrides + accent inheritance.
 * Overrides always take precedence over group rules!
 */
export function resolveEffectiveKerningPairs(
  kerning: KerningState,
  glyphs: Record<string, GlyphData>
): Record<string, number> {
  const resolved: Record<string, number> = {};

  // 1) Expand group-level rules first
  Object.entries(kerning.groupPairs).forEach(([ruleKey, val]) => {
    const rounded = Math.round(val);
    if (!rounded) return;
    const [leftTok, rightTok] = ruleKey.split('|');
    if (!leftTok || !rightTok) return;
    const leftChars = expandSideToken(leftTok, kerning.groups, glyphs);
    const rightChars = expandSideToken(rightTok, kerning.groups, glyphs);
    for (const l of leftChars) {
      for (const r of rightChars) {
        resolved[`${l}|${r}`] = rounded;
      }
    }
  });

  // 2) Apply exact pair overrides (and inherit onto accents of base letters unless specifically overridden)
  Object.entries(kerning.pairOverrides).forEach(([pairKey, val]) => {
    const rounded = Math.round(val);
    const [l, r] = pairKey.split('|');
    if (!l || !r) return;
    const lList = [l, ...(BASE_TO_ACCENTS[l] || [])].filter(c => !!glyphs[c]);
    const rList = [r, ...(BASE_TO_ACCENTS[r] || [])].filter(c => !!glyphs[c]);
    lList.forEach(lc => {
      rList.forEach(rc => {
        if (lc === l && rc === r) return; // exact override applied below
        if (kerning.pairOverrides[`${lc}|${rc}`] === undefined) {
          if (rounded === 0) delete resolved[`${lc}|${rc}`];
          else resolved[`${lc}|${rc}`] = rounded;
        }
      });
    });
  });

  Object.entries(kerning.pairOverrides).forEach(([pairKey, val]) => {
    const rounded = Math.round(val);
    const [l, r] = pairKey.split('|');
    if (!l || !r || !glyphs[l] || !glyphs[r]) return;
    if (rounded === 0) delete resolved[pairKey];
    else resolved[pairKey] = rounded;
  });

  return resolved;
}

/**
 * Look up effective kerning value for a concrete pair (L, R) plus whether it comes from an override or a group rule.
 */
export function getPairKerningInfo(
  kerning: KerningState,
  glyphs: Record<string, GlyphData>,
  leftChar: string,
  rightChar: string
): { value: number; source: 'override' | 'group' | 'none'; groupRuleKey: string | null } {
  const exactKey = `${leftChar}|${rightChar}`;
  if (kerning.pairOverrides[exactKey] !== undefined) {
    return { value: kerning.pairOverrides[exactKey], source: 'override', groupRuleKey: null };
  }
  const gL = findGroupForChar(kerning.groups, leftChar);
  const gR = findGroupForChar(kerning.groups, rightChar);
  const candidates = [
    gL && gR ? `grp:${gL.id}|grp:${gR.id}` : null,
    gL ? `grp:${gL.id}|ch:${rightChar}` : null,
    gR ? `ch:${leftChar}|grp:${gR.id}` : null
  ].filter((k): k is string => !!k);

  for (const ck of candidates) {
    if (kerning.groupPairs[ck] !== undefined) {
      return { value: kerning.groupPairs[ck], source: 'group', groupRuleKey: ck };
    }
  }
  const resolved = resolveEffectiveKerningPairs(kerning, glyphs);
  const val = resolved[exactKey] || 0;
  return { value: val, source: val !== 0 ? 'group' : 'none', groupRuleKey: null };
}

/**
 * Compute Smart Auto-Kerning (Fontself "Smart Kern" style) using horizontal silhouette clearance!
 * Scans pairs among present single-char glyphs, detects interlocking slanted/overhanging spaces (AV, To, va, we, yo, LT...),
 * and produces clean rounded kerning values while guaranteeing contours never collide.
 */
export function computeSmartAutoKerning(
  glyphs: Record<string, GlyphData>,
  meta: FontMeta,
  options: { targetGap?: number; maxNegativeKern?: number; minThreshold?: number } = {}
): Record<string, number> {
  const targetGap = options.targetGap ?? 75;
  const maxNeg = options.maxNegativeKern ?? -130;
  const minThresh = options.minThreshold ?? 12;

  // Profile all single-char Latin/number/basic-punct base glyphs (accents inherit automatically!)
  const baseChars = Object.keys(glyphs).filter(
    k => k.length === 1 && !ACCENT_TO_BASE[k] && /[A-Za-z0-9.,'"\-:;!?]/.test(k)
  );
  const profiles = new Map<string, GlyphEdgeProfile>();
  baseChars.forEach(ch => {
    const p = computeGlyphEdgeProfile(glyphs[ch], meta, 36);
    if (p) profiles.set(ch, p);
  });

  // Candidate pairs: high-priority typography pairs + all slanted/overhanging combinations
  const pairSet = new Set<string>();
  COMMON_KERNING_PAIRS.forEach(p => {
    if (p.length === 2 && profiles.has(p[0]) && profiles.has(p[1])) pairSet.add(`${p[0]}|${p[1]}`);
  });

  // Also automatically scan every pair where at least one side has notable optical openness (> 0.08, e.g. v,w,x,y,V,W,X,Y,A,T,L,F,P,7)
  const openLeft = baseChars.filter(ch => (profiles.get(ch)?.rightOpenness ?? 0) >= 0.075);
  const openRight = baseChars.filter(ch => (profiles.get(ch)?.leftOpenness ?? 0) >= 0.075);
  const lettersAndPunct = baseChars.filter(ch => /[A-Za-z.,]/.test(ch));

  openLeft.forEach(l => {
    lettersAndPunct.forEach(r => {
      // Avoid cross-case lowercase -> Uppercase pairs (rarely needed in prose)
      if (l >= 'a' && l <= 'z' && r >= 'A' && r <= 'Z') return;
      pairSet.add(`${l}|${r}`);
    });
  });
  lettersAndPunct.forEach(l => {
    openRight.forEach(r => {
      if (l >= 'a' && l <= 'z' && r >= 'A' && r <= 'Z') return;
      pairSet.add(`${l}|${r}`);
    });
  });

  const pairs: Record<string, number> = {};
  pairSet.forEach(pk => {
    const [l, r] = pk.split('|');
    const pL = profiles.get(l);
    const pR = profiles.get(r);
    if (!pL || !pR) return;

    // Minimum clearance across all overlapping vertical bands (with ±1 band vertical cushion to prevent diagonal kissing!)
    let minClear = Infinity;
    const S = pL.slices;
    for (let s = 0; s < S; s++) {
      const rEdge = pL.rightEdge[s];
      if (!isFinite(rEdge)) continue;
      for (let ds = -1; ds <= 1; ds++) {
        const sr = s + ds;
        if (sr < 0 || sr >= S) continue;
        const lEdge = pR.leftEdge[sr];
        if (!isFinite(lEdge)) continue;
        const clear = pL.advanceWidth - rEdge + lEdge;
        if (clear < minClear) minClear = clear;
      }
    }

    if (!isFinite(minClear)) {
      // Non-overlapping heights (e.g., T + . or Y + ,): use bbox horizontal spacing with gentle tuck
      minClear = pL.advanceWidth - pL.maxX + pR.minX;
      if (pL.rightOpenness < 0.12 && pR.leftOpenness < 0.12) return;
    }

    // Only apply negative kerning when visual clearance noticeably exceeds targetGap
    const rawDelta = targetGap - minClear;
    if (rawDelta <= -minThresh) {
      const clamped = Math.max(maxNeg, Math.round(rawDelta / 5) * 5);
      if (clamped <= -minThresh) {
        pairs[pk] = clamped;
      }
    }
  });

  return pairs;
}
