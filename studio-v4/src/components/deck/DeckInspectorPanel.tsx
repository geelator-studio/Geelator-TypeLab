import React, { useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Check,
  Dices,
  Image as ImageIcon,
  Layers,
  Move,
  Palette,
  RotateCcw,
  Scan,
  Sparkles,
  Spline,
  Star,
  Target,
  Type,
  Upload
} from 'lucide-react';
import type {
  ColorSwatchRecommendation,
  DeckFontProfile,
  DeckGlobalMeta,
  FillStyleMode,
  FontGenreId,
  FreeTextBlock,
  LightingOverlayKind,
  MockupBlendMode,
  PairingFontOption,
  SlideConfig,
  SlideSpecimenLayout,
  SlideTextLayout,
  TextEffectConfig
} from '../../types/deck';
import {
  generateHeadlineVariantsForSlide,
  type CopyVariantCandidate,
  type HeadlineVariantResult
} from '../../deck/copywritingBank';
import {
  DEFAULT_SLIDE_TEXT_LAYOUT,
  DEFAULT_SPECIMEN_LAYOUT,
  getSlideSpecimenLayout,
  getSlideTextLayout
} from '../../deck/deckRenderer';
import {
  createFreeTextBlock,
  DEFAULT_CENTER_QUAD,
  GENRE_CATALOG,
  MOCKUP_SCENARIOS
} from '../../deck/genreCatalog';
import { ProColorButton } from '../ui/ProColorPicker';

type InspectorSection = 'content' | 'colors' | 'effects' | 'background';

interface DeckInspectorPanelProps {
  slide: SlideConfig;
  globalMeta: DeckGlobalMeta;
  fontProfile: DeckFontProfile;
  pairingFonts: PairingFontOption[];
  swatches: ColorSwatchRecommendation[];
  editingQuad: boolean;
  selectedBlockId: string | null;
  onSelectBlockId: (id: string | null) => void;
  onToggleEditingQuad: () => void;
  onChangeGlobalMeta: (patch: Partial<DeckGlobalMeta>) => void;
  onApplyGenreThemeToDeck: (genre: FontGenreId) => void;
  onUpdateSlide: (patch: Partial<SlideConfig>) => void;
  onUpdateTextLayout: (patch: Partial<SlideTextLayout>) => void;
  onUpdateSpecimenLayout: (patch: Partial<SlideSpecimenLayout>) => void;
  onUpdateEffects: (patch: Partial<TextEffectConfig>) => void;
  onApplyEffectsToAllHeadlines: () => void;
  onRandomizeSlideCopy: () => void;
  onApplyCopyVariant: (variant: CopyVariantCandidate, addAsExtraBlock: boolean) => void;
  onChangeMockupScenario: (scenarioId: string) => void;
  onApplySwatch: (swatch: ColorSwatchRecommendation, applyAll: boolean) => void;
  onUploadSlideBackground: (file: File) => void;
  onClearSlideBackground: () => void;
  onApplyBgOverlayToAllSlides: () => void;
  onUploadCustomPairingFont: (file: File) => void;
}

