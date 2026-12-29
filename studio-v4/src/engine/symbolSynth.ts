import type { Contour, ContourPoint, FontMeta, GlyphData, Vec2 } from '../types/studio';
import { cloneContours, getGlyphBounds, makeCornerPoint, reverseContour } from './geometry';
import { unionGlyphContours } from './booleanOps';

/** Apply a coordinate transform to all anchor points and Bezier handles cleanly */
export function transformContours(contours: Contour[], fn: (p: Vec2) => Vec2): Contour[] {
  return cloneContours(contours).map(c =>
    c.map((p): ContourPoint => {
      const np = fn(p);
      return {
        x: Math.round(np.x),
        y: Math.round(np.y),
        type: p.type,
        hIn: p.hIn ? { x: Math.round(fn(p.hIn).x), y: Math.round(fn(p.hIn).y) } : null,
        hOut: p.hOut ? { x: Math.round(fn(p.hOut).x), y: Math.round(fn(p.hOut).y) } : null
      };
    })
  );
}

export function translateContours(contours: Contour[], dx: number, dy: number): Contour[] {
  return transformContours(contours, p => ({ x: p.x + dx, y: p.y + dy }));
}

export function scaleContoursAround(
  contours: Contour[],
  cx: number,
  cy: number,
  sx: number,
  sy: number
): Contour[] {
  return transformContours(contours, p => ({
    x: cx + (p.x - cx) * sx,
    y: cy + (p.y - cy) * sy
  }));
}

export function rotateContoursAround(contours: Contour[], cx: number, cy: number, deg: number): Contour[] {
  const rad = (deg * Math.PI) / 180;
  const cs = Math.cos(rad);
  const sn = Math.sin(rad);
  return transformContours(contours, p => {
    const rx = p.x - cx;
    const ry = p.y - cy;
    return {
      x: cx + rx * cs - ry * sn,
      y: cy + rx * sn + ry * cs
    };
  });
}

export function flipContoursH(contours: Contour[], cx: number): Contour[] {
  return transformContours(contours, p => ({ x: cx * 2 - p.x, y: p.y })).map(reverseContour);
}

export function flipContoursV(contours: Contour[], cy: number): Contour[] {
  return transformContours(contours, p => ({ x: p.x, y: cy * 2 - p.y })).map(reverseContour);
}

export function slantContours(contours: Contour[], cy: number, shearX: number): Contour[] {
  return transformContours(contours, p => ({
    x: p.x + (p.y - cy) * shearX,
    y: p.y
  }));
}

export function makeRectContour(x: number, y: number, w: number, h: number, slant = 0): Contour {
  return [
    makeCornerPoint(x, y),
    makeCornerPoint(x + w, y),
    makeCornerPoint(x + w, y + h + slant),
    makeCornerPoint(x, y + h)
  ];
}

/** Smooth 4-node cubic Bezier circle (CCW if r > 0, CW if reversed) */
export function makeBezierCircleContour(cx: number, cy: number, r: number, clockwise = false): Contour {
  const k = r * 0.55228475;
  const pts: Contour = [
    { x: Math.round(cx + r), y: Math.round(cy), type: 'smooth', hIn: { x: Math.round(cx + r), y: Math.round(cy - k) }, hOut: { x: Math.round(cx + r), y: Math.round(cy + k) } },
    { x: Math.round(cx), y: Math.round(cy + r), type: 'smooth', hIn: { x: Math.round(cx + k), y: Math.round(cy + r) }, hOut: { x: Math.round(cx - k), y: Math.round(cy + r) } },
    { x: Math.round(cx - r), y: Math.round(cy), type: 'smooth', hIn: { x: Math.round(cx - r), y: Math.round(cy + k) }, hOut: { x: Math.round(cx - r), y: Math.round(cy - k) } },
    { x: Math.round(cx), y: Math.round(cy - r), type: 'smooth', hIn: { x: Math.round(cx - k), y: Math.round(cy - r) }, hOut: { x: Math.round(cx + k), y: Math.round(cy - r) } }
  ];
  return clockwise ? reverseContour(pts) : pts;
}

export function packContoursAsGlyph(
  contours: Contour[],
  lsb = 40,
  rsb = 40,
  mergeOverlaps = false
): GlyphData | null {
  const prepared = mergeOverlaps ? unionGlyphContours(contours) : contours;
  const b = getGlyphBounds(prepared);
  if (!b || b.width < 1) return null;
  const dx = Math.round(lsb - b.minX);
  const shifted = translateContours(prepared, dx, 0);
  return {
    contours: shifted,
    advanceWidth: Math.max(80, Math.round(b.width + lsb + rsb))
  };
}

