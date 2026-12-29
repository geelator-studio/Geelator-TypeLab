import type { FontMeta, GlyphData } from '../types/studio';
import { normalizeContoursForCFF } from './geometry';
import { GLYPH_DEFS } from './registry';

export type SpecimenLayout = 'charmap' | 'poster';
export type SpecimenBackground = 'transparent' | 'white' | 'dark';

export interface SpecimenExportOptions {
  layout: SpecimenLayout;
  background: SpecimenBackground;
  inkColor: string;
  width: number;
  height: number;
  showHeader: boolean;
  includeMultilingual: boolean;
  includeLigatures: boolean;
  posterHeadline?: string;
}

function drawGlyphPath(
  ctx: CanvasRenderingContext2D,
  glyph: GlyphData,
  originX: number,
  baselineY: number,
  scale: number,
  fillStyle: string
): void {
  const norm = normalizeContoursForCFF(glyph.contours);
  if (!norm.length) return;
  ctx.save();
  ctx.beginPath();
  norm.forEach(c => {
    if (c.length < 3) return;
    ctx.moveTo(originX + c[0].x * scale, baselineY - c[0].y * scale);
    const n = c.length;
    for (let i = 0; i < n; i++) {
      const a = c[i];
      const b = c[(i + 1) % n];
      const bx = originX + b.x * scale;
      const by = baselineY - b.y * scale;
      if (a.hOut || b.hIn) {
        const c1 = a.hOut || a;
        const c2 = b.hIn || b;
        ctx.bezierCurveTo(
          originX + c1.x * scale,
          baselineY - c1.y * scale,
          originX + c2.x * scale,
          baselineY - c2.y * scale,
          bx,
          by
        );
      } else {
        ctx.lineTo(bx, by);
      }
    }
    ctx.closePath();
  });
  ctx.fillStyle = fillStyle;
  ctx.fill('nonzero');
  ctx.restore();
}

function drawTextRunVector(
  ctx: CanvasRenderingContext2D,
  text: string,
  glyphs: Record<string, GlyphData>,
  meta: FontMeta,
  kerningPairs: Record<string, number>,
  centerX: number,
  baselineY: number,
  scale: number,
  fillStyle: string
): void {
  const chars = Array.from(text);
  const spaceAdv = meta.spaceWidth || Math.round((meta.upm || 1000) * 0.28);
  let totalU = 0;
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (ch === ' ') {
      totalU += spaceAdv;
    } else if (glyphs[ch]) {
      totalU += glyphs[ch].advanceWidth || 400;
      if (i + 1 < chars.length && chars[i + 1] !== ' ') {
        totalU += kerningPairs[`${ch}|${chars[i + 1]}`] || 0;
      }
    }
  }
  let x = centerX - (totalU * scale) * 0.5;
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (ch === ' ') {
      x += spaceAdv * scale;
      continue;
    }
    const g = glyphs[ch];
    if (!g) continue;
    drawGlyphPath(ctx, g, x, baselineY, scale, fillStyle);
    const kern = i + 1 < chars.length ? (kerningPairs[`${ch}|${chars[i + 1]}`] || 0) : 0;
    x += ((g.advanceWidth || 400) + kern) * scale;
  }
}

/**
 * Renders a crisp high-resolution vector Character Map or Envato 16:9 Specimen Poster onto an HTMLCanvasElement.
 * Fully supports RGBA Transparent Background (`background: 'transparent'`) for instant Photoshop/Canva/Envato mockups!
 */
