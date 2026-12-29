import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowRight,
  Check,
  CheckCheck,
  ChevronDown,
  Columns2,
  Crop,
  FlaskConical,
  Link2,
  Lock,
  Maximize2,
  Merge,
  Minus,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  PlusSquare,
  RefreshCw,
  RotateCcw,
  Rows2,
  ScanSearch,
  Sparkles,
  Spline,
  Square,
  Trash2,
  Unlock,
  Upload,
  X,
  Zap
} from 'lucide-react';
import type {
  BatchSheetItem,
  CropRect,
  PresetGroupId,
  QAConfigResult,
  RowRole,
  SlicerBox,
  SlicerSettings
} from '../../types/studio';
import { drawContoursOnCanvas } from '../../engine/geometry';
import {
  FULL_SHEET_GROUPS,
  GROUP_LABELS,
  QUICK_SPLIT_PRESETS
} from '../../engine/presets';
import { isLigatureLabel } from '../../engine/registry';
import { ROW_ROLE_LABELS } from '../../engine/rowRoles';
import { selectSvgContoursForBox } from '../../engine/svgSheet';
import { traceBoxRaw } from '../../engine/tracer';
import type { DemoSheetType } from '../../engine/demoSheets';
import { ToolbarTooltip, TooltipGroup } from '../ui/ToolbarTooltip';
import { BatchQueueBar } from './BatchQueueBar';
import { SlicerCanvas, type SlicerCanvasHandle } from './SlicerCanvas';

interface SlicerTabProps {
  sheets: BatchSheetItem[];
  activeSheet: BatchSheetItem | null;
  settings: SlicerSettings;
  learnedCount: number;
  qaResults: QAConfigResult[] | null;
  qaProgress: string | null;
  onUpdateSettings: (patch: Partial<SlicerSettings>, redetect?: boolean, relabelOnly?: boolean) => void;
  onUploadFiles: (files: FileList, forceLigature?: boolean) => void;
  onLoadDemo: (type: DemoSheetType) => void;
  onSelectSheet: (id: string) => void;
  onRemoveSheet: (id: string) => void;
  onClearQueue: () => void;
  onToggleGroupChip: (group: PresetGroupId) => void;
  onApplyFullSheet: () => void;
  onApplyQuickSplit: (splitId: string) => void;
  onChangeTargetSeq: (seq: string) => void;
  onRunCCA: () => void;
  onRelabel: () => void;
  onConfirmAll: () => void;
  onRunQA: () => void;
  onCloseQA: () => void;
  onResetLearned: () => void;
  onSelectBox: (id: number) => void;
  onUpdateBoxChar: (boxId: number, ch: string) => void;
  onPickCandidate: (boxId: number, ch: string) => void;
  onToggleLockBox: (boxId: number) => void;
  onSwapBoxes: (srcId: number, dstId: number) => void;
  onUpdateBoxGeom: (boxId: number, x: number, y: number, w: number, h: number, commit: boolean) => void;
  onAddManualBox: (rect: CropRect) => void;
  onUpdateCropRect: (rect: CropRect | null) => void;
  onUpdateBaseline: (rowIndex: number, baselineY: number) => void;
  onCycleRowRole: (rowIndex: number) => void;
  onSetRowRole: (rowIndex: number, role: RowRole) => void;
  onToggleRowIgnore: (rowIndex: number) => void;
  onMergeNextBox: () => void;
  onSplitBox: (dir: 'lr' | 'tb') => void;
  onDeleteBox: () => void;
  onTraceSelectedBox: () => void;
  onTraceActiveSheet: () => void;
  onTraceAllSheets: () => void;
  pendingLigatureUploadRef: React.MutableRefObject<boolean>;
  pngInputRef: React.RefObject<HTMLInputElement | null>;
}

const ALL_GROUPS: PresetGroupId[] = ['upper', 'lower', 'numbers', 'punct', 'punctPro', 'ligatures'];