export function createStarterRectGlyph(meta: Pick<FontMeta, 'capHeight' | 'xHeight'>, key: string): GlyphData {
  const isLower = key.length === 1 && key >= 'a' && key <= 'z';
  const h = isLower ? (meta.xHeight || 520) : (meta.capHeight || 720);
  const w = Math.round(h * 0.45);
  return {
    contours: [makeRectContour(40, 0, w, h, 0)],
    advanceWidth: w + 80
  };
}

/**
 * Smart Symbol Synthesizer:
 * Automatically builds missing Basic & Pro/Envato symbols by reusing and transforming
 * the font's ACTUAL existing glyphs (-, —, ', ", ,, ., !, ?, <, >, +, =, /, %, o, 0, c, C, R, T, M, Y, 1..4)
 * so every synthesized symbol matches the font's real visual DNA (Techno, Comic, Serif, Script, Condensed)!
 * Non-destructive by default (only fills empty slots unless overwrite = true).
 */
export function synthesizeSmartSymbols(
  glyphs: Record<string, GlyphData>,
  meta: Pick<FontMeta, 'capHeight' | 'xHeight' | 'descender'>,
  options: { overwrite?: boolean; lsb?: number } = {}
): { nextGlyphs: Record<string, GlyphData>; added: number; addedKeys: string[] } {
  const cap = meta.capHeight || 720;
  const xh = meta.xHeight || 520;
  const lsb = options.lsb ?? 40;
  const overwrite = Boolean(options.overwrite);

  const nextGlyphs: Record<string, GlyphData> = { ...glyphs };
  const addedKeys: string[] = [];

  // Estimate font stem thickness from existing glyphs (I, l, H, -, .)
  const estStem = (() => {
    const dotB = nextGlyphs['.'] ? getGlyphBounds(nextGlyphs['.'].contours) : null;
    if (dotB && dotB.width > 20 && dotB.width < 180) return Math.round(dotB.width);
    const dashB = nextGlyphs['-'] ? getGlyphBounds(nextGlyphs['-'].contours) : null;
    if (dashB && dashB.height > 20 && dashB.height < 160) return Math.round(dashB.height);
    return Math.round(cap * 0.125);
  })();

  const put = (key: string, builder: () => GlyphData | null) => {
    if (!overwrite && nextGlyphs[key]?.contours?.length) return;
    const built = builder();
    if (built && built.contours.length) {
      nextGlyphs[key] = built;
      addedKeys.push(key);
    }
  };

  // --- 1. Basic Punctuation Fallbacks (only if still missing!) ---
  const slant = 0;
  put('.', () => packContoursAsGlyph([makeRectContour(0, 0, estStem, estStem, slant)], lsb, lsb));
  put(',', () => {
    const dot = nextGlyphs['.'];
    if (dot) {
      const db = getGlyphBounds(dot.contours)!;
      const tail: Contour = [
        makeCornerPoint(db.minX + db.width * 0.35, db.minY - estStem * 0.85),
        makeCornerPoint(db.minX + db.width * 0.72, db.minY),
        makeCornerPoint(db.minX + db.width * 0.95, db.minY),
        makeCornerPoint(db.minX + db.width * 0.55, db.minY - estStem * 0.85)
      ];
      return packContoursAsGlyph([...cloneContours(dot.contours), tail], lsb, lsb);
    }
    return packContoursAsGlyph([makeRectContour(0, 0, estStem, estStem)], lsb, lsb);
  });
  put(':', () => {
    const dot = nextGlyphs['.'];
    if (!dot) return null;
    const top = translateContours(dot.contours, 0, Math.round(xh * 0.62));
    return packContoursAsGlyph([...cloneContours(dot.contours), ...top], lsb, lsb);
  });
  put(';', () => {
    const comma = nextGlyphs[','];
    const dot = nextGlyphs['.'];
    if (!comma || !dot) return null;
    const cb = getGlyphBounds(comma.contours)!;
    const db = getGlyphBounds(dot.contours)!;
    const top = translateContours(dot.contours, (cb.minX + cb.maxX - db.minX - db.maxX) * 0.5, Math.round(xh * 0.62));
    return packContoursAsGlyph([...cloneContours(comma.contours), ...top], lsb, lsb);
  });
  put("'", () => {
    const dot = nextGlyphs['.'];
    if (dot) {
      const db = getGlyphBounds(dot.contours)!;
      const stretched = scaleContoursAround(dot.contours, (db.minX + db.maxX) * 0.5, db.minY, 0.85, 1.85);
      const sb = getGlyphBounds(stretched)!;
      return packContoursAsGlyph(translateContours(stretched, 0, cap - sb.maxY), lsb, lsb);
    }
    return packContoursAsGlyph([makeRectContour(0, cap - 180, Math.round(estStem * 0.85), 170)], lsb, lsb);
  });
  put('"', () => {
    const q = nextGlyphs["'"];
    if (!q) return null;
    const qb = getGlyphBounds(q.contours)!;
    const gap = Math.max(24, Math.round(qb.width * 0.45));
    const q2 = translateContours(q.contours, qb.width + gap, 0);
    return packContoursAsGlyph([...cloneContours(q.contours), ...q2], lsb, lsb);
  });
  put('-', () => packContoursAsGlyph([makeRectContour(0, Math.round(xh * 0.48), Math.round(cap * 0.3), Math.round(estStem * 0.88))], lsb, lsb));
  put('_', () => {
    const dash = nextGlyphs['-'];
    if (dash) {
      const db = getGlyphBounds(dash.contours)!;
      const wide = scaleContoursAround(dash.contours, (db.minX + db.maxX) * 0.5, db.minY, 1.45, 0.85);
      const wb = getGlyphBounds(wide)!;
      return packContoursAsGlyph(translateContours(wide, 0, -Math.round(cap * 0.13) - wb.minY), lsb, lsb);
    }
    return packContoursAsGlyph([makeRectContour(0, -100, 320, Math.round(estStem * 0.78))], lsb, lsb);
  });
  put('|', () => packContoursAsGlyph([makeRectContour(0, -80, Math.round(estStem * 0.9), cap + 140)], lsb, lsb));
  put('/', () => packContoursAsGlyph([[
    makeCornerPoint(0, 0), makeCornerPoint(170, cap),
    makeCornerPoint(170 + estStem, cap), makeCornerPoint(estStem, 0)
  ]], lsb, lsb));
  put('\\', () => {
    const sl = nextGlyphs['/'];
    if (sl) {
      const sb = getGlyphBounds(sl.contours)!;
      return packContoursAsGlyph(flipContoursH(sl.contours, (sb.minX + sb.maxX) * 0.5), lsb, lsb);
    }
    return packContoursAsGlyph([[
      makeCornerPoint(170, 0), makeCornerPoint(0, cap),
      makeCornerPoint(estStem, cap), makeCornerPoint(170 + estStem, 0)
    ]], lsb, lsb);
  });
  put('=', () => {
    const dash = nextGlyphs['-'];
    if (dash) {
      const db = getGlyphBounds(dash.contours)!;
      const offset = Math.max(Math.round(db.height * 0.95), 72);
      const bot = translateContours(dash.contours, 0, -offset);
      const top = translateContours(dash.contours, 0, offset);
      return packContoursAsGlyph([...bot, ...top], lsb, lsb);
    }
    return packContoursAsGlyph([
      makeRectContour(0, 210, 260, Math.round(estStem * 0.82)),
      makeRectContour(0, 360, 260, Math.round(estStem * 0.82))
    ], lsb, lsb);
  });
  put('!', () => {
    const dot = nextGlyphs['.'];
    const db = dot ? getGlyphBounds(dot.contours) : null;
    const w = db ? db.width : estStem;
    const barY = (db ? db.maxY : estStem) + Math.round(estStem * 0.75);
    const bar = makeRectContour(db ? db.minX : 0, barY, w, Math.max(120, cap - barY));
    return packContoursAsGlyph([...(dot ? cloneContours(dot.contours) : [makeRectContour(0, 0, w, w)]), bar], lsb, lsb);
  });

  // --- 2. Dashes (from font's own hyphen '-' or em-dash '—') ---
  put('–', () => {
    if (nextGlyphs['-']) {
      const b = getGlyphBounds(nextGlyphs['-'].contours)!;
      return packContoursAsGlyph(scaleContoursAround(nextGlyphs['-'].contours, (b.minX + b.maxX) * 0.5, (b.minY + b.maxY) * 0.5, 1.5, 1), lsb, lsb);
    }
    if (nextGlyphs['—']) {
      const b = getGlyphBounds(nextGlyphs['—'].contours)!;
      return packContoursAsGlyph(scaleContoursAround(nextGlyphs['—'].contours, (b.minX + b.maxX) * 0.5, (b.minY + b.maxY) * 0.5, 0.68, 1), lsb, lsb);
    }
    return packContoursAsGlyph([makeRectContour(0, Math.round(xh * 0.48), 320, Math.round(estStem * 0.88))], lsb, lsb);
  });
  put('—', () => {
    if (nextGlyphs['-']) {
      const b = getGlyphBounds(nextGlyphs['-'].contours)!;
      return packContoursAsGlyph(scaleContoursAround(nextGlyphs['-'].contours, (b.minX + b.maxX) * 0.5, (b.minY + b.maxY) * 0.5, 2.2, 1), lsb, lsb);
    }
    return packContoursAsGlyph([makeRectContour(0, Math.round(xh * 0.48), 460, Math.round(estStem * 0.88))], lsb, lsb);
  });

  // --- 3. Grave (`) & Acute (´) from font's own apostrophe (') ---
  put('`', () => {
    const src = nextGlyphs["'"];
    if (!src) return null;
    const b = getGlyphBounds(src.contours)!;
    const sheared = slantContours(src.contours, (b.minY + b.maxY) * 0.5, -0.52);
    const sb = getGlyphBounds(sheared)!;
    return packContoursAsGlyph(translateContours(sheared, 0, Math.round(cap * 0.96) - sb.maxY), lsb, lsb);
  });
  put('´', () => {
    const src = nextGlyphs["'"];
    if (!src) return null;
    const b = getGlyphBounds(src.contours)!;
    const sheared = slantContours(src.contours, (b.minY + b.maxY) * 0.5, 0.52);
    const sb = getGlyphBounds(sheared)!;
    return packContoursAsGlyph(translateContours(sheared, 0, Math.round(cap * 0.96) - sb.maxY), lsb, lsb);
  });

  // --- 4. Smart Quotes (‘ ’ “ ” ‚ „) from font's own comma (,) or apostrophe (') ---
  put('’', () => {
    const src = nextGlyphs[','] || nextGlyphs["'"];
    if (!src) return null;
    const b = getGlyphBounds(src.contours)!;
    return packContoursAsGlyph(translateContours(src.contours, 0, cap - b.maxY), lsb, lsb);
  });
  put('‘', () => {
    const rq = nextGlyphs['’'] || nextGlyphs[','] || nextGlyphs["'"];
    if (!rq) return null;
    const b = getGlyphBounds(rq.contours)!;
    const rot = rotateContoursAround(rq.contours, (b.minX + b.maxX) * 0.5, (b.minY + b.maxY) * 0.5, 180);
    const rb = getGlyphBounds(rot)!;
    return packContoursAsGlyph(translateContours(rot, 0, cap - rb.maxY), lsb, lsb);
  });
  put('”', () => {
    const rq = nextGlyphs['’'] || nextGlyphs["'"];
    if (!rq) return null;
    const b = getGlyphBounds(rq.contours)!;
    const gap = Math.max(20, Math.round(b.width * 0.35));
    return packContoursAsGlyph([...cloneContours(rq.contours), ...translateContours(rq.contours, b.width + gap, 0)], lsb, lsb);
  });
  put('“', () => {
    const lq = nextGlyphs['‘'] || nextGlyphs["'"];
    if (!lq) return null;
    const b = getGlyphBounds(lq.contours)!;
    const gap = Math.max(20, Math.round(b.width * 0.35));
    return packContoursAsGlyph([...cloneContours(lq.contours), ...translateContours(lq.contours, b.width + gap, 0)], lsb, lsb);
  });
  put('‚', () => {
    const c = nextGlyphs[','];
    if (!c) return null;
    return packContoursAsGlyph(cloneContours(c.contours), lsb, lsb);
  });
  put('„', () => {
    const c = nextGlyphs[','];
    if (!c) return null;
    const b = getGlyphBounds(c.contours)!;
    const gap = Math.max(20, Math.round(b.width * 0.35));
    return packContoursAsGlyph([...cloneContours(c.contours), ...translateContours(c.contours, b.width + gap, 0)], lsb, lsb);
  });

  // --- 5. Ellipsis (…), Bullet (•), Inverted (¡ ¿), Guillemets (‹ › « ») ---
  put('…', () => {
    const dot = nextGlyphs['.'];
    if (!dot) return null;
    const b = getGlyphBounds(dot.contours)!;
    const step = b.width + Math.max(36, Math.round(b.width * 0.72));
    return packContoursAsGlyph([
      ...cloneContours(dot.contours),
      ...translateContours(dot.contours, step, 0),
      ...translateContours(dot.contours, step * 2, 0)
    ], lsb, lsb);
  });
  put('•', () => {
    const dot = nextGlyphs['.'];
    if (dot) {
      const b = getGlyphBounds(dot.contours)!;
      const sc = scaleContoursAround(dot.contours, (b.minX + b.maxX) * 0.5, (b.minY + b.maxY) * 0.5, 1.35, 1.35);
      const sb = getGlyphBounds(sc)!;
      return packContoursAsGlyph(translateContours(sc, 0, Math.round(xh * 0.52) - (sb.minY + sb.maxY) * 0.5), lsb, lsb);
    }
    return packContoursAsGlyph([makeBezierCircleContour(120, Math.round(xh * 0.52), Math.round(estStem * 0.85))], lsb, lsb);
  });
  put('¡', () => {
    const ex = nextGlyphs['!'];
    if (!ex) return null;
    const b = getGlyphBounds(ex.contours)!;
    const rot = rotateContoursAround(ex.contours, (b.minX + b.maxX) * 0.5, (b.minY + b.maxY) * 0.5, 180);
    const rb = getGlyphBounds(rot)!;
    return packContoursAsGlyph(translateContours(rot, 0, Math.round(xh * 0.92) - rb.maxY), lsb, lsb);
  });
  put('¿', () => {
    const q = nextGlyphs['?'];
    if (!q) return null;
    const b = getGlyphBounds(q.contours)!;
    const rot = rotateContoursAround(q.contours, (b.minX + b.maxX) * 0.5, (b.minY + b.maxY) * 0.5, 180);
    const rb = getGlyphBounds(rot)!;
    return packContoursAsGlyph(translateContours(rot, 0, Math.round(xh * 0.92) - rb.maxY), lsb, lsb);
  });
  put('‹', () => {
    const lt = nextGlyphs['<'];
    if (!lt) return null;
    const b = getGlyphBounds(lt.contours)!;
    const sc = scaleContoursAround(lt.contours, (b.minX + b.maxX) * 0.5, (b.minY + b.maxY) * 0.5, 0.72, 0.72);
    const sb = getGlyphBounds(sc)!;
    return packContoursAsGlyph(translateContours(sc, 0, Math.round(xh * 0.5) - (sb.minY + sb.maxY) * 0.5), lsb, lsb);
  });
  put('›', () => {
    const gt = nextGlyphs['>'];
    if (!gt) return null;
    const b = getGlyphBounds(gt.contours)!;
    const sc = scaleContoursAround(gt.contours, (b.minX + b.maxX) * 0.5, (b.minY + b.maxY) * 0.5, 0.72, 0.72);
    const sb = getGlyphBounds(sc)!;
    return packContoursAsGlyph(translateContours(sc, 0, Math.round(xh * 0.5) - (sb.minY + sb.maxY) * 0.5), lsb, lsb);
  });
  put('«', () => {
    const gl = nextGlyphs['‹'];
    if (!gl) return null;
    const b = getGlyphBounds(gl.contours)!;
    const step = Math.round(b.width * 0.85);
    return packContoursAsGlyph([...cloneContours(gl.contours), ...translateContours(gl.contours, step, 0)], lsb, lsb);
  });
  put('»', () => {
    const gr = nextGlyphs['›'];
    if (!gr) return null;
    const b = getGlyphBounds(gr.contours)!;
    const step = Math.round(b.width * 0.85);
    return packContoursAsGlyph([...cloneContours(gr.contours), ...translateContours(gr.contours, step, 0)], lsb, lsb);
  });

  // --- 6. Math Operators (± × ÷ ≠ ≤ ≥ ‰ °) ---
  put('×', () => {
    const plus = nextGlyphs['+'];
    if (!plus) return null;
    const b = getGlyphBounds(plus.contours)!;
    const rot = rotateContoursAround(plus.contours, (b.minX + b.maxX) * 0.5, (b.minY + b.maxY) * 0.5, 45);
    return packContoursAsGlyph(rot, lsb, lsb);
  });
  put('±', () => {
    const plus = nextGlyphs['+'];
    const minus = nextGlyphs['-'];
    if (!plus || !minus) return null;
    const pb = getGlyphBounds(plus.contours)!;
    const mb = getGlyphBounds(minus.contours)!;
    const pLift = translateContours(plus.contours, 0, Math.round(mb.height * 0.85));
    const pLiftB = getGlyphBounds(pLift)!;
    const mScaled = scaleContoursAround(minus.contours, (mb.minX + mb.maxX) * 0.5, (mb.minY + mb.maxY) * 0.5, pb.width / Math.max(40, mb.width), 1);
    const msb = getGlyphBounds(mScaled)!;
    const mPlaced = translateContours(
      mScaled,
      (pLiftB.minX + pLiftB.maxX - msb.minX - msb.maxX) * 0.5,
      pLiftB.minY - Math.max(36, Math.round(mb.height * 0.65)) - msb.maxY
    );
    return packContoursAsGlyph([...pLift, ...mPlaced], lsb, lsb);
  });
  put('÷', () => {
    const minus = nextGlyphs['-'];
    const dot = nextGlyphs['.'];
    if (!minus || !dot) return null;
    const mb = getGlyphBounds(minus.contours)!;
    const db = getGlyphBounds(dot.contours)!;
    const mcx = (mb.minX + mb.maxX) * 0.5;
    const dcx = (db.minX + db.maxX) * 0.5;
    const gap = Math.max(48, Math.round(mb.height * 0.85));
    const dotTop = translateContours(dot.contours, mcx - dcx, mb.maxY + gap - db.minY);
    const dotBot = translateContours(dot.contours, mcx - dcx, mb.minY - gap - db.maxY);
    return packContoursAsGlyph([...cloneContours(minus.contours), ...dotTop, ...dotBot], lsb, lsb);
  });
  put('≠', () => {
    const eq = nextGlyphs['='];
    const sl = nextGlyphs['/'];
    if (!eq || !sl) return null;
    const eb = getGlyphBounds(eq.contours)!;
    const sb = getGlyphBounds(sl.contours)!;
    const targetH = Math.max(eb.height * 1.7, cap * 0.56);
    const sf = targetH / Math.max(40, sb.height);
    const sScaled = scaleContoursAround(sl.contours, (sb.minX + sb.maxX) * 0.5, (sb.minY + sb.maxY) * 0.5, sf * 0.82, sf);
    const ssb = getGlyphBounds(sScaled)!;
    const sPlaced = translateContours(
      sScaled,
      (eb.minX + eb.maxX - ssb.minX - ssb.maxX) * 0.5,
      (eb.minY + eb.maxY - ssb.minY - ssb.maxY) * 0.5
    );
    return packContoursAsGlyph([...cloneContours(eq.contours), ...sPlaced], lsb, lsb, true);
  });
  put('≤', () => {
    const lt = nextGlyphs['<'];
    const minus = nextGlyphs['-'];
    if (!lt || !minus) return null;
    const lb = getGlyphBounds(lt.contours)!;
    const mb = getGlyphBounds(minus.contours)!;
    const lLift = translateContours(lt.contours, 0, Math.round(mb.height * 0.85));
    const llb = getGlyphBounds(lLift)!;
    const mScaled = scaleContoursAround(minus.contours, (mb.minX + mb.maxX) * 0.5, (mb.minY + mb.maxY) * 0.5, lb.width / Math.max(40, mb.width), 0.95);
    const msb = getGlyphBounds(mScaled)!;
    const mPlaced = translateContours(
      mScaled,
      (llb.minX + llb.maxX - msb.minX - msb.maxX) * 0.5,
      llb.minY - Math.max(36, Math.round(mb.height * 0.65)) - msb.maxY
    );
    return packContoursAsGlyph([...lLift, ...mPlaced], lsb, lsb);
  });
  put('≥', () => {
    const gt = nextGlyphs['>'];
    const minus = nextGlyphs['-'];
    if (!gt || !minus) return null;
    const gb = getGlyphBounds(gt.contours)!;
    const mb = getGlyphBounds(minus.contours)!;
    const gLift = translateContours(gt.contours, 0, Math.round(mb.height * 0.85));
    const glb = getGlyphBounds(gLift)!;
    const mScaled = scaleContoursAround(minus.contours, (mb.minX + mb.maxX) * 0.5, (mb.minY + mb.maxY) * 0.5, gb.width / Math.max(40, mb.width), 0.95);
    const msb = getGlyphBounds(mScaled)!;
    const mPlaced = translateContours(
      mScaled,
      (glb.minX + glb.maxX - msb.minX - msb.maxX) * 0.5,
      glb.minY - Math.max(36, Math.round(mb.height * 0.65)) - msb.maxY
    );
    return packContoursAsGlyph([...gLift, ...mPlaced], lsb, lsb);
  });
  put('°', () => {
    const ringSrc = nextGlyphs['o'] || nextGlyphs['0'] || nextGlyphs['O'];
    if (ringSrc) {
      const b = getGlyphBounds(ringSrc.contours)!;
      const targetH = Math.round(cap * 0.34);
      const sf = targetH / Math.max(40, b.height);
      const sc = scaleContoursAround(ringSrc.contours, b.minX, b.maxY, sf, sf);
      const sb = getGlyphBounds(sc)!;
      return packContoursAsGlyph(translateContours(sc, 0, cap - sb.maxY), lsb, lsb);
    }
    const r = Math.round(cap * 0.16);
    return packContoursAsGlyph([
      makeBezierCircleContour(r, cap - r, r, false),
      makeBezierCircleContour(r, cap - r, Math.round(r * 0.52), true)
    ], lsb, lsb);
  });
  put('‰', () => {
    const pct = nextGlyphs['%'];
    if (!pct) return null;
    const pb = getGlyphBounds(pct.contours)!;
    const deg = nextGlyphs['°'];
    if (deg) {
      const db = getGlyphBounds(deg.contours)!;
      const sc = scaleContoursAround(deg.contours, db.minX, db.minY, 0.88, 0.88);
      const sb = getGlyphBounds(sc)!;
      const extraZero = translateContours(sc, pb.maxX + Math.round(estStem * 0.35) - sb.minX, pb.minY - sb.minY);
      return packContoursAsGlyph([...cloneContours(pct.contours), ...extraZero], lsb, lsb);
    }
    const r = Math.round(pb.height * 0.14);
    const cx = pb.maxX + r + 24;
    const cy = pb.minY + r;
    return packContoursAsGlyph([
      ...cloneContours(pct.contours),
      makeBezierCircleContour(cx, cy, r, false),
      makeBezierCircleContour(cx, cy, Math.round(r * 0.48), true)
    ], lsb, lsb);
  });

  // --- 7. Currency & Trademark / Copyright (¢ © ® ™ ¥ €) ---
  put('¢', () => {
    const cSrc = nextGlyphs['c'] || nextGlyphs['C'];
    if (!cSrc) return null;
    const cb = getGlyphBounds(cSrc.contours)!;
    const barW = Math.max(36, Math.round(estStem * 0.68));
    const padY = Math.round(cb.height * 0.18);
    const bar = makeRectContour(
      Math.round((cb.minX + cb.maxX - barW) * 0.5),
      cb.minY - padY,
      barW,
      cb.height + padY * 2
    );
    return packContoursAsGlyph([...cloneContours(cSrc.contours), bar], lsb, lsb, true);
  });
  const buildCircledLetter = (ch: string): GlyphData | null => {
    const src = nextGlyphs[ch] || nextGlyphs[ch.toLowerCase()];
    if (!src) return null;
    const b = getGlyphBounds(src.contours)!;
    const rOuter = Math.round(cap * 0.44);
    const stroke = Math.max(32, Math.round(estStem * 0.62));
    const rInner = Math.max(60, rOuter - stroke);
    const targetH = rInner * 1.15;
    const sf = Math.min(targetH / Math.max(40, b.height), (rInner * 1.25) / Math.max(40, b.width));
    const sc = scaleContoursAround(src.contours, (b.minX + b.maxX) * 0.5, (b.minY + b.maxY) * 0.5, sf, sf);
    const sb = getGlyphBounds(sc)!;
    const cy = Math.round(cap * 0.5);
    const cx = rOuter;
    const letterPlaced = translateContours(sc, cx - (sb.minX + sb.maxX) * 0.5, cy - (sb.minY + sb.maxY) * 0.5);
    return packContoursAsGlyph([
      makeBezierCircleContour(cx, cy, rOuter, false),
      makeBezierCircleContour(cx, cy, rInner, true),
      ...letterPlaced
    ], lsb, lsb);
  };
  put('©', () => buildCircledLetter('C'));
  put('®', () => buildCircledLetter('R'));
  put('™', () => {
    const gT = nextGlyphs['T'], gM = nextGlyphs['M'];
    if (!gT || !gM) return null;
    const bT = getGlyphBounds(gT.contours)!, bM = getGlyphBounds(gM.contours)!;
    const sf = 0.44;
    const cT = scaleContoursAround(gT.contours, bT.minX, bT.maxY, sf, sf);
    const cM = scaleContoursAround(gM.contours, bM.minX, bM.maxY, sf, sf);
    const nbT = getGlyphBounds(cT)!, nbM = getGlyphBounds(cM)!;
    const gap = Math.max(18, Math.round(estStem * 0.35));
    const pT = translateContours(cT, 0, cap - nbT.maxY);
    const pM = translateContours(cM, nbT.maxX + gap - nbM.minX, cap - nbM.maxY);
    return packContoursAsGlyph([...pT, ...pM], lsb, lsb);
  });
  put('¥', () => {
    const gY = nextGlyphs['Y'];
    if (!gY) return null;
    const yb = getGlyphBounds(gY.contours)!;
    const barW = Math.round(yb.width * 0.84);
    const barH = Math.max(36, Math.round(estStem * 0.62));
    const x0 = Math.round((yb.minX + yb.maxX - barW) * 0.5);
    const y1 = Math.round(yb.minY + yb.height * 0.2);
    const y2 = Math.round(yb.minY + yb.height * 0.4);
    return packContoursAsGlyph([
      ...cloneContours(gY.contours),
      makeRectContour(x0, y1, barW, barH),
      makeRectContour(x0, y2, barW, barH)
    ], lsb, lsb, true);
  });
  put('€', () => {
    const gC = nextGlyphs['C'];
    if (!gC) return null;
    const cb = getGlyphBounds(gC.contours)!;
    const barW = Math.round(cb.width * 0.72);
    const barH = Math.max(36, Math.round(estStem * 0.62));
    const x0 = Math.round(cb.minX - cb.width * 0.16);
    const y1 = Math.round(cb.minY + cb.height * 0.33);
    const y2 = Math.round(cb.minY + cb.height * 0.55);
    return packContoursAsGlyph([
      ...cloneContours(gC.contours),
      makeRectContour(x0, y1, barW, barH),
      makeRectContour(x0, y2, barW, barH)
    ], lsb, lsb, true);
  });

  // --- 8. Superscripts (¹ ² ³) & Fractions (½ ¼ ¾) ---
  const buildSuperscript = (digit: string): GlyphData | null => {
    const src = nextGlyphs[digit];
    if (!src) return null;
    const b = getGlyphBounds(src.contours)!;
    const sf = 0.52;
    const sc = scaleContoursAround(src.contours, b.minX, b.maxY, sf, sf);
    const sb = getGlyphBounds(sc)!;
    return packContoursAsGlyph(translateContours(sc, 0, Math.round(cap * 1.02) - sb.maxY), lsb, lsb);
  };
  put('¹', () => buildSuperscript('1'));
  put('²', () => buildSuperscript('2'));
  put('³', () => buildSuperscript('3'));

  const buildFraction = (numCh: string, denCh: string): GlyphData | null => {
    const gN = nextGlyphs[numCh], gD = nextGlyphs[denCh], gS = nextGlyphs['/'];
    if (!gN || !gD || !gS) return null;
    const bN = getGlyphBounds(gN.contours)!, bD = getGlyphBounds(gD.contours)!, bS = getGlyphBounds(gS.contours)!;
    const sf = 0.48;
    const cN = scaleContoursAround(gN.contours, bN.minX, bN.maxY, sf, sf);
    const cD = scaleContoursAround(gD.contours, bD.minX, bD.minY, sf, sf);
    const nbN = getGlyphBounds(cN)!, nbD = getGlyphBounds(cD)!;
    const slScale = (cap * 0.92) / Math.max(40, bS.height);
    const cS = scaleContoursAround(gS.contours, bS.minX, bS.minY, slScale * 0.9, slScale);
    const nbS = getGlyphBounds(cS)!;

    const pN = translateContours(cN, 0, cap - nbN.maxY);
    const pNb = getGlyphBounds(pN)!;
    const pS = translateContours(cS, pNb.maxX - Math.round(nbS.width * 0.25) - nbS.minX, Math.round(cap * 0.02) - nbS.minY);
    const pSb = getGlyphBounds(pS)!;
    const pD = translateContours(cD, pSb.maxX - Math.round(nbS.width * 0.25) - nbD.minX, 0 - nbD.minY);
    return packContoursAsGlyph([...pN, ...pS, ...pD], lsb, lsb);
  };
  put('½', () => buildFraction('1', '2'));
  put('¼', () => buildFraction('1', '4'));
  put('¾', () => buildFraction('3', '4'));

  return { nextGlyphs, added: addedKeys.length, addedKeys };
}
