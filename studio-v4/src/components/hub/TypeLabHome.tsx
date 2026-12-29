import React from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  History,
  Layers,
  MonitorDown,
  PenTool,
  Settings2
} from 'lucide-react';
import type { StudioBrandKit, TypeLabSettings } from '../../types/deck';
import type { CreatorDraftRecord, DeckDraftRecord } from '../../deck/draftStorage';

interface TypeLabHomeProps {
  brandKit: StudioBrandKit;
  settings: TypeLabSettings;
  creatorGlyphCount: number;
  creatorFontName: string;
  deckSlideCount: number;
  deckFontName: string;
  creatorDraft: CreatorDraftRecord | null;
  deckDraft: DeckDraftRecord | null;
  canInstallPwa: boolean;
  onEnterCreator: () => void;
  onEnterDeck: () => void;
  onSendActiveCreatorToDeck: () => void;
  onRestoreCreatorDraft: () => void;
  onRestoreDeckDraft: () => void;
  onOpenBrandKit: () => void;
  onInstallPwa: () => void;
}

export const TypeLabHome: React.FC<TypeLabHomeProps> = ({
  brandKit,
  settings,
  creatorGlyphCount,
  creatorFontName,
  deckSlideCount,
  deckFontName,
  creatorDraft,
  deckDraft,
  canInstallPwa,
  onEnterCreator,
  onEnterDeck,
  onSendActiveCreatorToDeck,
  onRestoreCreatorDraft,
  onRestoreDeckDraft,
  onOpenBrandKit,
  onInstallPwa
}) => {
  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-100 flex flex-col relative overflow-hidden">
      {/* Subtle monochrome-violet ambient glow at top */}
      <div
        className="pointer-events-none absolute -top-48 left-1/2 -translate-x-1/2 w-[680px] h-[360px] rounded-full opacity-[0.14] blur-3xl"
        style={{ background: 'radial-gradient(ellipse at center, #8b5cf6 0%, transparent 72%)' }}
      />

      {/* Top SaaS Bar */}
      <header className="relative z-10 h-14 border-b border-white/[0.08] bg-[#09090b]/85 backdrop-blur-md px-5 lg:px-8 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          {brandKit.logoDataUrl ? (
            <img
              src={brandKit.logoDataUrl}
              alt={brandKit.studioName}
              className="w-8 h-8 rounded-lg object-contain bg-[#14141a] border border-white/[0.1] p-1 shrink-0"
            />
          ) : (
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-violet-500 to-purple-700 flex items-center justify-center font-bold text-white text-xs tracking-tight shadow-md shadow-violet-600/30 shrink-0">
              GT
            </div>
          )}
          <div className="flex items-center gap-2.5 min-w-0">
            <h1 className="text-sm font-semibold tracking-tight text-white truncate">
              Geelator TypeLab
            </h1>
            <span className="hidden sm:inline-block h-3.5 w-px bg-white/[0.1]" />
            <span className="hidden sm:inline-block text-xs text-zinc-400 truncate">
              {brandKit.studioName}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {canInstallPwa && (
            <button
              type="button"
              onClick={onInstallPwa}
              className="pressable h-8.5 px-3 rounded-full bg-violet-500/15 hover:bg-violet-500/25 border border-violet-400/35 text-xs font-medium text-violet-200 flex items-center gap-1.5 cursor-pointer"
            >
              <MonitorDown className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Install App</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenBrandKit}
            className="pressable h-8.5 px-3.5 rounded-full bg-[#14141a] hover:bg-[#1b1b24] border border-white/[0.09] text-xs font-medium text-zinc-200 flex items-center gap-2 cursor-pointer"
          >
            <Settings2 className="w-3.5 h-3.5 text-zinc-400" />
            <span>Brand Kit</span>
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-white/[0.06] text-[10px] font-mono text-zinc-300">
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  settings.enableGeminiApi ? 'bg-lime-400' : 'bg-violet-400'
                }`}
              />
              {settings.enableGeminiApi ? 'API' : 'Inbox'}
            </span>
          </button>
        </div>
      </header>

      {/* Center Bento Workspace Picker */}
      <main className="relative z-10 flex-1 max-w-5xl w-full mx-auto px-5 lg:px-8 py-10 lg:py-14 flex flex-col justify-center">
        <div className="text-center max-w-xl mx-auto mb-9">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/[0.04] border border-white/[0.08] text-zinc-300 text-[11px] font-medium mb-4">
            <span className="w-1.5 h-1.5 rounded-full bg-violet-400" />
            <span>Type Foundry Workspace</span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-white mb-2.5">
            Pilih Ruang Kerja
          </h2>
          <p className="text-sm text-zinc-400 leading-relaxed">
            Rakit file font <code className="text-zinc-200">OTF / TTF / WOFF</code> hingga susun deck showcase jualan dalam satu tempat.
          </p>
        </div>

        {/* 2 SaaS Bento Doors */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* DOOR 1: TYPE CREATOR */}
          <div className="saas-card group relative rounded-3xl p-6 lg:p-7 flex flex-col justify-between transition-[box-shadow,background-color] duration-200 hover:bg-[#15151b]">
            <div>
              <div className="flex items-center justify-between gap-3 mb-6">
                <div className="w-11 h-11 rounded-2xl bg-violet-500/14 border border-violet-400/25 flex items-center justify-center text-violet-300">
                  <PenTool className="w-5 h-5" />
                </div>
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-1 rounded-full bg-white/[0.04] border border-white/[0.08] text-[10px] font-mono font-medium text-zinc-400">
                    01 · COMPILER
                  </span>
                  <button
                    type="button"
                    onClick={onEnterCreator}
                    aria-label="Masuk ke Type Creator"
                    className="pressable w-8 h-8 rounded-full bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.08] text-zinc-400 hover:text-white flex items-center justify-center cursor-pointer"
                  >
                    <ArrowUpRight className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <h3 className="text-xl font-semibold tracking-tight text-white mb-2">
                Type Creator
              </h3>
              <p className="text-xs sm:text-[13px] text-zinc-400 leading-relaxed mb-5">
                Potong specimen sheet otomatis, edit kurva Bézier, atur kerning GPOS &amp; ligatures, lalu ekspor ke file font siap jual.
              </p>

              <div className="flex flex-wrap gap-1.5 mb-6">
                {['Smart Slicer', 'Bézier Editor', 'GPOS Kerning', 'Multilingual'].map(tag => (
                  <span
                    key={tag}
                    className="px-2.5 py-1 rounded-full bg-white/[0.04] border border-white/[0.07] text-[11px] text-zinc-300"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            </div>

            <div className="space-y-2.5 pt-4 border-t border-white/[0.07]">
              {creatorGlyphCount > 0 && (
                <div className="flex items-center justify-between gap-2 text-xs bg-violet-500/[0.08] border border-violet-400/20 rounded-xl px-3 py-2 text-zinc-200">
                  <span className="truncate">
                    Aktif: <strong className="text-white">{creatorFontName}</strong>{' '}
                    <span className="text-zinc-400 font-mono">({creatorGlyphCount})</span>
                  </span>
                  <button
                    type="button"
                    onClick={onSendActiveCreatorToDeck}
                    className="text-[11px] font-medium text-violet-300 hover:text-violet-200 shrink-0 cursor-pointer"
                  >
                    Kirim ke Deck →
                  </button>
                </div>
              )}

              {creatorGlyphCount === 0 && creatorDraft && (
                <div className="flex items-center justify-between gap-2 text-xs bg-white/[0.03] border border-white/[0.08] rounded-xl px-3 py-2 text-zinc-300">
                  <span className="flex items-center gap-1.5 truncate">
                    <History className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                    <strong className="text-zinc-100 truncate">{creatorDraft.fontName}</strong>
                    <span className="text-zinc-500 font-mono">({creatorDraft.glyphCount})</span>
                  </span>
                  <button
                    type="button"
                    onClick={onRestoreCreatorDraft}
                    className="text-[11px] font-medium text-violet-300 hover:text-violet-200 shrink-0 cursor-pointer"
                  >
                    Pulihkan
                  </button>
                </div>
              )}

              <button
                id="btnEnterTypeCreator"
                type="button"
                onClick={onEnterCreator}
                className="saas-cta w-full h-11 px-5 rounded-full font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>Buka Type Creator</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* DOOR 2: MOCKUP DECK */}
          <div className="saas-card group relative rounded-3xl p-6 lg:p-7 flex flex-col justify-between transition-[box-shadow,background-color] duration-200 hover:bg-[#15151b]">
            <div>
              <div className="flex items-center justify-between gap-3 mb-6">
                <div className="w-11 h-11 rounded-2xl bg-white/[0.06] border border-white/[0.1] flex items-center justify-center text-zinc-100">
                  <Layers className="w-5 h-5" />
                </div>
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-1 rounded-full bg-white/[0.04] border border-white/[0.08] text-[10px] font-mono font-medium text-zinc-400">
                    02 · SHOWCASE
                  </span>
                  <button
                    type="button"
                    onClick={onEnterDeck}
                    aria-label="Masuk ke Mockup Deck"
                    className="pressable w-8 h-8 rounded-full bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.08] text-zinc-400 hover:text-white flex items-center justify-center cursor-pointer"
                  >
                    <ArrowUpRight className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <h3 className="text-xl font-semibold tracking-tight text-white mb-2">
                Mockup Deck
              </h3>
              <p className="text-xs sm:text-[13px] text-zinc-400 leading-relaxed mb-5">
                Susun deck preview marketplace (Cover, Editorial, Charset, Ligatures, Multilingual) dengan layer font &amp; background terpisah.
              </p>

              <div className="flex flex-wrap gap-1.5 mb-6">
                {['Multi-Ratio', 'Color Swatches', 'Vector FX', 'Flow-Inbox'].map(tag => (
                  <span
                    key={tag}
                    className="px-2.5 py-1 rounded-full bg-white/[0.04] border border-white/[0.07] text-[11px] text-zinc-300"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            </div>

            <div className="space-y-2.5 pt-4 border-t border-white/[0.07]">
              {deckSlideCount > 0 && (
                <div className="flex items-center justify-between gap-2 text-xs bg-white/[0.04] border border-white/[0.09] rounded-xl px-3 py-2 text-zinc-200">
                  <span className="truncate">
                    Aktif: <strong className="text-white">{deckFontName}</strong>{' '}
                    <span className="text-zinc-400 font-mono">({deckSlideCount} slide)</span>
                  </span>
                </div>
              )}

              {deckDraft && (
                <div className="flex items-center justify-between gap-2 text-xs bg-white/[0.03] border border-white/[0.08] rounded-xl px-3 py-2 text-zinc-300">
                  <span className="flex items-center gap-1.5 truncate">
                    <History className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                    <strong className="text-zinc-100 truncate">{deckDraft.fontName}</strong>
                    <span className="text-zinc-500 font-mono">({deckDraft.slideCount} slide)</span>
                  </span>
                  <button
                    type="button"
                    onClick={onRestoreDeckDraft}
                    className="text-[11px] font-medium text-violet-300 hover:text-violet-200 shrink-0 cursor-pointer"
                  >
                    Pulihkan
                  </button>
                </div>
              )}

              <button
                id="btnEnterMockupDeck"
                type="button"
                onClick={onEnterDeck}
                className="pressable w-full h-11 px-5 rounded-full bg-white hover:bg-zinc-200 text-zinc-950 font-semibold text-xs sm:text-sm shadow-lg shadow-black/30 flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>Buka Mockup Deck</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </main>

      <footer className="relative z-10 border-t border-white/[0.06] px-6 py-3 text-center text-[11px] text-zinc-500">
        Geelator TypeLab · Offline &amp; Web Ready · {brandKit.studioName}
      </footer>
    </div>
  );
};
