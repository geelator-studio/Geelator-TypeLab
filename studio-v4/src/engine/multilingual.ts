import type { Contour, FontMeta, GlyphData } from '../types/studio';
import { type Bounds, cloneContours, getGlyphBounds, makeCornerPoint } from './geometry';
import { unionGlyphContours } from './booleanOps';
import { type AccentType, GLYPH_DEF_MAP, MULTILINGUAL_RECIPES } from './registry';
import {
  makeRectContour,
  packContoursAsGlyph,
  scaleContoursAround,
  synthesizeSmartSymbols,
  translateContours
} from './symbolSynth';

function rectContour(x: number, y: number, w: number, h: number, slantTop = 0): Contour {
  return [
    makeCornerPoint(x, y),
    makeCornerPoint(x, y + h),
    makeCornerPoint(x + w, y + h + slantTop),
    makeCornerPoint(x + w, y)
  ];
}

export function buildAccentContours(
  type: AccentType,
  cx: number,
  topY: number,
  scale: number,
  bounds?: Bounds
): Contour[] {
  const s = scale;
  const pt = (x: number, y: number) => makeCornerPoint(x, y);

  if (type === 'slash' && bounds) {
    const padX = Math.round(28 * s);
    const thick = Math.round(44 * s);
    const x0 = Math.round(bounds.minX - padX);
    const x1 = Math.round(bounds.maxX + padX);
    const y0 = Math.round(bounds.minY + bounds.height * 0.14);
    const y1 = Math.round(bounds.maxY - bounds.height * 0.14);
    return [[pt(x0, y0), pt(x0, y0 + thick), pt(x1, y1 + thick), pt(x1, y1)]];
  }
  if (type === 'acute') {
    return [[pt(cx - 40 * s, topY), pt(cx + 25 * s, topY + 120 * s), pt(cx + 85 * s, topY + 120 * s), pt(cx + 15 * s, topY)]];
  }
  if (type === 'grave') {
    return [[pt(cx - 15 * s, topY), pt(cx - 85 * s, topY + 120 * s), pt(cx - 25 * s, topY + 120 * s), pt(cx + 40 * s, topY)]];
  }
  if (type === 'circumflex') {
    return [[
      pt(cx - 95 * s, topY), pt(cx, topY + 115 * s), pt(cx + 95 * s, topY),
      pt(cx + 48 * s, topY), pt(cx, topY + 58 * s), pt(cx - 48 * s, topY)
    ]];
  }
  if (type === 'caron') {
    return [[
      pt(cx - 95 * s, topY + 115 * s), pt(cx - 48 * s, topY + 115 * s), pt(cx, topY + 55 * s),
      pt(cx + 48 * s, topY + 115 * s), pt(cx + 95 * s, topY + 115 * s), pt(cx, topY)
    ]];
  }
  if (type === 'dieresis') {
    return [rectContour(cx - 85 * s, topY, 62 * s, 72 * s), rectContour(cx + 23 * s, topY, 62 * s, 72 * s)];
  }
  if (type === 'dot') {
    return [rectContour(cx - 35 * s, topY, 70 * s, 70 * s)];
  }
  if (type === 'tilde') {
    return [[
      pt(cx - 105 * s, topY), pt(cx - 105 * s, topY + 55 * s), pt(cx - 30 * s, topY + 95 * s),
      pt(cx + 35 * s, topY + 50 * s), pt(cx + 105 * s, topY + 95 * s), pt(cx + 105 * s, topY + 40 * s),
      pt(cx + 30 * s, topY), pt(cx - 35 * s, topY + 45 * s)
    ]];
  }
  if (type === 'ring') {
    const rO = 65 * s, rI = 28 * s, my = topY + rO;
    return [
      [pt(cx - rO, my - rO), pt(cx - rO, my + rO), pt(cx + rO, my + rO), pt(cx + rO, my - rO)],
      [pt(cx - rI, my - rI), pt(cx + rI, my - rI), pt(cx + rI, my + rI), pt(cx - rI, my + rI)]
    ];
  }
  if (type === 'cedilla') {
    return [[
      pt(cx - 25 * s, 0), pt(cx + 30 * s, 0), pt(cx + 30 * s, -115 * s),
      pt(cx - 55 * s, -115 * s), pt(cx - 55 * s, -68 * s), pt(cx - 18 * s, -68 * s)
    ]];
  }
  if (type === 'breve') {
    return [[
      pt(cx - 95 * s, topY + 100 * s), pt(cx - 52 * s, topY + 100 * s),
      pt(cx - 34 * s, topY + 46 * s), pt(cx + 34 * s, topY + 46 * s),
      pt(cx + 52 * s, topY + 100 * s), pt(cx + 95 * s, topY + 100 * s),
      pt(cx + 62 * s, topY), pt(cx - 62 * s, topY)
    ]];
  }
  if (type === 'hungarumlaut') {
    const gap = 58 * s;
    return [
      [pt(cx - gap - 25 * s, topY), pt(cx - gap + 35 * s, topY + 120 * s), pt(cx - gap + 85 * s, topY + 120 * s), pt(cx - gap + 22 * s, topY)],
      [pt(cx + gap - 55 * s, topY), pt(cx + gap + 5 * s, topY + 120 * s), pt(cx + gap + 55 * s, topY + 120 * s), pt(cx + gap - 8 * s, topY)]
    ];
  }
  if (type === 'ogonek' && bounds) {
    const ox = bounds.maxX - 38 * s;
    return [[
      pt(ox - 24 * s, 0), pt(ox + 26 * s, 0),
      pt(ox + 10 * s, -72 * s), pt(ox + 58 * s, -86 * s),
      pt(ox + 48 * s, -124 * s), pt(ox - 34 * s, -104 * s)
    ]];
  }
  if (type === 'commaaccent') {
    return [[
      pt(cx - 14 * s, -22 * s), pt(cx + 32 * s, -22 * s),
      pt(cx + 12 * s, -128 * s), pt(cx - 30 * s, -128 * s)
    ]];
  }
  if (type === 'macron') {
    const barW = bounds ? Math.max(130 * s, Math.min(200 * s, bounds.width * 0.68)) : 185 * s;
    const barH = 50 * s;
    return [rectContour(cx - barW * 0.5, topY + 12 * s, barW, barH)];
  }
  if (type === 'hbar' && bounds) {
    const barW = Math.round(bounds.width * 0.56);
    const barH = Math.round(48 * s);
    const x0 = Math.round(bounds.minX - 42 * s);
    const y0 = Math.round(bounds.minY + bounds.height * 0.46);
    return [makeRectContour(x0, y0, barW, barH)];
  }
  return [];
}

