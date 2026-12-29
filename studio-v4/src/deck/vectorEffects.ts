import opentype from 'opentype.js';
import type { PerspectiveQuad, TextEffectConfig } from '../types/deck';

export interface VectorTextDrawOptions {
  ctx: CanvasRenderingContext2D;
  font: opentype.Font;
  text: string;
  centerX: number;
  baselineY: number;
  fontSizePx: number;
  inkColor: string;
  effects: TextEffectConfig;
  align?: 'center' | 'left' | 'right';
  /** Optional substring to highlight in a custom color (used on Ligatures slide!) */
  highlightSubstring?: string | null;
  highlightColor?: string | null;
  maxWidthPx?: number;
}

interface PositionedGlyphRun {
  glyphs: Array<{
    glyph: opentype.Glyph;
    x: number;
    adv: number;
    isHighlighted: boolean;
  }>;
  totalWidthPx: number;
  effectiveScale: number;
}

export function layoutVectorGlyphRun(
  font: opentype.Font,
  text: string,
  fontSizePx: number,
  trackingUnits: number,
  highlightSubstring?: string | null,
  maxWidthPx?: number
): PositionedGlyphRun {
  const upm = Math.max(256, font.unitsPerEm || 1000);
  let scale = fontSizePx / upm;

  // Map character ranges to detect highlighted ligatures or substrings
  const hlRanges: Array<[number, number]> = [];
  if (highlightSubstring && highlightSubstring.length > 0) {
    let startIdx = 0;
    while (startIdx < text.length) {
      const idx = text.indexOf(highlightSubstring, startIdx);
      if (idx < 0) break;
      hlRanges.push([idx, idx + highlightSubstring.length]);
      startIdx = idx + highlightSubstring.length;
    }
  }

  // Use stringToGlyphs so OpenType GSUB ('liga') triggers automatically!
  const rawGlyphs = font.stringToGlyphs(text);

  // Measure in font units first
  const trackingU = trackingUnits || 0;
  let totalUnits = 0;
  for (let i = 0; i < rawGlyphs.length; i++) {
    const g = rawGlyphs[i];
    const adv = g.advanceWidth ?? Math.round(upm * 0.45);
    let kern = 0;
    if (i + 1 < rawGlyphs.length) {
      kern = font.getKerningValue(g, rawGlyphs[i + 1]) || 0;
    }
    totalUnits += adv + kern + (i + 1 < rawGlyphs.length ? trackingU : 0);
  }

  if (maxWidthPx && totalUnits * scale > maxWidthPx && totalUnits > 0) {
    scale = maxWidthPx / totalUnits;
  }

  // Determine which output glyphs correspond to highlightSubstring
  // When GSUB replaces N chars with 1 ligature glyph, rawGlyphs.length < text.length!
  const highlightedGlyphIndices = new Set<number>();
  if (hlRanges.length > 0) {
    if (rawGlyphs.length < text.length) {
      // Mark any non-ASCII-single-char ligature glyph or matching position
      let charCursor = 0;
      for (let gIdx = 0; gIdx < rawGlyphs.length; gIdx++) {
        const g = rawGlyphs[gIdx];
        const nm = g.name || '';
        const looksLiga =
          !g.unicode ||
          g.unicode >= 0xfb00 ||
          nm.startsWith('lig_') ||
          nm.includes('_') ||
          (highlightSubstring && nm.toLowerCase() === highlightSubstring.toLowerCase());
        const span = looksLiga && highlightSubstring ? highlightSubstring.length : 1;
        const gStart = charCursor;
        const gEnd = charCursor + span;
        if (hlRanges.some(([rs, re]) => Math.max(rs, gStart) < Math.min(re, gEnd))) {
          highlightedGlyphIndices.add(gIdx);
        }
        charCursor += span;
      }
    } else {
      for (let gIdx = 0; gIdx < rawGlyphs.length; gIdx++) {
        if (hlRanges.some(([rs, re]) => gIdx >= rs && gIdx < re)) {
          highlightedGlyphIndices.add(gIdx);
        }
      }
    }
  }

  let curX = 0;
  const positioned = rawGlyphs.map((g, i) => {
    const adv = (g.advanceWidth ?? Math.round(upm * 0.45)) * scale;
    const kern = i + 1 < rawGlyphs.length ? (font.getKerningValue(g, rawGlyphs[i + 1]) || 0) * scale : 0;
    const track = i + 1 < rawGlyphs.length ? trackingU * scale : 0;
    const item = {
      glyph: g,
      x: curX,
      adv,
      isHighlighted: highlightedGlyphIndices.has(i)
    };
    curX += adv + kern + track;
    return item;
  });

  return {
    glyphs: positioned,
    totalWidthPx: curX,
    effectiveScale: scale
  };
}

