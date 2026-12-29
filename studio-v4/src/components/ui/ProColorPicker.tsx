import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, GripHorizontal, Pipette, Plus, X } from 'lucide-react';
import {
  clampNum,
  cmykToRgb,
  hexToRgbSafe,
  hsbToRgb,
  loadUserSwatches,
  normalizeHexInput,
  removeUserSwatch,
  rgbToCmyk,
  rgbToHexSafe,
  rgbToHsb,
  saveUserSwatch,
  type CmykColor,
  type HsbColor,
  type RgbColor
} from '../../deck/colorMath';

interface EyeDropperResult {
  sRGBHex: string;
}

interface EyeDropperCtor {
  new (): { open: () => Promise<EyeDropperResult> };
}

const DIALOG_WIDTH = 540;
const DIALOG_EST_HEIGHT = 440;
let savedWindowPos: { x: number; y: number } | null = null;

function getInitialWindowPos(): { x: number; y: number } {
  if (typeof window === 'undefined') return { x: 100, y: 80 };
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const w = Math.min(DIALOG_WIDTH, vw - 24);
  if (savedWindowPos) {
    return {
      x: clampNum(savedWindowPos.x, 8, Math.max(8, vw - w - 8)),
      y: clampNum(savedWindowPos.y, 8, Math.max(8, vh - 80))
    };
  }
  return {
    x: Math.max(12, Math.round((vw - w) / 2)),
    y: Math.max(16, Math.round((vh - DIALOG_EST_HEIGHT) / 2))
  };
}

interface ProColorPickerModalProps {
  open: boolean;
  title?: string;
  initialColor: string;
  onLiveChange: (hex: string) => void;
  onConfirm: (hex: string) => void;
  onCancel: () => void;
}