export function generateMultilingualGlyphs(
  glyphs: Record<string, GlyphData>,
  gap: number,
  scalePct: number
): { nextGlyphs: Record<string, GlyphData>; created: number } {
  const scale = (scalePct || 100) / 100;
  const nextGlyphs = { ...glyphs };
  let created = 0;

  const stripDotFromI = (contours: Contour[]): Contour[] => {
    if (contours.length < 2) return contours;
    const sorted = [...contours].sort((a, b) => (getGlyphBounds([b])?.height || 0) - (getGlyphBounds([a])?.height || 0));
    return [sorted[0]];
  };

  MULTILINGUAL_RECIPES.forEach(([target, baseKey, accent]) => {
    // Special composite recipes: Æ æ Œ œ, ı (dotless i), ß (eszett), ª º (ordinals)
    if (accent === 'dotless') {
      const baseI = glyphs['i'];
      if (!baseI) return;
      nextGlyphs[target] = {
        contours: stripDotFromI(cloneContours(baseI.contours)),
        advanceWidth: baseI.advanceWidth
      };
      created++;
      return;
    }

    if (accent === 'ligmerge') {
      // Reuse existing ligature AE / OE if user already drew one!
      const existingLig = glyphs[`lig_${baseKey}`];
      if (existingLig?.contours?.length) {
        nextGlyphs[target] = {
          contours: cloneContours(existingLig.contours),
          advanceWidth: existingLig.advanceWidth
        };
        created++;
        return;
      }
      const c1 = baseKey[0], c2 = baseKey[1];
      const g1 = glyphs[c1], g2 = glyphs[c2];
      if (!g1 || !g2) return;
      const b1 = getGlyphBounds(g1.contours), b2 = getGlyphBounds(g2.contours);
      if (!b1 || !b2) return;
      const overlap = Math.round(Math.min(b1.width, b2.width) * 0.14);
      const part2 = translateContours(g2.contours, b1.maxX - overlap - b2.minX, 0);
      const merged = packContoursAsGlyph([...cloneContours(g1.contours), ...part2], 40, 40, true);
      if (merged) {
        nextGlyphs[target] = merged;
        created++;
      }
      return;
    }

    if (accent === 'eszett') {
      // Build German Eszett (ß) cleanly from 'B' (slightly narrower with open bottom-left descender feel) or 'f'+'s'
      const gB = glyphs['B'];
      if (!gB) return;
      const bb = getGlyphBounds(gB.contours);
      if (!bb) return;
      const sc = scaleContoursAround(gB.contours, bb.minX, bb.minY, 0.92, 1.0);
      const built = packContoursAsGlyph(sc, 40, 40);
      if (built) {
        nextGlyphs[target] = built;
        created++;
      }
      return;
    }

    if (accent === 'ordinal') {
      const baseOrd = glyphs[baseKey];
      if (!baseOrd) return;
      const b = getGlyphBounds(baseOrd.contours);
      if (!b) return;
      const capRef = glyphs['H'] ? (getGlyphBounds(glyphs['H'].contours)?.maxY || 720) : 720;
      const sc = scaleContoursAround(baseOrd.contours, b.minX, b.maxY, 0.56, 0.56);
      const sb = getGlyphBounds(sc);
      if (!sb) return;
      const lifted = translateContours(sc, 0, capRef - sb.maxY);
      const lb = getGlyphBounds(lifted)!;
      const barH = Math.max(28, Math.round(lb.height * 0.16));
      const bar = makeRectContour(lb.minX, lb.minY - Math.round(barH * 1.9), lb.width, barH);
      const built = packContoursAsGlyph([...lifted, bar], 40, 40);
      if (built) {
        nextGlyphs[target] = built;
        created++;
      }
      return;
    }

    const base = glyphs[baseKey];
    if (!base) return;
    let contours = cloneContours(base.contours);
    if (baseKey === 'i') {
      contours = stripDotFromI(contours);
    }
    const b = getGlyphBounds(contours);
    if (!b) return;
    const cx = (b.minX + b.maxX) * 0.5;
    const topY = b.maxY + gap;
    const accentContours = buildAccentContours(accent, cx, topY, scale, b);
    if (!accentContours.length) return;
    const combined = contours.concat(accentContours);
    const finalContours = accent === 'slash' || accent === 'hbar' ? unionGlyphContours(combined) : combined;
    nextGlyphs[target] = {
      contours: finalContours,
      advanceWidth: base.advanceWidth
    };
    created++;
  });

  return { nextGlyphs, created };
}