/**
 * Applies Skew X, Skew Y, Sinusoidal Wave, and Circular Arc envelope distortion
 * to any canvas-space point (px, py) relative to the text run center & baseline!
 */
function warpPoint(
  px: number,
  py: number,
  originCenterX: number,
  baselineY: number,
  runWidth: number,
  capHeightPx: number,
  effects: TextEffectConfig
): { x: number; y: number } {
  // Local coordinates centered horizontally on text run, y upwards from baseline
  let lx = px - originCenterX;
  let ly = baselineY - py;

  // 1. Skew X (italic slant) & Skew Y (isometric rise)
  if (effects.skewXDeg) {
    lx += ly * Math.tan((effects.skewXDeg * Math.PI) / 180);
  }
  if (effects.skewYDeg) {
    ly += lx * Math.tan((effects.skewYDeg * Math.PI) / 180);
  }

  // 2. Sinusoidal Wave envelope warp
  if (effects.waveAmp && Math.abs(effects.waveAmp) > 0.1) {
    const safeW = Math.max(120, runWidth);
    const ampPx = (effects.waveAmp / 100) * capHeightPx;
    const phaseRad = ((effects.wavePhaseDeg || 0) * Math.PI) / 180;
    const cycles = Math.max(0.25, effects.waveFreq || 1.5);
    const angle = (lx / safeW) * Math.PI * 2 * cycles + phaseRad;
    ly += Math.sin(angle) * ampPx;
  }

  // 3. Circular Arc bend (-100..+100)
  if (effects.arcBend && Math.abs(effects.arcBend) > 0.5) {
    const safeW = Math.max(160, runWidth);
    const maxSweepRad = (Math.min(100, Math.max(-100, effects.arcBend)) / 100) * (Math.PI * 0.72);
    const radius = safeW / maxSweepRad; // signed radius
    const theta = lx / radius;
    const rPoint = radius + ly;
    const arcX = Math.sin(theta) * rPoint;
    const arcY = rPoint * Math.cos(theta) - radius;
    lx = arcX;
    ly = arcY;
  }

  return {
    x: originCenterX + lx,
    y: baselineY - ly
  };
}