export const DeckInspectorPanel: React.FC<DeckInspectorPanelProps> = ({
  slide,
  globalMeta,
  fontProfile,
  pairingFonts,
  swatches,
  editingQuad,
  selectedBlockId,
  onSelectBlockId,
  onToggleEditingQuad,
  onChangeGlobalMeta,
  onApplyGenreThemeToDeck,
  onUpdateSlide,
  onUpdateTextLayout,
  onUpdateSpecimenLayout,
  onUpdateEffects,
  onApplyEffectsToAllHeadlines,
  onRandomizeSlideCopy,
  onApplyCopyVariant,
  onChangeMockupScenario,
  onApplySwatch,
  onUploadSlideBackground,
  onClearSlideBackground,
  onApplyBgOverlayToAllSlides,
  onUploadCustomPairingFont
}) => {
  const [tab, setTab] = useState<InspectorSection>('content');
  const [variantsResult, setVariantsResult] = useState<HeadlineVariantResult | null>(null);
  const bgFileRef = useRef<HTMLInputElement | null>(null);
  const pairingFileRef = useRef<HTMLInputElement | null>(null);

  const extraBlocks = slide.extraBlocks || [];

  const handleAddFreeBlock = (preset: 'display' | 'slogan' | 'kicker' | 'quote' | 'credit') => {
    const blk = createFreeTextBlock(preset, extraBlocks.length + 1);
    onUpdateSlide({ extraBlocks: [...extraBlocks, blk] });
    onSelectBlockId(blk.id);
  };

  const handleUpdateFreeBlock = (id: string, patch: Partial<FreeTextBlock>) => {
    onUpdateSlide({
      extraBlocks: extraBlocks.map(b => (b.id === id ? { ...b, ...patch } : b))
    });
  };

  const handleDeleteFreeBlock = (id: string) => {
    onUpdateSlide({
      extraBlocks: extraBlocks.filter(b => b.id !== id)
    });
    if (selectedBlockId === id) onSelectBlockId(null);
  };

  const genreDef = GENRE_CATALOG[globalMeta.genre];
  const recommendedScenarioIds = genreDef.recommendedScenarios;
  const otherScenarioIds = Object.keys(MOCKUP_SCENARIOS).filter(
    id => !recommendedScenarioIds.includes(id)
  );

  const sansFonts = pairingFonts.filter(f => f.category === 'sans');
  const serifFonts = pairingFonts.filter(f => f.category === 'serif');
  const customFonts = pairingFonts.filter(f => f.category === 'custom');
  const textLayout = getSlideTextLayout(slide);
  const specimenLayout = getSlideSpecimenLayout(slide);
  const isBlankSlide = slide.kind === 'blank';
  const isSpecimenSlide =
    slide.kind === 'charset' ||
    slide.kind === 'numsym' ||
    slide.kind === 'numsym-liga' ||
    slide.kind === 'ligatures' ||
    slide.kind === 'multilingual';
  const supportsFreeTextPosition =
    slide.kind === 'cover' ||
    slide.kind === 'editorial' ||
    slide.kind === 'mockup' ||
    slide.kind === 'thankyou';

  const currentMultiCharsList =
    specimenLayout.customMultilingualChars !== null && specimenLayout.customMultilingualChars !== undefined
      ? Array.from(specimenLayout.customMultilingualChars).filter(ch => !/\s/.test(ch))
      : fontProfile.multilingualChars.slice(0, 48);

  const toggleMultilingualChar = (ch: string) => {
    const exists = currentMultiCharsList.includes(ch);
    const nextList = exists
      ? currentMultiCharsList.filter(c => c !== ch)
      : [...currentMultiCharsList, ch];
    onUpdateSpecimenLayout({ customMultilingualChars: nextList.join(' ') });
  };

  return (
    <aside className="w-full lg:w-[355px] xl:w-[380px] shrink-0 bg-[#0d0d11] border-t lg:border-t-0 lg:border-l border-white/[0.08] flex flex-col max-h-full overflow-hidden">
      {/* 4 Segmented Sub-Tabs */}
      <div className="p-2.5 bg-[#0a0a0e] border-b border-white/[0.07]">
        <div className="grid grid-cols-4 gap-0.5 bg-[#121218] border border-white/[0.08] rounded-full p-1">
          {([
            ['content', 'Teks', Type],
            ['colors', 'Swatch', Palette],
            ['effects', 'Efek', Sparkles],
            ['background', 'BG', Layers]
          ] as Array<[InspectorSection, string, React.ComponentType<{ className?: string }>]>).map(
            ([id, lbl, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`pressable h-7 px-1.5 rounded-full text-[11px] font-medium flex items-center justify-center gap-1 cursor-pointer ${
                  tab === id
                    ? 'bg-white text-zinc-950 font-semibold shadow-sm'
                    : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.05]'
                }`}
              >
                <Icon className="w-3 h-3 shrink-0" />
                <span>{lbl}</span>
              </button>
            )
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-3.5 space-y-3 text-xs">
        {/* TAB 1: CONTENT, GENRE, PAIRING & MOCKUP RECOMMENDER */}
        {tab === 'content' && (
          <>
            {/* Genre & Auto-Recommendation */}
            <div className="saas-card rounded-2xl p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  Genre &amp; Karakter
                </span>
                <span className="px-2 py-0.5 rounded-full bg-[#a3e635]/15 border border-[#a3e635]/30 text-[10px] font-mono font-semibold text-[#bef264]">
                  {GENRE_CATALOG[fontProfile.recommendedGenre].label.split(' ')[0]}
                </span>
              </div>
              <select
                value={globalMeta.genre}
                onChange={e => onChangeGlobalMeta({ genre: e.target.value as FontGenreId })}
                className="w-full h-9 bg-[#09090b] border border-white/[0.1] focus:border-violet-400/60 rounded-xl px-2.5 text-xs text-zinc-100 outline-none"
              >
                {Object.values(GENRE_CATALOG).map(g => (
                  <option key={g.id} value={g.id} className="bg-[#09090b]">
                    {g.label} {g.id === fontProfile.recommendedGenre ? '★ (Cocok)' : ''}
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-zinc-400 leading-snug">{genreDef.shortDesc}</p>
              <button
                type="button"
                onClick={() => onApplyGenreThemeToDeck(globalMeta.genre)}
                className="saas-cta w-full h-8 px-3 rounded-full text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Terapkan Tema Genre ke Deck</span>
              </button>
            </div>

            {/* Smart Mockup Scenario Recommender */}
            {slide.kind === 'mockup' && (
              <div className="saas-card rounded-2xl p-3.5 space-y-2.5">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-300">
                  <Target className="w-3.5 h-3.5 text-violet-400" />
                  <span>Skenario Mockup ({genreDef.label.split('&')[0].trim()})</span>
                </div>
                <div className="grid grid-cols-1 gap-1.5">
                  {recommendedScenarioIds.map(scId => {
                    const sc = MOCKUP_SCENARIOS[scId];
                    if (!sc) return null;
                    const active = slide.mockup.scenarioId === scId;
                    return (
                      <button
                        key={scId}
                        type="button"
                        onClick={() => onChangeMockupScenario(scId)}
                        className={`pressable text-left px-3 py-2 rounded-xl border text-[11px] cursor-pointer flex items-center justify-between gap-2 ${
                          active
                            ? 'bg-[#a3e635]/15 border-[#a3e635]/45 text-white font-semibold'
                            : 'bg-[#09090b] border-white/[0.08] text-zinc-300 hover:border-white/[0.18]'
                        }`}
                      >
                        <span className="flex items-center gap-1.5 truncate">
                          <Star className={`w-3 h-3 shrink-0 ${active ? 'text-[#a3e635] fill-[#a3e635]' : 'text-zinc-500'}`} />
                          <span className="truncate">{sc.label}</span>
                        </span>
                        <span className="text-[10px] text-zinc-500 shrink-0">{sc.categoryLabel}</span>
                      </button>
                    );
                  })}
                </div>

                <details className="pt-1">
                  <summary className="text-[11px] text-zinc-400 hover:text-zinc-200 cursor-pointer">
                    Skenario lainnya ({otherScenarioIds.length})…
                  </summary>
                  <div className="grid grid-cols-1 gap-1 mt-2 max-h-40 overflow-y-auto pr-1">
                    {otherScenarioIds.map(scId => {
                      const sc = MOCKUP_SCENARIOS[scId];
                      if (!sc) return null;
                      const active = slide.mockup.scenarioId === scId;
                      return (
                        <button
                          key={scId}
                          type="button"
                          onClick={() => onChangeMockupScenario(scId)}
                          className={`pressable text-left px-2.5 py-1.5 rounded-xl border text-[11px] cursor-pointer ${
                            active
                              ? 'bg-[#a3e635]/15 border-[#a3e635]/45 text-white font-semibold'
                              : 'bg-[#09090b] border-white/[0.07] text-zinc-300 hover:bg-white/[0.06]'
                          }`}
                        >
                          {sc.label}
                        </button>
                      );
                    })}
                  </div>
                </details>
              </div>
            )}

            {/* Blank Slide Banner OR Standard Template Text Card */}
            {isBlankSlide ? (
              <div className="saas-card rounded-2xl p-3.5 space-y-1.5 border-[#a3e635]/30">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#bef264]">
                  Slide Kosong (Tanpa Template)
                </div>
                <p className="text-[11px] text-zinc-400 leading-relaxed">
                  Kanvas bebas tanpa template bawaan. Tambahkan <strong>Judul</strong>, <strong>Slogan</strong>, <strong>Quote</strong>, atau <strong>Kicker</strong> sendiri lewat <strong>Blok Teks Bebas</strong> di bawah, lalu geser langsung di kanvas.
                </p>
              </div>
            ) : !isSpecimenSlide ? (
            /* Slide Editable Text + Unlimited Copy Bank & /headline-variants 5-Candidate Picker */
            <div className="saas-card rounded-2xl p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  Teks Slide
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={onRandomizeSlideCopy}
                    className="pressable h-7 px-2.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-[11px] font-medium text-zinc-200 flex items-center gap-1 cursor-pointer"
                    title="Acak judul lintas bahasa & slogan Inggris tak terbatas sesuai genre"
                  >
                    <Dices className="w-3 h-3 text-violet-400" />
                    <span>Acak</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setVariantsResult(
                        generateHeadlineVariantsForSlide(slide.kind, globalMeta, fontProfile)
                      )
                    }
                    className="pressable h-7 px-2.5 rounded-full bg-violet-500/20 hover:bg-violet-500/30 border border-violet-400/40 text-[11px] font-semibold text-violet-200 flex items-center gap-1 cursor-pointer"
                    title="Buat 5 variasi copy multi-angle ber-Fact Lock (/headline-variants)"
                  >
                    <Sparkles className="w-3 h-3 text-[#a3e635]" />
                    <span>5 Variasi</span>
                  </button>
                </div>
              </div>

              {/* /headline-variants 5-Candidate Drawer */}
              {variantsResult && (
                <div className="bg-[#09090b] border border-violet-400/35 rounded-2xl p-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[10px] font-bold text-violet-300">
                      /headline-variants · 5 Angle Fact-Locked
                    </span>
                    <button
                      type="button"
                      onClick={() => setVariantsResult(null)}
                      className="text-[10px] text-zinc-400 hover:text-white cursor-pointer"
                    >
                      ✕
                    </button>
                  </div>
                  <div className="text-[10px] font-mono text-[#bef264] bg-[#a3e635]/10 border border-[#a3e635]/25 rounded-xl px-2 py-1">
                    ✓ {variantsResult.factLockSummary}
                  </div>
                  <div className="space-y-1.5 max-h-60 overflow-y-auto pr-0.5">
                    {variantsResult.candidates.map(cand => {
                      const isWinner = cand.id === variantsResult.strongestId;
                      return (
                        <div
                          key={cand.id}
                          className={`rounded-xl border p-2 space-y-1 ${
                            isWinner
                              ? 'bg-[#a3e635]/[0.07] border-[#a3e635]/45'
                              : 'bg-[#121216] border-white/[0.08]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded-full bg-violet-500/20 text-violet-200">
                              {cand.angleLabel}
                            </span>
                            {isWinner && (
                              <span className="text-[9px] font-bold text-[#a3e635]">
                                ★ Pilihan Terkuat
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] font-bold text-white leading-tight">
                            {cand.headline}
                          </div>
                          <div className="text-[10px] text-zinc-300 leading-snug">
                            {cand.subheadline}
                          </div>
                          <div className="flex items-center gap-1 pt-1">
                            <button
                              type="button"
                              onClick={() => onApplyCopyVariant(cand, false)}
                              className="pressable flex-1 py-1 rounded-full bg-white text-zinc-950 text-[10px] font-bold cursor-pointer"
                            >
                              Pakai ke Slide
                            </button>
                            <button
                              type="button"
                              onClick={() => onApplyCopyVariant(cand, true)}
                              className="pressable px-2.5 py-1 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-[10px] font-medium text-zinc-200 cursor-pointer"
                              title="Tambahkan sebagai blok teks baru tanpa menimpa judul utama"
                            >
                              + Blok Baru
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <div className="text-[9px] text-zinc-500 leading-snug">
                    {variantsResult.accuracyNote}
                  </div>
                </div>
              )}

              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">
                  Judul Utama (<code className="text-violet-300">{'{{fontName}}'}</code>)
                </label>
                <textarea
                  rows={2}
                  value={slide.headline}
                  onChange={e => onUpdateSlide({ headline: e.target.value })}
                  className="w-full bg-[#09090b] border border-white/[0.09] focus:border-violet-400/60 rounded-xl px-2.5 py-1.5 text-xs text-zinc-100 outline-none resize-y"
                />
              </div>

              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">
                  Sub-Judul / Quote
                </label>
                <textarea
                  rows={3}
                  value={slide.subheadline}
                  onChange={e => onUpdateSlide({ subheadline: e.target.value })}
                  className="w-full bg-[#09090b] border border-white/[0.09] focus:border-violet-400/60 rounded-xl px-2.5 py-1.5 text-xs text-zinc-100 outline-none resize-y"
                />
              </div>

              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">
                  Badge (<code className="text-violet-300">{'{{studioName}}'}</code>)
                </label>
                <input
                  type="text"
                  value={slide.badgeText}
                  onChange={e => onUpdateSlide({ badgeText: e.target.value })}
                  className="w-full h-8 bg-[#09090b] border border-white/[0.09] focus:border-violet-400/60 rounded-xl px-2.5 text-xs text-zinc-100 outline-none"
                />
              </div>

              {slide.kind === 'cover' && (
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">
                    Pills Fitur Bawah (pisah <code>·</code>)
                  </label>
                  <input
                    type="text"
                    value={globalMeta.featurePills}
                    onChange={e => onChangeGlobalMeta({ featurePills: e.target.value })}
                    className="w-full h-8 bg-[#09090b] border border-white/[0.09] focus:border-violet-400/60 rounded-xl px-2.5 text-xs text-zinc-100 outline-none"
                  />
                </div>
              )}
            </div>
            ) : null}

            {/* SPECIMEN SPACING & CUSTOM MULTILINGUAL CHARACTERS EDITOR */}
            {isSpecimenSlide && (
              <div className="saas-card rounded-2xl p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-violet-300">
                    Jarak &amp; Skala Specimen
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSpecimenLayout({
                        colGapScale: DEFAULT_SPECIMEN_LAYOUT.colGapScale,
                        rowGapScale: DEFAULT_SPECIMEN_LAYOUT.rowGapScale,
                        sectionGapScale: DEFAULT_SPECIMEN_LAYOUT.sectionGapScale,
                        glyphScale: DEFAULT_SPECIMEN_LAYOUT.glyphScale,
                        showSectionLabels: DEFAULT_SPECIMEN_LAYOUT.showSectionLabels
                      })
                    }
                    className="text-[10px] text-zinc-400 hover:text-white flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-2.5 h-2.5" />
                    <span>Reset</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <div className="flex justify-between text-[10px] mb-1">
                      <span className="text-zinc-400">Jarak Horizontal</span>
                      <span className="font-mono text-violet-300 tabular-nums">
                        {Math.round(specimenLayout.colGapScale * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.5}
                      max={1.12}
                      step={0.02}
                      value={specimenLayout.colGapScale}
                      onChange={e => onUpdateSpecimenLayout({ colGapScale: Number(e.target.value) })}
                      className="w-full"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[10px] mb-1">
                      <span className="text-zinc-400">Jarak Baris (Vertikal)</span>
                      <span className="font-mono text-violet-300 tabular-nums">
                        {Math.round(specimenLayout.rowGapScale * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.55}
                      max={1.6}
                      step={0.03}
                      value={specimenLayout.rowGapScale}
                      onChange={e => onUpdateSpecimenLayout({ rowGapScale: Number(e.target.value) })}
                      className="w-full"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <div className="flex justify-between text-[10px] mb-1">
                      <span className="text-zinc-400">Jarak Antar Bagian</span>
                      <span className="font-mono text-[#bef264] tabular-nums">
                        {Math.round(specimenLayout.sectionGapScale * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.25}
                      max={2.0}
                      step={0.05}
                      value={specimenLayout.sectionGapScale}
                      onChange={e => onUpdateSpecimenLayout({ sectionGapScale: Number(e.target.value) })}
                      className="w-full"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[10px] mb-1">
                      <span className="text-zinc-400">Ukuran Huruf</span>
                      <span className="font-mono text-violet-300 tabular-nums">
                        {Math.round(specimenLayout.glyphScale * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.5}
                      max={1.6}
                      step={0.04}
                      value={specimenLayout.glyphScale}
                      onChange={e => onUpdateSpecimenLayout({ glyphScale: Number(e.target.value) })}
                      className="w-full"
                    />
                  </div>
                </div>

                <label className="flex items-center justify-between text-[11px] text-zinc-300 pt-1 border-t border-white/[0.06] cursor-pointer">
                  <span>Tampilkan Label Bagian (UPPERCASE / NUMERALS)</span>
                  <input
                    type="checkbox"
                    checked={specimenLayout.showSectionLabels}
                    onChange={e => onUpdateSpecimenLayout({ showSectionLabels: e.target.checked })}
                    className="accent-[#a3e635]"
                  />
                </label>

                {/* Custom Multilingual Character & Sample Words Editor */}
                {slide.kind === 'multilingual' && (
                  <div className="pt-2.5 border-t border-white/[0.08] space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-[#bef264]">
                        Edit Huruf Multilingual ({currentMultiCharsList.length})
                      </span>
                      <div className="flex items-center gap-1.5 text-[10px]">
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateSpecimenLayout({
                              customMultilingualChars: fontProfile.multilingualChars.join(' ')
                            })
                          }
                          className="text-violet-300 hover:text-white cursor-pointer"
                        >
                          Semua ({fontProfile.multilingualChars.length})
                        </button>
                        <span className="text-zinc-600">·</span>
                        <button
                          type="button"
                          onClick={() => onUpdateSpecimenLayout({ customMultilingualChars: '' })}
                          className="text-rose-300 hover:text-rose-200 cursor-pointer"
                        >
                          Kosongkan
                        </button>
                        <span className="text-zinc-600">·</span>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateSpecimenLayout({
                              customMultilingualChars: null,
                              customMultilingualWords: null
                            })
                          }
                          className="text-zinc-400 hover:text-white cursor-pointer"
                        >
                          Auto
                        </button>
                      </div>
                    </div>

                    <textarea
                      rows={3}
                      value={
                        specimenLayout.customMultilingualChars !== null &&
                        specimenLayout.customMultilingualChars !== undefined
                          ? specimenLayout.customMultilingualChars
                          : fontProfile.multilingualChars.slice(0, 48).join(' ')
                      }
                      onChange={e =>
                        onUpdateSpecimenLayout({ customMultilingualChars: e.target.value })
                      }
                      placeholder="Ketik / tambah / hapus huruf multilingual di sini (mis. À Á Â Ä Å Ç É Ñ Ö Ü ß Ł Ş)"
                      className="w-full bg-[#09090b] border border-white/[0.1] focus:border-[#a3e635]/60 rounded-xl px-2.5 py-1.5 text-xs font-mono text-zinc-100 outline-none resize-y"
                    />

                    {fontProfile.multilingualChars.length > 0 && (
                      <div>
                        <div className="text-[10px] text-zinc-400 mb-1">
                          Klik huruf untuk tambah / kurangi langsung:
                        </div>
                        <div className="flex flex-wrap gap-1 max-h-24 overflow-y-auto p-1.5 rounded-xl bg-[#09090b] border border-white/[0.07]">
                          {fontProfile.multilingualChars.map(ch => {
                            const active = currentMultiCharsList.includes(ch);
                            return (
                              <button
                                key={ch}
                                type="button"
                                onClick={() => toggleMultilingualChar(ch)}
                                className={`w-6 h-6 rounded-lg text-[11px] font-semibold flex items-center justify-center transition cursor-pointer ${
                                  active
                                    ? 'bg-[#a3e635] text-zinc-950 font-bold'
                                    : 'bg-white/[0.05] text-zinc-400 hover:bg-white/[0.12] hover:text-white'
                                }`}
                                title={active ? `Klik untuk hapus "${ch}"` : `Klik untuk tambah "${ch}"`}
                              >
                                {ch}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    <div>
                      <div className="flex items-center justify-between text-[10px] text-zinc-400 mb-1">
                        <span>Kata Contoh Multilingual (kosongkan jika hanya huruf)</span>
                        <button
                          type="button"
                          onClick={() => onUpdateSpecimenLayout({ customMultilingualWords: '' })}
                          className="text-rose-300 hover:text-rose-200 cursor-pointer"
                        >
                          Sembunyikan
                        </button>
                      </div>
                      <textarea
                        rows={2}
                        value={
                          specimenLayout.customMultilingualWords !== null &&
                          specimenLayout.customMultilingualWords !== undefined
                            ? specimenLayout.customMultilingualWords
                            : (fontProfile.multilingualWords.length
                                ? fontProfile.multilingualWords.slice(0, 6)
                                : ['Château', 'Straße', 'São Paulo', 'København', 'Zürich', 'Málaga']
                              ).join(', ')
                        }
                        onChange={e =>
                          onUpdateSpecimenLayout({ customMultilingualWords: e.target.value })
                        }
                        placeholder="Château, Straße, São Paulo (pisahkan koma atau Enter)"
                        className="w-full bg-[#09090b] border border-white/[0.1] focus:border-violet-400/60 rounded-xl px-2.5 py-1.5 text-xs text-zinc-100 outline-none resize-y"
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Optional Top Header Bar toggle (OFF by default for clean slides!) */}
            <div className="saas-card rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-2">
              <span className="text-[11px] text-zinc-300">Tampilkan Teks &amp; Garis Header Atas</span>
              <input
                type="checkbox"
                checked={Boolean(slide.showHeaderBar)}
                onChange={e => onUpdateSlide({ showHeaderBar: e.target.checked })}
                className="accent-violet-400 cursor-pointer"
              />
            </div>

            {/* UNLIMITED EXTRA FREE-FORM TEXT BLOCKS */}
            <div className="saas-card rounded-2xl p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#bef264]">
                  Blok Teks Bebas ({extraBlocks.length})
                </span>
                <span className="text-[10px] text-zinc-500">Tak terbatas</span>
              </div>

              <div className="flex flex-wrap gap-1">
                {([
                  ['display', '+ Judul'],
                  ['slogan', '+ Slogan'],
                  ['kicker', '+ Kicker'],
                  ['quote', '+ Quote'],
                  ['credit', '+ Kota']
                ] as const).map(([preset, lbl]) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => handleAddFreeBlock(preset)}
                    className="pressable px-2.5 py-1 rounded-full bg-[#a3e635]/12 hover:bg-[#a3e635]/24 border border-[#a3e635]/30 text-[10px] font-semibold text-[#bef264] cursor-pointer"
                  >
                    {lbl}
                  </button>
                ))}
              </div>

              {extraBlocks.length === 0 ? (
                <p className="text-[10px] text-zinc-500 leading-snug">
                  Tambahkan slogan, judul tambahan, atau quote sebanyak yang Anda mau — lalu geser bebas langsung di kanvas!
                </p>
              ) : (
                <div className="space-y-2">
                  {extraBlocks.map((blk, bIdx) => {
                    const isSel = selectedBlockId === blk.id;
                    return (
                      <div
                        key={blk.id}
                        onClick={() => onSelectBlockId(blk.id)}
                        className={`rounded-xl border p-2.5 space-y-2 transition cursor-pointer ${
                          isSel
                            ? 'bg-[#15151e] border-[#a3e635]/60'
                            : 'bg-[#09090b] border-white/[0.08] hover:border-white/[0.18]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-[11px] font-semibold text-zinc-100 truncate">
                            #{bIdx + 1} · {blk.label}
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={e => {
                                e.stopPropagation();
                                onSelectBlockId(blk.id);
                              }}
                              className={`px-2 py-0.5 rounded-full text-[9px] font-bold cursor-pointer ${
                                isSel ? 'bg-[#a3e635] text-zinc-950' : 'bg-white/[0.08] text-zinc-300'
                              }`}
                            >
                              {isSel ? 'Drag Aktif' : 'Pilih'}
                            </button>
                            <button
                              type="button"
                              onClick={e => {
                                e.stopPropagation();
                                handleDeleteFreeBlock(blk.id);
                              }}
                              className="px-1.5 py-0.5 rounded-full bg-rose-500/15 hover:bg-rose-500/30 text-[10px] text-rose-300 cursor-pointer"
                            >
                              ✕
                            </button>
                          </div>
                        </div>

                        <textarea
                          rows={2}
                          value={blk.text}
                          onChange={e => handleUpdateFreeBlock(blk.id, { text: e.target.value })}
                          className="w-full bg-[#09090b] border border-white/[0.1] rounded-xl px-2 py-1 text-xs text-zinc-100 outline-none resize-y"
                        />

                        {isSel && (
                          <div className="space-y-2 pt-1.5 border-t border-white/[0.07]">
                            <div className="grid grid-cols-2 gap-1.5">
                              <select
                                value={blk.fontRole}
                                onChange={e =>
                                  handleUpdateFreeBlock(blk.id, {
                                    fontRole: e.target.value as 'primary' | 'pairing'
                                  })
                                }
                                className="h-7 bg-[#09090b] border border-white/[0.1] rounded-xl px-2 text-[11px] text-zinc-100 outline-none"
                              >
                                <option value="primary" className="bg-[#09090b]">Font Utama</option>
                                <option value="pairing" className="bg-[#09090b]">Font Pairing</option>
                              </select>
                              <select
                                value={blk.colorRole}
                                onChange={e =>
                                  handleUpdateFreeBlock(blk.id, {
                                    colorRole: e.target.value as FreeTextBlock['colorRole']
                                  })
                                }
                                className="h-7 bg-[#09090b] border border-white/[0.1] rounded-xl px-2 text-[11px] text-zinc-100 outline-none"
                              >
                                <option value="ink" className="bg-[#09090b]">Warna Utama</option>
                                <option value="accent" className="bg-[#09090b]">Warna Aksen</option>
                                <option value="secondary" className="bg-[#09090b]">Sekunder</option>
                                <option value="custom" className="bg-[#09090b]">Custom</option>
                              </select>
                            </div>

                            {blk.colorRole === 'custom' && (
                              <div className="flex items-center justify-between text-[10px]">
                                <span className="text-zinc-400">Warna Blok:</span>
                                <ProColorButton
                                  title={`Warna ${blk.label}`}
                                  value={blk.customColor}
                                  showHex
                                  onChange={hex => handleUpdateFreeBlock(blk.id, { customColor: hex })}
                                />
                              </div>
                            )}

                            <div className="grid grid-cols-2 gap-2">
                              <div>
                                <div className="flex justify-between text-[10px] mb-0.5">
                                  <span className="text-zinc-400">Ukuran</span>
                                  <span className="font-mono text-zinc-200">{blk.fontSizePct.toFixed(1)}%</span>
                                </div>
                                <input
                                  type="range"
                                  min={1.2}
                                  max={18}
                                  step={0.3}
                                  value={blk.fontSizePct}
                                  onChange={e =>
                                    handleUpdateFreeBlock(blk.id, { fontSizePct: Number(e.target.value) })
                                  }
                                  className="w-full"
                                />
                              </div>
                              <div>
                                <div className="flex justify-between text-[10px] mb-0.5">
                                  <span className="text-zinc-400">Rotasi / Tilt</span>
                                  <span className="font-mono text-[#bef264]">{blk.rotationDeg}°</span>
                                </div>
                                <input
                                  type="range"
                                  min={-45}
                                  max={45}
                                  step={1}
                                  value={blk.rotationDeg}
                                  onChange={e =>
                                    handleUpdateFreeBlock(blk.id, { rotationDeg: Number(e.target.value) })
                                  }
                                  className="w-full"
                                />
                              </div>
                            </div>

                            <div className="flex items-center justify-between gap-2 text-[10px]">
                              <div className="flex gap-1">
                                {(['left', 'center', 'right'] as const).map(al => (
                                  <button
                                    key={al}
                                    type="button"
                                    onClick={() => handleUpdateFreeBlock(blk.id, { align: al })}
                                    className={`px-2 py-0.5 rounded-full font-bold cursor-pointer ${
                                      blk.align === al
                                        ? 'bg-white text-zinc-950'
                                        : 'bg-white/[0.06] text-zinc-400'
                                    }`}
                                  >
                                    {al === 'left' ? 'L' : al === 'center' ? 'C' : 'R'}
                                  </button>
                                ))}
                              </div>
                              <label className="flex items-center gap-1 text-zinc-300 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={blk.uppercase}
                                  onChange={e =>
                                    handleUpdateFreeBlock(blk.id, { uppercase: e.target.checked })
                                  }
                                  className="accent-violet-400"
                                />
                                <span>CAPS</span>
                              </label>
                              {blk.fontRole === 'primary' && (
                                <label className="flex items-center gap-1 text-zinc-300 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={blk.useEffects}
                                    onChange={e =>
                                      handleUpdateFreeBlock(blk.id, { useEffects: e.target.checked })
                                    }
                                    className="accent-[#a3e635]"
                                  />
                                  <span>Efek</span>
                                </label>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Position & Alignment Controls */}
            {supportsFreeTextPosition && (
              <div className="saas-card rounded-2xl p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
                    <Move className="w-3 h-3 text-violet-400" />
                    <span>Posisi &amp; Perataan</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => onUpdateTextLayout({ ...DEFAULT_SLIDE_TEXT_LAYOUT })}
                    className="text-[10px] text-zinc-400 hover:text-white flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-2.5 h-2.5" />
                    <span>Reset</span>
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-0.5 bg-[#09090b] border border-white/[0.08] p-0.5 rounded-full">
                  {([
                    ['left', 'Kiri', AlignLeft],
                    ['center', 'Tengah', AlignCenter],
                    ['right', 'Kanan', AlignRight]
                  ] as const).map(([al, lbl, Icon]) => (
                    <button
                      key={al}
                      type="button"
                      onClick={() => onUpdateTextLayout({ align: al })}
                      className={`pressable h-7 rounded-full text-[11px] font-medium flex items-center justify-center gap-1 cursor-pointer ${
                        textLayout.align === al
                          ? 'bg-white text-zinc-950 font-semibold'
                          : 'text-zinc-400 hover:text-zinc-100'
                      }`}
                    >
                      <Icon className="w-3 h-3" />
                      <span>{lbl}</span>
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <div className="flex justify-between text-[10px] mb-1">
                      <span className="text-zinc-400">Judul X</span>
                      <span className="font-mono text-violet-300 tabular-nums">{Math.round(textLayout.headlineX * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={-0.42}
                      max={0.42}
                      step={0.01}
                      value={textLayout.headlineX}
                      onChange={e => onUpdateTextLayout({ headlineX: Number(e.target.value) })}
                      className="w-full"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[10px] mb-1">
                      <span className="text-zinc-400">Judul Y</span>
                      <span className="font-mono text-violet-300 tabular-nums">{Math.round(textLayout.headlineY * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={-0.42}
                      max={0.42}
                      step={0.01}
                      value={textLayout.headlineY}
                      onChange={e => onUpdateTextLayout({ headlineY: Number(e.target.value) })}
                      className="w-full"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <div className="flex justify-between text-[10px] mb-1">
                      <span className="text-zinc-400">Sub X</span>
                      <span className="font-mono text-violet-300 tabular-nums">{Math.round(textLayout.subX * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={-0.42}
                      max={0.42}
                      step={0.01}
                      value={textLayout.subX}
                      onChange={e => onUpdateTextLayout({ subX: Number(e.target.value) })}
                      className="w-full"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[10px] mb-1">
                      <span className="text-zinc-400">Sub Y</span>
                      <span className="font-mono text-violet-300 tabular-nums">{Math.round(textLayout.subY * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={-0.42}
                      max={0.42}
                      step={0.01}
                      value={textLayout.subY}
                      onChange={e => onUpdateTextLayout({ subY: Number(e.target.value) })}
                      className="w-full"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <div className="flex justify-between text-[10px] mb-1">
                      <span className="text-zinc-400">Ukuran Sub</span>
                      <span className="font-mono text-violet-300 tabular-nums">{Math.round(textLayout.subScale * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0.65}
                      max={1.75}
                      step={0.05}
                      value={textLayout.subScale}
                      onChange={e => onUpdateTextLayout({ subScale: Number(e.target.value) })}
                      className="w-full"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[10px] mb-1">
                      <span className="text-zinc-400">Spasi Baris</span>
                      <span className="font-mono text-violet-300 tabular-nums">{textLayout.headlineLineHeight.toFixed(2)}×</span>
                    </div>
                    <input
                      type="range"
                      min={0.85}
                      max={1.75}
                      step={0.05}
                      value={textLayout.headlineLineHeight}
                      onChange={e => onUpdateTextLayout({ headlineLineHeight: Number(e.target.value) })}
                      className="w-full"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Pairing Font Selector */}
            <div className="saas-card rounded-2xl p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  Font Pendamping
                </span>
                <button
                  type="button"
                  onClick={() => pairingFileRef.current?.click()}
                  className="text-[11px] text-violet-300 hover:text-violet-200 flex items-center gap-1 cursor-pointer"
                >
                  <Upload className="w-3 h-3" />
                  <span>Upload</span>
                </button>
                <input
                  ref={pairingFileRef}
                  type="file"
                  accept=".otf,.ttf,.woff,.woff2"
                  className="hidden"
                  onChange={e => {
                    const f = e.target.files?.[0];
                    if (f) onUploadCustomPairingFont(f);
                    e.target.value = '';
                  }}
                />
              </div>

              <select
                value={globalMeta.pairingFontFamily}
                onChange={e => onChangeGlobalMeta({ pairingFontFamily: e.target.value })}
                className="w-full h-9 bg-[#09090b] border border-white/[0.1] rounded-xl px-2.5 text-xs text-zinc-100 outline-none"
              >
                <optgroup label="Sans-Serif (5 Bundled)" className="bg-[#09090b]">
                  {sansFonts.map(f => (
                    <option key={f.id} value={f.family}>
                      {f.label}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Serif (5 Bundled)" className="bg-[#09090b]">
                  {serifFonts.map(f => (
                    <option key={f.id} value={f.family}>
                      {f.label}
                    </option>
                  ))}
                </optgroup>
                {customFonts.length > 0 && (
                  <optgroup label="Custom Uploaded" className="bg-[#09090b]">
                    {customFonts.map(f => (
                      <option key={f.id} value={f.family}>
                        {f.label}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </div>
          </>
        )}

        {/* TAB 2: SMART COLOR SWATCHES & LIGATURE HIGHLIGHT */}
        {tab === 'colors' && (
          <>
            <div className="saas-card rounded-2xl p-3.5 space-y-2.5">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-300 flex items-center gap-1.5">
                  <Palette className="w-3.5 h-3.5 text-violet-400" />
                  <span>Smart Swatch Kontras</span>
                </div>
                <p className="text-[11px] text-zinc-400 mt-0.5">
                  Diekstrak otomatis dari palet background slide ini:
                </p>
              </div>

              <div className="space-y-1.5">
                {swatches.map(sw => (
                  <div
                    key={sw.id}
                    className="bg-[#09090b] border border-white/[0.08] hover:border-white/[0.16] rounded-2xl p-2.5 flex items-center justify-between gap-2 transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="flex -space-x-1.5 shrink-0">
                        <span
                          className="w-5 h-5 rounded-full border border-white/30 shadow"
                          style={{ backgroundColor: sw.inkColor }}
                          title={`Font Utama: ${sw.inkColor}`}
                        />
                        <span
                          className="w-5 h-5 rounded-full border border-white/30 shadow"
                          style={{ backgroundColor: sw.accentColor }}
                          title={`Aksen: ${sw.accentColor}`}
                        />
                        <span
                          className="w-5 h-5 rounded-full border border-white/30 shadow"
                          style={{ backgroundColor: sw.secondaryColor }}
                          title={`Pendamping: ${sw.secondaryColor}`}
                        />
                      </div>
                      <div className="truncate">
                        <div className="text-[11px] font-medium text-zinc-200 truncate">
                          {sw.label}
                        </div>
                        <div className="text-[10px] font-mono text-[#a3e635] tabular-nums">
                          Kontras {sw.contrastRatio}×
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onApplySwatch(sw, false)}
                        className="pressable h-6 px-2.5 rounded-full bg-white text-zinc-950 text-[10px] font-semibold cursor-pointer"
                        title="Terapkan ke slide ini saja"
                      >
                        Pakai
                      </button>
                      <button
                        type="button"
                        onClick={() => onApplySwatch(sw, true)}
                        className="pressable h-6 px-2 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.09] text-[10px] text-zinc-300 cursor-pointer"
                        title="Terapkan ke seluruh slide di deck"
                      >
                        Semua
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Manual Color Pickers */}
            <div className="saas-card rounded-2xl p-3.5 space-y-2.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Warna Manual
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="bg-[#09090b] border border-white/[0.08] rounded-xl p-2 flex flex-col items-center gap-1">
                  <ProColorButton
                    title="Warna Font Utama"
                    value={slide.inkColor}
                    onChange={hex => onUpdateSlide({ inkColor: hex })}
                  />
                  <span className="text-[10px] text-zinc-400">Font</span>
                  <span className="text-[9px] font-mono text-zinc-500 uppercase">{slide.inkColor}</span>
                </div>

                <div className="bg-[#09090b] border border-white/[0.08] rounded-xl p-2 flex flex-col items-center gap-1">
                  <ProColorButton
                    title="Warna Aksen"
                    value={slide.accentColor}
                    onChange={hex => onUpdateSlide({ accentColor: hex })}
                  />
                  <span className="text-[10px] text-zinc-400">Aksen</span>
                  <span className="text-[9px] font-mono text-zinc-500 uppercase">{slide.accentColor}</span>
                </div>

                <div className="bg-[#09090b] border border-white/[0.08] rounded-xl p-2 flex flex-col items-center gap-1">
                  <ProColorButton
                    title="Warna Sub-Teks"
                    value={slide.secondaryColor}
                    onChange={hex => onUpdateSlide({ secondaryColor: hex })}
                  />
                  <span className="text-[10px] text-zinc-400">Sub-Teks</span>
                  <span className="text-[9px] font-mono text-zinc-500 uppercase">{slide.secondaryColor}</span>
                </div>
              </div>
            </div>

            {/* Ligature Highlight Toggle */}
            <div className="saas-card rounded-2xl p-3.5 space-y-2.5">
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <div>
                  <div className="font-medium text-zinc-100">Highlight Ligature</div>
                  <div className="text-[10px] text-zinc-400">
                    Bedakan warna huruf ligature dari font utama.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={slide.highlightLigatures}
                  onChange={e => onUpdateSlide({ highlightLigatures: e.target.checked })}
                  className="w-4 h-4 accent-[#a3e635]"
                />
              </label>

              {slide.highlightLigatures && (
                <div className="flex items-center justify-between pt-2.5 border-t border-white/[0.07]">
                  <span className="text-[11px] text-zinc-400">Warna Ligature:</span>
                  <div className="flex items-center gap-2">
                    <ProColorButton
                      title="Warna Highlight Ligature"
                      value={slide.ligatureHighlightColor || slide.accentColor}
                      showHex
                      onChange={hex => onUpdateSlide({ ligatureHighlightColor: hex })}
                    />
                    <button
                      type="button"
                      onClick={() => onUpdateSlide({ ligatureHighlightColor: slide.inkColor })}
                      className="pressable h-7 px-2.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-[10px] text-zinc-200 cursor-pointer"
                    >
                      Samakan
                    </button>
                  </div>
                </div>
              )}
            </div>
          </>
        )}

        {/* TAB 3: VECTOR TEXT EFFECTS */}
        {tab === 'effects' && (
          <>
            <div className="saas-card rounded-2xl p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  Ukuran &amp; Spasi
                </span>
                <button
                  type="button"
                  onClick={onApplyEffectsToAllHeadlines}
                  className="text-[10px] text-violet-300 hover:text-violet-200 underline cursor-pointer"
                >
                  Salin ke Cover/Editorial
                </button>
              </div>

              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span className="text-zinc-400">Skala Font</span>
                  <span className="font-mono text-violet-300 tabular-nums">
                    {Math.round(slide.textEffects.scaleMultiplier * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.5}
                  max={1.7}
                  step={0.02}
                  value={slide.textEffects.scaleMultiplier}
                  onChange={e => onUpdateEffects({ scaleMultiplier: Number(e.target.value) })}
                  className="w-full"
                />
              </div>

              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span className="text-zinc-400">Letter Tracking</span>
                  <span className="font-mono text-violet-300 tabular-nums">
                    {slide.textEffects.trackingUnits} u
                  </span>
                </div>
                <input
                  type="range"
                  min={-60}
                  max={260}
                  step={5}
                  value={slide.textEffects.trackingUnits}
                  onChange={e => onUpdateEffects({ trackingUnits: Number(e.target.value) })}
                  className="w-full"
                />
              </div>
            </div>

            {/* Skew, Wave & Curved Arc */}
            <div className="saas-card rounded-2xl p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-300 flex items-center gap-1.5">
                  <Spline className="w-3.5 h-3.5 text-violet-400" />
                  <span>Distorsi Vektor</span>
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateEffects({
                      skewXDeg: 0,
                      skewYDeg: 0,
                      waveAmp: 0,
                      waveFreq: 1.5,
                      wavePhaseDeg: 0,
                      arcBend: 0
                    })
                  }
                  className="text-[10px] text-zinc-400 hover:text-white flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-2.5 h-2.5" />
                  <span>Reset</span>
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <div className="flex justify-between text-[10px] mb-1">
                    <span className="text-zinc-400">Skew X</span>
                    <span className="font-mono text-violet-300 tabular-nums">{slide.textEffects.skewXDeg}°</span>
                  </div>
                  <input
                    type="range"
                    min={-32}
                    max={32}
                    step={1}
                    value={slide.textEffects.skewXDeg}
                    onChange={e => onUpdateEffects({ skewXDeg: Number(e.target.value) })}
                    className="w-full"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-[10px] mb-1">
                    <span className="text-zinc-400">Skew Y</span>
                    <span className="font-mono text-violet-300 tabular-nums">{slide.textEffects.skewYDeg}°</span>
                  </div>
                  <input
                    type="range"
                    min={-22}
                    max={22}
                    step={1}
                    value={slide.textEffects.skewYDeg}
                    onChange={e => onUpdateEffects({ skewYDeg: Number(e.target.value) })}
                    className="w-full"
                  />
                </div>
              </div>

              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span className="text-zinc-400">Wave</span>
                  <span className="font-mono text-violet-300 tabular-nums">{slide.textEffects.waveAmp}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={45}
                  step={1}
                  value={slide.textEffects.waveAmp}
                  onChange={e => onUpdateEffects({ waveAmp: Number(e.target.value) })}
                  className="w-full"
                />
              </div>

              {slide.textEffects.waveAmp > 0 && (
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <div className="flex justify-between text-[10px] mb-1">
                      <span className="text-zinc-400">Frekuensi</span>
                      <span className="font-mono text-violet-300 tabular-nums">{slide.textEffects.waveFreq}×</span>
                    </div>
                    <input
                      type="range"
                      min={0.5}
                      max={3.5}
                      step={0.25}
                      value={slide.textEffects.waveFreq}
                      onChange={e => onUpdateEffects({ waveFreq: Number(e.target.value) })}
                      className="w-full"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[10px] mb-1">
                      <span className="text-zinc-400">Fase</span>
                      <span className="font-mono text-violet-300 tabular-nums">{slide.textEffects.wavePhaseDeg}°</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={360}
                      step={15}
                      value={slide.textEffects.wavePhaseDeg}
                      onChange={e => onUpdateEffects({ wavePhaseDeg: Number(e.target.value) })}
                      className="w-full"
                    />
                  </div>
                </div>
              )}

              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span className="text-zinc-400">Curved / Arc</span>
                  <span className="font-mono text-violet-300 tabular-nums">{slide.textEffects.arcBend}%</span>
                </div>
                <input
                  type="range"
                  min={-90}
                  max={90}
                  step={2}
                  value={slide.textEffects.arcBend}
                  onChange={e => onUpdateEffects({ arcBend: Number(e.target.value) })}
                  className="w-full"
                />
              </div>
            </div>

            {/* Fill, Gradient & Foil */}
            <div className="saas-card rounded-2xl p-3.5 space-y-2.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 block">
                Fill &amp; Metallic Foil
              </span>
              <select
                value={slide.textEffects.fillMode}
                onChange={e => onUpdateEffects({ fillMode: e.target.value as FillStyleMode })}
                className="w-full h-9 bg-[#09090b] border border-white/[0.1] rounded-xl px-2.5 text-xs text-zinc-100 outline-none"
              >
                <option value="solid" className="bg-[#09090b]">Solid Ink Color</option>
                <option value="gradient" className="bg-[#09090b]">2-Color Linear Gradient</option>
                <option value="foil-gold" className="bg-[#09090b]">Luxury Gold Foil</option>
                <option value="foil-silver" className="bg-[#09090b]">Chrome Silver Foil</option>
                <option value="foil-rose" className="bg-[#09090b]">Rose-Gold Foil</option>
              </select>

              {slide.textEffects.fillMode === 'gradient' && (
                <div className="flex items-center justify-between pt-1">
                  <span className="text-[11px] text-zinc-400">Warna Ujung:</span>
                  <ProColorButton
                    title="Warna Ujung Gradient"
                    value={slide.textEffects.gradientEndColor}
                    showHex
                    onChange={hex => onUpdateEffects({ gradientEndColor: hex })}
                  />
                </div>
              )}
            </div>

            {/* Outline & Shadows */}
            <div className="saas-card rounded-2xl p-3.5 space-y-3">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="font-medium text-zinc-200">Outline / Stroke</span>
                  <label className="flex items-center gap-1.5 text-[10px] text-zinc-400 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={slide.textEffects.outlineOnly}
                      onChange={e => onUpdateEffects({ outlineOnly: e.target.checked })}
                      className="accent-[#a3e635]"
                    />
                    <span>Hollow</span>
                  </label>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={0}
                    max={8}
                    step={0.5}
                    value={slide.textEffects.outlineWidth}
                    onChange={e => onUpdateEffects({ outlineWidth: Number(e.target.value) })}
                    className="flex-1"
                  />
                  <ProColorButton
                    title="Warna Outline / Stroke"
                    value={slide.textEffects.outlineColor}
                    onChange={hex => onUpdateEffects({ outlineColor: hex })}
                  />
                </div>
              </div>

              <div className="pt-2.5 border-t border-white/[0.07] space-y-2">
                <label className="flex items-center justify-between cursor-pointer">
                  <span className="font-medium text-zinc-200">3D Retro Extrude</span>
                  <input
                    type="checkbox"
                    checked={slide.textEffects.retroShadow}
                    onChange={e => onUpdateEffects({ retroShadow: e.target.checked })}
                    className="accent-[#a3e635]"
                  />
                </label>
                {slide.textEffects.retroShadow && (
                  <div className="flex items-center gap-2">
                    <input
                      type="range"
                      min={2}
                      max={24}
                      step={1}
                      value={slide.textEffects.retroDepth}
                      onChange={e => onUpdateEffects({ retroDepth: Number(e.target.value) })}
                      className="flex-1"
                    />
                    <ProColorButton
                      title="Warna 3D Retro Shadow"
                      value={slide.textEffects.retroColor}
                      onChange={hex => onUpdateEffects({ retroColor: hex })}
                    />
                  </div>
                )}
              </div>

              <div className="pt-2.5 border-t border-white/[0.07] space-y-2">
                <label className="flex items-center justify-between cursor-pointer">
                  <span className="font-medium text-zinc-200">Soft Drop Shadow</span>
                  <input
                    type="checkbox"
                    checked={slide.textEffects.softShadow}
                    onChange={e => onUpdateEffects({ softShadow: e.target.checked })}
                    className="accent-[#a3e635]"
                  />
                </label>
                {slide.textEffects.softShadow && (
                  <div className="flex items-center gap-2">
                    <input
                      type="range"
                      min={2}
                      max={40}
                      step={1}
                      value={slide.textEffects.softShadowBlur}
                      onChange={e => onUpdateEffects({ softShadowBlur: Number(e.target.value) })}
                      className="flex-1"
                    />
                    <ProColorButton
                      title="Warna Soft Drop Shadow"
                      value={slide.textEffects.softShadowColor}
                      onChange={hex => onUpdateEffects({ softShadowColor: hex })}
                    />
                  </div>
                )}
              </div>
            </div>
          </>
        )}

        {/* TAB 4: BACKGROUND LAYER & 4-POINT PERSPECTIVE MOCKUP PLACEMENT */}
        {tab === 'background' && (
          <>
            <div className="saas-card rounded-2xl p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  Background Slide
                </span>
                <span
                  className={`text-[10px] font-mono px-2 py-0.5 rounded-full ${
                    slide.background.source === 'image'
                      ? 'bg-[#a3e635]/15 text-[#bef264] font-semibold'
                      : 'bg-white/[0.06] text-zinc-400'
                  }`}
                >
                  {slide.background.source === 'image' ? 'Image / Flow' : 'Procedural'}
                </span>
              </div>

              {slide.background.imageName && (
                <div className="text-[11px] text-[#bef264] truncate bg-[#a3e635]/[0.08] border border-[#a3e635]/25 rounded-xl px-2.5 py-1.5 flex items-center gap-1.5">
                  <ImageIcon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{slide.background.imageName}</span>
                </div>
              )}

              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => bgFileRef.current?.click()}
                  className="saas-cta flex-1 h-8 px-3 rounded-full text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Ganti Gambar BG</span>
                </button>
                {slide.background.source === 'image' && (
                  <button
                    type="button"
                    onClick={onClearSlideBackground}
                    className="pressable h-8 px-3 rounded-full bg-rose-500/12 hover:bg-rose-500/22 border border-rose-500/25 text-xs text-rose-300 cursor-pointer"
                  >
                    Reset
                  </button>
                )}
                <input
                  ref={bgFileRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={e => {
                    const f = e.target.files?.[0];
                    if (f) onUploadSlideBackground(f);
                    e.target.value = '';
                  }}
                />
              </div>

              {slide.background.source === 'procedural' && (
                <div className="grid grid-cols-3 gap-2 pt-1">
                  <div className="bg-[#09090b] border border-white/[0.08] rounded-xl p-1.5 flex flex-col items-center gap-1">
                    <ProColorButton
                      title="Background Dasar"
                      value={slide.background.bgBaseColor}
                      onChange={hex =>
                        onUpdateSlide({
                          background: { ...slide.background, bgBaseColor: hex }
                        })
                      }
                    />
                    <span className="text-[10px] text-zinc-400">Dasar</span>
                  </div>
                  <div className="bg-[#09090b] border border-white/[0.08] rounded-xl p-1.5 flex flex-col items-center gap-1">
                    <ProColorButton
                      title="Background Gradasi"
                      value={slide.background.bgSecondaryColor}
                      onChange={hex =>
                        onUpdateSlide({
                          background: { ...slide.background, bgSecondaryColor: hex }
                        })
                      }
                    />
                    <span className="text-[10px] text-zinc-400">Gradasi</span>
                  </div>
                  <div className="bg-[#09090b] border border-white/[0.08] rounded-xl p-1.5 flex flex-col items-center gap-1">
                    <ProColorButton
                      title="Background Glow"
                      value={slide.background.bgAccentGlow}
                      onChange={hex =>
                        onUpdateSlide({
                          background: { ...slide.background, bgAccentGlow: hex }
                        })
                      }
                    />
                    <span className="text-[10px] text-zinc-400">Glow</span>
                  </div>
                </div>
              )}

              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span className="text-zinc-400">Blur Background</span>
                  <span className="font-mono text-violet-300 tabular-nums">{slide.background.blurPx}px</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={36}
                  step={1}
                  value={slide.background.blurPx}
                  onChange={e =>
                    onUpdateSlide({
                      background: { ...slide.background, blurPx: Number(e.target.value) }
                    })
                  }
                  className="w-full"
                />
              </div>

              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span className="text-zinc-400">Veil Kontras (Terang ↔ Gelap)</span>
                  <span className="font-mono text-violet-300 tabular-nums">
                    {Math.round(slide.background.dimAmount * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={-0.65}
                  max={0.75}
                  step={0.03}
                  value={slide.background.dimAmount}
                  onChange={e =>
                    onUpdateSlide({
                      background: { ...slide.background, dimAmount: Number(e.target.value) }
                    })
                  }
                  className="w-full"
                />
              </div>

              {slide.background.source === 'image' && (
                <>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <div className="flex justify-between text-[10px] mb-1">
                        <span className="text-zinc-400">Crop X</span>
                        <span className="font-mono text-violet-300 tabular-nums">{Math.round(slide.background.panX * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        min={-0.5}
                        max={0.5}
                        step={0.02}
                        value={slide.background.panX}
                        onChange={e =>
                          onUpdateSlide({
                            background: { ...slide.background, panX: Number(e.target.value) }
                          })
                        }
                        className="w-full"
                      />
                    </div>
                    <div>
                      <div className="flex justify-between text-[10px] mb-1">
                        <span className="text-zinc-400">Crop Y</span>
                        <span className="font-mono text-violet-300 tabular-nums">{Math.round(slide.background.panY * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        min={-0.5}
                        max={0.5}
                        step={0.02}
                        value={slide.background.panY}
                        onChange={e =>
                          onUpdateSlide({
                            background: { ...slide.background, panY: Number(e.target.value) }
                          })
                        }
                        className="w-full"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between text-[10px] mb-1">
                      <span className="text-zinc-400">Zoom BG</span>
                      <span className="font-mono text-violet-300 tabular-nums">{slide.background.zoom.toFixed(2)}×</span>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={1.8}
                      step={0.02}
                      value={slide.background.zoom}
                      onChange={e =>
                        onUpdateSlide({
                          background: { ...slide.background, zoom: Number(e.target.value) }
                        })
                      }
                      className="w-full"
                    />
                  </div>
                </>
              )}
            </div>

            {/* Solid Color / Gradient Overlay over Background */}
            <div className="saas-card rounded-2xl p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  Overlay Warna BG
                </span>
                <button
                  type="button"
                  onClick={onApplyBgOverlayToAllSlides}
                  className="text-[10px] text-violet-300 hover:text-violet-200 underline cursor-pointer"
                  title="Terapkan pengaturan Blur & Overlay ini ke seluruh slide"
                >
                  Terapkan Semua
                </button>
              </div>

              <div className="grid grid-cols-3 gap-0.5 bg-[#09090b] border border-white/[0.08] p-0.5 rounded-full">
                {([
                  ['none', 'Mati'],
                  ['solid', 'Solid'],
                  ['gradient', 'Gradient']
                ] as const).map(([mode, lbl]) => {
                  const active = (slide.background.overlayMode || 'none') === mode;
                  return (
                    <button
                      key={mode}
                      type="button"
                      onClick={() =>
                        onUpdateSlide({
                          background: {
                            ...slide.background,
                            overlayMode: mode,
                            overlayColor1: slide.background.overlayColor1 || slide.background.bgBaseColor || '#0f172a',
                            overlayColor2: slide.background.overlayColor2 || slide.background.bgSecondaryColor || '#312e81',
                            overlayAngleDeg: slide.background.overlayAngleDeg ?? 135,
                            overlayOpacity:
                              mode === 'none'
                                ? 0
                                : (slide.background.overlayOpacity ?? 0) < 0.05
                                  ? 0.55
                                  : slide.background.overlayOpacity
                          }
                        })
                      }
                      className={`pressable h-7 rounded-full text-[11px] font-medium cursor-pointer ${
                        active ? 'bg-white text-zinc-950 font-semibold' : 'text-zinc-400 hover:text-zinc-100'
                      }`}
                    >
                      {lbl}
                    </button>
                  );
                })}
              </div>

              {slide.background.overlayMode && slide.background.overlayMode !== 'none' && (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="bg-[#09090b] border border-white/[0.08] rounded-xl p-2 flex items-center justify-between gap-2">
                      <span className="text-[10px] text-zinc-300">
                        {slide.background.overlayMode === 'solid' ? 'Warna' : 'Warna 1'}
                      </span>
                      <ProColorButton
                        title={slide.background.overlayMode === 'solid' ? 'Overlay Solid Color' : 'Overlay Gradient Warna 1'}
                        value={slide.background.overlayColor1 || '#0f172a'}
                        onChange={hex =>
                          onUpdateSlide({
                            background: { ...slide.background, overlayColor1: hex }
                          })
                        }
                      />
                    </div>

                    {slide.background.overlayMode === 'gradient' && (
                      <div className="bg-[#09090b] border border-white/[0.08] rounded-xl p-2 flex items-center justify-between gap-2">
                        <span className="text-[10px] text-zinc-300">Warna 2</span>
                        <ProColorButton
                          title="Overlay Gradient Warna 2"
                          value={slide.background.overlayColor2 || '#312e81'}
                          onChange={hex =>
                            onUpdateSlide({
                              background: { ...slide.background, overlayColor2: hex }
                            })
                          }
                        />
                      </div>
                    )}
                  </div>

                  <div>
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className="text-zinc-400">Opacity Penutup</span>
                      <span className="font-mono text-violet-300 tabular-nums">
                        {Math.round((slide.background.overlayOpacity ?? 0.55) * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={slide.background.overlayOpacity ?? 0.55}
                      onChange={e =>
                        onUpdateSlide({
                          background: { ...slide.background, overlayOpacity: Number(e.target.value) }
                        })
                      }
                      className="w-full"
                    />
                  </div>

                  {slide.background.overlayMode === 'gradient' && (
                    <div>
                      <div className="flex justify-between text-[10px] mb-1">
                        <span className="text-zinc-400">Sudut Gradasi</span>
                        <span className="font-mono text-violet-300 tabular-nums">{slide.background.overlayAngleDeg ?? 135}°</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={360}
                        step={5}
                        value={slide.background.overlayAngleDeg ?? 135}
                        onChange={e =>
                          onUpdateSlide({
                            background: { ...slide.background, overlayAngleDeg: Number(e.target.value) }
                          })
                        }
                        className="w-full"
                      />
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Realism Top Lighting Overlay */}
            <div className="saas-card rounded-2xl p-3.5 space-y-2.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 block">
                Bayangan &amp; Tekstur Atas
              </span>
              <select
                value={slide.background.lightingOverlay}
                onChange={e =>
                  onUpdateSlide({
                    background: {
                      ...slide.background,
                      lightingOverlay: e.target.value as LightingOverlayKind
                    }
                  })
                }
                className="w-full h-9 bg-[#09090b] border border-white/[0.1] rounded-xl px-2.5 text-xs text-zinc-100 outline-none"
              >
                <option value="none" className="bg-[#09090b]">Tanpa Overlay</option>
                <option value="vignette" className="bg-[#09090b]">Soft Studio Vignette</option>
                <option value="palm-leaf" className="bg-[#09090b]">Dappled Leaf Shadow</option>
                <option value="window-blinds" className="bg-[#09090b]">Window Shadow</option>
                <option value="paper-grain" className="bg-[#09090b]">Paper Micro-Grain</option>
                <option value="gloss-sheen" className="bg-[#09090b]">Packaging Gloss Sheen</option>
              </select>

              {slide.background.lightingOverlay !== 'none' && (
                <div>
                  <div className="flex justify-between text-[10px] mb-1">
                    <span className="text-zinc-400">Intensitas</span>
                    <span className="font-mono text-violet-300 tabular-nums">
                      {Math.round(slide.background.lightingIntensity * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.05}
                    max={0.75}
                    step={0.03}
                    value={slide.background.lightingIntensity}
                    onChange={e =>
                      onUpdateSlide({
                        background: {
                          ...slide.background,
                          lightingIntensity: Number(e.target.value)
                        }
                      })
                    }
                    className="w-full"
                  />
                </div>
              )}
            </div>

            {/* Mockup Surface Placement & 4-Point Perspective */}
            {slide.kind === 'mockup' && (
              <div className="saas-card rounded-2xl p-3.5 space-y-2.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-300 flex items-center gap-1.5">
                  <Scan className="w-3.5 h-3.5 text-[#a3e635]" />
                  <span>Perspektif Objek Mockup</span>
                </div>

                <button
                  type="button"
                  onClick={onToggleEditingQuad}
                  className={`pressable w-full h-9 px-3 rounded-full font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer ${
                    editingQuad
                      ? 'bg-[#a3e635] text-zinc-950'
                      : 'bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-zinc-100'
                  }`}
                >
                  {editingQuad ? <Check className="w-3.5 h-3.5 stroke-[2.5]" /> : <Scan className="w-3.5 h-3.5 text-[#a3e635]" />}
                  <span>
                    {editingQuad
                      ? 'Selesai Atur 4 Sudut'
                      : 'Atur 4 Titik Sudut di Kanvas'}
                  </span>
                </button>

                <div className="flex items-center justify-between text-[11px]">
                  <label className="flex items-center gap-1.5 text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={slide.mockup.showBorderFrame}
                      onChange={e =>
                        onUpdateSlide({
                          mockup: { ...slide.mockup, showBorderFrame: e.target.checked }
                        })
                      }
                      className="accent-[#a3e635]"
                    />
                    <span>Bingkai Label Tipis</span>
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSlide({
                        mockup: {
                          ...slide.mockup,
                          usePerspective: false,
                          quad: DEFAULT_CENTER_QUAD.map(p => ({ ...p })) as typeof DEFAULT_CENTER_QUAD
                        }
                      })
                    }
                    className="text-[10px] text-zinc-400 hover:text-white underline cursor-pointer"
                  >
                    Reset Lurus
                  </button>
                </div>

                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">
                    Blend Mode Cetak
                  </label>
                  <select
                    value={slide.mockup.blendMode}
                    onChange={e =>
                      onUpdateSlide({
                        mockup: { ...slide.mockup, blendMode: e.target.value as MockupBlendMode }
                      })
                    }
                    className="w-full h-9 bg-[#09090b] border border-white/[0.1] rounded-xl px-2.5 text-xs text-zinc-100 outline-none"
                  >
                    <option value="source-over" className="bg-[#09090b]">Normal (Tajam Penuh)</option>
                    <option value="multiply" className="bg-[#09090b]">Multiply (Kertas / Kemasan Terang)</option>
                    <option value="screen" className="bg-[#09090b]">Screen (Kaos / Vinyl Gelap)</option>
                    <option value="overlay" className="bg-[#09090b]">Overlay (Kontras Cahaya)</option>
                    <option value="soft-light" className="bg-[#09090b]">Soft-Light (Emboss Halus)</option>
                  </select>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </aside>
  );
};
