import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ClipboardCheck,
  Copy,
  FileCode2,
  Layers,
  MoveHorizontal,
  PenTool,
  Plus,
  Scale,
  Sparkles,
  Spline,
  Trash2,
  Upload,
  X
} from 'lucide-react';
import type { FontMeta, GlyphCategory, GlyphData } from '../../types/studio';
import { countNodes, getMiniSvgViewBox, hasBezierCurves } from '../../engine/geometry';
import { downloadIllustratorJsxScript } from '../../engine/illustratorScript';
import { GLYPH_DEFS } from '../../engine/registry';

interface GlyphsTabProps {
  glyphs: Record<string, GlyphData>;
  meta: FontMeta;
  registryVersion: number;
  clipboardKey: string | null;
  onImportBulkSvg: (files: FileList) => void;
  onGeneratePunct: () => void;
  onMergeAllOverlaps: () => void;
  onAutoSpaceAll: () => void;
  onClearAllGlyphs: () => void;
  onBatchMatchScale: (refKey: string, targetsRaw: string) => void;
  onOpenGlyphInEditor: (key: string) => void;
  onAddEmptyGlyph: (key: string) => void;
  onCopyGlyph: (key: string) => void;
  onPasteGlyph: (targetKey: string) => void;
  onDeleteGlyph: (key: string) => void;
}

const CATEGORIES: Array<{ id: 'all' | GlyphCategory; label: string }> = [
  { id: 'all', label: 'Semua' },
  { id: 'upper', label: 'A–Z' },
  { id: 'lower', label: 'a–z' },
  { id: 'numbers', label: '0–9' },
  { id: 'punct', label: 'Simbol' },
  { id: 'punctPro', label: 'Simbol Pro' },
  { id: 'multi', label: 'Multilingual' },
  { id: 'ligatures', label: 'Ligatures' }
];