function appendWarpedGlyphPath(
  ctx: CanvasRenderingContext2D,
  glyph: opentype.Glyph,
  glyphOriginX: number,
  baselineY: number,
  scale: number,
  runCenterX: number,
  runWidth: number,
  capHeightPx: number,
  effects: TextEffectConfig,
  dxOffset = 0,
  dyOffset = 0
): void {
  const otPath = glyph.getPath(glyphOriginX, baselineY, scale * (glyph.path?.unitsPerEm || 1000));
  const cmds = otPath.commands;
  if (!cmds || cmds.length < 3) return;

  const needsCurveSubdivision = Math.abs(effects.waveAmp || 0) > 0.2 || Math.abs(effects.arcBend || 0) > 0.5;
  let curX = glyphOriginX;
  let curY = baselineY;
  let subStartX = curX;
  let subStartY = curY;

  const wp = (x: number, y: number) => {
    const p = warpPoint(x, y, runCenterX, baselineY, runWidth, capHeightPx, effects);
    return { x: p.x + dxOffset, y: p.y + dyOffset };
  };

  const emitLine = (x0: number, y0: number, x1: number, y1: number) => {
    if (!needsCurveSubdivision) {
      const p1 = wp(x1, y1);
      ctx.lineTo(p1.x, p1.y);
      return;
    }
    const steps = 4;
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      const p = wp(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t);
      ctx.lineTo(p.x, p.y);
    }
  };

  for (const cmd of cmds) {
    if (cmd.type === 'M') {
      curX = cmd.x;
      curY = cmd.y;
      subStartX = curX;
      subStartY = curY;
      const p = wp(curX, curY);
      ctx.moveTo(p.x, p.y);
    } else if (cmd.type === 'L') {
      emitLine(curX, curY, cmd.x, cmd.y);
      curX = cmd.x;
      curY = cmd.y;
    } else if (cmd.type === 'C') {
      const c1 = wp(cmd.x1, cmd.y1);
      const c2 = wp(cmd.x2, cmd.y2);
      const end = wp(cmd.x, cmd.y);
      ctx.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, end.x, end.y);
      curX = cmd.x;
      curY = cmd.y;
    } else if (cmd.type === 'Q') {
      const c1 = wp(cmd.x1, cmd.y1);
      const end = wp(cmd.x, cmd.y);
      ctx.quadraticCurveTo(c1.x, c1.y, end.x, end.y);
      curX = cmd.x;
      curY = cmd.y;
    } else if (cmd.type === 'Z') {
      if (needsCurveSubdivision && (Math.hypot(curX - subStartX, curY - subStartY) > 1)) {
        emitLine(curX, curY, subStartX, subStartY);
      }
      ctx.closePath();
      curX = subStartX;
      curY = subStartY;
    }
  }
}

function buildFillPaint(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  baselineY: number,
  width: number,
  capHeightPx: number,
  inkColor: string,
  effects: TextEffectConfig
): string | CanvasGradient {
  if (effects.fillMode === 'solid') return inkColor;

  const angle = ((effects.gradientAngleDeg || 135) * Math.PI) / 180;
  const halfW = Math.max(80, width * 0.5);
  const halfH = Math.max(40, capHeightPx * 0.6);
  const cy = baselineY - capHeightPx * 0.45;
  const dx = Math.cos(angle) * halfW;
  const dy = Math.sin(angle) * halfH;
  const grad = ctx.createLinearGradient(centerX - dx, cy - dy, centerX + dx, cy + dy);

  if (effects.fillMode === 'foil-gold') {
    grad.addColorStop(0, '#9c732b');
    grad.addColorStop(0.24, '#f6DF9B');
    grad.addColorStop(0.48, '#d4a74a');
    grad.addColorStop(0.74, '#fff2c6');
    grad.addColorStop(1, '#9e7429');
    return grad;
  }
  if (effects.fillMode === 'foil-silver') {
    grad.addColorStop(0, '#64748b');
    grad.addColorStop(0.25, '#f1f5f9');
    grad.addColorStop(0.5, '#94a3b8');
    grad.addColorStop(0.78, '#ffffff');
    grad.addColorStop(1, '#475569');
    return grad;
  }
  if (effects.fillMode === 'foil-rose') {
    grad.addColorStop(0, '#9f584d');
    grad.addColorStop(0.28, '#fbd0c8');
    grad.addColorStop(0.52, '#d88c7e');
    grad.addColorStop(0.78, '#ffe6e1');
    grad.addColorStop(1, '#8c493f');
    return grad;
  }

  grad.addColorStop(0, inkColor);
  grad.addColorStop(1, effects.gradientEndColor || inkColor);
  return grad;
}

