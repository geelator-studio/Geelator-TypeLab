import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  Download,
  FileCode2,
  FileType,
  FolderOpen,
  Globe,
  Home,
  Languages,
  Layers,
  LayoutGrid,
  MonitorDown,
  PenTool,
  Save,
  Scissors,
  SlidersHorizontal,
  Sparkles
} from 'lucide-react';
import type { FontMeta, TabId } from '../types/studio';
import { ToolbarTooltip, TooltipGroup } from './ui/ToolbarTooltip';

interface HeaderBarProps {
  activeTab: TabId;
  onSelectTab: (tab: TabId) => void;
  meta: FontMeta;
  onChangeFamily: (family: string) => void;
  glyphCount: number;
  batchCount: number;
  kernPairCount: number;
  onRequestGoHome: () => void;
  onSendToMockupDeck: () => void;
  onOpenPromptBuilder: () => void;
  onSaveProject: () => void;
  onLoadProject: (file: File) => void;
  onExportFont: (format: 'otf' | 'ttf' | 'woff') => void;
  canInstallPwa: boolean;
  onInstallPwa: () => void;
}

const TABS: Array<{
  id: TabId;
  label: string;
  fullTitle: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'slicer', label: 'Slicer', fullTitle: 'Smart Slicer & Batch', icon: Scissors },
  { id: 'glyphs', label: 'Glyphs', fullTitle: 'Glyphs & Bulk SVG', icon: LayoutGrid },
  { id: 'editor', label: 'Editor', fullTitle: 'Node Editor (Bézier)', icon: PenTool },
  { id: 'kerning', label: 'Kerning', fullTitle: 'Kerning & Spacing', icon: SlidersHorizontal },
  { id: 'multi', label: 'Multi', fullTitle: 'Multilingual & Ligatures', icon: Languages },
  { id: 'review', label: 'Review', fullTitle: 'Live Review & Export', icon: CheckCircle2 }
];