export function generateGeometricPunctuationGlyphs(
  glyphs: Record<string, GlyphData>,
  meta: Pick<FontMeta, 'capHeight' | 'xHeight' | 'descender'>,
  options: { overwrite?: boolean; lsb?: number } = {}
): { nextGlyphs: Record<string, GlyphData>; added: number; addedKeys: string[] } {
  return synthesizeSmartSymbols(glyphs, meta, options);
}

export function assembleLigatureFromGlyphs(
  key: string,
  glyphs: Record<string, GlyphData>,
  lsbDef = 40,
  rsbDef = 40
): { glyph: GlyphData | null; missing: string[] } {
  const def = GLYPH_DEF_MAP[key];
  if (!def || !def.ligatureSeq) return { glyph: null, missing: [] };
  const chars = def.ligatureSeq.split('');
  const missing = chars.filter(ch => !glyphs[ch]);
  if (missing.length) return { glyph: null, missing };

  const combined: Contour[] = [];
  let cursorX = lsbDef;
  const tightKerning = -25;

  chars.forEach((ch, idx) => {
    const g = glyphs[ch];
    const b = getGlyphBounds(g.contours);
    if (!b) return;
    const dx = cursorX - b.minX;
    g.contours.forEach(c => {
      combined.push(
        c.map(p => ({
          x: Math.round(p.x + dx),
          y: Math.round(p.y),
          type: p.type,
          hIn: p.hIn ? { x: Math.round(p.hIn.x + dx), y: Math.round(p.hIn.y) } : null,
          hOut: p.hOut ? { x: Math.round(p.hOut.x + dx), y: Math.round(p.hOut.y) } : null
        }))
      );
    });
    cursorX += b.width + (idx < chars.length - 1 ? Math.max(10, Math.round(lsbDef * 0.5) + tightKerning) : 0);
  });

  const finalB = getGlyphBounds(combined);
  if (!finalB) return { glyph: null, missing: [] };
  return {
    glyph: {
      contours: combined,
      advanceWidth: Math.max(160, Math.round(finalB.maxX + rsbDef))
    },
    missing: []
  };
}
