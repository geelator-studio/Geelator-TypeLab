import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignHorizontalJustifyCenter,
  AlignVerticalJustifyCenter,
  ArrowDownToLine,
  ChevronLeft,
  ChevronRight,
  ClipboardPaste,
  Copy,
  Download,
  FlipHorizontal2,
  FlipVertical2,
  Layers,
  Magnet,
  Maximize2,
  Merge,
  Minus,
  Moon,
  MoveHorizontal,
  Plus,
  Redo2,
  RefreshCcw,
  RotateCw,
  Spline,
  SquarePlus,
  Sun,
  Trash2,
  Undo2,
  Upload
} from 'lucide-react';
import type { ContourPoint, FontMeta, GlyphData, ShiftLockMode, Vec2 } from '../../types/studio';
import {
  cloneContours,
  drawContoursOnCanvas,
  getGlyphBounds,
  makeCornerPoint,
  normalizeContoursForCFF,
  reverseContour
} from '../../engine/geometry';
import { unionGlyphContours } from '../../engine/booleanOps';
import { GLYPH_DEF_MAP, GLYPH_DEFS } from '../../engine/registry';
import { snapNearHorizontalVertical } from '../../engine/tracer';
import { buildSingleGlyphSvg } from '../../engine/svgParser';
import { downloadBlob } from '../../engine/fontCompiler';
import {
  createStarterRectGlyph,
  flipContoursH,
  flipContoursV,
  makeRectContour,
  rotateContoursAround,
  slantContours
} from '../../engine/symbolSynth';

interface NodeEditorTabProps {
  glyphs: Record<string, GlyphData>;
  activeKey: string | null;
  meta: FontMeta;
  defaultLsb: number;
  defaultRsb: number;
  defaultSnapDeg: number;
  clipboardKey: string | null;
  onSelectGlyph: (key: string) => void;
  onUpdateGlyph: (key: string, next: GlyphData) => void;
  onCopyGlyph: (key: string) => void;
  onPasteGlyph: (targetKey: string) => void;
  onImportSingleSvg: (key: string, file: File) => void;
  onToast: (msg: string, type?: 'info' | 'success' | 'warn' | 'error') => void;
}

interface NodeRef {
  c: number;
  p: number;
}

type EditorDrag =
  | { type: 'pan'; sx: number; sy: number; panX: number; panY: number }
  | { type: 'advance' }
  | {
      type: 'nodes';
      startFont: Vec2;
      lockAxis: 'H' | 'V' | 'D1' | 'D2' | null;
      origPositions: Array<{ c: number; p: number; x: number; y: number; hIn: Vec2 | null; hOut: Vec2 | null }>;
    }
  | { type: 'handle'; c: number; p: number; which: 'hIn' | 'hOut' }
  | { type: 'marquee'; sx: number; sy: number };