export function drawStyledVectorText(opts: VectorTextDrawOptions): { width: number; scale: number } {
  const {
    ctx,
    font,
    text,
    centerX,
    baselineY,
    fontSizePx,
    inkColor,
    effects,
    align = 'center',
    highlightSubstring,
    highlightColor,
    maxWidthPx
  } = opts;

  if (!text) return { width: 0, scale: 0 };

  const scaledFontSize = fontSizePx * (effects.scaleMultiplier || 1);
  const run = layoutVectorGlyphRun(
    font,
    text,
    scaledFontSize,
    effects.trackingUnits || 0,
    highlightSubstring,
    maxWidthPx
  );
  if (!run.glyphs.length) return { width: 0, scale: 0 };

  const startX =
    align === 'left'
      ? centerX
      : align === 'right'
        ? centerX - run.totalWidthPx
        : centerX - run.totalWidthPx * 0.5;
  const runCenterX = startX + run.totalWidthPx * 0.5;
  const capHeightPx = run.effectiveScale * (font.ascender || 750) * 0.9;

  // 1. Hard Retro Extrude Block Shadow (multi-step solid vector extrusion!)
  if (effects.retroShadow && effects.retroDepth > 0) {
    const rad = ((effects.retroAngleDeg || 45) * Math.PI) / 180;
    const totalDepth = effects.retroDepth * (scaledFontSize / 96);
    const steps = Math.max(3, Math.min(20, Math.ceil(totalDepth / 1.5)));
    ctx.save();
    ctx.fillStyle = effects.retroColor || '#000000';
    for (let s = steps; s >= 1; s--) {
      const dist = (s / steps) * totalDepth;
      const ox = Math.cos(rad) * dist;
      const oy = Math.sin(rad) * dist;
      ctx.beginPath();
      for (const item of run.glyphs) {
        appendWarpedGlyphPath(
          ctx,
          item.glyph,
          startX + item.x,
          baselineY,
          run.effectiveScale,
          runCenterX,
          run.totalWidthPx,
          capHeightPx,
          effects,
          ox,
          oy
        );
      }
      ctx.fill('nonzero');
    }
    ctx.restore();
  }

  // Group normal vs highlighted glyphs
  const drawPass = (onlyHighlighted: boolean, paint: string | CanvasGradient) => {
    const subset = run.glyphs.filter(g => g.isHighlighted === onlyHighlighted);
    if (!subset.length) return;

    ctx.save();
    ctx.beginPath();
    for (const item of subset) {
      appendWarpedGlyphPath(
        ctx,
        item.glyph,
        startX + item.x,
        baselineY,
        run.effectiveScale,
        runCenterX,
        run.totalWidthPx,
        capHeightPx,
        effects
      );
    }

    if (effects.softShadow) {
      ctx.shadowColor = hexWithAlpha(effects.softShadowColor || '#000000', effects.softShadowOpacity ?? 0.35);
      ctx.shadowBlur = effects.softShadowBlur * (scaledFontSize / 96);
      ctx.shadowOffsetX = effects.softShadowOffsetX * (scaledFontSize / 96);
      ctx.shadowOffsetY = effects.softShadowOffsetY * (scaledFontSize / 96);
    }

    if (!effects.outlineOnly) {
      ctx.fillStyle = paint;
      ctx.fill('nonzero');
    }

    if (effects.outlineWidth > 0 || effects.outlineOnly) {
      ctx.shadowColor = 'transparent';
      ctx.lineWidth = Math.max(1.2, effects.outlineWidth * (scaledFontSize / 96));
      ctx.lineJoin = 'round';
      ctx.strokeStyle = effects.outlineOnly && effects.outlineWidth <= 0 ? inkColor : (effects.outlineColor || '#000000');
      ctx.stroke();
    }
    ctx.restore();
  };

  const primaryPaint = buildFillPaint(ctx, runCenterX, baselineY, run.totalWidthPx, capHeightPx, inkColor, effects);
  drawPass(false, primaryPaint);
  if (run.glyphs.some(g => g.isHighlighted)) {
    drawPass(true, highlightColor || primaryPaint);
  }

  return { width: run.totalWidthPx, scale: run.effectiveScale };
}