export const GlyphsTab: React.FC<GlyphsTabProps> = ({
  glyphs,
  meta,
  clipboardKey,
  onImportBulkSvg,
  onGeneratePunct,
  onMergeAllOverlaps,
  onAutoSpaceAll,
  onClearAllGlyphs,
  onBatchMatchScale,
  onOpenGlyphInEditor,
  onAddEmptyGlyph,
  onCopyGlyph,
  onPasteGlyph,
  onDeleteGlyph
}) => {
  const [category, setCategory] = useState<'all' | GlyphCategory>('all');
  const [dropActive, setDropActive] = useState(false);
  const [clearArmed, setClearArmed] = useState(false);
  const [refGlyph, setRefGlyph] = useState('n');
  const [targetGlyphs, setTargetGlyphs] = useState('uvwxyz');
  const svgInputRef = useRef<HTMLInputElement | null>(null);
  const clearTimerRef = useRef<number | null>(null);

  const filledTotal = Object.keys(glyphs).length;
  const pctTotal = GLYPH_DEFS.length ? Math.min(100, Math.round((filledTotal / GLYPH_DEFS.length) * 100)) : 0;
  const visibleDefs = category === 'all' ? GLYPH_DEFS : GLYPH_DEFS.filter(d => d.category === category);

  const handleClearClick = () => {
    if (clearArmed) {
      if (clearTimerRef.current) window.clearTimeout(clearTimerRef.current);
      setClearArmed(false);
      onClearAllGlyphs();
    } else {
      setClearArmed(true);
      clearTimerRef.current = window.setTimeout(() => setClearArmed(false), 3500);
    }
  };

  return (
    <section className="flex-1 flex flex-col p-4 gap-3.5 max-w-[1440px] w-full mx-auto">
      {/* Top Bento Row: Bulk SVG Dropzone + Progress & Actions */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5">
        <div
          onClick={() => svgInputRef.current?.click()}
          onDragEnter={e => { e.preventDefault(); setDropActive(true); }}
          onDragOver={e => { e.preventDefault(); setDropActive(true); }}
          onDragLeave={e => { e.preventDefault(); setDropActive(false); }}
          onDrop={e => {
            e.preventDefault();
            setDropActive(false);
            if (e.dataTransfer.files?.length) onImportBulkSvg(e.dataTransfer.files);
          }}
          className={`lg:col-span-2 saas-card cursor-pointer rounded-2xl border border-dashed border-white/[0.14] hover:border-violet-400/60 px-4 py-3.5 transition-[border-color,background-color] duration-150 flex items-center justify-between gap-4 ${
            dropActive ? 'drop-active' : ''
          }`}
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-violet-500/14 border border-violet-400/25 flex items-center justify-center text-violet-300 shrink-0">
              <Upload className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-zinc-100 tracking-tight">
                Bulk Import File .SVG &amp; Script Illustrator
              </p>
              <p className="text-xs text-zinc-400 mt-0.5 truncate">
                Mendukung <code className="font-mono text-zinc-200">upper_A.svg</code>,{' '}
                <code className="font-mono text-zinc-200">uppercase_B.svg</code>,{' '}
                <code className="font-mono text-zinc-200">lower_a.svg</code>,{' '}
                <code className="font-mono text-violet-300">lig_fi.svg</code> — atau Full-Sheet{' '}
                <code className="font-mono text-[#bef264]">uppercase.svg</code> (otomatis ke Tab 1 Lossless!).
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              id="btnDownloadIllustratorJsx"
              type="button"
              onClick={e => {
                e.stopPropagation();
                downloadIllustratorJsxScript();
              }}
              className="pressable h-8 px-3 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.12] text-xs font-medium text-zinc-200 flex items-center gap-1.5 cursor-pointer"
              title="Unduh Export_Glyphs_From_Sheet.jsx untuk Adobe Illustrator (File -> Scripts -> Other Script...)"
            >
              <FileCode2 className="w-3.5 h-3.5 text-[#a3e635]" />
              <span className="hidden sm:inline">Script Illustrator (.jsx)</span>
            </button>
            <span className="pressable h-8 px-3.5 rounded-full bg-white text-zinc-950 text-xs font-semibold flex items-center">
              Pilih SVG
            </span>
          </div>
          <input
            ref={svgInputRef}
            type="file"
            accept=".svg,image/svg+xml"
            multiple
            className="hidden"
            onChange={e => {
              if (e.target.files?.length) onImportBulkSvg(e.target.files);
              e.target.value = '';
            }}
          />
        </div>

        {/* Progress & Quick Actions Card */}
        <div className="saas-card rounded-2xl p-3.5 flex flex-col justify-between gap-2.5">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-zinc-400 font-medium">Progres Karakter</span>
              <div className="flex items-center gap-1.5 font-mono">
                <span className="text-zinc-100 font-semibold tabular-nums">
                  {filledTotal}/{GLYPH_DEFS.length}
                </span>
                <span
                  className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold tabular-nums ${
                    pctTotal >= 35
                      ? 'bg-[#a3e635] text-zinc-950'
                      : 'bg-white/[0.08] text-zinc-300'
                  }`}
                >
                  {pctTotal}%
                </span>
              </div>
            </div>
            <div className="h-1.5 w-full rounded-full bg-white/[0.07] overflow-hidden">
              <div
                className="h-full rounded-full bg-[#a3e635] transition-[width] duration-300"
                style={{ width: `${pctTotal}%` }}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              id="btnSmartSynthSymbols"
              type="button"
              onClick={onGeneratePunct}
              className="pressable h-8 px-2.5 rounded-xl bg-[#a3e635]/14 hover:bg-[#a3e635]/24 border border-[#a3e635]/30 text-[11px] font-semibold text-[#bef264] flex items-center justify-center gap-1.5 cursor-pointer"
              title="Rakit otomatis tanda baca & simbol Pro yang kosong dari bentuk glyph font Anda"
            >
              <Sparkles className="w-3 h-3" />
              <span>Auto-Simbol</span>
            </button>
            <button
              id="btnMergeAllOverlaps"
              type="button"
              onClick={onMergeAllOverlaps}
              className="pressable h-8 px-2.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.09] text-[11px] font-medium text-zinc-200 flex items-center justify-center gap-1.5 cursor-pointer"
              title="Satukan semua shape bertabrakan (Boolean Union / Remove Overlap) di seluruh glyph"
            >
              <Layers className="w-3 h-3 text-violet-400" />
              <span>Merge Overlap</span>
            </button>
            <button
              type="button"
              onClick={onAutoSpaceAll}
              className="pressable h-8 px-2.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.09] text-[11px] font-medium text-zinc-200 flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <MoveHorizontal className="w-3 h-3 text-zinc-400" />
              <span>Auto-Space</span>
            </button>
            <button
              type="button"
              onClick={handleClearClick}
              className={`pressable h-8 px-2.5 rounded-xl border text-[11px] font-medium flex items-center justify-center gap-1.5 cursor-pointer ${
                clearArmed
                  ? 'bg-rose-500 text-white border-rose-400 font-semibold'
                  : 'bg-rose-500/[0.09] hover:bg-rose-500/20 border-rose-500/25 text-rose-300'
              }`}
            >
              {clearArmed ? <AlertTriangle className="w-3 h-3" /> : <Trash2 className="w-3 h-3" />}
              <span>{clearArmed ? 'Konfirmasi' : 'Hapus Semua'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Compact Batch Scale Match Strip */}
      <div className="saas-card rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-xl bg-white/[0.05] border border-white/[0.09] flex items-center justify-center text-violet-300 shrink-0">
            <Scale className="w-4 h-4" />
          </div>
          <div>
            <p className="text-xs font-semibold text-zinc-100">Samakan Tinggi &amp; Skala Glyph</p>
            <p className="text-[11px] text-zinc-400">
              Sesuaikan ukuran target secara proporsional dari baseline terhadap glyph referensi.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <label className="text-zinc-400 flex items-center gap-1.5">
            <span>Ref</span>
            <input
              type="text"
              value={refGlyph}
              maxLength={2}
              onChange={e => setRefGlyph(e.target.value)}
              className="w-10 h-8 bg-[#09090b] border border-white/[0.1] focus:border-violet-400/60 rounded-lg px-2 font-mono text-center text-white font-bold outline-none"
            />
          </label>
          <label className="text-zinc-400 flex items-center gap-1.5">
            <span>Target</span>
            <input
              type="text"
              value={targetGlyphs}
              onChange={e => setTargetGlyphs(e.target.value)}
              className="w-32 h-8 bg-[#09090b] border border-white/[0.1] focus:border-violet-400/60 rounded-lg px-2.5 font-mono text-zinc-100 outline-none"
            />
          </label>
          <button
            type="button"
            onClick={() => onBatchMatchScale(refGlyph, targetGlyphs)}
            className="pressable h-8 px-3.5 rounded-full bg-white hover:bg-zinc-200 text-xs font-semibold text-zinc-950 cursor-pointer"
          >
            Samakan Skala
          </button>
        </div>
      </div>

      {/* Clipboard Active Strip */}
      {clipboardKey && (
        <div
          id="glyphClipboardBanner"
          className="rounded-2xl bg-violet-500/[0.12] border border-violet-400/35 px-4 py-2.5 flex items-center gap-2.5 text-xs text-zinc-200"
        >
          <ClipboardCheck className="w-4 h-4 text-[#a3e635] shrink-0" />
          <span>
            Clipboard aktif: glyph <strong className="font-mono text-white">&quot;{clipboardKey}&quot;</strong> — klik{' '}
            <strong className="text-[#bef264]">Paste</strong> pada slot kosong mana pun untuk menyalin.
          </span>
        </div>
      )}

      {/* Segmented Category Filter Pills */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
        <div className="inline-flex items-center bg-[#121216] border border-white/[0.08] rounded-full p-1 gap-0.5">
          {CATEGORIES.map(c => {
            const defs = c.id === 'all' ? GLYPH_DEFS : GLYPH_DEFS.filter(d => d.category === c.id);
            const filled = defs.filter(d => !!glyphs[d.key]).length;
            const complete = defs.length > 0 && filled === defs.length;
            const active = category === c.id;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => setCategory(c.id)}
                className={`pressable h-7 px-3 rounded-full text-xs font-medium flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-white text-zinc-950 font-semibold shadow-sm'
                    : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.05]'
                }`}
              >
                {complete && (
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      active ? 'bg-[#65a30d]' : 'bg-[#a3e635]'
                    }`}
                  />
                )}
                <span>{c.label}</span>
                <span
                  className={`font-mono text-[10px] tabular-nums ${
                    active ? 'text-zinc-600' : 'text-zinc-500'
                  }`}
                >
                  {filled}/{defs.length}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Glyph Bento Grid */}
      <div id="glyphGrid" className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 xl:grid-cols-10 gap-2.5 pb-8">
        {visibleDefs.map(def => {
          const g = glyphs[def.key];
          const svg = g ? getMiniSvgViewBox(g, meta) : null;
          const nodes = g ? countNodes(g.contours) : 0;
          const bez = g ? hasBezierCurves(g.contours) : false;
          const uniText = def.unicode
            ? 'U+' + def.unicode.toString(16).toUpperCase().padStart(4, '0')
            : def.category === 'ligatures'
              ? 'LIGA'
              : '';

          return (
            <div
              key={def.key}
              data-glyph-key={def.key}
              className={`rounded-2xl border p-2.5 flex flex-col justify-between transition-[border-color,background-color] duration-150 ${
                g
                  ? 'border-white/[0.09] bg-[#121216] hover:border-violet-400/50'
                  : 'border-white/[0.05] bg-[#0c0c10] hover:border-white/[0.14]'
              }`}
            >
              <div className="flex items-center justify-between text-[10px] font-mono">
                <span className="text-zinc-500">{uniText}</span>
                {g ? (
                  <span className="inline-flex items-center gap-1 text-zinc-400">
                    {bez && <Spline className="w-2.5 h-2.5 text-violet-400" />}
                    <span className="text-[#a3e635] tabular-nums">{nodes}n</span>
                  </span>
                ) : (
                  <span className="text-[9px] text-zinc-700">kosong</span>
                )}
              </div>

              <div
                onClick={() => (g ? onOpenGlyphInEditor(def.key) : onAddEmptyGlyph(def.key))}
                className="h-16 my-1 flex items-center justify-center cursor-pointer"
                title={g ? `Edit "${def.label}" di Node Editor` : `Tambah "${def.label}" di Node Editor`}
              >
                {svg ? (
                  <svg viewBox={svg.viewBox} className="w-full h-full">
                    <path d={svg.d} fill="#f4f4f5" fillRule="nonzero" />
                  </svg>
                ) : (
                  <span className="text-xl font-mono text-zinc-700 hover:text-zinc-300 transition-colors select-none">
                    {def.label}
                  </span>
                )}
              </div>

              <div className="flex items-center justify-between text-[11px] font-mono pt-1.5 border-t border-white/[0.06]">
                <span className="font-semibold text-zinc-200 truncate max-w-[44px]">{def.label}</span>
                <div className="flex items-center gap-0.5">
                  {g ? (
                    <>
                      <button
                        type="button"
                        onClick={() => onCopyGlyph(def.key)}
                        className={`pressable w-5 h-5 rounded-md flex items-center justify-center cursor-pointer ${
                          clipboardKey === def.key
                            ? 'bg-[#a3e635]/20 text-[#a3e635]'
                            : 'text-zinc-500 hover:text-zinc-200 hover:bg-white/[0.08]'
                        }`}
                        title={`Copy glyph "${def.label}"`}
                      >
                        {clipboardKey === def.key ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenGlyphInEditor(def.key)}
                        className="pressable w-5 h-5 rounded-md text-zinc-400 hover:text-violet-300 hover:bg-violet-500/15 flex items-center justify-center cursor-pointer"
                        title={`Edit "${def.label}"`}
                      >
                        <PenTool className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteGlyph(def.key)}
                        className="pressable w-5 h-5 rounded-md text-zinc-500 hover:text-rose-400 hover:bg-rose-500/15 flex items-center justify-center cursor-pointer"
                        title="Hapus"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </>
                  ) : (
                    <>
                      {clipboardKey && (
                        <button
                          type="button"
                          onClick={() => onPasteGlyph(def.key)}
                          className="pressable px-1.5 py-0.5 rounded-full bg-[#a3e635]/18 hover:bg-[#a3e635]/30 border border-[#a3e635]/35 text-[10px] font-semibold text-[#bef264] cursor-pointer"
                          title={`Paste "${clipboardKey}" ke "${def.label}"`}
                        >
                          Paste
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onAddEmptyGlyph(def.key)}
                        className="pressable px-1.5 py-0.5 rounded-full bg-white/[0.05] hover:bg-white/[0.12] border border-white/[0.08] text-[10px] font-medium text-zinc-300 flex items-center gap-0.5 cursor-pointer"
                        title={`Tambah "${def.label}"`}
                      >
                        <Plus className="w-2.5 h-2.5" />
                        <span>Add</span>
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
