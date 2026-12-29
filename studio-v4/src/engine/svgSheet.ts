/**
 * Lossless Full-Sheet SVG Importer (Solution #1).
 *
 * Allows uploading an entire Adobe Illustrator / Figma / Inkscape `.SVG` sheet (e.g. `uppercase.svg` containing A-Z,
 * `lowercase.svg` containing a-z, or a complete Full Specimen `.SVG`!) directly into Tab 1 (Smart Slicer & Batch).
 *
 * - Extracts EVERY original vector contour & cubic Bezier handle directly from the SVG DOM (with transforms & white-bg removal).
 * - Renders a crisp high-res preview canvas so existing CCA box detection, Auto-Row-Role, Shape Recognizer, Crop ROI,
 *   and consistent multi-row baseline/scale metrics work identically to PNG sheets.
 * - When importing/tracing into Glyphs, bypasses bitmap pixel tracing completely and converts the ORIGINAL Illustrator
 *   Bezier vectors straight into font units — 100% lossless, zero pixelation, uniform scale across all rows!
 */
import type {
  Contour,
  ContourPoint,
  FontMeta,
  GlyphData,
  RowMeta,
  SlicerBox,
  SlicerSettings,
  SvgSheetVectorData,
  Vec2
} from '../types/studio';
import { getGlyphBounds, normalizeContoursForCFF } from './geometry';
import { extractSvgDocumentContours } from './svgParser';

export interface LoadedSvgSheet {
  offCanvas: HTMLCanvasElement;
  thumbUrl: string;
  imgW: number;
  imgH: number;
  svgVectorData: SvgSheetVectorData;
  skippedWhiteCount: number;
}

function drawVectorContoursYDown(ctx: CanvasRenderingContext2D, contours: Contour[]): void {
  ctx.save();
  ctx.beginPath();
  contours.forEach(c => {
    if (c.length < 3) return;
    ctx.moveTo(c[0].x, c[0].y);
    const n = c.length;
    for (let i = 0; i < n; i++) {
      const a = c[i];
      const b = c[(i + 1) % n];
      if (a.hOut || b.hIn) {
        const c1 = a.hOut || a;
        const c2 = b.hIn || b;
        ctx.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, b.x, b.y);
      } else {
        ctx.lineTo(b.x, b.y);
      }
    }
    ctx.closePath();
  });
  ctx.fillStyle = '#000000';
  // Use evenodd when rendering raw Illustrator compound paths to preview canvas so holes (A, B, D, O, P, Q, R) stay crisp!
  ctx.fill('evenodd');
  ctx.restore();
}

export function buildSvgSheetFromText(svgText: string): LoadedSvgSheet {
  const extracted = extractSvgDocumentContours(svgText);
  if (!extracted || !extracted.contours.length) {
    throw new Error('Tidak ditemukan kontur vektor di dalam file SVG tersebut.');
  }

  const b = getGlyphBounds(extracted.contours)!;
  const contentW = Math.max(10, b.width);
  const contentH = Math.max(10, b.height);

  // Render onto a crisp high-res canvas (~2000px longest side) with clean white margins
  const marginPx = 48;
  const targetMax = 2000;
  const s = Math.min((targetMax - marginPx * 2) / contentW, (targetMax - marginPx * 2) / contentH);
  const imgW = Math.max(320, Math.round(contentW * s + marginPx * 2));
  const imgH = Math.max(200, Math.round(contentH * s + marginPx * 2));

  const mapPt = (p: Vec2): Vec2 => ({
    x: (p.x - b.minX) * s + marginPx,
    y: (p.y - b.minY) * s + marginPx
  });

  const mappedContours: Contour[] = extracted.contours.map(c =>
    c.map((p): ContourPoint => {
      const mp = mapPt(p);
      return {
        x: mp.x,
        y: mp.y,
        type: p.type,
        hIn: p.hIn ? mapPt(p.hIn) : null,
        hOut: p.hOut ? mapPt(p.hOut) : null
      };
    })
  );

  const contourBounds = mappedContours.map(c => {
    const cb = getGlyphBounds([c]);
    return cb
      ? { minX: cb.minX, maxX: cb.maxX, minY: cb.minY, maxY: cb.maxY }
      : { minX: 0, maxX: 0, minY: 0, maxY: 0 };
  });

  const offCanvas = document.createElement('canvas');
  offCanvas.width = imgW;
  offCanvas.height = imgH;
  const octx = offCanvas.getContext('2d', { willReadFrequently: true })!;
  octx.fillStyle = '#ffffff';
  octx.fillRect(0, 0, imgW, imgH);
  drawVectorContoursYDown(octx, mappedContours);

  const tMax = 120;
  const ts = Math.min(tMax / imgW, tMax / imgH, 1);
  const tc = document.createElement('canvas');
  tc.width = Math.max(1, Math.round(imgW * ts));
  tc.height = Math.max(1, Math.round(imgH * ts));
  tc.getContext('2d')!.drawImage(offCanvas, 0, 0, tc.width, tc.height);

  return {
    offCanvas,
    thumbUrl: tc.toDataURL('image/jpeg', 0.78),
    imgW,
    imgH,
    svgVectorData: {
      contours: mappedContours,
      contourBounds
    },
    skippedWhiteCount: extracted.skippedWhiteCount
  };
}