export const ProColorPickerModal: React.FC<ProColorPickerModalProps> = ({
  open,
  title = 'Color Picker',
  initialColor,
  onLiveChange,
  onConfirm,
  onCancel
}) => {
  const startHex = normalizeHexInput(initialColor) || '#ffffff';
  const [currentHex] = useState<string>(startHex);
  const [hsb, setHsb] = useState<HsbColor>(() => rgbToHsb(hexToRgbSafe(startHex)));
  const [rgb, setRgb] = useState<RgbColor>(() => hexToRgbSafe(startHex));
  const [cmyk, setCmyk] = useState<CmykColor>(() => rgbToCmyk(hexToRgbSafe(startHex)));
  const [hexDraft, setHexDraft] = useState<string>(startHex.slice(1));
  const [swatches, setSwatches] = useState<string[]>(() => loadUserSwatches());
  const [swatchAddedMsg, setSwatchAddedMsg] = useState<boolean>(false);
  const [eyeDropperHint, setEyeDropperHint] = useState<string | null>(null);
  const [winPos, setWinPos] = useState<{ x: number; y: number }>(() => getInitialWindowPos());
  const [isDraggingWindow, setIsDraggingWindow] = useState<boolean>(false);

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const svBoxRef = useRef<HTMLDivElement | null>(null);
  const hueBarRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef<'sv' | 'hue' | 'window' | null>(null);
  const windowDragOffsetRef = useRef<{ dx: number; dy: number }>({ dx: 0, dy: 0 });
  const eyeDropperActiveRef = useRef<boolean>(false);

  const activeHex = rgbToHexSafe(rgb);

  const applyFromRgb = useCallback(
    (nextRgb: RgbColor, preserveHue?: number) => {
      const clamped: RgbColor = {
        r: Math.round(clampNum(nextRgb.r, 0, 255)),
        g: Math.round(clampNum(nextRgb.g, 0, 255)),
        b: Math.round(clampNum(nextRgb.b, 0, 255))
      };
      const nextHsb = rgbToHsb(clamped);
      if (preserveHue !== undefined && (nextHsb.s === 0 || nextHsb.b === 0)) {
        nextHsb.h = preserveHue;
      }
      const nextHex = rgbToHexSafe(clamped);
      setRgb(clamped);
      setHsb(nextHsb);
      setCmyk(rgbToCmyk(clamped));
      setHexDraft(nextHex.slice(1));
      onLiveChange(nextHex);
    },
    [onLiveChange]
  );

  const applyFromHsb = useCallback(
    (nextHsb: HsbColor) => {
      const clean: HsbColor = {
        h: ((Math.round(nextHsb.h) % 360) + 360) % 360,
        s: Math.round(clampNum(nextHsb.s, 0, 100)),
        b: Math.round(clampNum(nextHsb.b, 0, 100))
      };
      const nextRgb = hsbToRgb(clean);
      const nextHex = rgbToHexSafe(nextRgb);
      setHsb(clean);
      setRgb(nextRgb);
      setCmyk(rgbToCmyk(nextRgb));
      setHexDraft(nextHex.slice(1));
      onLiveChange(nextHex);
    },
    [onLiveChange]
  );

  const applyFromCmyk = useCallback(
    (nextCmyk: CmykColor) => {
      const clean: CmykColor = {
        c: Math.round(clampNum(nextCmyk.c, 0, 100)),
        m: Math.round(clampNum(nextCmyk.m, 0, 100)),
        y: Math.round(clampNum(nextCmyk.y, 0, 100)),
        k: Math.round(clampNum(nextCmyk.k, 0, 100))
      };
      const nextRgb = cmykToRgb(clean);
      const nextHex = rgbToHexSafe(nextRgb);
      setCmyk(clean);
      setRgb(nextRgb);
      setHsb(rgbToHsb(nextRgb));
      setHexDraft(nextHex.slice(1));
      onLiveChange(nextHex);
    },
    [onLiveChange]
  );

  const updateSvFromClient = useCallback(
    (clientX: number, clientY: number) => {
      const box = svBoxRef.current;
      if (!box) return;
      const rect = box.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const s = clampNum(((clientX - rect.left) / rect.width) * 100, 0, 100);
      const b = clampNum((1 - (clientY - rect.top) / rect.height) * 100, 0, 100);
      applyFromHsb({ h: hsb.h, s, b });
    },
    [hsb.h, applyFromHsb]
  );

  const updateHueFromClient = useCallback(
    (clientY: number) => {
      const bar = hueBarRef.current;
      if (!bar) return;
      const rect = bar.getBoundingClientRect();
      if (!rect.height) return;
      // Top = 360/0 red -> bottom = 0 red (exact Adobe Photoshop rainbow vertical direction!)
      const ratio = clampNum((clientY - rect.top) / rect.height, 0, 1);
      const nextH = Math.round((1 - ratio) * 359);
      applyFromHsb({ h: nextH, s: hsb.s, b: hsb.b });
    },
    [hsb.s, hsb.b, applyFromHsb]
  );

  useEffect(() => {
    if (!open) return;
    const onMove = (e: PointerEvent) => {
      if (draggingRef.current === 'sv') {
        updateSvFromClient(e.clientX, e.clientY);
      } else if (draggingRef.current === 'hue') {
        updateHueFromClient(e.clientY);
      } else if (draggingRef.current === 'window') {
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const rect = dialogRef.current?.getBoundingClientRect();
        const w = rect ? rect.width : DIALOG_WIDTH;
        const nextX = clampNum(e.clientX - windowDragOffsetRef.current.dx, -(w - 100), vw - 100);
        const nextY = clampNum(e.clientY - windowDragOffsetRef.current.dy, 4, vh - 44);
        savedWindowPos = { x: nextX, y: nextY };
        setWinPos({ x: nextX, y: nextY });
      }
    };
    const onUp = () => {
      if (draggingRef.current === 'window') {
        setIsDraggingWindow(false);
      }
      draggingRef.current = null;
    };
    const onKey = (e: KeyboardEvent) => {
      if (eyeDropperActiveRef.current) return;
      if (e.key === 'Escape') {
        onLiveChange(currentHex);
        onCancel();
      } else if (e.key === 'Enter' && (e.target as HTMLElement)?.tagName !== 'BUTTON') {
        onConfirm(activeHex);
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, updateSvFromClient, updateHueFromClient, currentHex, activeHex, onLiveChange, onCancel, onConfirm]);

  const handleOpenEyeDropper = async () => {
    const EyeDropperApi = (window as unknown as { EyeDropper?: EyeDropperCtor }).EyeDropper;
    if (!EyeDropperApi) {
      setEyeDropperHint('Pipet layar didukung penuh di Chrome / Edge desktop.');
      return;
    }
    try {
      setEyeDropperHint(null);
      eyeDropperActiveRef.current = true;
      const picker = new EyeDropperApi();
      const res = await picker.open();
      const norm = normalizeHexInput(res.sRGBHex);
      if (norm) {
        applyFromRgb(hexToRgbSafe(norm));
      }
    } catch {
      // User pressed Esc to cancel eyedropper
    } finally {
      window.setTimeout(() => {
        eyeDropperActiveRef.current = false;
      }, 100);
    }
  };

  if (!open) return null;

  const pureHueHex = rgbToHexSafe(hsbToRgb({ h: hsb.h, s: 100, b: 100 }));
  const hueIndicatorTopPct = ((359 - hsb.h) / 359) * 100;

  return createPortal(
    <div
      className="fixed inset-0 z-[100] bg-transparent select-none"
      onPointerDown={e => {
        if (eyeDropperActiveRef.current) return;
        if (e.target === e.currentTarget) {
          onLiveChange(currentHex);
          onCancel();
        }
      }}
    >
      <div
        ref={dialogRef}
        style={{
          left: `${winPos.x}px`,
          top: `${winPos.y}px`,
          width: `min(${DIALOG_WIDTH}px, calc(100vw - 16px))`
        }}
        className="fixed bg-[#16161d] border border-white/[0.2] ring-1 ring-black/60 rounded-2xl shadow-[0_20px_60px_rgba(0,0,0,0.8)] overflow-hidden text-xs text-zinc-100"
      >
        {/* Draggable Title Bar */}
        <div
          onPointerDown={e => {
            if (e.button !== 0) return;
            const rect = dialogRef.current?.getBoundingClientRect();
            windowDragOffsetRef.current = {
              dx: e.clientX - (rect ? rect.left : winPos.x),
              dy: e.clientY - (rect ? rect.top : winPos.y)
            };
            draggingRef.current = 'window';
            setIsDraggingWindow(true);
          }}
          className={`px-4 py-2.5 bg-[#111117] border-b border-white/[0.08] flex items-center justify-between ${
            isDraggingWindow ? 'cursor-grabbing' : 'cursor-grab'
          }`}
          title="Tahan & geser bar ini untuk memindahkan jendela Color Picker"
        >
          <div className="flex items-center gap-2 min-w-0">
            <GripHorizontal className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
            <span
              className="w-3.5 h-3.5 rounded border border-white/25 shrink-0"
              style={{ backgroundColor: activeHex }}
            />
            <span className="font-semibold text-zinc-100 truncate">Color Picker ({title})</span>
          </div>
          <button
            type="button"
            onPointerDown={e => e.stopPropagation()}
            onClick={() => {
              onLiveChange(currentHex);
              onCancel();
            }}
            className="w-6 h-6 rounded-lg hover:bg-white/[0.08] text-zinc-400 hover:text-white flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Main Photoshop-style Grid */}
        <div className="p-4 flex flex-col sm:flex-row gap-4">
          {/* LEFT: 2D Saturation/Brightness Square + Vertical Hue Rainbow Bar */}
          <div className="flex gap-3 shrink-0 justify-center">
            {/* 2D Saturation (X) x Brightness (Y) Field */}
            <div
              ref={svBoxRef}
              onPointerDown={e => {
                draggingRef.current = 'sv';
                updateSvFromClient(e.clientX, e.clientY);
              }}
              className="relative w-[228px] h-[228px] rounded-xl border border-white/[0.18] overflow-hidden cursor-crosshair shrink-0"
              style={{
                backgroundColor: pureHueHex,
                backgroundImage:
                  'linear-gradient(to top, #000000, transparent), linear-gradient(to right, #ffffff, transparent)'
              }}
            >
              {/* Reticle circle */}
              <div
                className="pointer-events-none absolute w-3.5 h-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,0.85)]"
                style={{
                  left: `${hsb.s}%`,
                  top: `${100 - hsb.b}%`
                }}
              />
            </div>

            {/* Vertical Rainbow Hue Slider */}
            <div className="relative flex items-center">
              <div
                ref={hueBarRef}
                onPointerDown={e => {
                  draggingRef.current = 'hue';
                  updateHueFromClient(e.clientY);
                }}
                className="relative w-6 h-[228px] rounded-lg border border-white/[0.18] cursor-ns-resize"
                style={{
                  background:
                    'linear-gradient(to bottom, #ff0000 0%, #ff00ff 17%, #0000ff 33%, #00ffff 50%, #00ff00 67%, #ffff00 83%, #ff0000 100%)'
                }}
              >
                <div
                  className="pointer-events-none absolute -left-1.5 -right-1.5 h-2 -translate-y-1/2 rounded-sm border-2 border-white shadow-[0_0_4px_rgba(0,0,0,0.9)] bg-transparent"
                  style={{ top: `${hueIndicatorTopPct}%` }}
                />
              </div>
            </div>
          </div>

          {/* RIGHT: New/Current Box + Action Buttons + HSB / RGB / CMYK / HEX Inputs */}
          <div className="flex-1 flex flex-col justify-between gap-3 min-w-0">
            {/* Top Row: New/Current comparison + Buttons */}
            <div className="flex items-start justify-between gap-3">
              {/* New vs Current Box */}
              <div className="flex flex-col items-center">
                <span className="text-[10px] text-zinc-400 mb-0.5">new</span>
                <div className="w-16 h-16 rounded-lg border border-white/[0.2] overflow-hidden flex flex-col shadow-inner">
                  <div className="flex-1 w-full" style={{ backgroundColor: activeHex }} />
                  <button
                    type="button"
                    onClick={() => applyFromRgb(hexToRgbSafe(currentHex))}
                    className="flex-1 w-full cursor-pointer"
                    style={{ backgroundColor: currentHex }}
                    title="Klik untuk kembalikan ke warna lama (current)"
                  />
                </div>
                <span className="text-[10px] text-zinc-400 mt-0.5">current</span>
              </div>

              {/* OK / Cancel / Pipet / Add to Swatches */}
              <div className="flex-1 flex flex-col gap-1.5">
                <button
                  type="button"
                  onClick={() => onConfirm(activeHex)}
                  className="pressable h-7 px-3 rounded-full bg-white hover:bg-zinc-200 text-zinc-950 font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Check className="w-3 h-3" />
                  <span>OK</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onLiveChange(currentHex);
                    onCancel();
                  }}
                  className="pressable h-7 px-3 rounded-full bg-white/[0.07] hover:bg-white/[0.13] border border-white/[0.1] text-zinc-200 font-medium text-[11px] cursor-pointer"
                >
                  Cancel
                </button>
                <div className="grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    onClick={() => void handleOpenEyeDropper()}
                    className="pressable h-7 px-2 rounded-full bg-violet-500/20 hover:bg-violet-500/30 border border-violet-400/35 text-violet-200 font-semibold text-[10px] flex items-center justify-center gap-1 cursor-pointer"
                    title="Pipet warna langsung dari gambar / layar"
                  >
                    <Pipette className="w-3 h-3" />
                    <span>Pipet</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSwatches(saveUserSwatch(activeHex));
                      setSwatchAddedMsg(true);
                      window.setTimeout(() => setSwatchAddedMsg(false), 1200);
                    }}
                    className="pressable h-7 px-2 rounded-full bg-[#a3e635]/15 hover:bg-[#a3e635]/25 border border-[#a3e635]/35 text-[#bef264] font-semibold text-[10px] flex items-center justify-center gap-0.5 cursor-pointer"
                    title="Simpan warna ini ke daftar Swatches favorit"
                  >
                    <Plus className="w-3 h-3" />
                    <span>{swatchAddedMsg ? 'Saved' : 'Swatch'}</span>
                  </button>
                </div>
              </div>
            </div>

            {eyeDropperHint && (
              <div className="text-[10px] text-amber-300 bg-amber-950/30 border border-amber-500/30 rounded-lg px-2 py-1">
                {eyeDropperHint}
              </div>
            )}

            {/* Numeric Channels Grid: Left (HSB + RGB) | Right (CMYK) */}
            <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px]">
              {/* Left Column: H, S, B then R, G, B */}
              <div className="space-y-1">
                <label className="flex items-center gap-1.5">
                  <span className="w-4 text-zinc-400 font-mono">H:</span>
                  <input
                    type="number"
                    min={0}
                    max={359}
                    value={hsb.h}
                    onChange={e => applyFromHsb({ ...hsb, h: Number(e.target.value) })}
                    className="w-14 h-6 bg-[#09090b] border border-white/[0.12] rounded-md px-1.5 text-[11px] font-mono text-zinc-100 outline-none focus:border-violet-400"
                  />
                  <span className="text-[10px] text-zinc-500">°</span>
                </label>
                <label className="flex items-center gap-1.5">
                  <span className="w-4 text-zinc-400 font-mono">S:</span>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={hsb.s}
                    onChange={e => applyFromHsb({ ...hsb, s: Number(e.target.value) })}
                    className="w-14 h-6 bg-[#09090b] border border-white/[0.12] rounded-md px-1.5 text-[11px] font-mono text-zinc-100 outline-none focus:border-violet-400"
                  />
                  <span className="text-[10px] text-zinc-500">%</span>
                </label>
                <label className="flex items-center gap-1.5 pb-1">
                  <span className="w-4 text-zinc-400 font-mono">B:</span>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={hsb.b}
                    onChange={e => applyFromHsb({ ...hsb, b: Number(e.target.value) })}
                    className="w-14 h-6 bg-[#09090b] border border-white/[0.12] rounded-md px-1.5 text-[11px] font-mono text-zinc-100 outline-none focus:border-violet-400"
                  />
                  <span className="text-[10px] text-zinc-500">%</span>
                </label>

                <label className="flex items-center gap-1.5">
                  <span className="w-4 text-zinc-400 font-mono">R:</span>
                  <input
                    type="number"
                    min={0}
                    max={255}
                    value={rgb.r}
                    onChange={e => applyFromRgb({ ...rgb, r: Number(e.target.value) }, hsb.h)}
                    className="w-14 h-6 bg-[#09090b] border border-white/[0.12] rounded-md px-1.5 text-[11px] font-mono text-zinc-100 outline-none focus:border-violet-400"
                  />
                </label>
                <label className="flex items-center gap-1.5">
                  <span className="w-4 text-zinc-400 font-mono">G:</span>
                  <input
                    type="number"
                    min={0}
                    max={255}
                    value={rgb.g}
                    onChange={e => applyFromRgb({ ...rgb, g: Number(e.target.value) }, hsb.h)}
                    className="w-14 h-6 bg-[#09090b] border border-white/[0.12] rounded-md px-1.5 text-[11px] font-mono text-zinc-100 outline-none focus:border-violet-400"
                  />
                </label>
                <label className="flex items-center gap-1.5">
                  <span className="w-4 text-zinc-400 font-mono">B:</span>
                  <input
                    type="number"
                    min={0}
                    max={255}
                    value={rgb.b}
                    onChange={e => applyFromRgb({ ...rgb, b: Number(e.target.value) }, hsb.h)}
                    className="w-14 h-6 bg-[#09090b] border border-white/[0.12] rounded-md px-1.5 text-[11px] font-mono text-zinc-100 outline-none focus:border-violet-400"
                  />
                </label>
              </div>

              {/* Right Column: CMYK + HEX */}
              <div className="flex flex-col justify-between">
                <div className="space-y-1">
                  <label className="flex items-center gap-1.5">
                    <span className="w-4 text-zinc-400 font-mono">C:</span>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={cmyk.c}
                      onChange={e => applyFromCmyk({ ...cmyk, c: Number(e.target.value) })}
                      className="w-14 h-6 bg-[#09090b] border border-white/[0.12] rounded-md px-1.5 text-[11px] font-mono text-zinc-100 outline-none focus:border-violet-400"
                    />
                    <span className="text-[10px] text-zinc-500">%</span>
                  </label>
                  <label className="flex items-center gap-1.5">
                    <span className="w-4 text-zinc-400 font-mono">M:</span>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={cmyk.m}
                      onChange={e => applyFromCmyk({ ...cmyk, m: Number(e.target.value) })}
                      className="w-14 h-6 bg-[#09090b] border border-white/[0.12] rounded-md px-1.5 text-[11px] font-mono text-zinc-100 outline-none focus:border-violet-400"
                    />
                    <span className="text-[10px] text-zinc-500">%</span>
                  </label>
                  <label className="flex items-center gap-1.5">
                    <span className="w-4 text-zinc-400 font-mono">Y:</span>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={cmyk.y}
                      onChange={e => applyFromCmyk({ ...cmyk, y: Number(e.target.value) })}
                      className="w-14 h-6 bg-[#09090b] border border-white/[0.12] rounded-md px-1.5 text-[11px] font-mono text-zinc-100 outline-none focus:border-violet-400"
                    />
                    <span className="text-[10px] text-zinc-500">%</span>
                  </label>
                  <label className="flex items-center gap-1.5">
                    <span className="w-4 text-zinc-400 font-mono">K:</span>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={cmyk.k}
                      onChange={e => applyFromCmyk({ ...cmyk, k: Number(e.target.value) })}
                      className="w-14 h-6 bg-[#09090b] border border-white/[0.12] rounded-md px-1.5 text-[11px] font-mono text-zinc-100 outline-none focus:border-violet-400"
                    />
                    <span className="text-[10px] text-zinc-500">%</span>
                  </label>
                </div>

                {/* HEX Input (# bc0000) */}
                <label className="flex items-center gap-1.5 pt-2 border-t border-white/[0.08]">
                  <span className="w-4 text-[#bef264] font-mono font-bold">#</span>
                  <input
                    type="text"
                    value={hexDraft}
                    onChange={e => {
                      const v = e.target.value.replace(/^#/, '').slice(0, 6);
                      setHexDraft(v);
                      const parsed = normalizeHexInput(v);
                      if (parsed) {
                        applyFromRgb(hexToRgbSafe(parsed));
                      }
                    }}
                    onBlur={() => setHexDraft(activeHex.slice(1))}
                    placeholder="bc0000"
                    className="w-20 h-7 bg-[#09090b] border border-[#a3e635]/45 focus:border-[#a3e635] rounded-md px-2 text-xs font-mono font-semibold text-white outline-none uppercase"
                  />
                </label>
              </div>
            </div>
          </div>
        </div>

        {/* Saved Swatches Strip */}
        <div className="px-4 py-2.5 bg-[#101016] border-t border-white/[0.08] space-y-1.5">
          <div className="flex items-center justify-between text-[10px] text-zinc-400">
            <span>Swatches Tersimpan ({swatches.length})</span>
            <span className="text-zinc-500">Klik kanan swatch untuk menghapus</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {swatches.map(sw => (
              <button
                key={sw}
                type="button"
                onClick={() => applyFromRgb(hexToRgbSafe(sw))}
                onContextMenu={e => {
                  e.preventDefault();
                  setSwatches(removeUserSwatch(sw));
                }}
                className={`w-6 h-6 rounded-md border transition cursor-pointer ${
                  sw === activeHex
                    ? 'border-white ring-2 ring-[#a3e635]'
                    : 'border-white/20 hover:scale-110'
                }`}
                style={{ backgroundColor: sw }}
                title={`${sw.toUpperCase()} (Klik kanan untuk hapus)`}
              />
            ))}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};