export const NodeEditorTab: React.FC<NodeEditorTabProps> = ({
  glyphs,
  activeKey,
  meta,
  defaultLsb,
  defaultRsb,
  defaultSnapDeg,
  clipboardKey,
  onSelectGlyph,
  onUpdateGlyph,
  onCopyGlyph,
  onPasteGlyph,
  onImportSingleSvg,
  onToast
}) => {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stripRef = useRef<HTMLCanvasElement | null>(null);
  const singleSvgRef = useRef<HTMLInputElement | null>(null);

  const viewRef = useRef({ zoom: 0.45, panX: 160, panY: 420 });
  const dragRef = useRef<EditorDrag | null>(null);
  const marqueeRef = useRef<{ x: number; y: number; w: number; h: number } | null>(null);
  const lastMouseRef = useRef<Vec2 | null>(null);

  const [shiftLockMode, setShiftLockMode] = useState<ShiftLockMode>('hv');
  const [selectedNodes, setSelectedNodes] = useState<NodeRef[]>([]);
  const [coordReadout, setCoordReadout] = useState('X: 0, Y: 0');
  const [undoStack, setUndoStack] = useState<GlyphData[]>([]);
  const [redoStack, setRedoStack] = useState<GlyphData[]>([]);
  const [mergeSourceKey, setMergeSourceKey] = useState<string>('');
  const [lightCanvas, setLightCanvas] = useState<boolean>(false);

  const filledKeys = useMemo(() => GLYPH_DEFS.map(d => d.key).filter(k => !!glyphs[k]), [glyphs]);
  const activeGlyph = activeKey ? glyphs[activeKey] || null : null;

  // Reset selection & undo when activeKey changes
  useEffect(() => {
    setSelectedNodes([]);
    setUndoStack([]);
    setRedoStack([]);
  }, [activeKey]);

  const fontToScreen = useCallback((fx: number, fy: number): Vec2 => ({
    x: viewRef.current.panX + fx * viewRef.current.zoom,
    y: viewRef.current.panY - fy * viewRef.current.zoom
  }), []);

  const screenToFont = useCallback((sx: number, sy: number): Vec2 => ({
    x: (sx - viewRef.current.panX) / viewRef.current.zoom,
    y: (viewRef.current.panY - sy) / viewRef.current.zoom
  }), []);

  const pushUndo = useCallback(() => {
    if (!activeGlyph) return;
    setUndoStack(prev => [...prev.slice(-49), { contours: cloneContours(activeGlyph.contours), advanceWidth: activeGlyph.advanceWidth }]);
    setRedoStack([]);
  }, [activeGlyph]);

  const handleUndo = useCallback(() => {
    if (!activeKey || !activeGlyph || !undoStack.length) return;
    const prev = undoStack[undoStack.length - 1];
    setRedoStack(r => [...r, { contours: cloneContours(activeGlyph.contours), advanceWidth: activeGlyph.advanceWidth }]);
    setUndoStack(u => u.slice(0, -1));
    setSelectedNodes([]);
    onUpdateGlyph(activeKey, prev);
  }, [activeKey, activeGlyph, undoStack, onUpdateGlyph]);

  const handleRedo = useCallback(() => {
    if (!activeKey || !activeGlyph || !redoStack.length) return;
    const nxt = redoStack[redoStack.length - 1];
    setUndoStack(u => [...u, { contours: cloneContours(activeGlyph.contours), advanceWidth: activeGlyph.advanceWidth }]);
    setRedoStack(r => r.slice(0, -1));
    setSelectedNodes([]);
    onUpdateGlyph(activeKey, nxt);
  }, [activeKey, activeGlyph, redoStack, onUpdateGlyph]);

  const renderCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const r = wrap.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const tw = Math.max(1, Math.floor(r.width * dpr));
    const th = Math.max(1, Math.floor(r.height * dpr));
    if (canvas.width !== tw || canvas.height !== th) {
      canvas.width = tw;
      canvas.height = th;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, r.width, r.height);

    // Coordinate grid
    const step = viewRef.current.zoom > 0.6 ? 50 : 100;
    const tl = screenToFont(0, 0);
    const br = screenToFont(r.width, r.height);
    ctx.save();
    ctx.strokeStyle = lightCanvas ? 'rgba(24, 24, 27, 0.08)' : 'rgba(255, 255, 255, 0.055)';
    ctx.lineWidth = 1;
    for (let gx = Math.floor(tl.x / step) * step; gx <= br.x; gx += step) {
      const sx = fontToScreen(gx, 0).x;
      ctx.beginPath(); ctx.moveTo(sx, 0); ctx.lineTo(sx, r.height); ctx.stroke();
    }
    for (let gy = Math.floor(br.y / step) * step; gy <= tl.y; gy += step) {
      const sy = fontToScreen(0, gy).y;
      ctx.beginPath(); ctx.moveTo(0, sy); ctx.lineTo(r.width, sy); ctx.stroke();
    }
    ctx.restore();

    if (!activeGlyph) {
      ctx.fillStyle = lightCanvas ? '#52525b' : '#71717a';
      ctx.font = '14px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Pilih glyph dari Tab Glyphs atau Trace Sheet PNG di Tab Slicer untuk mengedit node.', r.width * 0.5, r.height * 0.5);
      return;
    }

    const drawHGuide = (fy: number, label: string, color: string) => {
      const sy = fontToScreen(0, fy).y;
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = fy === 0 ? 1.5 : 1;
      ctx.setLineDash(fy === 0 ? [] : [5, 5]);
      ctx.beginPath(); ctx.moveTo(0, sy); ctx.lineTo(r.width, sy); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = color;
      ctx.font = '10px JetBrains Mono, monospace';
      ctx.fillText(`${label} (${fy})`, 10, sy - 4);
      ctx.restore();
    };
    drawHGuide(meta.ascender, 'Ascender', lightCanvas ? 'rgba(113, 113, 122, 0.55)' : 'rgba(161, 161, 170, 0.45)');
    drawHGuide(meta.capHeight, 'Cap', lightCanvas ? 'rgba(109, 40, 217, 0.6)' : 'rgba(167, 139, 250, 0.72)');
    drawHGuide(meta.xHeight, 'x-Height', lightCanvas ? 'rgba(124, 58, 237, 0.48)' : 'rgba(196, 181, 253, 0.55)');
    drawHGuide(0, 'Baseline', lightCanvas ? 'rgba(217, 119, 6, 0.85)' : 'rgba(245, 158, 11, 0.85)');
    drawHGuide(meta.descender, 'Descender', lightCanvas ? 'rgba(225, 29, 72, 0.55)' : 'rgba(244, 63, 94, 0.55)');

    const drawVGuide = (fx: number, label: string, color: string) => {
      const sx = fontToScreen(fx, 0).x;
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(sx, 0); ctx.lineTo(sx, r.height); ctx.stroke();
      ctx.fillStyle = color;
      ctx.font = 'bold 10px JetBrains Mono, monospace';
      ctx.fillText(label, sx + 4, 16);
      ctx.restore();
    };
    drawVGuide(0, 'X=0', lightCanvas ? 'rgba(82, 82, 91, 0.5)' : 'rgba(161, 161, 170, 0.52)');
    drawVGuide(
      activeGlyph.advanceWidth,
      `Adv=${activeGlyph.advanceWidth}`,
      lightCanvas ? 'rgba(77, 124, 15, 0.85)' : 'rgba(163, 230, 53, 0.82)'
    );

    // Draw Bezier / Polygon glyph contours (normalize winding for fill so overlapping shapes never punch fake holes!)
    ctx.save();
    drawContoursOnCanvas(ctx, normalizeContoursForCFF(activeGlyph.contours), fontToScreen);
    ctx.fillStyle = lightCanvas ? 'rgba(24, 24, 27, 0.14)' : 'rgba(228, 228, 231, 0.22)';
    ctx.fill('nonzero');
    drawContoursOnCanvas(ctx, activeGlyph.contours, fontToScreen);
    ctx.strokeStyle = lightCanvas ? '#7c3aed' : '#a78bfa';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();

    const isSel = (c: number, p: number) => selectedNodes.some(n => n.c === c && n.p === p);

    // Draw Bezier handles (hIn / hOut)
    activeGlyph.contours.forEach((c, cIdx) => {
      c.forEach((pt, pIdx) => {
        const sp = fontToScreen(pt.x, pt.y);
        const sel = isSel(cIdx, pIdx);
        (['hIn', 'hOut'] as const).forEach(which => {
          const h = pt[which];
          if (!h) return;
          const hp = fontToScreen(h.x, h.y);
          ctx.save();
          ctx.strokeStyle = lightCanvas
            ? sel ? '#9333ea' : 'rgba(124, 58, 237, 0.55)'
            : sel ? '#d8b4fe' : 'rgba(192, 132, 252, 0.6)';
          ctx.lineWidth = 1.25;
          ctx.setLineDash([3, 2]);
          ctx.beginPath(); ctx.moveTo(sp.x, sp.y); ctx.lineTo(hp.x, hp.y); ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = lightCanvas
            ? sel ? '#c026d3' : '#7c3aed'
            : sel ? '#e879f9' : '#c084fc';
          ctx.strokeStyle = lightCanvas ? '#ffffff' : '#09090b';
          ctx.lineWidth = 1.25;
          ctx.beginPath();
          ctx.arc(hp.x, hp.y, sel ? 4.5 : 3.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        });
      });
    });

    // Draw on-curve nodes (squares for corner, circles for smooth!)
    activeGlyph.contours.forEach((c, cIdx) => {
      c.forEach((p, pIdx) => {
        const sp = fontToScreen(p.x, p.y);
        const sel = isSel(cIdx, pIdx);
        ctx.save();
        if (lightCanvas) {
          ctx.fillStyle = sel ? '#ea580c' : pIdx === 0 ? '#65a30d' : '#ffffff';
          ctx.strokeStyle = sel ? '#ffffff' : pIdx === 0 ? '#1a2e05' : '#5b21b6';
          ctx.lineWidth = sel ? 2 : 1.85;
        } else {
          ctx.fillStyle = sel ? '#f59e0b' : pIdx === 0 ? '#a3e635' : '#ffffff';
          ctx.strokeStyle = sel ? '#fffbeb' : pIdx === 0 ? '#1a2e05' : '#7c3aed';
          ctx.lineWidth = sel ? 2 : 1.75;
        }
        const sz = sel ? 5.5 : 4.25;
        if (p.type === 'smooth') {
          ctx.beginPath();
          ctx.arc(sp.x, sp.y, sz, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        } else {
          ctx.fillRect(sp.x - sz, sp.y - sz, sz * 2, sz * 2);
          ctx.strokeRect(sp.x - sz, sp.y - sz, sz * 2, sz * 2);
        }
        ctx.restore();
      });
    });

    // Shift Axis-Lock guide
    const drag = dragRef.current;
    if (drag && drag.type === 'nodes' && drag.lockAxis && drag.origPositions[0]) {
      const aScr = fontToScreen(drag.origPositions[0].x, drag.origPositions[0].y);
      ctx.save();
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      if (drag.lockAxis === 'H') { ctx.moveTo(0, aScr.y); ctx.lineTo(r.width, aScr.y); }
      else if (drag.lockAxis === 'V') { ctx.moveTo(aScr.x, 0); ctx.lineTo(aScr.x, r.height); }
      else if (drag.lockAxis === 'D1') { ctx.moveTo(aScr.x - 1000, aScr.y + 1000); ctx.lineTo(aScr.x + 1000, aScr.y - 1000); }
      else { ctx.moveTo(aScr.x - 1000, aScr.y - 1000); ctx.lineTo(aScr.x + 1000, aScr.y + 1000); }
      ctx.stroke();
      ctx.setLineDash([]);
      if (lastMouseRef.current) {
        const label = drag.lockAxis === 'H' ? 'LURUS HORIZONTAL' : drag.lockAxis === 'V' ? 'LURUS VERTIKAL' : 'DIAGONAL 45°';
        const mx = lastMouseRef.current.x + 14, my = lastMouseRef.current.y - 24;
        ctx.font = 'bold 11px JetBrains Mono, monospace';
        const bw = ctx.measureText(label).width + 14;
        ctx.fillStyle = '#f59e0b';
        ctx.beginPath(); ctx.roundRect(mx, my, bw, 20, 5); ctx.fill();
        ctx.fillStyle = '#09090b';
        ctx.fillText(label, mx + 7, my + 14);
      }
      ctx.restore();
    }

    if (marqueeRef.current) {
      const m = marqueeRef.current;
      ctx.save();
      ctx.fillStyle = lightCanvas ? 'rgba(124, 58, 237, 0.12)' : 'rgba(167, 139, 250, 0.16)';
      ctx.strokeStyle = lightCanvas ? '#7c3aed' : '#a78bfa';
      ctx.lineWidth = 1.25;
      ctx.setLineDash([4, 3]);
      ctx.fillRect(m.x, m.y, m.w, m.h);
      ctx.strokeRect(m.x, m.y, m.w, m.h);
      ctx.restore();
    }
  }, [activeGlyph, meta, selectedNodes, lightCanvas, fontToScreen, screenToFont]);

  const resetView = useCallback(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const r = wrap.getBoundingClientRect();
    const upm = meta.upm || 1000;
    const z = Math.min((r.height - 90) / (upm * 1.15), (r.width - 140) / 800);
    viewRef.current.zoom = Math.max(0.15, Math.min(2.5, z));
    const adv = activeGlyph ? activeGlyph.advanceWidth : 500;
    viewRef.current.panX = r.width * 0.5 - adv * 0.5 * viewRef.current.zoom;
    viewRef.current.panY = r.height * 0.72;
    renderCanvas();
  }, [activeGlyph, meta.upm, renderCanvas]);

  const zoomBy = useCallback((factor: number) => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const r = wrap.getBoundingClientRect();
    const cx = r.width * 0.5, cy = r.height * 0.5;
    const oldZ = viewRef.current.zoom;
    const newZ = Math.max(0.1, Math.min(6, oldZ * factor));
    viewRef.current.panX = cx - (cx - viewRef.current.panX) * (newZ / oldZ);
    viewRef.current.panY = cy - (cy - viewRef.current.panY) * (newZ / oldZ);
    viewRef.current.zoom = newZ;
    renderCanvas();
  }, [renderCanvas]);

  useEffect(() => { resetView(); }, [activeKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { renderCanvas(); }, [renderCanvas]);
  useEffect(() => {
    const onResize = () => renderCanvas();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [renderCanvas]);

  // Context strip (nn<g>oo)
  useEffect(() => {
    const c = stripRef.current;
    if (!c) return;
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, c.width, c.height);
    if (!activeKey || !activeGlyph) return;
    const isLower = activeKey.length === 1 && activeKey >= 'a' && activeKey <= 'z';
    const padA = glyphs[isLower ? 'n' : 'H'] || activeGlyph;
    const padB = glyphs[isLower ? 'o' : 'O'] || activeGlyph;
    const seq = [padA, padA, activeGlyph, padB, padB];
    const scale = 26 / (meta.capHeight || 720);
    let cx = 20;
    const baseY = 34;
    seq.forEach((item, idx) => {
      ctx.save();
      ctx.fillStyle =
        idx === 2
          ? lightCanvas ? '#7c3aed' : '#a78bfa'
          : lightCanvas ? '#71717a' : '#94a3b8';
      drawContoursOnCanvas(ctx, item.contours, (fx, fy) => ({ x: cx + fx * scale, y: baseY - fy * scale }));
      ctx.fill('nonzero');
      ctx.restore();
      cx += (item.advanceWidth || 450) * scale;
    });
  }, [activeKey, activeGlyph, glyphs, meta.capHeight, lightCanvas]);

  const applyNodeDrag = useCallback((fp: Vec2, shiftKey: boolean) => {
    const drag = dragRef.current;
    if (!drag || drag.type !== 'nodes' || !activeKey || !activeGlyph) return;
    let dx = fp.x - drag.startFont.x;
    let dy = fp.y - drag.startFont.y;
    drag.lockAxis = null;
    if (shiftKey) {
      if (shiftLockMode === 'hv') {
        if (Math.abs(dx) >= Math.abs(dy)) { dy = 0; drag.lockAxis = 'H'; }
        else { dx = 0; drag.lockAxis = 'V'; }
      } else {
        const ang = Math.atan2(dy, dx);
        const snapped = Math.round(ang / (Math.PI / 4)) * (Math.PI / 4);
        const dist = Math.hypot(dx, dy);
        dx = Math.cos(snapped) * dist;
        dy = Math.sin(snapped) * dist;
        const deg = Math.abs(Math.round((snapped * 180) / Math.PI)) % 180;
        if (deg === 0 || deg === 180) { dy = 0; drag.lockAxis = 'H'; }
        else if (deg === 90) { dx = 0; drag.lockAxis = 'V'; }
        else drag.lockAxis = dx * dy >= 0 ? 'D1' : 'D2';
      }
    }
    const nextContours = cloneContours(activeGlyph.contours);
    drag.origPositions.forEach(item => {
      const pt = nextContours[item.c]?.[item.p];
      if (!pt) return;
      const rdx = Math.round(dx), rdy = Math.round(dy);
      pt.x = Math.round(item.x + rdx);
      pt.y = Math.round(item.y + rdy);
      if (item.hIn) pt.hIn = { x: Math.round(item.hIn.x + rdx), y: Math.round(item.hIn.y + rdy) };
      if (item.hOut) pt.hOut = { x: Math.round(item.hOut.x + rdx), y: Math.round(item.hOut.y + rdy) };
    });
    onUpdateGlyph(activeKey, { ...activeGlyph, contours: nextContours });
  }, [activeKey, activeGlyph, shiftLockMode, onUpdateGlyph]);

  // Mouse & keyboard interactions
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const getPos = (e: MouseEvent): Vec2 => {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };

    const onDown = (e: MouseEvent) => {
      if (!activeKey || !activeGlyph) return;
      const pos = getPos(e);
      lastMouseRef.current = pos;
      const fp = screenToFont(pos.x, pos.y);

      if (e.button === 1 || e.altKey) {
        dragRef.current = { type: 'pan', sx: pos.x, sy: pos.y, panX: viewRef.current.panX, panY: viewRef.current.panY };
        return;
      }

      // Check Advance Width vertical line
      const advX = fontToScreen(activeGlyph.advanceWidth, 0).x;
      if (Math.abs(pos.x - advX) <= 7) {
        pushUndo();
        dragRef.current = { type: 'advance' };
        return;
      }

      // Check Bezier handles first (hIn / hOut)
      for (let c = 0; c < activeGlyph.contours.length; c++) {
        for (let p = 0; p < activeGlyph.contours[c].length; p++) {
          const pt = activeGlyph.contours[c][p];
          for (const which of ['hIn', 'hOut'] as const) {
            const h = pt[which];
            if (!h) continue;
            const hp = fontToScreen(h.x, h.y);
            if (Math.hypot(pos.x - hp.x, pos.y - hp.y) <= 8) {
              pushUndo();
              setSelectedNodes([{ c, p }]);
              dragRef.current = { type: 'handle', c, p, which };
              return;
            }
          }
        }
      }

      // Check on-curve nodes
      let hit: NodeRef | null = null;
      outer: for (let c = 0; c < activeGlyph.contours.length; c++) {
        for (let p = 0; p < activeGlyph.contours[c].length; p++) {
          const sp = fontToScreen(activeGlyph.contours[c][p].x, activeGlyph.contours[c][p].y);
          if (Math.hypot(pos.x - sp.x, pos.y - sp.y) <= 9) { hit = { c, p }; break outer; }
        }
      }

      if (hit) {
        const already = selectedNodes.some(n => n.c === hit!.c && n.p === hit!.p);
        let nextSel = selectedNodes;
        if (e.shiftKey) {
          nextSel = already ? selectedNodes.filter(n => !(n.c === hit!.c && n.p === hit!.p)) : [...selectedNodes, hit];
        } else if (!already) {
          nextSel = [hit];
        }
        setSelectedNodes(nextSel);
        pushUndo();
        dragRef.current = {
          type: 'nodes',
          startFont: fp,
          lockAxis: null,
          origPositions: nextSel.map(n => {
            const pt = activeGlyph.contours[n.c][n.p];
            return {
              c: n.c,
              p: n.p,
              x: pt.x,
              y: pt.y,
              hIn: pt.hIn ? { ...pt.hIn } : null,
              hOut: pt.hOut ? { ...pt.hOut } : null
            };
          })
        };
        return;
      }

      if (!e.shiftKey) setSelectedNodes([]);
      dragRef.current = { type: 'marquee', sx: pos.x, sy: pos.y };
      marqueeRef.current = { x: pos.x, y: pos.y, w: 0, h: 0 };
      renderCanvas();
    };

    const onMove = (e: MouseEvent) => {
      const pos = getPos(e);
      lastMouseRef.current = pos;
      const fp = screenToFont(pos.x, pos.y);
      setCoordReadout(`X: ${Math.round(fp.x)}, Y: ${Math.round(fp.y)}`);

      const drag = dragRef.current;
      if (!drag || !activeKey || !activeGlyph) return;

      if (drag.type === 'pan') {
        viewRef.current.panX = drag.panX + (pos.x - drag.sx);
        viewRef.current.panY = drag.panY + (pos.y - drag.sy);
        renderCanvas();
      } else if (drag.type === 'advance') {
        onUpdateGlyph(activeKey, { ...activeGlyph, advanceWidth: Math.max(60, Math.round(fp.x)) });
      } else if (drag.type === 'handle') {
        const nextContours = cloneContours(activeGlyph.contours);
        const pt = nextContours[drag.c]?.[drag.p];
        if (!pt) return;
        const hx = Math.round(fp.x), hy = Math.round(fp.y);
        pt[drag.which] = { x: hx, y: hy };
        // Mirror opposite handle automatically for smooth nodes unless Alt is held
        if (pt.type === 'smooth' && !e.altKey) {
          const opp = drag.which === 'hIn' ? 'hOut' : 'hIn';
          const oppH = pt[opp];
          if (oppH) {
            const dLen = Math.hypot(oppH.x - pt.x, oppH.y - pt.y);
            const curLen = Math.hypot(hx - pt.x, hy - pt.y) || 1;
            pt[opp] = {
              x: Math.round(pt.x - ((hx - pt.x) / curLen) * dLen),
              y: Math.round(pt.y - ((hy - pt.y) / curLen) * dLen)
            };
          }
        }
        onUpdateGlyph(activeKey, { ...activeGlyph, contours: nextContours });
      } else if (drag.type === 'nodes') {
        applyNodeDrag(fp, e.shiftKey);
      } else if (drag.type === 'marquee') {
        marqueeRef.current = {
          x: Math.min(drag.sx, pos.x),
          y: Math.min(drag.sy, pos.y),
          w: Math.abs(pos.x - drag.sx),
          h: Math.abs(pos.y - drag.sy)
        };
        renderCanvas();
      }
    };

    const onUp = () => {
      const drag = dragRef.current;
      if (!drag) return;
      if (drag.type === 'marquee' && marqueeRef.current && activeGlyph) {
        const m = marqueeRef.current;
        if (m.w > 4 || m.h > 4) {
          const picked: NodeRef[] = [...selectedNodes];
          activeGlyph.contours.forEach((c, cIdx) => {
            c.forEach((p, pIdx) => {
              const sp = fontToScreen(p.x, p.y);
              if (sp.x >= m.x && sp.x <= m.x + m.w && sp.y >= m.y && sp.y <= m.y + m.h) {
                if (!picked.some(n => n.c === cIdx && n.p === pIdx)) picked.push({ c: cIdx, p: pIdx });
              }
            });
          });
          setSelectedNodes(picked);
        }
        marqueeRef.current = null;
      }
      dragRef.current = null;
      renderCanvas();
    };

    const onDblClick = (e: MouseEvent) => {
      if (!activeKey || !activeGlyph) return;
      const pos = getPos(e);
      let best: { cIdx: number; insertIdx: number; fp: Vec2 } | null = null;
      let bestD = 11;
      for (let cIdx = 0; cIdx < activeGlyph.contours.length; cIdx++) {
        const c = activeGlyph.contours[cIdx];
        for (let i = 0; i < c.length; i++) {
          const a = fontToScreen(c[i].x, c[i].y);
          const b = fontToScreen(c[(i + 1) % c.length].x, c[(i + 1) % c.length].y);
          const dx = b.x - a.x, dy = b.y - a.y;
          const l2 = dx * dx + dy * dy || 1;
          const t = Math.max(0.05, Math.min(0.95, ((pos.x - a.x) * dx + (pos.y - a.y) * dy) / l2));
          const px = a.x + t * dx, py = a.y + t * dy;
          const dist = Math.hypot(pos.x - px, pos.y - py);
          if (dist < bestD) { bestD = dist; best = { cIdx, insertIdx: i + 1, fp: screenToFont(px, py) }; }
        }
      }
      if (best) {
        pushUndo();
        const nextContours = cloneContours(activeGlyph.contours);
        nextContours[best.cIdx].splice(best.insertIdx, 0, makeCornerPoint(best.fp.x, best.fp.y));
        setSelectedNodes([{ c: best.cIdx, p: best.insertIdx }]);
        onUpdateGlyph(activeKey, { ...activeGlyph, contours: nextContours });
        onToast('Node baru ditambahkan di garis.', 'info');
      }
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const pos = getPos(e);
      const oldZ = viewRef.current.zoom;
      const newZ = Math.max(0.1, Math.min(6, oldZ * (e.deltaY < 0 ? 1.12 : 0.89)));
      viewRef.current.panX = pos.x - (pos.x - viewRef.current.panX) * (newZ / oldZ);
      viewRef.current.panY = pos.y - (pos.y - viewRef.current.panY) * (newZ / oldZ);
      viewRef.current.zoom = newZ;
      renderCanvas();
    };

    canvas.addEventListener('mousedown', onDown);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    canvas.addEventListener('dblclick', onDblClick);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      canvas.removeEventListener('mousedown', onDown);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      canvas.removeEventListener('dblclick', onDblClick);
      canvas.removeEventListener('wheel', onWheel);
    };
  }, [activeKey, activeGlyph, selectedNodes, fontToScreen, screenToFont, pushUndo, applyNodeDrag, onUpdateGlyph, onToast, renderCanvas]);

  const deleteSelectedNodes = useCallback(() => {
    if (!activeKey || !activeGlyph || !selectedNodes.length) return;
    pushUndo();
    const nextContours = cloneContours(activeGlyph.contours);
    const byC: Record<number, number[]> = {};
    selectedNodes.forEach(n => { (byC[n.c] ||= []).push(n.p); });
    Object.entries(byC).forEach(([ci, pis]) => {
      const c = nextContours[Number(ci)];
      if (!c) return;
      pis.sort((a, b) => b - a).forEach(pi => { if (c.length > 3) c.splice(pi, 1); });
    });
    setSelectedNodes([]);
    onUpdateGlyph(activeKey, { ...activeGlyph, contours: nextContours });
  }, [activeKey, activeGlyph, selectedNodes, pushUndo, onUpdateGlyph]);

  // Keyboard shortcuts (Undo, Redo, Delete, Arrows, Shift mid-drag)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (document.activeElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) return;
      if (e.key === 'Shift' && dragRef.current?.type === 'nodes' && lastMouseRef.current) {
        applyNodeDrag(screenToFont(lastMouseRef.current.x, lastMouseRef.current.y), true);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo(); else handleUndo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault(); handleRedo(); return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedNodes.length) {
        e.preventDefault(); deleteSelectedNodes(); return;
      }
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key) && selectedNodes.length && activeKey && activeGlyph) {
        e.preventDefault();
        pushUndo();
        const step = e.shiftKey ? 10 : 1;
        const dx = e.key === 'ArrowRight' ? step : e.key === 'ArrowLeft' ? -step : 0;
        const dy = e.key === 'ArrowUp' ? step : e.key === 'ArrowDown' ? -step : 0;
        const nextContours = cloneContours(activeGlyph.contours);
        selectedNodes.forEach(n => {
          const pt = nextContours[n.c]?.[n.p];
          if (!pt) return;
          pt.x += dx; pt.y += dy;
          if (pt.hIn) { pt.hIn.x += dx; pt.hIn.y += dy; }
          if (pt.hOut) { pt.hOut.x += dx; pt.hOut.y += dy; }
        });
        onUpdateGlyph(activeKey, { ...activeGlyph, contours: nextContours });
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Shift' && dragRef.current?.type === 'nodes' && lastMouseRef.current) {
        applyNodeDrag(screenToFont(lastMouseRef.current.x, lastMouseRef.current.y), false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [activeKey, activeGlyph, selectedNodes, applyNodeDrag, screenToFont, handleUndo, handleRedo, deleteSelectedNodes, pushUndo, onUpdateGlyph]);

  const stepGlyph = (dir: number) => {
    if (!filledKeys.length) return;
    const cur = Math.max(0, activeKey ? filledKeys.indexOf(activeKey) : 0);
    onSelectGlyph(filledKeys[(cur + dir + filledKeys.length) % filledKeys.length]);
  };

  const toggleCornerSmooth = () => {
    if (!activeKey || !activeGlyph || !selectedNodes.length) {
      onToast('Pilih minimal 1 node untuk diubah Corner ↔ Smooth.', 'warn');
      return;
    }
    pushUndo();
    const nextContours = cloneContours(activeGlyph.contours);
    selectedNodes.forEach(n => {
      const c = nextContours[n.c];
      const pt = c?.[n.p];
      if (!pt) return;
      if (pt.type === 'smooth' || pt.hIn || pt.hOut) {
        pt.type = 'corner';
        pt.hIn = null;
        pt.hOut = null;
      } else {
        const prev = c[(n.p - 1 + c.length) % c.length];
        const next = c[(n.p + 1) % c.length];
        const tx = next.x - prev.x, ty = next.y - prev.y;
        const tl = Math.hypot(tx, ty) || 1;
        const dPrev = Math.hypot(pt.x - prev.x, pt.y - prev.y) * 0.28;
        const dNext = Math.hypot(next.x - pt.x, next.y - pt.y) * 0.28;
        pt.type = 'smooth';
        pt.hIn = { x: Math.round(pt.x - (tx / tl) * dPrev), y: Math.round(pt.y - (ty / tl) * dPrev) };
        pt.hOut = { x: Math.round(pt.x + (tx / tl) * dNext), y: Math.round(pt.y + (ty / tl) * dNext) };
      }
    });
    onUpdateGlyph(activeKey, { ...activeGlyph, contours: nextContours });
    onToast('Tipe node diubah (Corner ↔ Smooth Bézier).', 'info');
  };

  const alignSelected = (axis: 'x' | 'y') => {
    if (!activeKey || !activeGlyph || selectedNodes.length < 2) {
      onToast('Pilih minimal 2 node (Shift+Klik atau drag kotak seleksi).', 'warn');
      return;
    }
    pushUndo();
    const nextContours = cloneContours(activeGlyph.contours);
    const pts = selectedNodes.map(n => nextContours[n.c]?.[n.p]).filter((p): p is ContourPoint => !!p);
    const avg = Math.round(pts.reduce((s, p) => s + p[axis], 0) / pts.length);
    pts.forEach(p => {
      const delta = avg - p[axis];
      p[axis] = avg;
      if (p.hIn) p.hIn[axis] += delta;
      if (p.hOut) p.hOut[axis] += delta;
    });
    onUpdateGlyph(activeKey, { ...activeGlyph, contours: nextContours });
  };

  const insertMidpoint = () => {
    if (!activeKey || !activeGlyph || !selectedNodes.length) {
      onToast('Pilih 1 node terlebih dahulu (atau double-click garis).', 'warn');
      return;
    }
    pushUndo();
    const sel = selectedNodes[0];
    const nextContours = cloneContours(activeGlyph.contours);
    const c = nextContours[sel.c];
    const a = c[sel.p], b = c[(sel.p + 1) % c.length];
    c.splice(sel.p + 1, 0, makeCornerPoint((a.x + b.x) * 0.5, (a.y + b.y) * 0.5));
    setSelectedNodes([{ c: sel.c, p: sel.p + 1 }]);
    onUpdateGlyph(activeKey, { ...activeGlyph, contours: nextContours });
  };

  const autoSnapHV = () => {
    if (!activeKey || !activeGlyph) return;
    pushUndo();
    const nextContours = activeGlyph.contours.map(c =>
      snapNearHorizontalVertical(c, Math.max(4, defaultSnapDeg)).map(p => makeCornerPoint(p.x, p.y))
    );
    onUpdateGlyph(activeKey, { ...activeGlyph, contours: nextContours });
    onToast('Segmen hampir lurus H/V dirapikan.', 'success');
  };

  const reverseWinding = () => {
    if (!activeKey || !activeGlyph) return;
    pushUndo();
    const nextContours = cloneContours(activeGlyph.contours);
    if (selectedNodes.length) {
      new Set(selectedNodes.map(n => n.c)).forEach(ci => { nextContours[ci] = reverseContour(nextContours[ci]); });
    } else {
      for (let i = 0; i < nextContours.length; i++) nextContours[i] = reverseContour(nextContours[i]);
    }
    setSelectedNodes([]);
    onUpdateGlyph(activeKey, { ...activeGlyph, contours: nextContours });
    onToast('Arah kontur (winding) dibalik.', 'info');
  };

  const autoFitSB = () => {
    if (!activeKey || !activeGlyph) return;
    const b = getGlyphBounds(activeGlyph.contours);
    if (!b) return;
    pushUndo();
    const dx = Math.round(defaultLsb - b.minX);
    const nextContours = cloneContours(activeGlyph.contours);
    nextContours.forEach(c => c.forEach(p => {
      p.x += dx;
      if (p.hIn) p.hIn.x += dx;
      if (p.hOut) p.hOut.x += dx;
    }));
    onUpdateGlyph(activeKey, { contours: nextContours, advanceWidth: Math.max(100, Math.round(b.width + defaultLsb + defaultRsb)) });
  };

  const alignBaseline = () => {
    if (!activeKey || !activeGlyph) return;
    const b = getGlyphBounds(activeGlyph.contours);
    if (!b) return;
    pushUndo();
    const dy = Math.round(-b.minY);
    const nextContours = cloneContours(activeGlyph.contours);
    nextContours.forEach(c => c.forEach(p => {
      p.y += dy;
      if (p.hIn) p.hIn.y += dy;
      if (p.hOut) p.hOut.y += dy;
    }));
    onUpdateGlyph(activeKey, { ...activeGlyph, contours: nextContours });
  };

  const scaleUniform = (factor: number) => {
    if (!activeKey || !activeGlyph) return;
    const b = getGlyphBounds(activeGlyph.contours);
    if (!b) return;
    pushUndo();
    const lsb = b.minX;
    const nextContours = cloneContours(activeGlyph.contours);
    const sc = (p: Vec2): Vec2 => ({ x: Math.round((p.x - lsb) * factor + lsb), y: Math.round(p.y * factor) });
    nextContours.forEach(c => c.forEach(p => {
      const np = sc(p);
      p.x = np.x; p.y = np.y;
      if (p.hIn) p.hIn = sc(p.hIn);
      if (p.hOut) p.hOut = sc(p.hOut);
    }));
    onUpdateGlyph(activeKey, { contours: nextContours, advanceWidth: Math.max(80, Math.round(activeGlyph.advanceWidth * factor)) });
  };

  const fitToHeight = (targetH: number) => {
    if (!activeGlyph) return;
    const b = getGlyphBounds(activeGlyph.contours);
    if (!b || b.maxY <= 10) return;
    scaleUniform(targetH / b.maxY);
  };

  // --- Transform & Compose Helpers (Flip, Rotate, Slant, Starter Box, Merge Glyph) ---
  const applyTransform = (mode: 'flipH' | 'flipV' | 'rot90' | 'rot180' | 'rot45' | 'slantL' | 'slantR') => {
    if (!activeKey || !activeGlyph) return;
    const b = getGlyphBounds(activeGlyph.contours);
    if (!b) return;
    pushUndo();
    const cx = (b.minX + b.maxX) * 0.5;
    const cy = (b.minY + b.maxY) * 0.5;
    let nextC = activeGlyph.contours;
    if (mode === 'flipH') nextC = flipContoursH(activeGlyph.contours, cx);
    else if (mode === 'flipV') nextC = flipContoursV(activeGlyph.contours, cy);
    else if (mode === 'rot90') nextC = rotateContoursAround(activeGlyph.contours, cx, cy, 90);
    else if (mode === 'rot180') nextC = rotateContoursAround(activeGlyph.contours, cx, cy, 180);
    else if (mode === 'rot45') nextC = rotateContoursAround(activeGlyph.contours, cx, cy, 45);
    else if (mode === 'slantL') nextC = slantContours(activeGlyph.contours, cy, -0.28);
    else if (mode === 'slantR') nextC = slantContours(activeGlyph.contours, cy, 0.28);
    onUpdateGlyph(activeKey, { ...activeGlyph, contours: nextC });
  };

  const handleInsertStarterRect = () => {
    if (!activeKey) return;
    if (!activeGlyph) {
      onUpdateGlyph(activeKey, createStarterRectGlyph(meta, activeKey));
      onToast(`Bentuk dasar ditambahkan ke "${activeKey}".`, 'success');
      return;
    }
    pushUndo();
    const b = getGlyphBounds(activeGlyph.contours);
    // Place new bar protruding past the right edge so it acts as a solid overlapping stroke (not trapped 100% inside as a hole!)
    const x0 = b ? Math.round(b.minX) : 40;
    const y0 = b ? Math.round(b.minY + b.height * 0.42) : 280;
    const barW = b ? Math.max(220, Math.round(b.width + 140)) : 260;
    const nextC = [...cloneContours(activeGlyph.contours), makeRectContour(x0, y0, barW, 85)];
    onUpdateGlyph(activeKey, { ...activeGlyph, contours: nextC });
    onToast('Kontur kotak/palang ditambahkan — seret posisinya lalu klik "⊞ Merge Shapes (Unite)".', 'info');
  };

  const handleMergeFromGlyph = () => {
    const srcKey = mergeSourceKey || filledKeys[0];
    if (!activeKey || !srcKey || !glyphs[srcKey]) {
      onToast('Pilih glyph sumber yang sudah terisi untuk digabung.', 'warn');
      return;
    }
    const src = glyphs[srcKey];
    if (!activeGlyph) {
      onUpdateGlyph(activeKey, { contours: cloneContours(src.contours), advanceWidth: src.advanceWidth });
      onToast(`Kontur "${srcKey}" disalin ke "${activeKey}".`, 'success');
      return;
    }
    pushUndo();
    const nextC = [...cloneContours(activeGlyph.contours), ...cloneContours(src.contours)];
    const adv = Math.max(activeGlyph.advanceWidth, src.advanceWidth);
    onUpdateGlyph(activeKey, { contours: nextC, advanceWidth: adv });
    onToast(`Kontur "${srcKey}" digabungkan ke "${activeKey}"! Klik "⊞ Merge Shapes" untuk menyatukan area bertabrakan.`, 'success');
  };

  const handleBooleanUnion = () => {
    if (!activeKey || !activeGlyph || activeGlyph.contours.length < 2) {
      onToast('Perlu minimal 2 kontur/shape untuk digabung (Merge Shapes).', 'info');
      return;
    }
    pushUndo();
    const beforeCount = activeGlyph.contours.length;
    const merged = unionGlyphContours(activeGlyph.contours);
    if (!merged.length) {
      onToast('Gagal menyatukan bentuk — kontur tidak diubah.', 'warn');
      return;
    }
    setSelectedNodes([]);
    onUpdateGlyph(activeKey, { ...activeGlyph, contours: merged });
    onToast(
      `⊞ Merge Shapes selesai: ${beforeCount} kontur → ${merged.length} kontur bersih tanpa area bolong/tumpuk! (Ctrl+Z untuk batal)`,
      'success'
    );
  };

  const firstSel = selectedNodes[0];
  const firstPt = firstSel && activeGlyph ? activeGlyph.contours[firstSel.c]?.[firstSel.p] || null : null;
  const bounds = activeGlyph ? getGlyphBounds(activeGlyph.contours) : null;

  const selectableKeys = useMemo(() => {
    if (activeKey && !filledKeys.includes(activeKey)) return [activeKey, ...filledKeys];
    return filledKeys;
  }, [activeKey, filledKeys]);

  return (
    <section className="flex-1 flex flex-col min-h-0">
      {/* Top Toolbar */}
      <div className="bg-[#101015] border-b border-white/[0.08] px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          {/* Glyph Switcher Pill */}
          <div className="flex items-center bg-[#09090b] border border-white/[0.09] rounded-full p-0.5">
            <button
              type="button"
              onClick={() => stepGlyph(-1)}
              title="Glyph sebelumnya"
              className="pressable w-7 h-7 rounded-full hover:bg-white/[0.08] text-zinc-300 flex items-center justify-center cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <select
              value={activeKey || ''}
              onChange={e => e.target.value && onSelectGlyph(e.target.value)}
              className="bg-transparent px-2 h-7 font-mono text-xs text-white font-semibold outline-none cursor-pointer"
            >
              {selectableKeys.length ? (
                selectableKeys.map(k => {
                  const def = GLYPH_DEF_MAP[k];
                  const emptyMark = glyphs[k] ? '' : ' [kosong]';
                  return (
                    <option key={k} value={k} className="bg-[#09090b] text-zinc-100">
                      {def ? `${def.label} (${def.name})${emptyMark}` : `${k}${emptyMark}`}
                    </option>
                  );
                })
              ) : (
                <option value="" className="bg-[#09090b] text-zinc-400">(Belum ada glyph)</option>
              )}
            </select>
            <button
              type="button"
              onClick={() => stepGlyph(1)}
              title="Glyph berikutnya"
              className="pressable w-7 h-7 rounded-full hover:bg-white/[0.08] text-zinc-300 flex items-center justify-center cursor-pointer"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="h-4 w-px bg-white/[0.08] mx-0.5" />

          {/* Shift Lock Segmented Pill */}
          <div className="flex items-center rounded-full bg-[#09090b] p-0.5 border border-white/[0.09] text-[11px]">
            <button
              type="button"
              onClick={() => setShiftLockMode('hv')}
              className={`pressable h-7 px-2.5 rounded-full cursor-pointer ${
                shiftLockMode === 'hv'
                  ? 'bg-white text-zinc-950 font-semibold'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              Lock H/V
            </button>
            <button
              type="button"
              onClick={() => setShiftLockMode('hv45')}
              className={`pressable h-7 px-2.5 rounded-full cursor-pointer ${
                shiftLockMode === 'hv45'
                  ? 'bg-white text-zinc-950 font-semibold'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              +45°
            </button>
          </div>

          {/* Node Actions */}
          <button
            type="button"
            onClick={toggleCornerSmooth}
            className="pressable h-8 px-2.5 rounded-full bg-violet-500/16 hover:bg-violet-500/26 border border-violet-400/35 text-violet-200 font-medium flex items-center gap-1.5 cursor-pointer"
          >
            <Spline className="w-3.5 h-3.5" />
            <span>Smooth</span>
          </button>

          <div className="flex items-center bg-[#09090b] border border-white/[0.08] rounded-full p-0.5">
            <button
              type="button"
              onClick={() => alignSelected('x')}
              title="Ratakan X node terpilih"
              className="pressable h-7 px-2 rounded-full hover:bg-white/[0.08] text-zinc-300 flex items-center gap-1 cursor-pointer"
            >
              <AlignHorizontalJustifyCenter className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">X</span>
            </button>
            <button
              type="button"
              onClick={() => alignSelected('y')}
              title="Ratakan Y node terpilih"
              className="pressable h-7 px-2 rounded-full hover:bg-white/[0.08] text-zinc-300 flex items-center gap-1 cursor-pointer"
            >
              <AlignVerticalJustifyCenter className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">Y</span>
            </button>
            <button
              type="button"
              onClick={insertMidpoint}
              title="Tambah node di titik tengah"
              className="pressable h-7 px-2 rounded-full hover:bg-white/[0.08] text-zinc-300 flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Node</span>
            </button>
            <button
              type="button"
              onClick={deleteSelectedNodes}
              title="Hapus node terpilih"
              className="pressable h-7 px-2 rounded-full hover:bg-rose-500/20 text-rose-300 flex items-center gap-1 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={autoSnapHV}
            className="pressable h-8 px-2.5 rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-zinc-200 flex items-center gap-1 cursor-pointer"
          >
            <Magnet className="w-3.5 h-3.5 text-violet-400" />
            <span>Snap</span>
          </button>
          <button
            type="button"
            onClick={reverseWinding}
            title="Balik arah kontur"
            className="pressable h-8 px-2.5 rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-zinc-300 flex items-center gap-1 cursor-pointer"
          >
            <RefreshCcw className="w-3.5 h-3.5" />
            <span className="hidden 2xl:inline">Balik</span>
          </button>
          <button
            type="button"
            onClick={autoFitSB}
            title="Auto-Fit Sidebearings"
            className="pressable h-8 px-2.5 rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-zinc-300 flex items-center gap-1 cursor-pointer"
          >
            <MoveHorizontal className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">Fit SB</span>
          </button>
          <button
            type="button"
            onClick={alignBaseline}
            title="Turunkan ke Baseline (Y=0)"
            className="pressable h-8 px-2.5 rounded-full bg-[#a3e635]/14 hover:bg-[#a3e635]/24 border border-[#a3e635]/30 text-[#bef264] font-medium flex items-center gap-1 cursor-pointer"
          >
            <ArrowDownToLine className="w-3.5 h-3.5" />
            <span>Baseline</span>
          </button>

          {/* Scale Quick Pills */}
          <div className="flex items-center gap-1 pl-1.5 border-l border-white/[0.08] font-mono text-[10px]">
            <button type="button" onClick={() => scaleUniform(0.98)} className="pressable h-7 px-2 rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-zinc-300 cursor-pointer">-2%</button>
            <button type="button" onClick={() => scaleUniform(1.02)} className="pressable h-7 px-2 rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-zinc-300 cursor-pointer">+2%</button>
            <button type="button" onClick={() => fitToHeight(meta.xHeight)} className="pressable h-7 px-2 rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-zinc-200 cursor-pointer">Fit x-H</button>
            <button type="button" onClick={() => fitToHeight(meta.capHeight)} className="pressable h-7 px-2 rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-violet-300 cursor-pointer">Fit Cap</button>
          </div>
        </div>

        {/* Canvas Theme + Undo / Redo & Zoom */}
        <div className="flex items-center gap-1.5 font-mono text-[11px]">
          <button
            id="btnToggleEditorCanvasTheme"
            type="button"
            onClick={() => setLightCanvas(v => !v)}
            title={lightCanvas ? 'Ganti lembar kerja ke Gelap' : 'Ganti lembar kerja ke Putih (Terang)'}
            className={`pressable h-8 px-2.5 rounded-full border font-sans text-xs font-medium flex items-center gap-1.5 cursor-pointer ${
              lightCanvas
                ? 'bg-white text-zinc-950 border-white font-semibold'
                : 'bg-[#09090b] hover:bg-white/[0.08] border-white/[0.09] text-zinc-200'
            }`}
          >
            {lightCanvas ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5 text-amber-300" />}
            <span>{lightCanvas ? 'Gelap' : 'Putih'}</span>
          </button>
          <div className="flex items-center bg-[#09090b] border border-white/[0.08] rounded-full p-0.5">
            <button type="button" onClick={handleUndo} className="pressable w-7 h-7 rounded-full hover:bg-white/[0.08] text-zinc-300 flex items-center justify-center cursor-pointer" title="Undo (Ctrl+Z)">
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button type="button" onClick={handleRedo} className="pressable w-7 h-7 rounded-full hover:bg-white/[0.08] text-zinc-300 flex items-center justify-center cursor-pointer" title="Redo (Ctrl+Y)">
              <Redo2 className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="flex items-center bg-[#09090b] border border-white/[0.08] rounded-full p-0.5">
            <button type="button" onClick={() => zoomBy(0.83)} className="pressable w-7 h-7 rounded-full hover:bg-white/[0.08] text-zinc-300 flex items-center justify-center cursor-pointer" title="Zoom Out">
              <Minus className="w-3.5 h-3.5" />
            </button>
            <button type="button" onClick={resetView} className="pressable h-7 px-2 rounded-full hover:bg-white/[0.08] text-zinc-300 flex items-center gap-1 cursor-pointer" title="Fit View">
              <Maximize2 className="w-3 h-3" />
              <span>Fit</span>
            </button>
            <button type="button" onClick={() => zoomBy(1.2)} className="pressable w-7 h-7 rounded-full hover:bg-white/[0.08] text-zinc-300 flex items-center justify-center cursor-pointer" title="Zoom In">
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Secondary Transform, Copy/Paste & Boolean Merge Bar */}
      <div className="bg-[#0c0c10] border-b border-white/[0.07] px-3.5 py-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-zinc-500 font-medium uppercase tracking-wider text-[10px]">Transform</span>
          <button type="button" onClick={() => applyTransform('flipH')} disabled={!activeGlyph} className="pressable h-7 px-2 rounded-full bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.07] text-zinc-200 disabled:opacity-35 flex items-center gap-1 cursor-pointer">
            <FlipHorizontal2 className="w-3 h-3" />
            <span>H</span>
          </button>
          <button type="button" onClick={() => applyTransform('flipV')} disabled={!activeGlyph} className="pressable h-7 px-2 rounded-full bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.07] text-zinc-200 disabled:opacity-35 flex items-center gap-1 cursor-pointer">
            <FlipVertical2 className="w-3 h-3" />
            <span>V</span>
          </button>
          <button type="button" onClick={() => applyTransform('rot45')} disabled={!activeGlyph} className="pressable h-7 px-2 rounded-full bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.07] text-zinc-200 disabled:opacity-35 flex items-center gap-1 cursor-pointer">
            <RotateCw className="w-3 h-3" />
            <span>45°</span>
          </button>
          <button type="button" onClick={() => applyTransform('rot90')} disabled={!activeGlyph} className="pressable h-7 px-2 rounded-full bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.07] text-zinc-200 disabled:opacity-35 cursor-pointer">90°</button>
          <button type="button" onClick={() => applyTransform('rot180')} disabled={!activeGlyph} className="pressable h-7 px-2 rounded-full bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.07] text-zinc-200 disabled:opacity-35 cursor-pointer">180°</button>
          <button type="button" onClick={() => applyTransform('slantL')} disabled={!activeGlyph} className="pressable h-7 px-2 rounded-full bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.07] text-zinc-300 disabled:opacity-35 cursor-pointer">Slant −</button>
          <button type="button" onClick={() => applyTransform('slantR')} disabled={!activeGlyph} className="pressable h-7 px-2 rounded-full bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.07] text-zinc-300 disabled:opacity-35 cursor-pointer">Slant +</button>

          <div className="h-3.5 w-px bg-white/[0.08] mx-0.5" />

          <button type="button" onClick={handleInsertStarterRect} disabled={!activeKey} className="pressable h-7 px-2.5 rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-zinc-200 disabled:opacity-35 flex items-center gap-1 cursor-pointer">
            <SquarePlus className="w-3 h-3 text-[#a3e635]" />
            <span>Kotak</span>
          </button>
          <button
            id="btnMergeShapes"
            type="button"
            onClick={handleBooleanUnion}
            disabled={!activeGlyph || activeGlyph.contours.length < 2}
            className={`h-7 px-3 rounded-full font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
              activeGlyph && activeGlyph.contours.length >= 2
                ? 'saas-cta'
                : 'bg-white/[0.04] border border-white/[0.07] text-zinc-500'
            }`}
            title="Boolean Union / Remove Overlap: satukan semua shape yang bertabrakan menjadi 1 outline utuh"
          >
            <Layers className="w-3 h-3" />
            <span>Merge Shapes</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => activeKey && activeGlyph && onCopyGlyph(activeKey)}
            disabled={!activeGlyph}
            className="pressable h-7 px-2.5 rounded-full bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-zinc-200 disabled:opacity-35 flex items-center gap-1 cursor-pointer"
          >
            <Copy className="w-3 h-3" />
            <span>Copy</span>
          </button>
          <button
            type="button"
            onClick={() => activeKey && clipboardKey && onPasteGlyph(activeKey)}
            disabled={!activeKey || !clipboardKey}
            className="pressable h-7 px-2.5 rounded-full bg-[#a3e635]/14 hover:bg-[#a3e635]/24 border border-[#a3e635]/30 text-[#bef264] font-medium disabled:opacity-35 flex items-center gap-1 cursor-pointer"
          >
            <ClipboardPaste className="w-3 h-3" />
            <span>Paste{clipboardKey ? ` (${clipboardKey})` : ''}</span>
          </button>

          <div className="flex items-center gap-1 pl-1.5 border-l border-white/[0.08]">
            <select
              value={mergeSourceKey || filledKeys[0] || ''}
              onChange={e => setMergeSourceKey(e.target.value)}
              className="h-7 bg-[#09090b] border border-white/[0.09] rounded-full px-2 font-mono text-zinc-200 outline-none max-w-[88px]"
            >
              {filledKeys.map(k => (
                <option key={k} value={k} className="bg-[#09090b]">
                  {GLYPH_DEF_MAP[k]?.label || k}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleMergeFromGlyph}
              disabled={!activeKey || !filledKeys.length}
              className="pressable h-7 px-2.5 rounded-full bg-violet-500/16 hover:bg-violet-500/26 border border-violet-400/35 text-violet-200 disabled:opacity-35 flex items-center gap-1 cursor-pointer"
              title="Gabungkan kontur glyph terpilih ke glyph aktif"
            >
              <Merge className="w-3 h-3" />
              <span>Gabung</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => activeKey && singleSvgRef.current?.click()}
            disabled={!activeKey}
            className="pressable h-7 px-2.5 rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-zinc-200 disabled:opacity-35 flex items-center gap-1 cursor-pointer"
          >
            <Upload className="w-3 h-3" />
            <span>SVG</span>
          </button>
          <input
            ref={singleSvgRef}
            type="file"
            accept=".svg,image/svg+xml"
            className="hidden"
            onChange={e => {
              const f = e.target.files?.[0];
              if (f && activeKey) onImportSingleSvg(activeKey, f);
              e.target.value = '';
            }}
          />
        </div>
      </div>

      {/* Bounded HiDPI Editor Canvas */}
      <div
        ref={wrapRef}
        className={`relative h-[540px] lg:h-[calc(100vh-268px)] min-h-[400px] max-h-[840px] overflow-hidden transition-colors duration-150 ${
          lightCanvas ? 'bg-white' : 'bg-[#09090b]'
        }`}
      >
        <canvas ref={canvasRef} id="nodeEditorCanvas" className="absolute inset-0 w-full h-full block" />
        {activeKey && !activeGlyph && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <div className="pointer-events-auto saas-card rounded-3xl p-6 max-w-md text-center space-y-3.5">
              <div className="text-3xl font-mono font-bold text-white">
                {GLYPH_DEF_MAP[activeKey]?.label || activeKey}
              </div>
              <p className="text-xs text-zinc-400">
                Slot <strong className="font-mono text-zinc-100">&quot;{GLYPH_DEF_MAP[activeKey]?.label || activeKey}&quot;</strong> masih kosong. Mulai cepat dari opsi di bawah:
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 text-xs">
                <button
                  id="btnEditorCreateStarter"
                  type="button"
                  onClick={handleInsertStarterRect}
                  className="saas-cta h-9 px-4 rounded-full font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <SquarePlus className="w-3.5 h-3.5" />
                  <span>Buat Kotak Dasar</span>
                </button>
                {clipboardKey && (
                  <button
                    type="button"
                    onClick={() => onPasteGlyph(activeKey)}
                    className="pressable h-9 px-4 rounded-full bg-[#a3e635] hover:bg-[#bef264] text-zinc-950 font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <ClipboardPaste className="w-3.5 h-3.5" />
                    <span>Paste &quot;{clipboardKey}&quot;</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => singleSvgRef.current?.click()}
                  className="pressable h-9 px-4 rounded-full bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.1] text-zinc-200 font-medium flex items-center gap-1.5 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Impor .SVG</span>
                </button>
              </div>
            </div>
          </div>
        )}
        <div
          className={`absolute bottom-3 left-3 px-3 py-1.5 rounded-full backdrop-blur-md border text-[11px] font-mono pointer-events-none flex flex-wrap items-center gap-3 shadow-lg ${
            lightCanvas
              ? 'bg-white/92 border-zinc-300 text-zinc-600 shadow-zinc-900/10'
              : 'bg-[#121218]/92 border-white/[0.09] text-zinc-300 shadow-black/40'
          }`}
        >
          <span className={lightCanvas ? 'text-zinc-950 font-semibold' : 'text-white'}>{coordReadout}</span>
          <span className={lightCanvas ? 'text-zinc-500' : 'text-zinc-400'}>Shift+Drag = Kunci H/V</span>
          <span className={lightCanvas ? 'text-violet-700 font-medium' : 'text-violet-300'}>Handle = Bézier (Alt Asimetris)</span>
          <span className={lightCanvas ? 'text-lime-700 font-medium' : 'text-[#a3e635]'}>Dbl-Click = +Node</span>
        </div>
      </div>

      {/* Bottom Numeric Inspector */}
      <div className="bg-[#101015] border-t border-white/[0.08] px-4 py-2 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="text-[11px] font-mono text-zinc-500">Konteks</span>
          <canvas
            ref={stripRef}
            width={380}
            height={44}
            className={`h-11 rounded-xl border transition-colors duration-150 ${
              lightCanvas ? 'bg-white border-zinc-300' : 'bg-[#09090b] border-white/[0.08]'
            }`}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-xs font-mono">
          <label className="text-zinc-500 flex items-center gap-1.5">
            <span>X</span>
            <input
              type="number"
              value={firstPt ? Math.round(firstPt.x) : ''}
              disabled={!firstPt}
              onChange={e => {
                if (!activeKey || !activeGlyph || !selectedNodes.length) return;
                const val = Number(e.target.value);
                if (isNaN(val)) return;
                pushUndo();
                const nextContours = cloneContours(activeGlyph.contours);
                selectedNodes.forEach(n => { const pt = nextContours[n.c]?.[n.p]; if (pt) pt.x = Math.round(val); });
                onUpdateGlyph(activeKey, { ...activeGlyph, contours: nextContours });
              }}
              className="w-14 h-7 bg-[#09090b] border border-white/[0.09] focus:border-violet-400/60 rounded-lg px-2 text-zinc-100 outline-none disabled:opacity-40"
            />
          </label>
          <label className="text-zinc-500 flex items-center gap-1.5">
            <span>Y</span>
            <input
              type="number"
              value={firstPt ? Math.round(firstPt.y) : ''}
              disabled={!firstPt}
              onChange={e => {
                if (!activeKey || !activeGlyph || !selectedNodes.length) return;
                const val = Number(e.target.value);
                if (isNaN(val)) return;
                pushUndo();
                const nextContours = cloneContours(activeGlyph.contours);
                selectedNodes.forEach(n => { const pt = nextContours[n.c]?.[n.p]; if (pt) pt.y = Math.round(val); });
                onUpdateGlyph(activeKey, { ...activeGlyph, contours: nextContours });
              }}
              className="w-14 h-7 bg-[#09090b] border border-white/[0.09] focus:border-violet-400/60 rounded-lg px-2 text-zinc-100 outline-none disabled:opacity-40"
            />
          </label>
          <label className="text-zinc-500 flex items-center gap-1.5">
            <span>LSB</span>
            <input
              type="number"
              step={5}
              value={bounds ? Math.round(bounds.minX) : 0}
              disabled={!activeGlyph}
              onChange={e => {
                if (!activeKey || !activeGlyph || !bounds) return;
                const v = Number(e.target.value);
                if (isNaN(v)) return;
                pushUndo();
                const dx = Math.round(v - bounds.minX);
                const nextContours = cloneContours(activeGlyph.contours);
                nextContours.forEach(c => c.forEach(p => {
                  p.x += dx;
                  if (p.hIn) p.hIn.x += dx;
                  if (p.hOut) p.hOut.x += dx;
                }));
                onUpdateGlyph(activeKey, { contours: nextContours, advanceWidth: Math.max(80, activeGlyph.advanceWidth + dx) });
              }}
              className="w-14 h-7 bg-[#09090b] border border-white/[0.09] focus:border-violet-400/60 rounded-lg px-2 text-violet-300 outline-none disabled:opacity-40"
            />
          </label>
          <label className="text-zinc-500 flex items-center gap-1.5">
            <span>Adv</span>
            <input
              type="number"
              step={10}
              value={activeGlyph ? Math.round(activeGlyph.advanceWidth) : ''}
              disabled={!activeGlyph}
              onChange={e => {
                if (!activeKey || !activeGlyph) return;
                const v = Number(e.target.value);
                if (isNaN(v) || v < 40) return;
                onUpdateGlyph(activeKey, { ...activeGlyph, advanceWidth: Math.round(v) });
              }}
              className="w-16 h-7 bg-[#09090b] border border-white/[0.09] focus:border-[#a3e635]/60 rounded-lg px-2 text-[#a3e635] font-semibold outline-none disabled:opacity-40"
            />
          </label>
          <button
            type="button"
            onClick={() => {
              if (!activeKey || !activeGlyph) { onToast('Belum ada glyph aktif di editor.', 'warn'); return; }
              const { svg, filename } = buildSingleGlyphSvg(activeKey, activeGlyph, meta);
              downloadBlob(new Blob([svg], { type: 'image/svg+xml' }), filename);
            }}
            className="pressable h-7 px-3 rounded-full bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.09] text-zinc-200 flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3 h-3" />
            <span>SVG</span>
          </button>
        </div>
      </div>
    </section>
  );
};
