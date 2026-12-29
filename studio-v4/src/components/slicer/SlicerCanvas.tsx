import React, { useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { LayoutGrid } from 'lucide-react';
import type { BatchSheetItem, CropRect, RowMeta, RowRole, SlicerBox } from '../../types/studio';
import { getBoxConfidenceLevel } from '../../engine/recognizer';
import { isLigatureLabel } from '../../engine/registry';
import { ROW_ROLE_LABELS } from '../../engine/rowRoles';

export interface SlicerCanvasHandle {
  zoomBy: (factor: number) => void;
  fitView: () => void;
}

interface SlicerCanvasProps {
  sheet: BatchSheetItem | null;
  drawBoxMode: boolean;
  cropMode: boolean;
  swapSourceId: number | null;
  onSelectBox: (id: number) => void;
  onSwapBoxes: (srcId: number, dstId: number) => void;
  onCancelSwap: () => void;
  onUpdateBoxGeom: (boxId: number, x: number, y: number, w: number, h: number, commit: boolean) => void;
  onAddManualBox: (rect: CropRect) => void;
  onUpdateCropRect: (rect: CropRect) => void;
  onUpdateBaseline: (rowIndex: number, baselineY: number) => void;
  onCycleRowRole: (rowIndex: number) => void;
  onToggleRowIgnore: (rowIndex: number) => void;
  onDropFiles: (files: FileList) => void;
}

type DragAction =
  | { type: 'pan'; sx: number; sy: number; panX: number; panY: number }
  | { type: 'baseline'; rowIndex: number }
  | { type: 'move'; boxId: number; origX: number; origY: number; origW: number; origH: number; startImg: { x: number; y: number } }
  | { type: 'resize'; boxId: number; handle: string; orig: SlicerBox; startImg: { x: number; y: number } }
  | { type: 'draw' | 'crop'; x0: number; y0: number; rect: CropRect };

function getBoxHandles(b: SlicerBox) {
  return [
    { name: 'nw', x: b.x, y: b.y },
    { name: 'n', x: b.x + b.w * 0.5, y: b.y },
    { name: 'ne', x: b.x + b.w, y: b.y },
    { name: 'e', x: b.x + b.w, y: b.y + b.h * 0.5 },
    { name: 'se', x: b.x + b.w, y: b.y + b.h },
    { name: 's', x: b.x + b.w * 0.5, y: b.y + b.h },
    { name: 'sw', x: b.x, y: b.y + b.h },
    { name: 'w', x: b.x, y: b.y + b.h * 0.5 }
  ];
}

export const SlicerCanvas = React.forwardRef<SlicerCanvasHandle, SlicerCanvasProps>(({
  sheet,
  drawBoxMode,
  cropMode,
  swapSourceId,
  onSelectBox,
  onSwapBoxes,
  onCancelSwap,
  onUpdateBoxGeom,
  onAddManualBox,
  onUpdateCropRect,
  onUpdateBaseline,
  onCycleRowRole,
  onToggleRowIgnore,
  onDropFiles
}, ref) => {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const viewRef = useRef({ zoom: 1, panX: 0, panY: 0, lastSheetId: '' });
  const dragRef = useRef<DragAction | null>(null);
  const [dropActive, setDropActive] = useState(false);

  const imgToScreen = useCallback((ix: number, iy: number) => {
    const v = viewRef.current;
    return { x: v.panX + ix * v.zoom, y: v.panY + iy * v.zoom };
  }, []);

  const screenToImg = useCallback((sx: number, sy: number) => {
    const v = viewRef.current;
    return { x: (sx - v.panX) / v.zoom, y: (sy - v.panY) / v.zoom };
  }, []);

  const render = useCallback(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const rect = wrap.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const targetW = Math.max(1, Math.floor(rect.width * dpr));
    const targetH = Math.max(1, Math.floor(rect.height * dpr));
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, rect.width, rect.height);

    if (!sheet) return;
    const { zoom, panX, panY } = viewRef.current;
    const { imgW, imgH, offCanvas, rowMeta, boxes, selectedBoxId, cropRect } = sheet;

    // 1) Sheet image
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 18;
    ctx.drawImage(offCanvas, panX, panY, imgW * zoom, imgH * zoom);
    ctx.restore();

    // 2) Active Crop ROI dim overlay
    if (cropRect) {
      const sp = imgToScreen(cropRect.x, cropRect.y);
      const cw = cropRect.w * zoom;
      const ch = cropRect.h * zoom;
      const imgP0 = imgToScreen(0, 0);
      const iw = imgW * zoom, ih = imgH * zoom;
      ctx.save();
      ctx.fillStyle = 'rgba(9, 12, 18, 0.52)';
      // Top, bottom, left, right dim bands outside ROI
      ctx.fillRect(imgP0.x, imgP0.y, iw, Math.max(0, sp.y - imgP0.y));
      ctx.fillRect(imgP0.x, sp.y + ch, iw, Math.max(0, imgP0.y + ih - (sp.y + ch)));
      ctx.fillRect(imgP0.x, sp.y, Math.max(0, sp.x - imgP0.x), ch);
      ctx.fillRect(sp.x + cw, sp.y, Math.max(0, imgP0.x + iw - (sp.x + cw)), ch);
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(sp.x, sp.y, cw, ch);
      ctx.restore();
    }

    const roleByRow = new Map<number, RowRole>();
    rowMeta.forEach(rm => roleByRow.set(rm.rowIndex, rm.role));

    // 3) Draggable row baselines + clickable Row-Role & Ignore pills on left edge
    rowMeta.forEach(rm => {
      const sy = imgToScreen(0, rm.baselineY).y;
      const xLeft = imgToScreen(0, 0).x;
      const xRight = imgToScreen(imgW, 0).x;
      const rInfo = ROW_ROLE_LABELS[rm.role];
      const isIgnored = rm.role === 'ignore';

      ctx.save();
      ctx.strokeStyle = isIgnored
        ? 'rgba(244, 63, 94, 0.5)'
        : rm.manualBaseline
          ? 'rgba(245, 158, 11, 0.85)'
          : 'rgba(34, 211, 238, 0.55)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(xLeft, sy);
      ctx.lineTo(xRight, sy);
      ctx.stroke();
      ctx.setLineDash([]);

      // Row pill: [R1:A-Z] [✕]
      const tagText = `R${rm.rowIndex + 1}:${rInfo.short}`;
      ctx.font = 'bold 10px JetBrains Mono, monospace';
      const pillW = Math.max(54, ctx.measureText(tagText).width + 12);
      const pillH = 18;
      const skipBtnW = 16;
      const totalW = pillW + skipBtnW + 2;
      const tx = Math.max(4, xLeft - totalW - 5);

      ctx.fillStyle = rInfo.bg;
      ctx.strokeStyle = rInfo.color;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(tx, sy - pillH * 0.5, pillW, pillH, 4);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = rInfo.color;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(tagText, tx + pillW * 0.5, sy);

      // Mini ignore toggle button [✕] or [✓]
      const sx = tx + pillW + 2;
      ctx.fillStyle = isIgnored ? '#065f46' : '#4c0519';
      ctx.strokeStyle = isIgnored ? '#34d399' : '#fb7185';
      ctx.beginPath();
      ctx.roundRect(sx, sy - pillH * 0.5, skipBtnW, pillH, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = isIgnored ? '#a7f3d0' : '#fda4af';
      ctx.fillText(isIgnored ? '+' : '×', sx + skipBtnW * 0.5, sy);
      ctx.restore();
    });

    // 4) Detected / custom glyph boxes
    const strokeByLevel: Record<string, string> = {
      ignored: 'rgba(148, 163, 184, 0.45)',
      locked: '#14b8a6',
      green: '#10b981',
      amber: '#eab308',
      red: '#f43f5e',
      unknown: '#f43f5e'
    };
    const fillByLevel: Record<string, string> = {
      ignored: '#334155',
      locked: '#0d9488',
      green: '#059669',
      amber: '#d97706',
      red: '#e11d48',
      unknown: '#e11d48'
    };
    const dotByLevel: Record<string, string> = {
      locked: '#5eead4',
      green: '#34d399',
      amber: '#facc15',
      red: '#fb7185',
      unknown: '#fb7185'
    };

    boxes.forEach(b => {
      const rowRole = roleByRow.get(b.rowIndex ?? 0) || 'mixed';
      const isIgnored = rowRole === 'ignore';
      const isSel = b.id === selectedBoxId;
      const isSwapSrc = b.id === swapSourceId;
      const isLiga = isLigatureLabel(b.char);
      const level = getBoxConfidenceLevel(b, rowRole);
      const p1 = imgToScreen(b.x, b.y);
      const bw = b.w * zoom, bh = b.h * zoom;

      ctx.save();
      if (isIgnored) {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.45)';
        ctx.fillRect(p1.x, p1.y, bw, bh);
      } else if (isSwapSrc) {
        ctx.fillStyle = 'rgba(168, 85, 247, 0.22)';
        ctx.fillRect(p1.x, p1.y, bw, bh);
      } else if (isSel) {
        ctx.fillStyle = 'rgba(245, 158, 11, 0.14)';
        ctx.fillRect(p1.x, p1.y, bw, bh);
      }

      ctx.strokeStyle = isSwapSrc
        ? '#a855f7'
        : isSel
          ? '#f59e0b'
          : isIgnored
            ? strokeByLevel.ignored
            : isLiga
              ? '#818cf8'
              : (level && strokeByLevel[level]) || '#06b6d4';
      ctx.lineWidth = isSel || isSwapSrc ? 2.2 : 1.3;
      if (isSwapSrc || isIgnored) ctx.setLineDash([4, 3]);
      ctx.strokeRect(p1.x, p1.y, bw, bh);
      ctx.setLineDash([]);

      if (!isIgnored) {
        const baseLbl = b.char ? (b.char.startsWith('lig_') ? b.char.slice(4) : b.char) : '?';
        const lbl = b.locked ? '🔒' + baseLbl : baseLbl;
        ctx.font = 'bold 11px JetBrains Mono, monospace';
        const showLigaDot = isLiga && level && !isSel && !isSwapSrc;
        const tw = Math.max(18, ctx.measureText(lbl).width + (showLigaDot ? 18 : 10));
        const tagY = Math.max(2, p1.y - 18);
        ctx.fillStyle = isSwapSrc
          ? '#9333ea'
          : isSel
            ? '#f59e0b'
            : isLiga
              ? '#4f46e5'
              : (level && fillByLevel[level]) || '#0891b2';
        ctx.fillRect(p1.x, tagY, tw, 17);
        ctx.fillStyle = isSel ? '#090c12' : '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(lbl, p1.x + (showLigaDot ? (tw - 6) * 0.5 : tw * 0.5), tagY + 8.5);

        if (showLigaDot && level) {
          ctx.fillStyle = dotByLevel[level] || '#34d399';
          ctx.beginPath();
          ctx.arc(p1.x + tw - 6, tagY + 8.5, 3, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      if (isSel) {
        getBoxHandles(b).forEach(h => {
          const hp = imgToScreen(h.x, h.y);
          ctx.fillStyle = '#fef3c7';
          ctx.strokeStyle = '#d97706';
          ctx.lineWidth = 1.5;
          ctx.fillRect(hp.x - 4, hp.y - 4, 8, 8);
          ctx.strokeRect(hp.x - 4, hp.y - 4, 8, 8);
        });
      }
      ctx.restore();
    });

    // 5) Active manual draw or crop rectangle
    const da = dragRef.current;
    if (da && (da.type === 'draw' || da.type === 'crop')) {
      const p = imgToScreen(da.rect.x, da.rect.y);
      ctx.save();
      ctx.strokeStyle = da.type === 'crop' ? '#38bdf8' : '#f59e0b';
      ctx.fillStyle = da.type === 'crop' ? 'rgba(56, 189, 248, 0.14)' : 'rgba(245, 158, 11, 0.12)';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 4]);
      ctx.fillRect(p.x, p.y, da.rect.w * zoom, da.rect.h * zoom);
      ctx.strokeRect(p.x, p.y, da.rect.w * zoom, da.rect.h * zoom);
      ctx.restore();
    }
  }, [sheet, swapSourceId, imgToScreen]);

  const fitView = useCallback(() => {
    const wrap = wrapRef.current;
    if (!sheet || !wrap) return;
    const rect = wrap.getBoundingClientRect();
    const padLeft = 82; // Space for clickable R1:A-Z pills on left
    const padRight = 24;
    const padY = 26;
    const zx = (rect.width - padLeft - padRight) / sheet.imgW;
    const zy = (rect.height - padY * 2) / sheet.imgH;
    const zoom = Math.max(0.05, Math.min(zx, zy, 3));
    viewRef.current.zoom = zoom;
    viewRef.current.panX = padLeft + (rect.width - padLeft - padRight - sheet.imgW * zoom) * 0.5;
    viewRef.current.panY = (rect.height - sheet.imgH * zoom) * 0.5;
    render();
  }, [sheet, render]);

  const zoomBy = useCallback((factor: number) => {
    const wrap = wrapRef.current;
    if (!wrap || !sheet) return;
    const rect = wrap.getBoundingClientRect();
    const cx = rect.width * 0.5, cy = rect.height * 0.5;
    const v = viewRef.current;
    const oldZ = v.zoom;
    const newZ = Math.max(0.05, Math.min(8, oldZ * factor));
    v.panX = cx - (cx - v.panX) * (newZ / oldZ);
    v.panY = cy - (cy - v.panY) * (newZ / oldZ);
    v.zoom = newZ;
    render();
  }, [sheet, render]);

  useImperativeHandle(ref, () => ({ zoomBy, fitView }), [zoomBy, fitView]);

  // Fit view automatically whenever a new sheet is selected
  useEffect(() => {
    if (sheet && viewRef.current.lastSheetId !== sheet.id) {
      viewRef.current.lastSheetId = sheet.id;
      fitView();
    } else {
      render();
    }
  }, [sheet, fitView, render]);

  useEffect(() => {
    const onResize = () => render();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [render]);

  // Pointer & wheel interactions
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const getPos = (e: MouseEvent | TouchEvent) => {
      const r = canvas.getBoundingClientRect();
      const pt = 'touches' in e ? e.touches[0] : e;
      return { x: pt.clientX - r.left, y: pt.clientY - r.top };
    };

    const hitBox = (imgP: { x: number; y: number }): SlicerBox | null => {
      if (!sheet) return null;
      let best: SlicerBox | null = null, bestArea = Infinity;
      for (const b of sheet.boxes) {
        if (imgP.x >= b.x && imgP.x <= b.x + b.w && imgP.y >= b.y && imgP.y <= b.y + b.h) {
          const area = b.w * b.h;
          if (area < bestArea) { bestArea = area; best = b; }
        }
      }
      return best;
    };

    const hitRowPill = (pos: { x: number; y: number }): { rowIndex: number; action: 'role' | 'skip' } | null => {
      if (!sheet) return null;
      const xLeft = imgToScreen(0, 0).x;
      for (const rm of sheet.rowMeta) {
        const sy = imgToScreen(0, rm.baselineY).y;
        if (Math.abs(pos.y - sy) > 10) continue;
        const rInfo = ROW_ROLE_LABELS[rm.role];
        const pillW = Math.max(54, (`R${rm.rowIndex + 1}:${rInfo.short}`).length * 6.5 + 12);
        const skipBtnW = 16;
        const totalW = pillW + skipBtnW + 2;
        const tx = Math.max(4, xLeft - totalW - 5);
        if (pos.x >= tx && pos.x <= tx + pillW) return { rowIndex: rm.rowIndex, action: 'role' };
        if (pos.x >= tx + pillW + 2 && pos.x <= tx + totalW) return { rowIndex: rm.rowIndex, action: 'skip' };
      }
      return null;
    };

    const onDown = (e: MouseEvent) => {
      if (!sheet) return;
      const pos = getPos(e);
      const imgP = screenToImg(pos.x, pos.y);

      if (e.button === 1 || e.altKey) {
        dragRef.current = { type: 'pan', sx: pos.x, sy: pos.y, panX: viewRef.current.panX, panY: viewRef.current.panY };
        return;
      }

      if (cropMode) {
        dragRef.current = { type: 'crop', x0: imgP.x, y0: imgP.y, rect: { x: imgP.x, y: imgP.y, w: 1, h: 1 } };
        return;
      }

      if (drawBoxMode) {
        dragRef.current = { type: 'draw', x0: imgP.x, y0: imgP.y, rect: { x: imgP.x, y: imgP.y, w: 1, h: 1 } };
        return;
      }

      // Clickable Row-Role / Skip pill on left of baseline
      const pillHit = hitRowPill(pos);
      if (pillHit) {
        if (pillHit.action === 'skip') onToggleRowIgnore(pillHit.rowIndex);
        else onCycleRowRole(pillHit.rowIndex);
        return;
      }

      // Draggable baseline outside boxes
      for (const rm of sheet.rowMeta) {
        const sy = imgToScreen(0, rm.baselineY).y;
        if (Math.abs(pos.y - sy) <= 6 && !hitBox(imgP)) {
          dragRef.current = { type: 'baseline', rowIndex: rm.rowIndex };
          return;
        }
      }

      // 8 resize handles on selected box
      const sel = sheet.boxes.find(b => b.id === sheet.selectedBoxId);
      if (sel) {
        for (const h of getBoxHandles(sel)) {
          const hp = imgToScreen(h.x, h.y);
          if (Math.abs(pos.x - hp.x) <= 7 && Math.abs(pos.y - hp.y) <= 7) {
            dragRef.current = { type: 'resize', boxId: sel.id, handle: h.name, orig: { ...sel }, startImg: imgP };
            return;
          }
        }
      }

      // Click box (supports Swap Mode!)
      const hit = hitBox(imgP);
      if (swapSourceId !== null) {
        if (hit && hit.id !== swapSourceId) {
          onSwapBoxes(swapSourceId, hit.id);
        } else {
          onCancelSwap();
        }
        return;
      }

      if (hit) {
        onSelectBox(hit.id);
        dragRef.current = {
          type: 'move',
          boxId: hit.id,
          origX: hit.x,
          origY: hit.y,
          origW: hit.w,
          origH: hit.h,
          startImg: imgP
        };
        return;
      }

      dragRef.current = { type: 'pan', sx: pos.x, sy: pos.y, panX: viewRef.current.panX, panY: viewRef.current.panY };
    };

    const onMove = (e: MouseEvent) => {
      if (!sheet) return;
      const pos = getPos(e);
      const imgP = screenToImg(pos.x, pos.y);
      const da = dragRef.current;

      if (!da) {
        if (cropMode || drawBoxMode) { canvas.style.cursor = 'crosshair'; return; }
        if (hitRowPill(pos)) { canvas.style.cursor = 'pointer'; return; }
        const sel = sheet.boxes.find(b => b.id === sheet.selectedBoxId);
        if (sel) {
          for (const h of getBoxHandles(sel)) {
            const hp = imgToScreen(h.x, h.y);
            if (Math.abs(pos.x - hp.x) <= 7 && Math.abs(pos.y - hp.y) <= 7) {
              const map: Record<string, string> = {
                nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize',
                n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize'
              };
              canvas.style.cursor = map[h.name] || 'pointer';
              return;
            }
          }
        }
        for (const rm of sheet.rowMeta) {
          const sy = imgToScreen(0, rm.baselineY).y;
          if (Math.abs(pos.y - sy) <= 6 && !hitBox(imgP)) {
            canvas.style.cursor = 'ns-resize';
            return;
          }
        }
        canvas.style.cursor = hitBox(imgP) ? (swapSourceId !== null ? 'pointer' : 'move') : 'grab';
        return;
      }

      if (da.type === 'pan') {
        viewRef.current.panX = da.panX + (pos.x - da.sx);
        viewRef.current.panY = da.panY + (pos.y - da.sy);
        render();
      } else if (da.type === 'baseline') {
        onUpdateBaseline(da.rowIndex, Math.max(0, Math.min(sheet.imgH, imgP.y)));
      } else if (da.type === 'move') {
        const nx = Math.max(0, Math.min(sheet.imgW - da.origW, da.origX + (imgP.x - da.startImg.x)));
        const ny = Math.max(0, Math.min(sheet.imgH - da.origH, da.origY + (imgP.y - da.startImg.y)));
        onUpdateBoxGeom(da.boxId, nx, ny, da.origW, da.origH, false);
      } else if (da.type === 'resize') {
        const dx = imgP.x - da.startImg.x;
        const dy = imgP.y - da.startImg.y;
        let { x, y, w, h } = da.orig;
        if (da.handle.includes('e')) w = Math.max(8, da.orig.w + dx);
        if (da.handle.includes('s')) h = Math.max(8, da.orig.h + dy);
        if (da.handle.includes('w')) {
          const nx = Math.min(da.orig.x + da.orig.w - 8, da.orig.x + dx);
          w = da.orig.x + da.orig.w - nx; x = nx;
        }
        if (da.handle.includes('n')) {
          const ny = Math.min(da.orig.y + da.orig.h - 8, da.orig.y + dy);
          h = da.orig.y + da.orig.h - ny; y = ny;
        }
        x = Math.max(0, x);
        y = Math.max(0, y);
        w = Math.min(sheet.imgW - x, w);
        h = Math.min(sheet.imgH - y, h);
        onUpdateBoxGeom(da.boxId, x, y, w, h, false);
      } else if (da.type === 'draw' || da.type === 'crop') {
        da.rect = {
          x: Math.max(0, Math.min(da.x0, imgP.x)),
          y: Math.max(0, Math.min(da.y0, imgP.y)),
          w: Math.abs(imgP.x - da.x0),
          h: Math.abs(imgP.y - da.y0)
        };
        render();
      }
    };

    const onUp = () => {
      const da = dragRef.current;
      dragRef.current = null;
      if (!da || !sheet) return;
      if (da.type === 'draw' && da.rect.w > 8 && da.rect.h > 8) {
        onAddManualBox(da.rect);
      } else if (da.type === 'crop' && da.rect.w > 24 && da.rect.h > 24) {
        onUpdateCropRect(da.rect);
      } else if (da.type === 'move' || da.type === 'resize') {
        const b = sheet.boxes.find(bx => bx.id === da.boxId);
        if (b) onUpdateBoxGeom(b.id, b.x, b.y, b.w, b.h, true);
      }
      render();
    };

    const onWheel = (e: WheelEvent) => {
      if (!sheet) return;
      e.preventDefault();
      const pos = getPos(e);
      const v = viewRef.current;
      const oldZ = v.zoom;
      const factor = e.deltaY < 0 ? 1.12 : 0.89;
      const newZ = Math.max(0.05, Math.min(8, oldZ * factor));
      v.panX = pos.x - (pos.x - v.panX) * (newZ / oldZ);
      v.panY = pos.y - (pos.y - v.panY) * (newZ / oldZ);
      v.zoom = newZ;
      render();
    };

    canvas.addEventListener('mousedown', onDown);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      canvas.removeEventListener('mousedown', onDown);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      canvas.removeEventListener('wheel', onWheel);
    };
  }, [
    sheet, drawBoxMode, cropMode, swapSourceId, imgToScreen, screenToImg, render,
    onSelectBox, onSwapBoxes, onCancelSwap, onUpdateBoxGeom, onAddManualBox,
    onUpdateCropRect, onUpdateBaseline, onCycleRowRole, onToggleRowIgnore
  ]);

  const activeRows = sheet ? sheet.rowMeta.filter(r => r.role !== 'ignore').length : 0;
  const skippedRows = sheet ? sheet.rowMeta.filter(r => r.role === 'ignore').length : 0;

  return (
    <div
      ref={wrapRef}
      id="slicerDropzone"
      onDragEnter={e => { e.preventDefault(); setDropActive(true); }}
      onDragOver={e => { e.preventDefault(); setDropActive(true); }}
      onDragLeave={e => { e.preventDefault(); setDropActive(false); }}
      onDrop={e => {
        e.preventDefault();
        setDropActive(false);
        if (e.dataTransfer.files?.length) onDropFiles(e.dataTransfer.files);
      }}
      className={`relative h-[520px] lg:h-[calc(100vh-276px)] min-h-[380px] max-h-[820px] rounded-2xl border border-white/[0.08] bg-[#0b0b0f] overflow-hidden transition-[border-color,background-color] duration-150 ${
        dropActive ? 'drop-active' : ''
      }`}
    >
      <canvas ref={canvasRef} id="slicerCanvas" className="absolute inset-0 w-full h-full block" />

      {!sheet && (
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center p-6 pointer-events-none">
          <div className="w-12 h-12 rounded-2xl bg-violet-500/12 border border-violet-400/25 flex items-center justify-center text-violet-300 mb-3.5">
            <LayoutGrid className="w-5 h-5" />
          </div>
          <p className="text-sm font-semibold text-zinc-100 tracking-tight">
            Tarik &amp; Lepas Sheet PNG/JPG atau Full-Sheet SVG di Sini
          </p>
          <p className="text-xs text-zinc-400 mt-1.5 max-w-md leading-relaxed">
            Mendukung <strong className="text-[#bef264]">Full-Sheet .SVG (Lossless Illustrator)</strong>,{' '}
            <strong className="text-zinc-200">Full Specimen</strong>,{' '}
            <strong className="text-zinc-200">Batch Multi-Upload</strong>, dan{' '}
            <strong className="text-violet-300">Ligatures</strong>.
          </p>
        </div>
      )}

      {sheet && (
        <div
          id="slicerStatusPill"
          className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-[#121218]/92 backdrop-blur-md border border-white/[0.1] text-[11px] font-mono text-zinc-200 pointer-events-none flex items-center gap-2 shadow-lg shadow-black/40"
        >
          <span className="w-1.5 h-1.5 rounded-full bg-[#a3e635]" />
          <span>
            {activeRows} baris{skippedRows ? ` (+${skippedRows} skip)` : ''} ·{' '}
            <strong className="text-white">{sheet.summary?.active ?? sheet.boxes.length}</strong> kotak
          </span>
          {sheet.svgVectorData && (
            <span className="px-1.5 py-0.2 rounded-full bg-[#a3e635]/20 text-[#bef264] text-[10px] font-bold">
              ✦ SVG Lossless
            </span>
          )}
          {sheet.cropRect && (
            <span className="px-1.5 py-0.2 rounded-full bg-violet-500/20 text-violet-300 text-[10px]">
              Crop
            </span>
          )}
        </div>
      )}
    </div>
  );
});

SlicerCanvas.displayName = 'SlicerCanvas';