export function hexWithAlpha(hex: string, alpha: number): string {
  const clean = (hex || '#000000').replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2]
      : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return `rgba(0,0,0,${alpha})`;
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha))})`;
}

/**
 * Projects a flat offscreen canvas (`srcCanvas`) onto an arbitrary 4-corner perspective quad
 * on `dstCtx` using a subdivided projective homography triangle mesh (zero WebGL dependency!).
 */
export function drawPerspectiveQuadCanvas(
  dstCtx: CanvasRenderingContext2D,
  srcCanvas: HTMLCanvasElement,
  quadPx: [{ x: number; y: number }, { x: number; y: number }, { x: number; y: number }, { x: number; y: number }],
  subdivisions = 12
): void {
  const sw = srcCanvas.width;
  const sh = srcCanvas.height;
  if (sw <= 0 || sh <= 0) return;

  const [p00, p10, p11, p01] = quadPx;
  const bilerp = (u: number, v: number) => {
    const topX = p00.x + (p10.x - p00.x) * u;
    const topY = p00.y + (p10.y - p00.y) * u;
    const botX = p01.x + (p11.x - p01.x) * u;
    const botY = p01.y + (p11.y - p01.y) * u;
    return {
      x: topX + (botX - topX) * v,
      y: topY + (botY - topY) * v
    };
  };

  const drawTexturedTri = (
    u0: number, v0: number,
    u1: number, v1: number,
    u2: number, v2: number,
    d0: { x: number; y: number },
    d1: { x: number; y: number },
    d2: { x: number; y: number }
  ) => {
    const sx0 = u0 * sw, sy0 = v0 * sh;
    const sx1 = u1 * sw, sy1 = v1 * sh;
    const sx2 = u2 * sw, sy2 = v2 * sh;

    const denom = sx0 * (sy2 - sy1) - sx1 * sy2 + sx2 * sy1 + (sx1 - sx2) * sy0;
    if (Math.abs(denom) < 1e-5) return;

    const m11 = -(sy0 * (d2.x - d1.x) - sy1 * d2.x + sy2 * d1.x + (sy1 - sy2) * d0.x) / denom;
    const m12 = (sy1 * d2.y + sy0 * (d1.y - d2.y) - sy2 * d1.y + (sy2 - sy1) * d0.y) / denom;
    const m21 = (sx0 * (d2.x - d1.x) - sx1 * d2.x + sx2 * d1.x + (sx1 - sx2) * d0.x) / denom;
    const m22 = -(sx1 * d2.y + sx0 * (d1.y - d2.y) - sx2 * d1.y + (sx2 - sx1) * d0.y) / denom;
    const dx = (sx0 * (sy2 * d1.x - sy1 * d2.x) + sy0 * (sx1 * d2.x - sx2 * d1.x) + (sx2 * sy1 - sx1 * sy2) * d0.x) / denom;
    const dy = (sx0 * (sy2 * d1.y - sy1 * d2.y) + sy0 * (sx1 * d2.y - sx2 * d1.y) + (sx2 * sy1 - sx1 * sy2) * d0.y) / denom;

    // Slightly expand triangle clip by 0.45px around centroid to prevent subpixel seam lines
    const cx = (d0.x + d1.x + d2.x) / 3;
    const cy = (d0.y + d1.y + d2.y) / 3;
    const expand = (pt: { x: number; y: number }) => {
      const vx = pt.x - cx;
      const vy = pt.y - cy;
      const len = Math.hypot(vx, vy) || 1;
      return { x: pt.x + (vx / len) * 0.45, y: pt.y + (vy / len) * 0.45 };
    };
    const e0 = expand(d0);
    const e1 = expand(d1);
    const e2 = expand(d2);

    dstCtx.save();
    dstCtx.beginPath();
    dstCtx.moveTo(e0.x, e0.y);
    dstCtx.lineTo(e1.x, e1.y);
    dstCtx.lineTo(e2.x, e2.y);
    dstCtx.closePath();
    dstCtx.clip();
    dstCtx.transform(m11, m12, m21, m22, dx, dy);
    dstCtx.drawImage(srcCanvas, 0, 0);
    dstCtx.restore();
  };

  for (let iy = 0; iy < subdivisions; iy++) {
    const v0 = iy / subdivisions;
    const v1 = (iy + 1) / subdivisions;
    for (let ix = 0; ix < subdivisions; ix++) {
      const u0 = ix / subdivisions;
      const u1 = (ix + 1) / subdivisions;
      const q00 = bilerp(u0, v0);
      const q10 = bilerp(u1, v0);
      const q11 = bilerp(u1, v1);
      const q01 = bilerp(u0, v1);

      drawTexturedTri(u0, v0, u1, v0, u1, v1, q00, q10, q11);
      drawTexturedTri(u0, v0, u1, v1, u0, v1, q00, q11, q01);
    }
  }
}