interface ProColorButtonProps {
  value: string;
  onChange: (hex: string) => void;
  title?: string;
  showHex?: boolean;
  className?: string;
}

/**
 * Drop-in Photoshop-style Color Swatch trigger button.
 * Opens ProColorPickerModal with live preview on canvas, HEX/RGB/HSB/CMYK inputs, Eyedropper & Swatches!
 */
export const ProColorButton: React.FC<ProColorButtonProps> = ({
  value,
  onChange,
  title = 'Foreground Color',
  showHex = false,
  className = ''
}) => {
  const [open, setOpen] = useState(false);
  const safeHex = normalizeHexInput(value) || '#ffffff';

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`pressable inline-flex items-center gap-1.5 rounded-lg border border-white/[0.16] hover:border-violet-400/70 bg-[#09090b] p-0.5 transition cursor-pointer ${className}`}
        title={`${title}: ${safeHex.toUpperCase()} — Klik untuk buka Color Picker`}
      >
        <span
          className="w-7 h-5 rounded-md border border-white/15 shrink-0 block shadow-inner"
          style={{ backgroundColor: safeHex }}
        />
        {showHex && (
          <span className="text-[10px] font-mono text-zinc-300 pr-1.5 uppercase">
            {safeHex}
          </span>
        )}
      </button>

      {open && (
        <ProColorPickerModal
          open={open}
          title={title}
          initialColor={safeHex}
          onLiveChange={onChange}
          onConfirm={hex => {
            onChange(hex);
            setOpen(false);
          }}
          onCancel={() => setOpen(false)}
        />
      )}
    </>
  );
};
