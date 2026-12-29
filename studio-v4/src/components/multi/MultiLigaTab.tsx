import React, { useRef, useState } from 'react';
import {
  Check,
  Globe,
  Link2,
  PenTool,
  Plus,
  Trash2,
  Upload,
  X,
  Zap
} from 'lucide-react';
import type { FontMeta, GlyphData } from '../../types/studio';
import { countNodes, getMiniSvgViewBox } from '../../engine/geometry';
import { DEFAULT_LIGATURES, GLYPH_DEFS } from '../../engine/registry';

interface MultiLigaTabProps {
  glyphs: Record<string, GlyphData>;
  meta: FontMeta;
  registryVersion: number;
  onRunAutoMultilingual: (gap: number, scalePct: number) => void;
  onOpenLigaturePngImporter: () => void;
  onAddCustomLigature: (seq: string) => void;
  onRemoveCustomLigature: (key: string) => void;
  onAutoAssembleLigature: (key: string) => void;
  onUploadLigatureSvg: (key: string, file: File) => void;
  onOpenGlyphInEditor: (key: string) => void;
  onDeleteGlyph: (key: string) => void;
}

export const MultiLigaTab: React.FC<MultiLigaTabProps> = ({
  glyphs,
  meta,
  onRunAutoMultilingual,
  onOpenLigaturePngImporter,
  onAddCustomLigature,
  onRemoveCustomLigature,
  onAutoAssembleLigature,
  onUploadLigatureSvg,
  onOpenGlyphInEditor,
  onDeleteGlyph
}) => {
  const [accGap, setAccGap] = useState(55);
  const [accScale, setAccScale] = useState(100);
  const [newLigSeq, setNewLigSeq] = useState('');
  const pendingKeyRef = useRef<string | null>(null);
  const svgInputRef = useRef<HTMLInputElement | null>(null);

  const multiDefs = GLYPH_DEFS.filter(d => d.category === 'multi');
  const multiFilled = multiDefs.filter(d => !!glyphs[d.key]).length;
  const ligDefs = GLYPH_DEFS.filter(d => d.category === 'ligatures');
  const ligFilled = ligDefs.filter(d => !!glyphs[d.key]).length;

  return (
    <section className="flex-1 p-4 md:p-6 max-w-6xl w-full mx-auto space-y-5">
      {/* 1. Auto-Multilingual Bento Card */}
      <div className="saas-card rounded-3xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-violet-500/14 border border-violet-400/25 flex items-center justify-center text-violet-300 shrink-0">
              <Globe className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm sm:text-base font-semibold text-white tracking-tight">
                  Auto-Multilingual Komersial
                </h2>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold tabular-nums ${
                    multiFilled > 0
                      ? 'bg-[#a3e635] text-zinc-950'
                      : 'bg-white/[0.06] text-zinc-400'
                  }`}
                >
                  {multiFilled}/{multiDefs.length} siap
                </span>
              </div>
              <p className="text-xs text-zinc-400 mt-1 leading-relaxed max-w-2xl">
                Rakit otomatis karakter Eropa Barat, Tengah, Nordik, Turki, Polandia, Slovakia, Macron &amp; Envato Extended (
                <code className="font-mono text-zinc-200">À–Å Æ Œ ß Ğ İ Ş Ą Ę Ĺ Ľ Ń Ŕ Ţ Ā Ē Ī Ō Ū</code>) dari huruf dasar Anda.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onRunAutoMultilingual(accGap, accScale)}
            className="saas-cta h-9 px-4 rounded-full text-xs font-semibold flex items-center gap-2 cursor-pointer shrink-0"
          >
            <Globe className="w-3.5 h-3.5" />
            <span>Generate {multiDefs.length} Karakter</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-[#09090b] p-4 rounded-2xl border border-white/[0.08]">
          <div>
            <div className="flex justify-between text-xs mb-1.5">
              <span className="text-zinc-300">Jarak Vertikal Aksen (Y-Gap)</span>
              <span className="font-mono text-violet-300 tabular-nums">{accGap}</span>
            </div>
            <input
              type="range"
              min={15}
              max={150}
              step={5}
              value={accGap}
              onChange={e => setAccGap(Number(e.target.value))}
              className="w-full"
            />
          </div>
          <div>
            <div className="flex justify-between text-xs mb-1.5">
              <span className="text-zinc-300">Skala Aksen</span>
              <span className="font-mono text-violet-300 tabular-nums">{accScale}%</span>
            </div>
            <input
              type="range"
              min={60}
              max={140}
              step={5}
              value={accScale}
              onChange={e => setAccScale(Number(e.target.value))}
              className="w-full"
            />
          </div>
        </div>
      </div>

      {/* 2. OpenType Ligatures Bento Card */}
      <div className="saas-card rounded-3xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-2xl bg-white/[0.05] border border-white/[0.09] flex items-center justify-center text-zinc-200 shrink-0">
              <Link2 className="w-5 h-5 text-violet-400" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm sm:text-base font-semibold text-white tracking-tight">
                  OpenType Ligatures
                </h2>
                <span className="px-2 py-0.5 rounded-full bg-white/[0.05] border border-white/[0.08] font-mono text-[10px] text-zinc-300">
                  GSUB liga
                </span>
                {ligFilled > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-[#a3e635] text-zinc-950 font-mono text-[10px] font-bold tabular-nums">
                    {ligFilled} aktif
                  </span>
                )}
              </div>
              <p className="text-xs text-zinc-400 mt-1">
                Impor dari Sheet PNG Ligatures, gabungkan otomatis dari huruf dasar, atau unggah SVG khusus.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onOpenLigaturePngImporter}
              className="pressable h-8.5 px-3.5 rounded-full bg-white hover:bg-zinc-200 text-xs font-semibold text-zinc-950 flex items-center gap-1.5 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Impor PNG</span>
            </button>
            <div className="flex items-center gap-1.5 bg-[#09090b] border border-white/[0.09] rounded-full p-1 pl-3">
              <input
                type="text"
                maxLength={8}
                value={newLigSeq}
                onChange={e => setNewLigSeq(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter' && newLigSeq.trim()) {
                    onAddCustomLigature(newLigSeq.trim());
                    setNewLigSeq('');
                  }
                }}
                placeholder="Custom (Th)"
                className="bg-transparent text-xs font-mono text-zinc-100 placeholder:text-zinc-500 w-24 outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  if (newLigSeq.trim()) {
                    onAddCustomLigature(newLigSeq.trim());
                    setNewLigSeq('');
                  }
                }}
                className="saas-cta h-6.5 px-2.5 rounded-full text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                <span>Tambah</span>
              </button>
            </div>
          </div>
        </div>

        <input
          ref={svgInputRef}
          type="file"
          accept=".svg,image/svg+xml"
          className="hidden"
          onChange={e => {
            const f = e.target.files?.[0];
            const k = pendingKeyRef.current;
            pendingKeyRef.current = null;
            if (f && k) onUploadLigatureSvg(k, f);
            e.target.value = '';
          }}
        />

        <div id="ligatureCardsGrid" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {ligDefs.map(def => {
            const g = glyphs[def.key];
            const seq = def.ligatureSeq || def.label;
            const rule = seq.split('').join(' + ') + ' → ' + def.name;
            const nodes = g ? countNodes(g.contours) : 0;
            const canAuto = seq.split('').every(ch => !!glyphs[ch]);
            const isDefault = DEFAULT_LIGATURES.includes(seq);
            const svg = g ? getMiniSvgViewBox(g, meta) : null;

            return (
              <div
                key={def.key}
                className={`rounded-2xl border p-3.5 flex flex-col justify-between gap-2.5 transition-[border-color,background-color] duration-150 ${
                  g
                    ? 'border-violet-400/35 bg-[#15151d]'
                    : 'border-white/[0.08] bg-[#0c0c10]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded-full bg-white/[0.08] font-mono text-xs font-bold text-white">
                        {seq}
                      </span>
                      {g ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#a3e635]/16 border border-[#a3e635]/30 text-[10px] font-mono font-semibold text-[#bef264]">
                          <Check className="w-2.5 h-2.5 stroke-[3]" />
                          {nodes}n
                        </span>
                      ) : (
                        <span className="text-[10px] font-mono text-zinc-500">Kosong</span>
                      )}
                    </div>
                    <p className="text-[10px] font-mono text-zinc-500 mt-1">{rule}</p>
                  </div>
                  {!isDefault && (
                    <button
                      type="button"
                      onClick={() => onRemoveCustomLigature(def.key)}
                      className="pressable w-6 h-6 rounded-full hover:bg-rose-500/20 text-zinc-500 hover:text-rose-300 flex items-center justify-center cursor-pointer"
                      title="Hapus ligature custom"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div
                  onClick={() => g && onOpenGlyphInEditor(def.key)}
                  className="h-24 rounded-xl bg-[#09090b] border border-white/[0.07] flex items-center justify-center p-2 cursor-pointer hover:border-violet-400/45 transition-colors"
                >
                  {svg ? (
                    <svg viewBox={svg.viewBox} className="w-full h-full">
                      <path d={svg.d} fill="#f4f4f5" fillRule="nonzero" />
                    </svg>
                  ) : (
                    <span className="text-3xl font-mono font-bold text-zinc-800 select-none">{seq}</span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => onAutoAssembleLigature(def.key)}
                    className={`pressable flex-1 h-8 px-2.5 rounded-full font-medium border flex items-center justify-center gap-1 cursor-pointer ${
                      canAuto
                        ? 'bg-violet-500/18 hover:bg-violet-500/28 border-violet-400/35 text-violet-200'
                        : 'bg-white/[0.04] border-white/[0.07] text-zinc-500'
                    }`}
                  >
                    <Zap className="w-3 h-3" />
                    <span>Auto-Gabung</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      pendingKeyRef.current = def.key;
                      svgInputRef.current?.click();
                    }}
                    className="pressable h-8 px-2.5 rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-zinc-200 flex items-center gap-1 cursor-pointer"
                  >
                    <Upload className="w-3 h-3" />
                    <span>SVG</span>
                  </button>
                  {g && (
                    <>
                      <button
                        type="button"
                        onClick={() => onOpenGlyphInEditor(def.key)}
                        className="pressable w-8 h-8 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.09] text-zinc-200 flex items-center justify-center cursor-pointer"
                        title="Edit di Node Editor"
                      >
                        <PenTool className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteGlyph(def.key)}
                        className="pressable w-8 h-8 rounded-full bg-rose-500/[0.09] hover:bg-rose-500/20 border border-rose-500/25 text-rose-300 flex items-center justify-center cursor-pointer"
                        title="Kosongkan"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
