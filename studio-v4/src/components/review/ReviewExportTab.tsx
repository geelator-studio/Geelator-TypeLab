import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Globe,
  Grid2X2,
  Image as ImageIcon,
  Moon,
  MoveHorizontal,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Sun,
  XCircle
} from 'lucide-react';
import type { FontMeta, GlyphData } from '../../types/studio';
import { getAllLigatureSequences } from '../../engine/registry';
import { runEnvatoPreflight } from '../../engine/envatoPreflight';
import {
  adaptProofTextToGlyphs,
  EMIL_RUDER_DIAGONAL,
  EMIL_RUDER_STRAIGHT,
  KERN_KING_LOWER,
  KERN_KING_MIXED,
  KERN_KING_UPPER,
  PAUL_BARNES_LOWER,
  PAUL_BARNES_NUM,
  PAUL_BARNES_UPPER
} from '../../engine/spacingTests';
import {
  exportSpecimenPngBlob,
  renderSpecimenCanvas,
  type SpecimenBackground,
  type SpecimenLayout
} from '../../engine/specimenExporter';
import { downloadBlob } from '../../engine/fontCompiler';

interface ReviewExportTabProps {
  glyphs: Record<string, GlyphData>;
  meta: FontMeta;
  kerningPairs: Record<string, number>;
  ligaInfo: { count: number; sequences: string[] };
  kernCount: number;
  onChangeMeta: (patch: Partial<FontMeta>) => void;
  onCompileLive: () => void;
  onApplyGlobalTracking: () => void;
  onExportFont: (format: 'otf' | 'ttf' | 'woff') => void;
  onRunSmartSymbols: () => void;
  onJumpToTab: (tab: 'kerning' | 'multi' | 'glyphs') => void;
  onToast: (msg: string, type?: 'info' | 'success' | 'warn' | 'error') => void;
}

const WATERFALL_SIZES = [96, 72, 54, 40, 28, 20, 14];

const SPECIMEN_RESOLUTIONS: Array<{ label: string; w: number; h: number }> = [
  { label: '2400 × 1600 (HD 3:2)', w: 2400, h: 1600 },
  { label: '3200 × 2133 (3K 3:2)', w: 3200, h: 2133 },
  { label: '1920 × 1080 (Full HD 16:9)', w: 1920, h: 1080 },
  { label: '3840 × 2160 (4K UHD 16:9)', w: 3840, h: 2160 }
];

const QA_PRESETS: Array<{ id: string; label: string }> = [
  { id: 'custom', label: 'Custom' },
  { id: 'nopqrstuvwxyz', label: 'nopqrstuvwxyz' },
  { id: 'pangram', label: 'Pangram' },
  { id: 'waterfall', label: 'Waterfall' },
  { id: 'multilingual', label: 'Multilingual' },
  { id: 'kerning', label: 'Kerning' },
  { id: 'kernKing', label: 'Kern King' },
  { id: 'kernKingMixed', label: 'Mixed Case' },
  { id: 'emilRuder', label: 'Emil Ruder' },
  { id: 'paulBarnes', label: 'Paul Barnes' },
  { id: 'ligatures', label: 'Ligatures' }
];