export const SlicerTab: React.FC<SlicerTabProps> = ({
  sheets,
  activeSheet,
  settings,
  learnedCount,
  qaResults,
  qaProgress,
  onUpdateSettings,
  onUploadFiles,
  onLoadDemo,
  onSelectSheet,
  onRemoveSheet,
  onClearQueue,
  onToggleGroupChip,
  onApplyFullSheet,
  onApplyQuickSplit,
  onChangeTargetSeq,
  onRunCCA,
  onRelabel,
  onConfirmAll,
  onRunQA,
  onCloseQA,
  onResetLearned,
  onSelectBox,
  onUpdateBoxChar,
  onPickCandidate,
  onToggleLockBox,
  onSwapBoxes,
  onUpdateBoxGeom,
  onAddManualBox,
  onUpdateCropRect,
  onUpdateBaseline,
  onCycleRowRole,
  onSetRowRole,
  onToggleRowIgnore,
  onMergeNextBox,
  onSplitBox,
  onDeleteBox,
  onTraceSelectedBox,
  onTraceActiveSheet,
  onTraceAllSheets,
  pendingLigatureUploadRef,
  pngInputRef
}) => {
  const canvasHandleRef = useRef<SlicerCanvasHandle | null>(null);
  const cropPreviewRef = useRef<HTMLCanvasElement | null>(null);
  const tracePreviewRef = useRef<HTMLCanvasElement | null>(null);
  const demoMenuRef = useRef<HTMLDivElement | null>(null);

  const [drawBoxMode, setDrawBoxMode] = useState(false);
  const [cropMode, setCropMode] = useState(false);
  const [swapSourceId, setSwapSourceId] = useState<number | null>(null);
  const [traceStats, setTraceStats] = useState('0 kontur · 0 node');
  const [demoMenuOpen, setDemoMenuOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);

  const selectedBox: SlicerBox | null =
    activeSheet?.boxes.find(b => b.id === activeSheet.selectedBoxId) || null;
  const activeGroups = activeSheet?.targetGroups || ['numbers', 'punct'];
  const targetSeq = activeSheet?.targetSeq ?? '';

  useEffect(() => {
    if (!demoMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (demoMenuRef.current && !demoMenuRef.current.contains(e.target as Node)) {
        setDemoMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDemoMenuOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [demoMenuOpen]);

  // Render bottom live crop + vector trace preview (supports Bezier curves!)
  useEffect(() => {
    const cCrop = cropPreviewRef.current;
    const cTrace = tracePreviewRef.current;
    if (!cCrop || !cTrace) return;
    const ctxC = cCrop.getContext('2d')!;
    const ctxT = cTrace.getContext('2d')!;
    ctxC.clearRect(0, 0, cCrop.width, cCrop.height);
    ctxT.clearRect(0, 0, cTrace.width, cTrace.height);

    if (!activeSheet || !selectedBox) {
      setTraceStats('0 kontur · 0 node');
      return;
    }

    if (activeSheet.svgVectorData) {
      const bw = Math.max(1, Math.round(selectedBox.w));
      const bh = Math.max(1, Math.round(selectedBox.h));
      const sel = selectSvgContoursForBox(activeSheet.svgVectorData, selectedBox);
      if (!sel) {
        setTraceStats('0 kontur · 0 node');
        return;
      }

      const sC = Math.min((cCrop.width - 8) / bw, (cCrop.height - 8) / bh);
      const dw = bw * sC, dh = bh * sC;
      ctxC.fillStyle = '#ffffff';
      ctxC.fillRect(0, 0, cCrop.width, cCrop.height);
      ctxC.drawImage(
        activeSheet.offCanvas,
        selectedBox.x, selectedBox.y, selectedBox.w, selectedBox.h,
        (cCrop.width - dw) * 0.5, (cCrop.height - dh) * 0.5, dw, dh
      );

      ctxT.fillStyle = '#09090b';
      ctxT.fillRect(0, 0, cTrace.width, cTrace.height);
      const ox = (cTrace.width - dw) * 0.5;
      const oy = (cTrace.height - dh) * 0.5;
      ctxT.save();
      ctxT.fillStyle = '#a3e635';
      drawContoursOnCanvas(ctxT, sel.loops, (fx, fy) => ({ x: ox + fx * sC, y: oy + fy * sC }));
      ctxT.fill('evenodd');
      ctxT.fillStyle = '#c4b5fd';
      sel.loops.forEach(loop => {
        loop.forEach(p => {
          ctxT.fillRect(ox + p.x * sC - 1, oy + p.y * sC - 1, 2, 2);
        });
      });
      ctxT.restore();

      const totalNodes = sel.loops.reduce((a, l) => a + l.length, 0);
      const hasCurves = sel.loops.some(l => l.some(p => p.hIn || p.hOut));
      setTraceStats(`✦ SVG Asli · ${sel.loops.length} kontur · ${totalNodes} node${hasCurves ? ' · Bézier' : ''}`);
      return;
    }

    const traced = traceBoxRaw(activeSheet.offCanvas, selectedBox, settings);
    if (!traced) {
      setTraceStats('0 kontur · 0 node');
      return;
    }

    const sC = Math.min((cCrop.width - 8) / traced.bw, (cCrop.height - 8) / traced.bh);
    const dw = traced.bw * sC, dh = traced.bh * sC;
    ctxC.fillStyle = '#ffffff';
    ctxC.fillRect(0, 0, cCrop.width, cCrop.height);
    ctxC.drawImage(traced.cropCanvas, (cCrop.width - dw) * 0.5, (cCrop.height - dh) * 0.5, dw, dh);

    ctxT.fillStyle = '#09090b';
    ctxT.fillRect(0, 0, cTrace.width, cTrace.height);
    const ox = (cTrace.width - dw) * 0.5;
    const oy = (cTrace.height - dh) * 0.5;
    ctxT.save();
    ctxT.fillStyle = '#a78bfa';
    drawContoursOnCanvas(ctxT, traced.loops, (fx, fy) => ({ x: ox + fx * sC, y: oy + fy * sC }));
    ctxT.fill('nonzero');
    ctxT.fillStyle = '#a3e635';
    traced.loops.forEach(loop => {
      loop.forEach(p => {
        ctxT.fillRect(ox + p.x * sC - 1, oy + p.y * sC - 1, 2, 2);
      });
    });
    ctxT.restore();

    const totalNodes = traced.loops.reduce((a, l) => a + l.length, 0);
    const hasCurves = traced.loops.some(l => l.some(p => p.hIn || p.hOut));
    setTraceStats(`${traced.loops.length} kontur · ${totalNodes} node${hasCurves ? ' · Bézier' : ''}`);
  }, [activeSheet, selectedBox, settings]);

  const isFullSheetActive = FULL_SHEET_GROUPS.every(g => activeGroups.includes(g));
  const summary = activeSheet?.summary;
  const activeBoxTotal = summary?.active ?? activeSheet?.boxes.length ?? 0;

  return (
    <section className="flex-1 flex flex-col lg:flex-row min-h-0">
      {/* Left Main Area */}
      <div className="flex-1 flex flex-col p-3 sm:p-4 gap-3 min-w-0">
        {/* Top SaaS Action Toolbar */}
        <TooltipGroup>
          <div className="saas-card rounded-2xl px-3 py-2 flex flex-wrap items-center justify-between gap-2">
            {/* Left: Upload + Ligatures + Demo Dropdown */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  pendingLigatureUploadRef.current = false;
                  pngInputRef.current?.click();
                }}
                className="saas-cta h-8 px-3.5 rounded-full text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Unggah PNG / SVG</span>
              </button>

              <ToolbarTooltip label="Unggah PNG Ligatures" sublabel="Deteksi & gabung otomatis ligature">
                <button
                  type="button"
                  onClick={() => {
                    pendingLigatureUploadRef.current = true;
                    pngInputRef.current?.click();
                  }}
                  className="pressable h-8 px-3 rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.09] text-xs font-medium text-zinc-200 flex items-center gap-1.5 cursor-pointer"
                >
                  <Link2 className="w-3.5 h-3.5 text-violet-400" />
                  <span>Ligatures</span>
                </button>
              </ToolbarTooltip>

              <input
                id="pngSheetInput"
                ref={pngInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/svg+xml,.svg"
                multiple
                className="hidden"
                onChange={e => {
                  const files = e.target.files;
                  const forceLiga = pendingLigatureUploadRef.current;
                  pendingLigatureUploadRef.current = false;
                  if (files && files.length) onUploadFiles(files, forceLiga);
                  e.target.value = '';
                }}
              />

              {/* Compact Demo Picker Dropdown */}
              <div ref={demoMenuRef} className="relative">
                <button
                  type="button"
                  onClick={() => setDemoMenuOpen(v => !v)}
                  aria-expanded={demoMenuOpen}
                  className="pressable h-8 px-3 rounded-full bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-xs font-medium text-zinc-300 hover:text-white flex items-center gap-1.5 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#a3e635]" />
                  <span>Demo</span>
                  <ChevronDown
                    className={`w-3 h-3 text-zinc-400 transition-transform duration-150 ${
                      demoMenuOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {demoMenuOpen && (
                  <div className="saas-popover origin-top-left absolute left-0 mt-2 w-56 rounded-2xl bg-[#131319]/98 backdrop-blur-xl border border-white/[0.1] shadow-2xl shadow-black/80 p-1.5 z-40">
                    <div className="px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider text-zinc-500">
                      Muat Contoh Sheet
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setDemoMenuOpen(false);
                        onLoadDemo('fullSpecimen');
                      }}
                      className="pressable w-full px-2.5 py-2 rounded-xl hover:bg-white/[0.06] text-left cursor-pointer flex items-center justify-between"
                    >
                      <div>
                        <div className="text-xs font-medium text-zinc-100">Full Specimen</div>
                        <div className="text-[10px] text-zinc-400">A–Z, a–z, 0–9 &amp; simbol</div>
                      </div>
                      <span className="px-1.5 py-0.5 rounded-full bg-[#a3e635]/15 text-[#bef264] text-[10px] font-mono">
                        88
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDemoMenuOpen(false);
                        onLoadDemo('numsym');
                      }}
                      className="pressable w-full px-2.5 py-2 rounded-xl hover:bg-white/[0.06] text-left cursor-pointer"
                    >
                      <div className="text-xs font-medium text-zinc-100">0–9 + Simbol</div>
                      <div className="text-[10px] text-zinc-400">Angka &amp; tanda baca</div>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDemoMenuOpen(false);
                        onLoadDemo('ligatures');
                      }}
                      className="pressable w-full px-2.5 py-2 rounded-xl hover:bg-white/[0.06] text-left cursor-pointer"
                    >
                      <div className="text-xs font-medium text-zinc-100">Ligatures</div>
                      <div className="text-[10px] text-zinc-400">Pasangan huruf sambung</div>
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Right: Canvas Tools + Zoom + Sidebar Toggle */}
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <div className="flex items-center gap-1 bg-[#0c0c10] border border-white/[0.08] rounded-full p-0.5">
                <ToolbarTooltip label="Crop Area" sublabel="Buang judul atau pinggiran gambar">
                  <button
                    type="button"
                    onClick={() => {
                      setCropMode(m => !m);
                      setDrawBoxMode(false);
                    }}
                    className={`pressable h-7 px-2.5 rounded-full text-xs font-medium flex items-center gap-1.5 cursor-pointer ${
                      cropMode
                        ? 'bg-white text-zinc-950 font-semibold'
                        : 'text-zinc-300 hover:text-white hover:bg-white/[0.06]'
                    }`}
                  >
                    <Crop className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Crop</span>
                  </button>
                </ToolbarTooltip>

                {activeSheet?.cropRect && (
                  <button
                    type="button"
                    onClick={() => onUpdateCropRect(null)}
                    className="pressable h-7 px-2 rounded-full bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 text-[11px] font-medium cursor-pointer"
                  >
                    Reset
                  </button>
                )}

                <ToolbarTooltip label="Tambah Kotak" sublabel="Gambar kotak glyph secara manual">
                  <button
                    type="button"
                    onClick={() => {
                      setDrawBoxMode(m => !m);
                      setCropMode(false);
                    }}
                    className={`pressable h-7 px-2.5 rounded-full text-xs font-medium flex items-center gap-1.5 cursor-pointer ${
                      drawBoxMode
                        ? 'bg-white text-zinc-950 font-semibold'
                        : 'text-zinc-300 hover:text-white hover:bg-white/[0.06]'
                    }`}
                  >
                    <PlusSquare className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Kotak</span>
                  </button>
                </ToolbarTooltip>

                <ToolbarTooltip label="Auto-Detect CCA" sublabel="Deteksi ulang semua kotak glyph">
                  <button
                    type="button"
                    onClick={onRunCCA}
                    className="pressable h-7 px-2.5 rounded-full text-xs font-medium text-violet-300 hover:text-white hover:bg-violet-500/20 flex items-center gap-1.5 cursor-pointer"
                  >
                    <ScanSearch className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Detect</span>
                  </button>
                </ToolbarTooltip>
              </div>

              <div className="flex items-center bg-[#0c0c10] border border-white/[0.08] rounded-full p-0.5 font-mono">
                <ToolbarTooltip label="Zoom Out">
                  <button
                    type="button"
                    onClick={() => canvasHandleRef.current?.zoomBy(0.83)}
                    aria-label="Zoom out"
                    className="pressable w-7 h-7 rounded-full hover:bg-white/[0.08] text-zinc-300 flex items-center justify-center cursor-pointer"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                </ToolbarTooltip>
                <ToolbarTooltip label="Fit ke Layar">
                  <button
                    type="button"
                    onClick={() => canvasHandleRef.current?.fitView()}
                    className="pressable h-7 px-2 rounded-full hover:bg-white/[0.08] text-[11px] text-zinc-300 flex items-center gap-1 cursor-pointer"
                  >
                    <Maximize2 className="w-3 h-3" />
                    <span>Fit</span>
                  </button>
                </ToolbarTooltip>
                <ToolbarTooltip label="Zoom In">
                  <button
                    type="button"
                    onClick={() => canvasHandleRef.current?.zoomBy(1.2)}
                    aria-label="Zoom in"
                    className="pressable w-7 h-7 rounded-full hover:bg-white/[0.08] text-zinc-300 flex items-center justify-center cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </ToolbarTooltip>
              </div>

              <ToolbarTooltip label={sidebarOpen ? 'Sembunyikan Panel' : 'Buka Panel Inspektor'} align="right">
                <button
                  type="button"
                  onClick={() => setSidebarOpen(v => !v)}
                  aria-label="Toggle panel inspektor"
                  className="hidden lg:flex pressable w-8 h-8 rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-zinc-300 hover:text-white items-center justify-center cursor-pointer"
                >
                  {sidebarOpen ? (
                    <PanelRightClose className="w-4 h-4" />
                  ) : (
                    <PanelRightOpen className="w-4 h-4" />
                  )}
                </button>
              </ToolbarTooltip>
            </div>
          </div>
        </TooltipGroup>

        {/* Batch Multi-Upload Queue Bar */}
        <BatchQueueBar
          sheets={sheets}
          activeSheetId={activeSheet?.id || null}
          onSelectSheet={id => { setSwapSourceId(null); onSelectSheet(id); }}
          onRemoveSheet={onRemoveSheet}
          onAddMoreFiles={() => {
            pendingLigatureUploadRef.current = false;
            pngInputRef.current?.click();
          }}
          onTraceAllSheets={onTraceAllSheets}
          onClearQueue={onClearQueue}
        />

        {/* Interactive Slicer Canvas */}
        <SlicerCanvas
          ref={canvasHandleRef}
          sheet={activeSheet}
          drawBoxMode={drawBoxMode}
          cropMode={cropMode}
          swapSourceId={swapSourceId}
          onSelectBox={onSelectBox}
          onSwapBoxes={(src, dst) => {
            setSwapSourceId(null);
            onSwapBoxes(src, dst);
          }}
          onCancelSwap={() => setSwapSourceId(null)}
          onUpdateBoxGeom={onUpdateBoxGeom}
          onAddManualBox={rect => {
            setDrawBoxMode(false);
            onAddManualBox(rect);
          }}
          onUpdateCropRect={rect => {
            setCropMode(false);
            onUpdateCropRect(rect);
          }}
          onUpdateBaseline={onUpdateBaseline}
          onCycleRowRole={onCycleRowRole}
          onToggleRowIgnore={onToggleRowIgnore}
          onDropFiles={files => onUploadFiles(files, false)}
        />

        {/* Bottom Live Trace Preview & Primary CTA */}
        <div className="saas-card rounded-2xl p-3 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="text-center">
              <span className="text-[10px] font-mono text-zinc-500 block mb-1">Crop</span>
              <canvas
                ref={cropPreviewRef}
                width={68}
                height={68}
                className="rounded-xl border border-white/[0.1] bg-white"
              />
            </div>
            <ArrowRight className="w-4 h-4 text-zinc-600 shrink-0" />
            <div className="text-center">
              <span className="text-[10px] font-mono text-violet-300 block mb-1">Vector</span>
              <canvas
                ref={tracePreviewRef}
                width={68}
                height={68}
                className="rounded-xl border border-violet-400/30 bg-[#09090b]"
              />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-medium text-zinc-300">Kotak Terpilih</span>
                <span className="font-mono text-xs font-bold text-white px-2 py-0.5 rounded-full bg-white/[0.07] border border-white/[0.1] inline-flex items-center gap-1">
                  {selectedBox?.locked && <Lock className="w-2.5 h-2.5 text-[#a3e635]" />}
                  <span>{selectedBox ? selectedBox.char || '?' : '-'}</span>
                </span>
                {activeSheet?.svgVectorData && (
                  <span
                    id="losslessSvgBadge"
                    className="px-2 py-0.5 rounded-full bg-[#a3e635]/15 border border-[#a3e635]/40 text-[#bef264] text-[10px] font-semibold font-mono"
                  >
                    ✦ SVG Vektor Asli (Lossless)
                  </span>
                )}
              </div>
              <p className="text-[11px] font-mono text-zinc-400 mt-1">{traceStats}</p>
              <p className="text-[10px] text-zinc-500 mt-0.5">
                Klik tag kiri <code className="text-zinc-300">R1:A-Z</code> ubah baris · <code className="text-rose-300">×</code> abaikan judul.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onTraceSelectedBox}
              className="pressable h-9 px-3.5 rounded-full bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.09] text-xs font-medium text-zinc-200 flex items-center gap-1.5 cursor-pointer"
            >
              <Zap className="w-3.5 h-3.5 text-violet-400" />
              <span>Trace Kotak</span>
            </button>
            <button
              type="button"
              onClick={onTraceActiveSheet}
              className="saas-cta h-9 px-4 rounded-full text-xs font-semibold flex items-center gap-2 cursor-pointer"
            >
              <Zap className="w-3.5 h-3.5" />
              <span>Trace &amp; Impor Sheet</span>
              <span className="px-1.5 py-0.2 rounded-full bg-[#a3e635] text-zinc-950 font-mono text-[10px] font-bold tabular-nums">
                {activeBoxTotal}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Right Inspector Sidebar (Collapsible on Desktop/Laptop) */}
      {sidebarOpen && (
        <aside className="w-full lg:w-[355px] xl:w-[380px] shrink-0 bg-[#0d0d11] border-t lg:border-t-0 lg:border-l border-white/[0.08] p-3.5 space-y-3 overflow-y-auto">
          {/* 1. Target Preset Spotlight Card (Violet Gradient + Lime Active Chips) */}
          <div className="saas-spotlight-card relative overflow-hidden rounded-2xl p-4 space-y-3">
            {/* Subtle decorative glow dots */}
            <span className="pointer-events-none absolute top-3.5 right-6 w-1.5 h-1.5 rounded-full bg-white/80 blur-[0.5px]" />
            <span className="pointer-events-none absolute top-11 right-12 w-1 h-1 rounded-full bg-white/45" />

            <div className="relative z-10 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/16 border border-white/25 backdrop-blur-sm text-[11px] font-medium text-white">
                <Sparkles className="w-3 h-3" />
                <span>Preset Modular</span>
              </span>
              <button
                type="button"
                onClick={onApplyFullSheet}
                className={`pressable h-7 px-3 rounded-full text-[11px] font-bold flex items-center gap-1 cursor-pointer shadow-md shadow-black/20 ${
                  isFullSheetActive
                    ? 'bg-[#a3e635] text-zinc-950 ring-2 ring-white/85'
                    : 'bg-[#a3e635] hover:bg-[#bef264] text-zinc-950'
                }`}
              >
                {isFullSheetActive ? (
                  <Check className="w-3 h-3 stroke-[3]" />
                ) : (
                  <Plus className="w-3 h-3 stroke-[2.75]" />
                )}
                <span>Full Sheet (94)</span>
              </button>
            </div>

            <div className="relative z-10 text-[13px] font-bold tracking-wide text-white uppercase">
              Karakter Target
            </div>

            <div className="relative z-10 flex flex-wrap gap-1.5">
              {ALL_GROUPS.map(g => {
                const on = activeGroups.includes(g);
                return (
                  <button
                    key={g}
                    type="button"
                    onClick={() => onToggleGroupChip(g)}
                    className={`pressable h-8 px-3 rounded-full text-xs border flex items-center gap-1 cursor-pointer ${
                      on
                        ? 'bg-[#a3e635] hover:bg-[#bef264] text-zinc-950 border-[#bef264] font-bold shadow-sm shadow-black/20'
                        : 'bg-white/14 hover:bg-white/24 border-white/30 text-white font-medium'
                    }`}
                  >
                    {on ? (
                      <Check className="w-3.5 h-3.5 stroke-[3]" />
                    ) : (
                      <Plus className="w-3.5 h-3.5 stroke-[2.25]" />
                    )}
                    <span>{GROUP_LABELS[g]}</span>
                  </button>
                );
              })}
            </div>

            <div className="relative z-10 flex flex-wrap items-center gap-x-2 gap-y-1 pt-0.5 text-[11px]">
              <span className="text-white/75">Cepat:</span>
              {(['numsym', 'AM', 'NZ', 'am', 'nz', 'ligatures'] as const).map(id => (
                <button
                  key={id}
                  type="button"
                  onClick={() => onApplyQuickSplit(id)}
                  className="text-white/90 hover:text-[#bef264] underline underline-offset-2 decoration-white/55 hover:decoration-[#bef264] font-medium cursor-pointer transition-colors"
                >
                  {QUICK_SPLIT_PRESETS[id].label}
                </button>
              ))}
            </div>

            <input
              id="targetCharSeq"
              type="text"
              value={targetSeq}
              onChange={e => onChangeTargetSeq(e.target.value)}
              placeholder="Karakter target (pisah spasi untuk ligatures)"
              className="relative z-10 w-full bg-[#24135c]/55 focus:bg-[#1e104d]/80 border border-white/20 focus:border-[#a3e635]/80 rounded-xl px-3 py-2 text-xs font-mono text-white placeholder:text-white/60 outline-none transition-[background-color,border-color] duration-150"
            />
          </div>

          {/* 2. Recognition & Row Roles Card */}
          <div className="saas-card rounded-2xl p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Pengenalan Label &amp; Baris
              </span>
              <span
                id="recTemplateInfo"
                className="px-2 py-0.5 rounded-full bg-white/[0.05] text-[10px] font-mono text-zinc-400"
              >
                Learned: {learnedCount}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <label className="text-zinc-400">
                Mode
                <select
                  id="selLabelMode"
                  value={settings.labelMode}
                  onChange={e => onUpdateSettings({ labelMode: e.target.value as SlicerSettings['labelMode'] }, false, true)}
                  className="mt-1 w-full bg-[#09090b] border border-white/[0.09] focus:border-violet-400/60 rounded-lg px-2 py-1.5 text-xs text-zinc-100 outline-none"
                >
                  <option value="shape">Kenali Bentuk</option>
                  <option value="hybrid">Hybrid</option>
                  <option value="position">Urutan Posisi</option>
                </select>
              </label>
              <label className="text-zinc-400">
                Kandidat
                <select
                  id="selCandidateScope"
                  value={settings.candidateScope}
                  onChange={e => onUpdateSettings({ candidateScope: e.target.value as SlicerSettings['candidateScope'] }, false, true)}
                  className="mt-1 w-full bg-[#09090b] border border-white/[0.09] focus:border-violet-400/60 rounded-lg px-2 py-1.5 text-xs text-zinc-100 outline-none"
                >
                  <option value="target">Karakter Target</option>
                  <option value="all">Semua Karakter</option>
                </select>
              </label>
            </div>

            <div className="space-y-1.5 pt-0.5">
              <label className="flex items-center gap-2 text-[11px] text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.autoRowRoles}
                  onChange={e => onUpdateSettings({ autoRowRoles: e.target.checked }, true)}
                  className="accent-[#a3e635]"
                />
                <span>Auto-Role Baris &amp; Abaikan Judul</span>
              </label>
              <label className="flex items-center gap-2 text-[11px] text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.useProjectTemplates}
                  onChange={e => onUpdateSettings({ useProjectTemplates: e.target.checked }, false, true)}
                  className="accent-[#a3e635]"
                />
                <span>Pakai glyph proyek sebagai referensi</span>
              </label>
            </div>

            {/* Per-Row Role Control */}
            {activeSheet && activeSheet.rowMeta.length > 0 && (
              <div className="space-y-1.5 pt-2 border-t border-white/[0.07]">
                <span className="text-[10px] text-zinc-500 block">Peran Baris:</span>
                <div className="flex flex-wrap gap-1">
                  {activeSheet.rowMeta.map(rm => {
                    const info = ROW_ROLE_LABELS[rm.role];
                    const count = activeSheet.boxes.filter(b => b.rowIndex === rm.rowIndex).length;
                    return (
                      <div
                        key={rm.rowIndex}
                        className="flex items-center rounded-lg border overflow-hidden text-[10px] font-mono"
                        style={{ borderColor: info.color, backgroundColor: info.bg }}
                        title={rm.autoReason || info.label}
                      >
                        <select
                          value={rm.role}
                          onChange={e => onSetRowRole(rm.rowIndex, e.target.value as RowRole)}
                          className="bg-transparent px-1.5 py-0.5 outline-none cursor-pointer font-bold"
                          style={{ color: info.color }}
                        >
                          <option value="upper" className="bg-[#09090b] text-sky-300">R{rm.rowIndex + 1}: A-Z ({count})</option>
                          <option value="lower" className="bg-[#09090b] text-[#a3e635]">R{rm.rowIndex + 1}: a-z ({count})</option>
                          <option value="numbers" className="bg-[#09090b] text-amber-300">R{rm.rowIndex + 1}: 0-9 ({count})</option>
                          <option value="punct" className="bg-[#09090b] text-violet-300">R{rm.rowIndex + 1}: Simbol ({count})</option>
                          <option value="punctPro" className="bg-[#09090b] text-pink-300">R{rm.rowIndex + 1}: Simbol Pro ({count})</option>
                          <option value="ligatures" className="bg-[#09090b] text-indigo-300">R{rm.rowIndex + 1}: Liga ({count})</option>
                          <option value="mixed" className="bg-[#09090b] text-zinc-200">R{rm.rowIndex + 1}: Bebas ({count})</option>
                          <option value="ignore" className="bg-[#09090b] text-rose-300">R{rm.rowIndex + 1}: Skip ({count})</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => onToggleRowIgnore(rm.rowIndex)}
                          className="px-1.5 py-0.5 hover:bg-black/25 font-bold cursor-pointer"
                          style={{ color: info.color }}
                          title={rm.role === 'ignore' ? 'Aktifkan baris kembali' : 'Abaikan baris ini'}
                        >
                          {rm.role === 'ignore' ? '+' : '×'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Recognition Summary (Insighta-style #A3E635 lime pill for confirmed boxes) */}
            <div
              id="recSummary"
              className="text-[11px] font-mono bg-[#09090b] border border-white/[0.08] rounded-xl px-2.5 py-2 flex flex-wrap items-center gap-1.5"
            >
              {!activeSheet || !activeSheet.boxes.length ? (
                <span className="text-zinc-500">Belum ada kotak terdeteksi.</span>
              ) : settings.labelMode === 'position' || !summary ? (
                <span className="text-zinc-400">Mode Urutan Posisi aktif.</span>
              ) : (
                <>
                  <span className="px-2 py-0.5 rounded-full bg-[#a3e635] text-zinc-950 font-bold text-[10px] tabular-nums">
                    {summary.green} yakin
                  </span>
                  {summary.amber > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-amber-400/18 text-amber-300 text-[10px] tabular-nums">
                      {summary.amber} ragu
                    </span>
                  )}
                  {summary.red + summary.unknown > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 text-[10px] tabular-nums">
                      {summary.red + summary.unknown} cek
                    </span>
                  )}
                  {summary.locked > 0 && (
                    <span className="inline-flex items-center gap-0.5 text-zinc-300 text-[10px]">
                      <Lock className="w-2.5 h-2.5 text-[#a3e635]" />
                      {summary.locked}
                    </span>
                  )}
                  <span className="text-zinc-500 text-[10px] ml-auto tabular-nums">
                    {summary.active} · {summary.elapsedMs}ms
                  </span>
                </>
              )}
            </div>

            {summary && settings.labelMode !== 'position' && (summary.missing.length > 0 || summary.extraDetected.length > 0) && (
              <div id="recMissing" className="text-[10px] font-mono bg-rose-500/[0.08] border border-rose-500/25 rounded-xl px-2.5 py-1.5 space-y-0.5 text-rose-300">
                {summary.missing.length > 0 && (
                  <div>Belum ada: {summary.missing.join(' ')}</div>
                )}
                {summary.extraDetected.length > 0 && (
                  <div className="text-[#bef264]">Ekstra terbaca: {summary.extraDetected.join(' ')}</div>
                )}
              </div>
            )}

            <div className="grid grid-cols-2 gap-1.5 text-[11px]">
              <button
                type="button"
                onClick={onRelabel}
                className="pressable h-8 px-2.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.09] text-zinc-200 font-medium flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-3 h-3 text-violet-400" />
                <span>Kenali Ulang</span>
              </button>
              <button
                type="button"
                onClick={onConfirmAll}
                className="pressable h-8 px-2.5 rounded-xl bg-[#a3e635]/14 hover:bg-[#a3e635]/24 border border-[#a3e635]/35 text-[#bef264] font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>Konfirmasi</span>
              </button>
              <button
                type="button"
                onClick={onRunQA}
                className="pressable h-8 px-2.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.07] text-zinc-300 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <FlaskConical className="w-3 h-3 text-zinc-400" />
                <span>QA Acak</span>
              </button>
              <button
                type="button"
                onClick={onResetLearned}
                className="pressable h-8 px-2.5 rounded-xl bg-rose-500/[0.08] hover:bg-rose-500/18 border border-rose-500/25 text-rose-300 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset</span>
              </button>
            </div>

            {(qaProgress || qaResults) && (
              <div id="qaResultPanel" className="text-[11px] bg-[#09090b] border border-white/[0.09] rounded-xl p-2.5 space-y-2">
                {qaProgress ? (
                  <div className="text-violet-300 font-mono">{qaProgress}</div>
                ) : (
                  <>
                    <div className="flex items-center justify-between">
                      <strong className="text-zinc-200 font-semibold">Hasil QA (5× acak)</strong>
                      <button
                        type="button"
                        onClick={onCloseQA}
                        className="pressable w-5 h-5 rounded-full hover:bg-white/[0.08] text-zinc-500 hover:text-zinc-200 flex items-center justify-center cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                    {qaResults?.map(r => {
                      const pct = Math.round(r.accuracy * 100);
                      const filledSegs = Math.round(r.accuracy * 10);
                      const segColor =
                        r.accuracy >= 0.95
                          ? 'bg-[#a3e635]'
                          : r.accuracy >= 0.8
                            ? 'bg-amber-400'
                            : 'bg-rose-500';
                      const textCls =
                        r.accuracy >= 0.95
                          ? 'text-[#a3e635]'
                          : r.accuracy >= 0.8
                            ? 'text-amber-300'
                            : 'text-rose-400';
                      return (
                        <div key={r.name} className="border-t border-white/[0.07] pt-2 space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="text-zinc-400 truncate">{r.name}</span>
                            <span className={`font-mono font-bold tabular-nums ${textCls}`}>
                              {(r.accuracy * 100).toFixed(1)}%{' '}
                              <span className="text-zinc-500 font-normal">({r.correct}/{r.total})</span>
                            </span>
                          </div>
                          {/* Insighta-style segmented score bar */}
                          <div className="grid grid-cols-10 gap-1" title={`${pct}%`}>
                            {Array.from({ length: 10 }).map((_, idx) => (
                              <span
                                key={idx}
                                className={`h-1.5 rounded-sm ${idx < filledSegs ? segColor : 'bg-white/[0.07]'}`}
                              />
                            ))}
                          </div>
                          <div className="flex flex-wrap gap-1 pt-0.5 font-mono text-[10px]">
                            {r.misreads.length ? (
                              r.misreads.map(([k, c]) => (
                                <span key={k} className="px-1.5 py-0.2 rounded bg-rose-500/12 border border-rose-500/25 text-rose-300">
                                  {k} ×{c}
                                </span>
                              ))
                            ) : (
                              <span className="text-[#a3e635]">Akurat 100%</span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </>
                )}
              </div>
            )}
          </div>

          {/* 3. Selected Box Inspector Card */}
          <div className="saas-card rounded-2xl p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Inspektor Kotak
              </span>
              <span id="inspBoxId" className="text-[10px] font-mono text-zinc-400">
                {selectedBox
                  ? `#${selectedBox.id} · R${selectedBox.rowIndex + 1}${isLigatureLabel(selectedBox.char) ? ' · Liga' : ''}`
                  : '#-'}
              </span>
            </div>

            <div className="grid grid-cols-5 gap-1.5 text-xs">
              <div>
                <label className="text-[10px] text-zinc-500 block mb-0.5">Target</label>
                <input
                  id="inspChar"
                  type="text"
                  maxLength={8}
                  value={selectedBox?.char ?? ''}
                  disabled={!selectedBox}
                  onChange={e => selectedBox && onUpdateBoxChar(selectedBox.id, e.target.value)}
                  className="w-full bg-[#09090b] border border-violet-400/35 focus:border-violet-400 rounded-lg px-1.5 py-1 font-mono text-white font-bold text-center outline-none disabled:opacity-40"
                />
              </div>
              {(['x', 'y', 'w', 'h'] as const).map(axis => (
                <div key={axis}>
                  <label className="text-[10px] text-zinc-500 block uppercase mb-0.5">{axis}</label>
                  <input
                    type="number"
                    value={selectedBox ? Math.round(selectedBox[axis]) : ''}
                    disabled={!selectedBox}
                    onChange={e => {
                      if (!selectedBox) return;
                      const v = Number(e.target.value);
                      if (isNaN(v)) return;
                      const next = { x: selectedBox.x, y: selectedBox.y, w: selectedBox.w, h: selectedBox.h, [axis]: v };
                      if (next.w >= 6 && next.h >= 6) onUpdateBoxGeom(selectedBox.id, next.x, next.y, next.w, next.h, true);
                    }}
                    className="w-full bg-[#09090b] border border-white/[0.08] focus:border-violet-400/60 rounded-lg px-1 py-1 font-mono text-zinc-200 outline-none disabled:opacity-40"
                  />
                </div>
              ))}
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[10px]">
                <span className="text-zinc-500">Kandidat bentuk:</span>
                <span className="font-mono text-zinc-300">
                  {selectedBox
                    ? selectedBox.locked
                      ? 'Dikunci'
                      : selectedBox.charSource === 'shape'
                        ? `${Math.round((selectedBox.confidence ?? 0) * 100)}%`
                        : 'Posisi'
                    : '-'}
                </span>
              </div>
              <div className="flex flex-wrap gap-1 min-h-[24px]">
                {selectedBox && selectedBox.candidates.length > 0 ? (
                  selectedBox.candidates.map(c => (
                    <button
                      key={c.char}
                      type="button"
                      onClick={() => onPickCandidate(selectedBox.id, c.char)}
                      className={`pressable px-2 py-0.5 rounded-full font-mono text-[11px] border cursor-pointer ${
                        selectedBox.char === c.char
                          ? 'bg-white text-zinc-950 border-white font-bold'
                          : 'bg-[#09090b] hover:bg-white/[0.08] border-white/[0.09] text-zinc-200'
                      }`}
                    >
                      {c.char} <span className="text-[9px] opacity-60">{c.cost.toFixed(2)}</span>
                    </button>
                  ))
                ) : (
                  <span className="text-[10px] text-zinc-600 font-mono">Belum ada kandidat.</span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-1.5 text-[11px]">
              <button
                type="button"
                onClick={() => selectedBox && onToggleLockBox(selectedBox.id)}
                className={`pressable h-8 px-2 rounded-xl border flex items-center justify-center gap-1.5 cursor-pointer ${
                  selectedBox?.locked
                    ? 'bg-[#a3e635]/18 border-[#a3e635]/45 text-[#bef264] font-semibold'
                    : 'bg-white/[0.04] hover:bg-white/[0.08] border-white/[0.08] text-zinc-300'
                }`}
              >
                {selectedBox?.locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                <span>{selectedBox?.locked ? 'Buka Kunci' : 'Kunci Label'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!selectedBox) return;
                  setSwapSourceId(prev => (prev === selectedBox.id ? null : selectedBox.id));
                }}
                className={`pressable h-8 px-2 rounded-xl border flex items-center justify-center gap-1.5 cursor-pointer ${
                  selectedBox && swapSourceId === selectedBox.id
                    ? 'bg-violet-500/25 border-violet-400 text-violet-100 font-semibold'
                    : 'bg-white/[0.04] hover:bg-white/[0.08] border-white/[0.08] text-zinc-300'
                }`}
              >
                <ArrowLeftRight className="w-3 h-3" />
                <span>{selectedBox && swapSourceId === selectedBox.id ? 'Batal Tukar' : 'Tukar Kotak'}</span>
              </button>
              <button
                type="button"
                onClick={onMergeNextBox}
                className="pressable h-8 px-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.07] text-zinc-300 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Merge className="w-3 h-3" />
                <span>Gabung</span>
              </button>
              <button
                type="button"
                onClick={() => onSplitBox('lr')}
                className="pressable h-8 px-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.07] text-zinc-300 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Columns2 className="w-3 h-3" />
                <span>Pisah Kiri|Kanan</span>
              </button>
              <button
                type="button"
                onClick={() => onSplitBox('tb')}
                className="pressable h-8 px-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.07] text-zinc-300 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Rows2 className="w-3 h-3" />
                <span>Pisah Atas|Bawah</span>
              </button>
              <button
                type="button"
                onClick={onDeleteBox}
                className="pressable h-8 px-2 rounded-xl bg-rose-500/[0.09] hover:bg-rose-500/20 border border-rose-500/25 text-rose-300 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
                <span>Hapus</span>
              </button>
            </div>
          </div>

          {/* 4. CCA Auto-Detect Card */}
          <div className="saas-card rounded-2xl p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                CCA Auto-Detect
              </span>
              <div className="flex items-center gap-1.5 text-[11px]">
                <span className="text-zinc-500">Baris:</span>
                <select
                  value={String(settings.forcedRows)}
                  onChange={e => onUpdateSettings({ forcedRows: e.target.value === 'auto' ? 'auto' : Number(e.target.value) }, true)}
                  className="bg-[#09090b] border border-white/[0.09] rounded-lg px-2 py-0.5 font-mono text-zinc-200 outline-none"
                >
                  <option value="auto">Auto</option>
                  {[1, 2, 3, 4, 5, 6, 7, 8].map(n => <option key={n} value={n}>{n}</option>)}
                </select>
              </div>
            </div>

            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-zinc-300">Binary Threshold</span>
                <span className="font-mono text-violet-300 tabular-nums">{settings.thresh}</span>
              </div>
              <input
                type="range" min={30} max={240} value={settings.thresh}
                onChange={e => onUpdateSettings({ thresh: Number(e.target.value) })}
                className="w-full"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <div className="flex justify-between text-[10px] mb-1">
                  <span className="text-zinc-400">Min Area</span>
                  <span className="font-mono text-violet-300 tabular-nums">{settings.minArea} px</span>
                </div>
                <input
                  type="range" min={5} max={150} value={settings.minArea}
                  onChange={e => onUpdateSettings({ minArea: Number(e.target.value) })}
                  className="w-full"
                />
              </div>
              <div>
                <div className="flex justify-between text-[10px] mb-1">
                  <span className="text-zinc-400">Padding</span>
                  <span className="font-mono text-violet-300 tabular-nums">{settings.padBox} px</span>
                </div>
                <input
                  type="range" min={0} max={24} value={settings.padBox}
                  onChange={e => onUpdateSettings({ padBox: Number(e.target.value) })}
                  className="w-full"
                />
              </div>
            </div>

            <div className="space-y-1.5 pt-2 border-t border-white/[0.07] text-[11px]">
              <label className="flex items-center gap-2 text-zinc-300 cursor-pointer">
                <input type="checkbox" checked={settings.autoPreset} onChange={e => onUpdateSettings({ autoPreset: e.target.checked })} className="accent-[#a3e635]" />
                <span>Auto-deteksi Preset saat Unggah</span>
              </label>
              <label className="flex items-center gap-2 text-zinc-300 cursor-pointer">
                <input type="checkbox" checked={settings.autoImportLigatures} onChange={e => onUpdateSettings({ autoImportLigatures: e.target.checked })} className="accent-[#a3e635]" />
                <span>Otomatis Trace &amp; Impor Ligatures</span>
              </label>
              <label className="flex items-center gap-2 text-zinc-300 cursor-pointer">
                <input type="checkbox" checked={settings.ligatureMerge} onChange={e => onUpdateSettings({ ligatureMerge: e.target.checked }, true)} className="accent-[#a3e635]" />
                <span>Gabung Huruf Dekat (Mode Ligatures)</span>
              </label>
              <label className="flex items-center gap-2 text-zinc-300 cursor-pointer">
                <input type="checkbox" checked={settings.invert} onChange={e => onUpdateSettings({ invert: e.target.checked }, true)} className="accent-[#a3e635]" />
                <span>Invert Warna (Teks Putih di Latar Gelap)</span>
              </label>
            </div>

            <button
              type="button"
              onClick={onRunCCA}
              className="pressable w-full h-8 rounded-full bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.1] text-xs font-medium text-zinc-100 flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <ScanSearch className="w-3.5 h-3.5 text-violet-400" />
              <span>Terapkan Deteksi CCA</span>
            </button>
          </div>

          {/* 5. Auto-Trace & Scaling Card */}
          <div className="saas-card rounded-2xl p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Auto-Trace &amp; Skala
              </span>
              <span className="font-mono text-[10px] px-2 py-0.5 rounded-full bg-white/[0.05] text-zinc-300 tabular-nums">
                {activeSheet?.unifiedScale ? `${activeSheet.unifiedScale.toFixed(2)} u/px` : '- u/px'}
              </span>
            </div>

            {activeSheet?.svgVectorData && (
              <div className="rounded-xl bg-[#a3e635]/10 border border-[#a3e635]/30 px-2.5 py-2 text-[11px] text-[#d9f99d] leading-snug">
                <strong className="text-[#bef264]">✦ Mode SVG Lossless aktif:</strong> kurva Bézier asli dari Illustrator diekspor langsung ke glyph tanpa re-trace piksel.
              </div>
            )}

            <div className="space-y-1.5 text-[11px] pt-0.5">
              <label className="flex items-center gap-2 text-zinc-300 cursor-pointer" title="Marching Squares grayscale sub-piksel + Philip Schneider Cubic Bézier fitter untuk hasil PNG jauh lebih halus">
                <input
                  id="chkSubpixelTrace"
                  type="checkbox"
                  checked={settings.subpixelTrace}
                  onChange={e => onUpdateSettings({ subpixelTrace: e.target.checked })}
                  className="accent-[#a3e635]"
                />
                <span>Sub-Pixel PNG Tracer (Marching Squares)</span>
              </label>
              <label className="flex items-center gap-2 text-zinc-300 cursor-pointer" title="Deteksi & luruskan sudut kemiringan seragam pada font Italic / Racing / Sport">
                <input
                  id="chkItalicSnap"
                  type="checkbox"
                  checked={settings.italicSnap}
                  onChange={e => onUpdateSettings({ italicSnap: e.target.checked })}
                  className="accent-[#a3e635]"
                />
                <span>Auto-Snap Sudut Italic (Font Miring)</span>
              </label>
            </div>

            <div className="grid grid-cols-2 gap-1 bg-[#09090b] border border-white/[0.08] rounded-full p-1 text-[11px]">
              <button
                type="button"
                onClick={() => onUpdateSettings({ traceStyle: 'geometric' })}
                className={`pressable h-7 px-2 rounded-full font-medium flex items-center justify-center gap-1.5 cursor-pointer ${
                  settings.traceStyle === 'geometric'
                    ? 'bg-white text-zinc-950 font-semibold'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Square className="w-3 h-3" />
                <span>Tajam</span>
              </button>
              <button
                type="button"
                onClick={() => onUpdateSettings({ traceStyle: 'smooth' })}
                className={`pressable h-7 px-2 rounded-full font-medium flex items-center justify-center gap-1.5 cursor-pointer ${
                  settings.traceStyle === 'smooth'
                    ? 'bg-white text-zinc-950 font-semibold'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Spline className="w-3 h-3" />
                <span>Bézier</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <div className="flex justify-between text-[10px] mb-1">
                  <span className="text-zinc-400">Simplify</span>
                  <span className="font-mono text-violet-300 tabular-nums">{settings.rdpEps}</span>
                </div>
                <input
                  type="range" min={0.4} max={5.0} step={0.2} value={settings.rdpEps}
                  onChange={e => onUpdateSettings({ rdpEps: Number(e.target.value) })}
                  className="w-full"
                />
              </div>
              {settings.traceStyle === 'geometric' ? (
                <div>
                  <div className="flex justify-between text-[10px] mb-1">
                    <span className="text-zinc-400">Snap H/V</span>
                    <span className="font-mono text-violet-300 tabular-nums">{settings.snapHV}°</span>
                  </div>
                  <input
                    type="range" min={0} max={12} step={1} value={settings.snapHV}
                    onChange={e => onUpdateSettings({ snapHV: Number(e.target.value) })}
                    className="w-full"
                  />
                </div>
              ) : (
                <div>
                  <div className="flex justify-between text-[10px] mb-1">
                    <span className="text-zinc-400">Kurva</span>
                    <span className="font-mono text-violet-300 tabular-nums">{Math.round(settings.curveSmoothness * 100)}%</span>
                  </div>
                  <input
                    type="range" min={0.12} max={0.42} step={0.02} value={settings.curveSmoothness}
                    onChange={e => onUpdateSettings({ curveSmoothness: Number(e.target.value) })}
                    className="w-full"
                  />
                </div>
              )}
            </div>

            <label className="text-[11px] text-zinc-400 block">
              Mode Skala
              <select
                value={settings.scaleMode}
                onChange={e => onUpdateSettings({ scaleMode: e.target.value as SlicerSettings['scaleMode'] })}
                className="mt-1 w-full bg-[#09090b] border border-white/[0.09] focus:border-violet-400/60 rounded-lg px-2 py-1.5 text-xs text-zinc-100 outline-none"
              >
                <option value="perGroup">Per Grup Baris (Terbaik utk Full Specimen)</option>
                <option value="unified">Seragam 1 Sheet Penuh</option>
                <option value="perBox">Per Kotak Independen</option>
              </select>
            </label>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <div className="flex justify-between text-[10px] mb-1">
                  <span className="text-zinc-400">LSB Default</span>
                  <span className="font-mono text-violet-300 tabular-nums">{settings.lsbDef}</span>
                </div>
                <input
                  type="range" min={0} max={120} step={5} value={settings.lsbDef}
                  onChange={e => onUpdateSettings({ lsbDef: Number(e.target.value) })}
                  className="w-full"
                />
              </div>
              <div>
                <div className="flex justify-between text-[10px] mb-1">
                  <span className="text-zinc-400">RSB Default</span>
                  <span className="font-mono text-violet-300 tabular-nums">{settings.rsbDef}</span>
                </div>
                <input
                  type="range" min={0} max={120} step={5} value={settings.rsbDef}
                  onChange={e => onUpdateSettings({ rsbDef: Number(e.target.value) })}
                  className="w-full"
                />
              </div>
            </div>
          </div>
        </aside>
      )}
    </section>
  );
};