export async function loadSvgSheetFile(file: File): Promise<LoadedSvgSheet> {
  const text = await file.text();
  return buildSvgSheetFromText(text);
}

/**
 * Select all original SVG vector contours belonging to a SlicerBox (in box-local Y-down pixel coordinates)
 * for instant lossless preview & glyph conversion!
 */
export function selectSvgContoursForBox(
  svgVectorData: SvgSheetVectorData,
  box: SlicerBox
): { loops: Contour[]; inkMinX: number; inkMaxX: number; inkMinY: number; inkMaxY: number } | null {
  const pad = 2.5;
  const bx0 = box.x - pad;
  const by0 = box.y - pad;
  const bx1 = box.x + box.w + pad;
  const by1 = box.y + box.h + pad;

  const picked: Contour[] = [];
  let inkMinX = Infinity, inkMaxX = -Infinity, inkMinY = Infinity, inkMaxY = -Infinity;

  svgVectorData.contours.forEach((c, idx) => {
    const cb = svgVectorData.contourBounds[idx];
    const cx = (cb.minX + cb.maxX) * 0.5;
    const cy = (cb.minY + cb.maxY) * 0.5;
    // Contour center falls inside box and contour doesn't span far outside box (avoids picking unrelated neighbors)
    const centerInside = cx >= bx0 && cx <= bx1 && cy >= by0 && cy <= by1;
    const overlapX = Math.max(0, Math.min(cb.maxX, bx1) - Math.max(cb.minX, bx0));
    const overlapY = Math.max(0, Math.min(cb.maxY, by1) - Math.max(cb.minY, by0));
    const cArea = Math.max(1, (cb.maxX - cb.minX) * (cb.maxY - cb.minY));
    const overlapFrac = (overlapX * overlapY) / cArea;

    if (centerInside && overlapFrac >= 0.65) {
      picked.push(
        c.map(p => ({
          x: p.x - box.x,
          y: p.y - box.y,
          type: p.type,
          hIn: p.hIn ? { x: p.hIn.x - box.x, y: p.hIn.y - box.y } : null,
          hOut: p.hOut ? { x: p.hOut.x - box.x, y: p.hOut.y - box.y } : null
        }))
      );
      if (cb.minX - box.x < inkMinX) inkMinX = cb.minX - box.x;
      if (cb.maxX - box.x > inkMaxX) inkMaxX = cb.maxX - box.x;
      if (cb.minY - box.y < inkMinY) inkMinY = cb.minY - box.y;
      if (cb.maxY - box.y > inkMaxY) inkMaxY = cb.maxY - box.y;
    }
  });

  if (!picked.length || !isFinite(inkMinX)) return null;
  return { loops: picked, inkMinX, inkMaxX, inkMinY, inkMaxY };
}

/**
 * Lossless conversion of a SlicerBox from a Full-Sheet SVG straight into a Font GlyphData
 * (preserving 100% of Adobe Illustrator's exact Bezier handles, uniform sheet scale, and row baseline!).
 */
export function extractSvgBoxToFontGlyph(
  svgVectorData: SvgSheetVectorData,
  box: SlicerBox,
  rowMeta: RowMeta[],
  unifiedScale: number | null,
  meta: FontMeta,
  settings: SlicerSettings
): GlyphData | null {
  const sel = selectSvgContoursForBox(svgVectorData, box);
  if (!sel || !sel.loops.length) return null;

  const lsbDef = settings.lsbDef ?? 40;
  const rsbDef = settings.rsbDef ?? 40;
  const rm = rowMeta.find(r => r.rowIndex === (box.rowIndex ?? 0));

  let scale: number;
  let baselineImgY: number;

  if (settings.scaleMode !== 'perBox' && unifiedScale) {
    scale = (settings.scaleMode === 'perGroup' && rm?.scaleOverride) ? rm.scaleOverride : unifiedScale;
    baselineImgY = rm ? rm.baselineY : box.y + sel.inkMaxY;
  } else {
    const ch = (box.char || '').trim();
    const seq = ch.startsWith('lig_') ? ch.slice(4) : ch;
    const isPureXLower = seq.length > 0 && seq.split('').every(c => 'acemnorsuvwxz'.includes(c));
    const targetH = isPureXLower ? (meta.xHeight || 520) : (meta.capHeight || 720);
    const inkH = Math.max(10, sel.inkMaxY - sel.inkMinY);
    scale = targetH / inkH;
    baselineImgY = box.y + sel.inkMaxY;
  }

  const mapPt = (px: number, py: number): Vec2 => ({
    x: Math.round((px - sel.inkMinX) * scale + lsbDef),
    y: Math.round((baselineImgY - (box.y + py)) * scale)
  });

  const rawFontContours: Contour[] = sel.loops.map(loop =>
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

  const contours = normalizeContoursForCFF(rawFontContours);
  if (!contours.length) return null;

  const inkW = (sel.inkMaxX - sel.inkMinX) * scale;
  const advanceWidth = Math.max(120, Math.round(inkW + lsbDef + rsbDef));
  return { contours, advanceWidth };
}