export const ReviewExportTab: React.FC<ReviewExportTabProps> = ({
  glyphs,
  meta,
  kerningPairs,
  ligaInfo,
  kernCount,
  onChangeMeta,
  onCompileLive,
  onApplyGlobalTracking,
  onExportFont,
  onRunSmartSymbols,
  onJumpToTab,
  onToast
}) => {
  const [mode, setMode] = useState<'custom' | 'waterfall'>('custom');
  const [activePreset, setActivePreset] = useState<string>('custom');
  const [text, setText] = useState(
    "ABCDEFGHIJKLMNOPQRSTUVWXYZ\nabcdefghijklmnopqrstuvwxyz\n0123456789 !@#$%^&*()\n? / + - = : ; , . ' \"\n< > [ ] { } \\ | _ ~ —\nfi fl ff ffi AE OE OO ST"
  );
  const [fontSize, setFontSize] = useState(72);
  const [tracking, setTracking] = useState(0);
  const [lineHeightAuto, setLineHeightAuto] = useState(true);
  const [lineHeight, setLineHeight] = useState(1.2);
  const [ligaEnabled, setLigaEnabled] = useState(true);
  const [kernEnabled, setKernEnabled] = useState(true);
  const [darkSurface, setDarkSurface] = useState(false);

  // Specimen / Character Map PNG Exporter state
  const [specLayout, setSpecLayout] = useState<SpecimenLayout>('charmap');
  const [specBg, setSpecBg] = useState<SpecimenBackground>('transparent');
  const [specInk, setSpecInk] = useState<string>('#000000');
  const [specResIdx, setSpecResIdx] = useState<number>(0);
  const [specHeader, setSpecHeader] = useState<boolean>(true);
  const [specMulti, setSpecMulti] = useState<boolean>(true);
  const [specLiga, setSpecLiga] = useState<boolean>(true);
  const specPreviewRef = useRef<HTMLCanvasElement | null>(null);

  const preflight = useMemo(
    () => runEnvatoPreflight(glyphs, meta, kernCount, ligaInfo.count),
    [glyphs, meta, kernCount, ligaInfo.count]
  );

  // Live thumbnail render of the Specimen / Character Map PNG
  useEffect(() => {
    const target = specPreviewRef.current;
    if (!target) return;
    const res = SPECIMEN_RESOLUTIONS[specResIdx] || SPECIMEN_RESOLUTIONS[0];
    const previewW = 900;
    const previewH = Math.round((previewW * res.h) / res.w);
    const rendered = renderSpecimenCanvas(glyphs, meta, kerningPairs, {
      layout: specLayout,
      background: specBg,
      inkColor: specInk,
      width: previewW,
      height: previewH,
      showHeader: specHeader,
      includeMultilingual: specMulti,
      includeLigatures: specLiga
    });
    target.width = rendered.width;
    target.height = rendered.height;
    const ctx = target.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, target.width, target.height);
      ctx.drawImage(rendered, 0, 0);
    }
  }, [glyphs, meta, kerningPairs, specLayout, specBg, specInk, specResIdx, specHeader, specMulti, specLiga]);

  const handleDownloadSpecimenPng = async () => {
    if (!Object.keys(glyphs).length) {
      onToast('Belum ada glyph untuk diekspor sebagai Specimen PNG.', 'warn');
      return;
    }
    const res = SPECIMEN_RESOLUTIONS[specResIdx] || SPECIMEN_RESOLUTIONS[0];
    try {
      const { blob, filename } = await exportSpecimenPngBlob(glyphs, meta, kerningPairs, {
        layout: specLayout,
        background: specBg,
        inkColor: specInk,
        width: res.w,
        height: res.h,
        showHeader: specHeader,
        includeMultilingual: specMulti,
        includeLigatures: specLiga
      });
      downloadBlob(blob, filename);
      onToast(
        `Specimen PNG ${res.w}×${res.h} (${specBg === 'transparent' ? 'Transparan RGBA' : specBg}) disimpan ke ${filename}!`,
        'success'
      );
    } catch (err) {
      onToast('Gagal ekspor Specimen PNG: ' + (err as Error).message, 'error');
    }
  };

  const applyPreset = (preset: string) => {
    setActivePreset(preset);
    if (preset === 'waterfall') {
      setMode('waterfall');
      return;
    }
    setMode('custom');
    const ligSeqs = getAllLigatureSequences().join(' ');
    const samples: Record<string, string> = {
      nopqrstuvwxyz: 'nopqrstuvwxyz\nNOPQRSTUVWXYZ\nnopqr stuvw xyz',
      custom: `ABCDEFGHIJKLMNOPQRSTUVWXYZ\nabcdefghijklmnopqrstuvwxyz\n0123456789 !@#$%^&*()\n? / + - = : ; , . ' "\n< > [ ] { } \\ | _ ~ —\n${ligSeqs}`,
      pangram: 'THE QUICK BROWN FOX JUMPS OVER THE LAZY DOG\nthe quick brown fox jumps over the lazy dog\n0123456789 ? ! @ # $ % & *',
      multilingual:
        'ÀÁÂÃÄÅĂĄĀ Æ ÇĆČ ĎĐ ÈÉÊËĘĚĒ Ğ ÌÍÎÏİĪ ĹĽŁ ÑŃŇ ÒÓÔÕÖØŐŌ Œ ŔŘ ŚŠŞȘ ŤŢȚ ÙÚÛÜŮŰŪ ÝŸ ŹŻŽ\n' +
        'àáâãäåăąā æ çćč ďđ èéêëęěē ğ ìíîïıī ĺľł ñńň òóôõöøőō œ ŕř śšşș ťţț ùúûüůűū ýÿ źżž ßªº\n' +
        'CRÈME BRÛLÉE · ÜBER · ESPAÑOL · SÃO PAULO · ŁÓDŹ · DZIEŃ · ĽUDIA · TŌKYŌ · ŌSAKA',
      kerning: 'va vo ve wa wo we xa xo ya yo\nAV VA AW WA AY YA To Ta Te LT FA\nHH HO OH OO nn no on oo av aw ay\nWAVE AWAY TYPE VORTEX OXYGEN',
      kernKing: adaptProofTextToGlyphs(`${KERN_KING_LOWER}\n\n${KERN_KING_UPPER}`, glyphs, true).adapted,
      kernKingMixed: adaptProofTextToGlyphs(KERN_KING_MIXED, glyphs, true).adapted,
      paulBarnes: adaptProofTextToGlyphs(`${PAUL_BARNES_LOWER}\n\n${PAUL_BARNES_UPPER}\n\n${PAUL_BARNES_NUM}`, glyphs, true).adapted,
      emilRuder: adaptProofTextToGlyphs(`${EMIL_RUDER_STRAIGHT}\n\n${EMIL_RUDER_DIAGONAL}`, glyphs, true).adapted,
      ligatures: `${ligSeqs}\nfigure flight office offline\nAERO OMEGA BOOST START\nfi fl ff ffi AE OE OO ST`
    };
    if (preset === 'kernKing' || preset === 'kernKingMixed' || preset === 'paulBarnes' || preset === 'emilRuder') {
      setFontSize(28);
    }
    setText(samples[preset] || samples.custom);
  };

  const fontStyle: React.CSSProperties = {
    fontFamily: "'StudioLiveFont', sans-serif",
    letterSpacing: `${tracking}px`,
    lineHeight: lineHeightAuto ? 'normal' : lineHeight,
    fontKerning: kernEnabled ? 'normal' : 'none',
    fontFeatureSettings: `${ligaEnabled ? '"liga" 1, "clig" 1' : '"liga" 0, "clig" 0'}, ${kernEnabled ? '"kern" 1' : '"kern" 0'}`,
    fontVariantLigatures: ligaEnabled ? 'common-ligatures contextual' : 'none'
  };

  const scoreSegments = Math.round((preflight.score / 100) * 12);
  const scoreBarColor =
    preflight.score >= 85
      ? 'bg-[#a3e635]'
      : preflight.score >= 60
        ? 'bg-amber-400'
        : 'bg-rose-500';

  return (
    <section className="flex-1 p-4 md:p-6 max-w-6xl w-full mx-auto space-y-4">
      {/* Top QA Controls Bar */}
      <div className="saas-card rounded-3xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-1">
            {QA_PRESETS.map(p => {
              const active = activePreset === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => applyPreset(p.id)}
                  className={`pressable h-7 px-2.5 rounded-full text-xs font-medium border cursor-pointer ${
                    active
                      ? 'bg-white text-zinc-950 border-white font-semibold shadow-sm'
                      : 'bg-[#09090b] border-white/[0.08] text-zinc-400 hover:text-zinc-100 hover:border-white/[0.15]'
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 text-xs text-zinc-300 cursor-pointer">
              <input
                id="toggleKernPreview"
                type="checkbox"
                checked={kernEnabled}
                onChange={e => setKernEnabled(e.target.checked)}
                className="accent-[#a3e635]"
              />
              <span>kern</span>
            </label>
            <span
              id="kernStatusBadge"
              className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold tabular-nums ${
                kernCount > 0
                  ? 'bg-[#a3e635]/16 border border-[#a3e635]/35 text-[#bef264]'
                  : 'bg-white/[0.05] border border-white/[0.08] text-zinc-400'
              }`}
            >
              {kernCount > 0 ? `kern: ${kernCount}` : 'kern: 0'}
            </span>

            <label className="flex items-center gap-1.5 text-xs text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={ligaEnabled}
                onChange={e => setLigaEnabled(e.target.checked)}
                className="accent-[#a3e635]"
              />
              <span>liga</span>
            </label>
            <span
              id="ligaStatusBadge"
              className={`px-2 py-0.5 rounded-full text-[10px] font-mono ${
                ligaInfo.count > 0
                  ? 'bg-violet-500/16 border border-violet-400/35 text-violet-200'
                  : 'bg-white/[0.05] border border-white/[0.08] text-zinc-400'
              }`}
            >
              {ligaInfo.count > 0
                ? `liga: ${ligaInfo.count} (${ligaInfo.sequences.slice(0, 4).join(' ')}${ligaInfo.sequences.length > 4 ? '…' : ''})`
                : 'liga: 0'}
            </span>

            <button
              type="button"
              onClick={() => setDarkSurface(s => !s)}
              className="pressable h-8 px-3 rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.09] text-xs text-zinc-200 flex items-center gap-1.5 cursor-pointer"
            >
              {darkSurface ? <Sun className="w-3.5 h-3.5 text-amber-300" /> : <Moon className="w-3.5 h-3.5" />}
              <span>{darkSurface ? 'Terang' : 'Gelap'}</span>
            </button>

            <button
              type="button"
              onClick={onCompileLive}
              className="saas-cta h-8 px-3.5 rounded-full text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Kompilasi</span>
            </button>
          </div>
        </div>

        {/* Sliders Row */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3 border-t border-white/[0.07]">
          <div>
            <div className="flex justify-between text-xs mb-1">
              <span className="text-zinc-400">Ukuran Font</span>
              <span className="font-mono text-violet-300 tabular-nums">{fontSize}px</span>
            </div>
            <input type="range" min={16} max={140} value={fontSize} onChange={e => setFontSize(Number(e.target.value))} className="w-full" />
          </div>
          <div>
            <div className="flex justify-between text-xs mb-1">
              <span className="text-zinc-400">Letter Spacing</span>
              <span className="font-mono text-violet-300 tabular-nums">{tracking}px</span>
            </div>
            <input type="range" min={-10} max={30} value={tracking} onChange={e => setTracking(Number(e.target.value))} className="w-full" />
          </div>
          <div>
            <div className="flex items-center justify-between text-xs mb-1">
              <span className="text-zinc-400">Line Height</span>
              <div className="flex items-center gap-2">
                <label className="flex items-center gap-1 text-[11px] text-[#bef264] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={lineHeightAuto}
                    onChange={e => setLineHeightAuto(e.target.checked)}
                    className="accent-[#a3e635]"
                  />
                  <span>Auto</span>
                </label>
                <span className="font-mono text-violet-300 tabular-nums">
                  {lineHeightAuto ? 'normal' : lineHeight.toFixed(2)}
                </span>
              </div>
            </div>
            <input
              type="range"
              min={0.85}
              max={2.2}
              step={0.05}
              value={lineHeight}
              onChange={e => {
                setLineHeightAuto(false);
                setLineHeight(Number(e.target.value));
              }}
              className="w-full"
            />
          </div>
        </div>
      </div>

      {/* Live Preview Surface */}
      <div
        className={`min-h-[250px] rounded-3xl border p-6 flex flex-col transition-colors ${
          darkSurface
            ? 'border-white/[0.09] bg-[#121216] text-zinc-100'
            : 'border-zinc-300 bg-white text-zinc-950'
        }`}
      >
        {mode === 'custom' ? (
          <textarea
            id="reviewTextarea"
            spellCheck={false}
            value={text}
            onChange={e => setText(e.target.value)}
            className="w-full min-h-[210px] bg-transparent resize-y outline-none"
            style={{ ...fontStyle, fontSize: `${fontSize}px` }}
          />
        ) : (
          <div className="space-y-4 overflow-y-auto" style={fontStyle}>
            {WATERFALL_SIZES.map(sz => (
              <div
                key={sz}
                className={`pb-2 border-b ${darkSurface ? 'border-white/[0.07]' : 'border-zinc-200'}`}
              >
                <span className="block text-[10px] font-mono text-zinc-400 mb-0.5">{sz}px</span>
                <div style={{ fontSize: `${sz}px`, lineHeight: 1.15 }}>
                  {meta.family || 'NEO CONDENSED'} 0123456789 &lt; &gt; [ ] {'{ }'} \ | _ ~ — fi fl ff ffi AE OE OO ST
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Metadata & Export Card */}
      <div className="saas-card rounded-3xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
            Metadata Font &amp; Ekspor
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onApplyGlobalTracking}
              className="pressable h-9 px-3.5 rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.09] text-xs font-medium text-zinc-200 flex items-center gap-1.5 cursor-pointer"
            >
              <MoveHorizontal className="w-3.5 h-3.5 text-zinc-400" />
              <span>Tracking Global</span>
            </button>
            <button
              type="button"
              onClick={() => onExportFont('otf')}
              className="saas-cta h-9 px-4 rounded-full text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              title="OpenType CFF Asli (.OTF)"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export .OTF</span>
            </button>
            <button
              type="button"
              onClick={() => onExportFont('ttf')}
              className="pressable h-9 px-4 rounded-full bg-white hover:bg-zinc-200 text-xs font-semibold text-zinc-950 flex items-center gap-1.5 cursor-pointer"
              title="TrueType glyf/loca Asli (.TTF — Envato Safe)"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export .TTF</span>
            </button>
            <button
              type="button"
              onClick={() => onExportFont('woff')}
              className="pressable h-9 px-4 rounded-full bg-white/[0.07] hover:bg-white/[0.13] border border-white/[0.11] text-xs font-semibold text-zinc-100 flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export .WOFF</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
          {(
            [
              ['family', 'Family Name', 'text'],
              ['style', 'Style Name', 'text'],
              ['designer', 'Designer', 'text'],
              ['version', 'Version', 'text'],
              ['upm', 'Units Per Em', 'number'],
              ['spaceWidth', 'Space Width', 'number'],
              ['lineGap', 'Line Gap', 'number'],
              ['ascender', 'Ascender', 'number'],
              ['descender', 'Descender', 'number'],
              ['capHeight', 'Cap Height', 'number'],
              ['xHeight', 'X-Height', 'number'],
              ['copyright', 'Copyright', 'text']
            ] as const
          ).map(([key, label, type]) => (
            <div key={key}>
              <label className="text-[11px] text-zinc-400 block mb-1">{label}</label>
              <input
                type={type}
                value={meta[key]}
                onChange={e =>
                  onChangeMeta({
                    [key]: type === 'number' ? Number(e.target.value) : e.target.value
                  })
                }
                className={`w-full h-8 bg-[#09090b] border border-white/[0.09] focus:border-violet-400/60 rounded-xl px-2.5 text-zinc-100 outline-none ${
                  type === 'number' || key === 'version' ? 'font-mono' : ''
                }`}
              />
            </div>
          ))}
        </div>

        {/* Legal Trademarks, Foundry / Manufacturer & Website URL (OpenType nameID 7, 8, 12) */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 text-xs pt-2 border-t border-white/[0.06]">
          <div className="md:col-span-6">
            <div className="flex items-center justify-between mb-1">
              <label htmlFor="metaTrademarkInput" className="text-[11px] text-zinc-400">
                Legal Trademarks <span className="text-zinc-500 font-mono text-[10px]">(nameID 7)</span>
              </label>
              <button
                type="button"
                onClick={() => {
                  const fam = (meta.family || 'Font').trim();
                  const owner = (meta.manufacturer || meta.designer || 'Studio Designer').trim();
                  onChangeMeta({ trademark: `${fam} is a trademark of ${owner}.` });
                }}
                className="text-[10px] font-medium text-[#a3e635] hover:text-[#bef264] cursor-pointer"
                title="Isi otomatis kalimat Legal Trademarks standar dari Family Name & Foundry/Designer"
              >
                ✦ Auto-isi
              </button>
            </div>
            <input
              id="metaTrademarkInput"
              type="text"
              value={meta.trademark ?? ''}
              placeholder={`${meta.family || 'NeoCondensed'} is a trademark of ${meta.manufacturer || meta.designer || 'Studio Designer'}.`}
              onChange={e => onChangeMeta({ trademark: e.target.value })}
              className="w-full h-8 bg-[#09090b] border border-white/[0.09] focus:border-violet-400/60 rounded-xl px-2.5 text-zinc-100 placeholder:text-zinc-600 outline-none"
            />
          </div>
          <div className="md:col-span-3">
            <label htmlFor="metaManufacturerInput" className="text-[11px] text-zinc-400 block mb-1">
              Foundry / Manufacturer
            </label>
            <input
              id="metaManufacturerInput"
              type="text"
              value={meta.manufacturer ?? ''}
              placeholder="e.g. Geelator TypeLab"
              onChange={e => onChangeMeta({ manufacturer: e.target.value })}
              className="w-full h-8 bg-[#09090b] border border-white/[0.09] focus:border-violet-400/60 rounded-xl px-2.5 text-zinc-100 placeholder:text-zinc-600 outline-none"
            />
          </div>
          <div className="md:col-span-3">
            <label htmlFor="metaDesignerUrlInput" className="text-[11px] text-zinc-400 block mb-1">
              Website / Portfolio URL
            </label>
            <input
              id="metaDesignerUrlInput"
              type="text"
              value={meta.designerURL ?? ''}
              placeholder="https://..."
              onChange={e => onChangeMeta({ designerURL: e.target.value })}
              className="w-full h-8 bg-[#09090b] border border-white/[0.09] focus:border-violet-400/60 rounded-xl px-2.5 text-zinc-100 placeholder:text-zinc-600 font-mono outline-none"
            />
          </div>
        </div>
      </div>

      {/* Bottom Bento Grid: Envato Pre-Flight Readiness + High-Res Specimen Exporter */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Envato Pre-Flight Checklist (Insighta-style #A3E635 Quality Score Widget) */}
        <div id="envatoPreflightPanel" className="lg:col-span-6 saas-card rounded-3xl p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-[#a3e635]/14 border border-[#a3e635]/30 text-[#a3e635] flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-white tracking-tight">
                  Envato Pre-Flight Check
                </h2>
                <p className="text-[11px] text-zinc-400 mt-0.5">
                  Audit standar Minimum, Recommended &amp; Extended sebelum upload.
                </p>
              </div>
            </div>
            <span
              id="envatoScoreBadge"
              className={`px-3 py-1 rounded-full text-xs font-mono font-bold tabular-nums shrink-0 ${
                preflight.score >= 85
                  ? 'bg-[#a3e635] text-zinc-950'
                  : preflight.score >= 60
                    ? 'bg-amber-400 text-zinc-950'
                    : 'bg-rose-500 text-white'
              }`}
            >
              {preflight.score}/100
            </span>
          </div>

          {/* Insighta-style Segmented Score Meter */}
          <div className="grid grid-cols-12 gap-1.5">
            {Array.from({ length: 12 }).map((_, idx) => (
              <div
                key={idx}
                className={`h-2 rounded-sm transition-colors duration-200 ${
                  idx < scoreSegments ? scoreBarColor : 'bg-white/[0.07]'
                }`}
              />
            ))}
          </div>

          <div className="space-y-2">
            {preflight.checks.map(item => (
              <div
                key={item.id}
                className={`p-3 rounded-2xl border text-xs ${
                  item.status === 'pass'
                    ? 'bg-[#a3e635]/[0.05] border-[#a3e635]/20'
                    : item.status === 'warn'
                      ? 'bg-amber-400/[0.05] border-amber-400/25'
                      : 'bg-rose-500/[0.07] border-rose-500/30'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-zinc-100 flex items-center gap-2">
                    {item.status === 'pass' ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#a3e635] shrink-0" />
                    ) : item.status === 'warn' ? (
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    ) : (
                      <XCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                    )}
                    <span>{item.title}</span>
                  </span>
                  <span className="font-mono text-[11px] text-zinc-300 shrink-0 tabular-nums">
                    {item.summary}
                  </span>
                </div>
                {item.detail && (
                  <p className="text-[11px] text-zinc-400 mt-1 pl-5.5 break-words">{item.detail}</p>
                )}
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 pt-1 text-xs">
            <button
              type="button"
              onClick={onRunSmartSymbols}
              className="pressable h-8 px-3 rounded-full bg-[#a3e635]/14 hover:bg-[#a3e635]/24 border border-[#a3e635]/30 text-[#bef264] font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-3 h-3" />
              <span>Auto-Rakit Simbol</span>
            </button>
            <button
              type="button"
              onClick={() => onJumpToTab('kerning')}
              className="pressable h-8 px-3 rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.09] text-zinc-200 flex items-center gap-1.5 cursor-pointer"
            >
              <SlidersHorizontal className="w-3 h-3 text-violet-400" />
              <span>Kerning</span>
            </button>
            <button
              type="button"
              onClick={() => onJumpToTab('multi')}
              className="pressable h-8 px-3 rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.09] text-zinc-200 flex items-center gap-1.5 cursor-pointer"
            >
              <Globe className="w-3 h-3 text-violet-400" />
              <span>Multilingual</span>
            </button>
          </div>
        </div>

        {/* High-Res Specimen & Character Map PNG Exporter */}
        <div id="specimenExporterPanel" className="lg:col-span-6 saas-card rounded-3xl p-5 space-y-3.5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-violet-500/14 border border-violet-400/25 text-violet-300 flex items-center justify-center shrink-0">
                <ImageIcon className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-white tracking-tight">
                  Specimen PNG (Hi-Res)
                </h2>
                <p className="text-[11px] text-zinc-400 mt-0.5">
                  Character map &amp; poster transparan (RGBA) siap tempel ke mockup.
                </p>
              </div>
            </div>
            <button
              id="btnDownloadSpecimenPng"
              type="button"
              onClick={() => void handleDownloadSpecimenPng()}
              className="saas-cta h-8.5 px-3.5 rounded-full text-xs font-semibold flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download PNG</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <div>
              <label className="text-[11px] text-zinc-400 block mb-1">Layout</label>
              <select
                value={specLayout}
                onChange={e => setSpecLayout(e.target.value as SpecimenLayout)}
                className="w-full h-8 bg-[#09090b] border border-white/[0.09] rounded-xl px-2.5 text-zinc-100 outline-none"
              >
                <option value="charmap">Character Map Lengkap</option>
                <option value="poster">Poster Preview (16:9)</option>
              </select>
            </div>
            <div>
              <label className="text-[11px] text-zinc-400 block mb-1">Resolusi</label>
              <select
                value={specResIdx}
                onChange={e => setSpecResIdx(Number(e.target.value))}
                className="w-full h-8 bg-[#09090b] border border-white/[0.09] rounded-xl px-2.5 font-mono text-zinc-100 outline-none"
              >
                {SPECIMEN_RESOLUTIONS.map((r, i) => (
                  <option key={r.label} value={i}>
                    {r.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Background + Ink Color Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="inline-flex items-center bg-[#09090b] border border-white/[0.08] rounded-full p-0.5 gap-0.5">
              {(
                [
                  ['transparent', 'Transparan', Grid2X2],
                  ['white', 'Putih', Sun],
                  ['dark', 'Gelap', Moon]
                ] as const
              ).map(([bgVal, label, Icon]) => (
                <button
                  key={bgVal}
                  type="button"
                  data-spec-bg={bgVal}
                  onClick={() => {
                    setSpecBg(bgVal);
                    if (bgVal === 'dark' && specInk === '#000000') setSpecInk('#ffffff');
                    if (bgVal === 'white' && specInk === '#ffffff') setSpecInk('#000000');
                  }}
                  className={`pressable h-7 px-2.5 rounded-full text-[11px] font-medium flex items-center gap-1 cursor-pointer ${
                    specBg === bgVal
                      ? 'bg-white text-zinc-950 font-semibold'
                      : 'text-zinc-400 hover:text-zinc-100'
                  }`}
                >
                  <Icon className="w-3 h-3" />
                  <span>{label}</span>
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5">
              <span className="text-[11px] text-zinc-500">Teks:</span>
              <button
                type="button"
                onClick={() => setSpecInk('#000000')}
                className={`pressable h-7 px-2.5 rounded-full border text-[10px] font-mono cursor-pointer ${
                  specInk.toLowerCase() === '#000000'
                    ? 'bg-white text-zinc-950 border-white font-bold'
                    : 'bg-[#09090b] text-zinc-300 border-white/[0.09]'
                }`}
              >
                Hitam
              </button>
              <button
                type="button"
                onClick={() => setSpecInk('#ffffff')}
                className={`pressable h-7 px-2.5 rounded-full border text-[10px] font-mono cursor-pointer ${
                  specInk.toLowerCase() === '#ffffff'
                    ? 'bg-white text-zinc-950 border-white font-bold'
                    : 'bg-[#09090b] text-zinc-300 border-white/[0.09]'
                }`}
              >
                Putih
              </button>
              <input
                type="color"
                value={specInk}
                onChange={e => setSpecInk(e.target.value)}
                className="w-7 h-7 rounded-lg bg-transparent border border-white/[0.12] cursor-pointer"
                title="Warna teks custom"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-[11px] text-zinc-300">
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={specHeader} onChange={e => setSpecHeader(e.target.checked)} className="accent-[#a3e635]" />
              <span>Header Nama Font</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={specMulti} onChange={e => setSpecMulti(e.target.checked)} className="accent-[#a3e635]" />
              <span>Multilingual</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={specLiga} onChange={e => setSpecLiga(e.target.checked)} className="accent-[#a3e635]" />
              <span>Ligatures</span>
            </label>
          </div>

          {/* Checkerboard Preview Container */}
          <div
            className="rounded-2xl border border-white/[0.1] overflow-hidden flex items-center justify-center p-2"
            style={{
              backgroundImage:
                'linear-gradient(45deg, #cbd5e1 25%, transparent 25%), linear-gradient(-45deg, #cbd5e1 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #cbd5e1 75%), linear-gradient(-45deg, transparent 75%, #cbd5e1 75%)',
              backgroundSize: '16px 16px',
              backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0px',
              backgroundColor: '#e2e8f0'
            }}
          >
            <canvas
              ref={specPreviewRef}
              id="specimenPreviewCanvas"
              className="max-w-full max-h-56 w-auto h-auto rounded-lg shadow"
            />
          </div>
        </div>
      </div>
    </section>
  );
};