export function renderSpecimenCanvas(
  glyphs: Record<string, GlyphData>,
  meta: FontMeta,
  kerningPairs: Record<string, number>,
  options: SpecimenExportOptions
): HTMLCanvasElement {
  const W = Math.max(800, Math.round(options.width || 2400));
  const H = Math.max(600, Math.round(options.height || 1600));
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  // Background (transparent leaves alpha = 0 completely untouched!)
  if (options.background === 'white') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);
  } else if (options.background === 'dark') {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, W, H);
  } else {
    ctx.clearRect(0, 0, W, H);
  }

  const ink = options.inkColor || (options.background === 'dark' ? '#f8fafc' : '#000000');
  const subtleInk = options.background === 'dark' ? 'rgba(226, 232, 240, 0.55)' : 'rgba(15, 23, 42, 0.45)';
  const upm = Math.max(256, meta.upm || 1000);
  const padX = Math.round(W * 0.06);
  const padY = Math.round(H * 0.06);

  if (options.layout === 'poster') {
    // Envato Elements 16:9 Preview Poster Layout
    const headline = (options.posterHeadline || meta.family || 'NEO CONDENSED').trim();
    let curY = padY;

    // 1. Giant Headline in the user's actual font
    const headScale = Math.min((H * 0.21) / upm, (W * 0.84) / Math.max(800, headline.length * 420));
    curY += Math.round(upm * headScale * 0.92);
    drawTextRunVector(ctx, headline, glyphs, meta, kerningPairs, W * 0.5, curY, headScale, ink);

    // Optional subtitle metadata
    if (options.showHeader) {
      curY += Math.round(H * 0.055);
      ctx.fillStyle = subtleInk;
      ctx.font = `600 ${Math.round(H * 0.022)}px system-ui, -apple-system, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(
        `${meta.family} ${meta.style}  ·  ${Object.keys(glyphs).length} Glyphs  ·  OTF / TTF / WOFF`,
        W * 0.5,
        curY
      );
    }

    // 2. Specimen rows (A-Z, a-z, 0-9 + symbols)
    const rows: string[] = [
      'A B C D E F G H I J K L M',
      'N O P Q R S T U V W X Y Z',
      'a b c d e f g h i j k l m',
      'n o p q r s t u v w x y z',
      '0 1 2 3 4 5 6 7 8 9  ! ? & $ € £ ¥ @ # %'
    ].filter(line => Array.from(line).some(ch => ch !== ' ' && !!glyphs[ch]));

    const availH = H - curY - padY * 1.1;
    const rowStep = rows.length ? availH / rows.length : availH;
    const rowScale = Math.min((rowStep * 0.66) / upm, (W * 0.86) / 6200);

    rows.forEach((line, idx) => {
      const by = curY + rowStep * (idx + 0.78);
      drawTextRunVector(ctx, line, glyphs, meta, kerningPairs, W * 0.5, by, rowScale, ink);
    });

    return canvas;
  }

  // Layout 2: Complete Character Map Grid (auto-fits all filled glyphs cleanly)
  const items = GLYPH_DEFS.filter(def => {
    if (!glyphs[def.key]?.contours?.length) return false;
    if (def.category === 'multi' && !options.includeMultilingual) return false;
    if (def.category === 'ligatures' && !options.includeLigatures) return false;
    return true;
  });

  let topY = padY;
  if (options.showHeader) {
    const titleStr = (meta.family || 'Font Specimen').toUpperCase();
    const titleScale = Math.min((H * 0.09) / upm, (W * 0.75) / Math.max(600, titleStr.length * 420));
    const titleBaseY = topY + Math.round(upm * titleScale * 0.85);
    drawTextRunVector(ctx, titleStr, glyphs, meta, kerningPairs, W * 0.5, titleBaseY, titleScale, ink);
    topY = titleBaseY + Math.round(H * 0.055);
  }

  if (!items.length) return canvas;

  const usableW = W - padX * 2;
  const usableH = H - topY - padY;
  // Choose optimal columns to match canvas aspect ratio cleanly
  const aspect = usableW / Math.max(1, usableH);
  const cols = Math.max(8, Math.min(18, Math.ceil(Math.sqrt(items.length * aspect))));
  const rowsCount = Math.ceil(items.length / cols);
  const cellW = usableW / cols;
  const cellH = usableH / rowsCount;

  const maxAdv = items.reduce((mx, d) => Math.max(mx, glyphs[d.key]?.advanceWidth || 400), 420);
  const glyphScale = Math.min((cellH * 0.68) / upm, (cellW * 0.78) / Math.max(360, maxAdv));

  items.forEach((def, idx) => {
    const g = glyphs[def.key];
    if (!g) return;
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const cellX = padX + col * cellW;
    const cellY = topY + row * cellH;
    const advPx = (g.advanceWidth || 400) * glyphScale;
    const gx = cellX + (cellW - advPx) * 0.5;
    const baselineY = cellY + cellH * 0.74;
    drawGlyphPath(ctx, g, gx, baselineY, glyphScale, ink);
  });

  return canvas;
}

export async function exportSpecimenPngBlob(
  glyphs: Record<string, GlyphData>,
  meta: FontMeta,
  kerningPairs: Record<string, number>,
  options: SpecimenExportOptions
): Promise<{ blob: Blob; filename: string }> {
  const canvas = renderSpecimenCanvas(glyphs, meta, kerningPairs, options);
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(b => (b ? resolve(b) : reject(new Error('Gagal menghasilkan gambar PNG.'))), 'image/png');
  });
  const safeBase = `${meta.family || 'Font'}-${options.layout}-${options.background}`.replace(/[^A-Za-z0-9_-]+/g, '_');
  return { blob, filename: `${safeBase}.png` };
}