export const HeaderBar: React.FC<HeaderBarProps> = ({
  activeTab,
  onSelectTab,
  meta,
  onChangeFamily,
  glyphCount,
  batchCount,
  kernPairCount,
  onRequestGoHome,
  onSendToMockupDeck,
  onOpenPromptBuilder,
  onSaveProject,
  onLoadProject,
  onExportFont,
  canInstallPwa,
  onInstallPwa
}) => {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const exportWrapRef = useRef<HTMLDivElement | null>(null);
  const [exportOpen, setExportOpen] = useState(false);

  // Close export popover on outside click or Escape
  useEffect(() => {
    if (!exportOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (exportWrapRef.current && !exportWrapRef.current.contains(e.target as Node)) {
        setExportOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExportOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [exportOpen]);

  const handleTriggerExport = (format: 'otf' | 'ttf' | 'woff') => {
    setExportOpen(false);
    onExportFont(format);
  };

  return (
    <header className="sticky top-0 z-40 bg-[#09090b]/92 backdrop-blur-md border-b border-white/[0.08]">
      <TooltipGroup>
        <div className="px-3.5 lg:px-5 h-14 flex items-center justify-between gap-2.5">
          {/* LEFT: Home + Brand Emblem + Inline Font Name + Glyph Count */}
          <div className="flex items-center gap-2 min-w-0 shrink-0">
            <ToolbarTooltip label="Homepage" sublabel="Kembali ke Geelator TypeLab" align="left">
              <button
                id="btnCreatorBackHome"
                type="button"
                onClick={onRequestGoHome}
                aria-label="Kembali ke Homepage Geelator TypeLab"
                className="pressable w-8 h-8 rounded-full bg-[#15151b] hover:bg-[#1e1e27] border border-white/[0.08] text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer shrink-0"
              >
                <Home className="w-3.5 h-3.5" />
              </button>
            </ToolbarTooltip>

            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-violet-500 to-purple-700 flex items-center justify-center font-bold text-white text-[11px] tracking-tight shadow-sm shadow-violet-500/30 shrink-0 select-none">
                GT
              </div>
              <div className="hidden 2xl:flex flex-col">
                <span className="text-xs font-semibold text-zinc-100 leading-none tracking-tight">
                  Type Creator
                </span>
                <span className="text-[10px] text-zinc-500 leading-none mt-0.5">
                  Geelator TypeLab
                </span>
              </div>
            </div>

            <div className="h-4 w-px bg-white/[0.08] mx-0.5 hidden sm:block" />

            <div className="flex items-center gap-1.5">
              <input
                id="headerFontName"
                type="text"
                value={meta.family}
                onChange={e => onChangeFamily(e.target.value)}
                aria-label="Nama Font"
                placeholder="Nama Font"
                className="bg-[#121218] hover:bg-[#16161e] focus:bg-[#181822] border border-white/[0.08] focus:border-violet-400/60 rounded-lg px-2.5 h-8 text-xs font-semibold text-zinc-100 placeholder:text-zinc-500 w-28 xl:w-36 outline-none transition-[background-color,border-color] duration-150"
              />

              <ToolbarTooltip label="Glyph Terkumpul" sublabel={`${glyphCount} karakter di font ini`}>
                <div
                  className={`h-8 px-2.5 rounded-full text-[11px] font-mono flex items-center gap-1.5 select-none border transition-colors duration-150 ${
                    glyphCount > 0
                      ? 'bg-[#a3e635]/14 border-[#a3e635]/35 text-[#a3e635]'
                      : 'bg-[#121218] border-white/[0.08] text-zinc-400'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      glyphCount > 0
                        ? 'bg-[#a3e635] shadow-[0_0_8px_rgba(163,230,53,0.75)]'
                        : 'bg-zinc-600'
                    }`}
                  />
                  <strong
                    id="headerGlyphCount"
                    className={`tabular-nums font-bold ${
                      glyphCount > 0 ? 'text-[#bef264]' : 'text-zinc-300'
                    }`}
                  >
                    {glyphCount}
                  </strong>
                </div>
              </ToolbarTooltip>
            </div>
          </div>

          {/* CENTER: Insighta-style Segmented Pill Navigation (Desktop & 13"-15" Laptop) */}
          <nav
            aria-label="Navigasi Type Creator"
            className="hidden lg:flex items-center bg-[#131318] border border-white/[0.08] rounded-full p-1 gap-0.5 shadow-inner shadow-black/40"
          >
            {TABS.map(t => {
              const active = activeTab === t.id;
              const Icon = t.icon;
              return (
                <ToolbarTooltip key={t.id} label={t.fullTitle}>
                  <button
                    type="button"
                    data-tab={t.id}
                    onClick={() => onSelectTab(t.id)}
                    className={`pressable h-7 px-2.5 xl:px-3 rounded-full text-xs font-medium flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-white text-zinc-950 font-semibold shadow-sm'
                        : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.05]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span>{t.label}</span>
                    {t.id === 'slicer' && batchCount > 1 && (
                      <span
                        className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono leading-4 tabular-nums ${
                          active
                            ? 'bg-zinc-950/12 text-zinc-900'
                            : 'bg-white/[0.08] text-zinc-300'
                        }`}
                      >
                        {batchCount}
                      </span>
                    )}
                    {t.id === 'kerning' && kernPairCount > 0 && (
                      <span
                        className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono leading-4 tabular-nums ${
                          active
                            ? 'bg-violet-600/15 text-violet-900'
                            : 'bg-violet-500/20 text-violet-300'
                        }`}
                      >
                        {kernPairCount}
                      </span>
                    )}
                  </button>
                </ToolbarTooltip>
              );
            })}
          </nav>

          {/* RIGHT: Compact Icon Actions + Unified Violet Export CTA */}
          <div className="flex items-center gap-1.5 shrink-0">
            <div className="flex items-center gap-1 bg-[#131318] border border-white/[0.08] rounded-full p-1">
              {canInstallPwa && (
                <ToolbarTooltip label="Install App" sublabel="Pasang versi offline PWA" align="right">
                  <button
                    type="button"
                    onClick={onInstallPwa}
                    aria-label="Install aplikasi ke perangkat"
                    className="pressable w-7 h-7 rounded-full text-violet-300 hover:text-white hover:bg-violet-500/20 flex items-center justify-center cursor-pointer"
                  >
                    <MonitorDown className="w-3.5 h-3.5" />
                  </button>
                </ToolbarTooltip>
              )}

              <ToolbarTooltip label="Prompt AI" sublabel="1-klik copy prompt generator">
                <button
                  id="btnOpenPromptBuilder"
                  type="button"
                  onClick={onOpenPromptBuilder}
                  aria-label="Buka Prompt AI"
                  className="pressable w-7 h-7 rounded-full text-zinc-300 hover:text-white hover:bg-white/[0.08] flex items-center justify-center cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                </button>
              </ToolbarTooltip>

              <ToolbarTooltip label="Simpan .json" sublabel="Unduh cadangan proyek">
                <button
                  type="button"
                  onClick={onSaveProject}
                  aria-label="Simpan proyek .json"
                  className="pressable w-7 h-7 rounded-full text-zinc-300 hover:text-white hover:bg-white/[0.08] flex items-center justify-center cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                </button>
              </ToolbarTooltip>

              <ToolbarTooltip label="Buka .json" sublabel="Muat proyek tersimpan">
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  aria-label="Buka proyek .json"
                  className="pressable w-7 h-7 rounded-full text-zinc-300 hover:text-white hover:bg-white/[0.08] flex items-center justify-center cursor-pointer"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                </button>
              </ToolbarTooltip>

              <div className="h-4 w-px bg-white/[0.08] mx-0.5" />

              <ToolbarTooltip label="Mockup Deck" sublabel="Buat preview jualan dari font ini" align="right">
                <button
                  type="button"
                  onClick={onSendToMockupDeck}
                  className="pressable h-7 px-2.5 rounded-full text-xs font-medium text-zinc-200 hover:text-white hover:bg-white/[0.08] flex items-center gap-1.5 cursor-pointer"
                >
                  <Layers className="w-3.5 h-3.5 text-violet-400" />
                  <span className="hidden xl:inline">Deck</span>
                </button>
              </ToolbarTooltip>
            </div>

            <input
              id="projectFileInput"
              ref={fileRef}
              type="file"
              accept=".json"
              className="hidden"
              onChange={e => {
                const f = e.target.files?.[0];
                if (f) onLoadProject(f);
                e.target.value = '';
              }}
            />

            {/* Primary Violet CTA: Export Dropdown */}
            <div ref={exportWrapRef} className="relative">
              <button
                type="button"
                onClick={() => setExportOpen(v => !v)}
                aria-expanded={exportOpen}
                aria-haspopup="menu"
                className="saas-cta h-9 px-3.5 rounded-full text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 opacity-80 transition-transform duration-150 ${
                    exportOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {exportOpen && (
                <div
                  role="menu"
                  className="saas-popover origin-top-right absolute right-0 mt-2 w-60 rounded-2xl bg-[#131319]/98 backdrop-blur-xl border border-white/[0.1] shadow-2xl shadow-black/80 p-1.5 z-50"
                >
                  <div className="px-2.5 py-1.5 flex items-center justify-between border-b border-white/[0.07] mb-1">
                    <span className="text-[11px] font-medium text-zinc-400">Ekspor Font</span>
                    <span className="text-[10px] font-mono text-zinc-500">
                      {glyphCount} glyph
                    </span>
                  </div>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => handleTriggerExport('otf')}
                    className="pressable w-full px-2.5 py-2 rounded-xl hover:bg-white/[0.06] flex items-center justify-between gap-2 text-left cursor-pointer group"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="w-7 h-7 rounded-lg bg-violet-500/15 border border-violet-400/25 text-violet-300 flex items-center justify-center">
                        <FileType className="w-3.5 h-3.5" />
                      </span>
                      <div>
                        <div className="text-xs font-semibold text-zinc-100">OpenType (.OTF)</div>
                        <div className="text-[10px] text-zinc-400">Standar marketplace &amp; GSUB</div>
                      </div>
                    </div>
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-violet-500/15 text-violet-300">
                      Pro
                    </span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => handleTriggerExport('ttf')}
                    className="pressable w-full px-2.5 py-2 rounded-xl hover:bg-white/[0.06] flex items-center gap-2.5 text-left cursor-pointer"
                  >
                    <span className="w-7 h-7 rounded-lg bg-white/[0.05] border border-white/[0.08] text-zinc-300 flex items-center justify-center">
                      <FileCode2 className="w-3.5 h-3.5" />
                    </span>
                    <div>
                      <div className="text-xs font-semibold text-zinc-100">TrueType (.TTF)</div>
                      <div className="text-[10px] text-zinc-400">Kompatibel desktop &amp; Office</div>
                    </div>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => handleTriggerExport('woff')}
                    className="pressable w-full px-2.5 py-2 rounded-xl hover:bg-white/[0.06] flex items-center gap-2.5 text-left cursor-pointer"
                  >
                    <span className="w-7 h-7 rounded-lg bg-white/[0.05] border border-white/[0.08] text-zinc-300 flex items-center justify-center">
                      <Globe className="w-3.5 h-3.5" />
                    </span>
                    <div>
                      <div className="text-xs font-semibold text-zinc-100">Webfont (.WOFF)</div>
                      <div className="text-[10px] text-zinc-400">Ringan siap pakai di web</div>
                    </div>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* RESPONSIVE FALLBACK STRIP (< 1024px): Clean horizontal pill rail */}
        <div className="lg:hidden px-3.5 pb-2.5 pt-0.5 overflow-x-auto no-scrollbar">
          <nav
            aria-label="Navigasi Type Creator Compact"
            className="inline-flex items-center bg-[#131318] border border-white/[0.08] rounded-full p-1 gap-0.5 min-w-max"
          >
            {TABS.map(t => {
              const active = activeTab === t.id;
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  data-tab={t.id}
                  onClick={() => onSelectTab(t.id)}
                  className={`pressable h-7 px-3 rounded-full text-xs font-medium flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-white text-zinc-950 font-semibold shadow-sm'
                      : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.05]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{t.label}</span>
                  {t.id === 'slicer' && batchCount > 1 && (
                    <span className="px-1.5 rounded-full bg-black/15 text-[10px] font-mono">
                      {batchCount}
                    </span>
                  )}
                  {t.id === 'kerning' && kernPairCount > 0 && (
                    <span className="px-1.5 rounded-full bg-violet-500/20 text-[10px] font-mono">
                      {kernPairCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>
      </TooltipGroup>
    </header>
  );
};
