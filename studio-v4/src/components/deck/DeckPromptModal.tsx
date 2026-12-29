import React, { useMemo, useState } from 'react';
import type {
  DeckFontProfile,
  DeckGlobalMeta,
  SlideConfig,
  TypeLabSettings
} from '../../types/deck';
import {
  buildBlueprint1StepDirectPrompt,
  buildBlueprintStep1Prompt,
  buildBlueprintStep2BatchCleanPlatePrompts,
  buildBlueprintStep2CleanPlatePrompt,
  buildGoogleFlowBatchPrompts,
  buildGoogleFlowMasterPrompt,
  buildSingleSlideFlowPrompt,
  getSlideNumberedFileTag
} from '../../deck/promptBuilder';

interface DeckPromptModalProps {
  open: boolean;
  slides: SlideConfig[];
  activeSlideIndex: number;
  globalMeta: DeckGlobalMeta;
  fontProfile: DeckFontProfile;
  settings: TypeLabSettings;
  isGeneratingApi: boolean;
  onGenerateViaApi: (mode: 'active' | 'all') => void;
  onExportSingleBlueprint: (slideIndex: number) => void;
  onExportAllBlueprints: () => void;
  onClose: () => void;
  onToast: (msg: string, type?: 'info' | 'success' | 'warn' | 'error') => void;
}

export const DeckPromptModal: React.FC<DeckPromptModalProps> = ({
  open,
  slides,
  activeSlideIndex,
  globalMeta,
  fontProfile,
  settings,
  isGeneratingApi,
  onGenerateViaApi,
  onExportSingleBlueprint,
  onExportAllBlueprints,
  onClose,
  onToast
}) => {
  const [viewMode, setViewMode] = useState<'blueprint' | 'batch' | 'single' | 'master'>('blueprint');
  const [blueprintSubMode, setBlueprintSubMode] = useState<'step1' | 'step2' | 'direct1'>('step1');
  const [step2Scope, setStep2Scope] = useState<'batch' | 'all' | 'single'>('batch');
  const [step2BatchSize, setStep2BatchSize] = useState<number>(4);
  const [selectedStep2BatchIdx, setSelectedStep2BatchIdx] = useState<number>(0);
  const [batchSize, setBatchSize] = useState<number>(4);
  const [selectedBatchIdx, setSelectedBatchIdx] = useState<number>(0);
  const [selectedSlideIdx, setSelectedSlideIdx] = useState<number>(activeSlideIndex);

  const batches = useMemo(
    () => (open ? buildGoogleFlowBatchPrompts(slides, globalMeta, fontProfile, batchSize) : []),
    [open, slides, globalMeta, fontProfile, batchSize]
  );

  const step2Batches = useMemo(
    () =>
      open
        ? buildBlueprintStep2BatchCleanPlatePrompts(
            slides,
            globalMeta,
            step2Scope === 'all' ? Math.max(1, slides.length) : step2BatchSize
          )
        : [],
    [open, slides, globalMeta, step2Scope, step2BatchSize]
  );

  const activeStep2Batch =
    step2Batches[Math.min(selectedStep2BatchIdx, Math.max(0, step2Batches.length - 1))] ||
    step2Batches[0];

  const masterPrompt = useMemo(
    () => (open ? buildGoogleFlowMasterPrompt(slides, globalMeta, fontProfile) : ''),
    [open, slides, globalMeta, fontProfile]
  );

  const safeIdx = Math.max(0, Math.min(slides.length - 1, selectedSlideIdx));
  const chosenSlide = slides[safeIdx] || slides[0];

  const singlePrompt = useMemo(
    () =>
      open && chosenSlide
        ? buildSingleSlideFlowPrompt(chosenSlide, safeIdx, slides.length, globalMeta, fontProfile)
        : '',
    [open, chosenSlide, safeIdx, slides.length, globalMeta, fontProfile]
  );

  const blueprintPrompt = useMemo(() => {
    if (!open || !chosenSlide) return '';
    if (blueprintSubMode === 'step2') {
      if (step2Scope === 'single') return buildBlueprintStep2CleanPlatePrompt();
      return activeStep2Batch?.prompt || buildBlueprintStep2CleanPlatePrompt();
    }
    if (blueprintSubMode === 'direct1') {
      return buildBlueprint1StepDirectPrompt(chosenSlide, safeIdx, slides.length, globalMeta, fontProfile);
    }
    return buildBlueprintStep1Prompt(chosenSlide, safeIdx, slides.length, globalMeta, fontProfile);
  }, [open, chosenSlide, blueprintSubMode, step2Scope, activeStep2Batch, safeIdx, slides.length, globalMeta, fontProfile]);

  if (!open) return null;

  const activeBatch = batches[Math.min(selectedBatchIdx, Math.max(0, batches.length - 1))] || batches[0];

  const copyText = async (txt: string, label: string) => {
    try {
      await navigator.clipboard.writeText(txt);
      onToast(`📋 ${label} berhasil disalin ke clipboard!`, 'success');
    } catch {
      onToast('Gagal menyalin otomatis — silakan blok teks dan tekan Ctrl+C.', 'warn');
    }
  };

  const displayedPrompt =
    viewMode === 'blueprint'
      ? blueprintPrompt
      : viewMode === 'batch'
        ? activeBatch?.prompt || ''
        : viewMode === 'single'
          ? singlePrompt
          : masterPrompt;

  const displayedLabel =
    viewMode === 'blueprint'
      ? blueprintSubMode === 'step1'
        ? `Blueprint Tahap 1 (${getSlideNumberedFileTag(chosenSlide, safeIdx)})`
        : blueprintSubMode === 'step2'
          ? step2Scope === 'single'
            ? 'Blueprint Tahap 2 (Hapus Teks — 1 Gambar)'
            : `Blueprint Tahap 2 Clean Plate (${activeStep2Batch?.label || 'Batch'})`
          : `Blueprint 1-Tahap Direct (${getSlideNumberedFileTag(chosenSlide, safeIdx)})`
      : viewMode === 'batch'
        ? activeBatch?.label || 'Batch Prompt'
        : viewMode === 'single'
          ? `Prompt Konsisten #${String(safeIdx + 1).padStart(2, '0')} (${chosenSlide?.title})`
          : `Master Prompt (${slides.length} Slide)`;

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-[#121824] border border-[#2b3956] rounded-2xl max-w-3xl w-full max-h-[90vh] flex flex-col shadow-2xl">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#222e46] flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-bold text-white">
                📋 Prompt Builder Google Flow &amp; Alur Blueprint B&amp;W
              </h3>
              <span className="px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/35 text-[11px] font-mono text-amber-300">
                LOCKED STYLE DNA · {slides.length} SLIDE
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Pilih <strong>Alur Blueprint B&amp;W</strong> agar Google Flow mengikuti tata letak presisi Anda, atau pakai mode <strong>Per Batch / 1-per-1</strong> tanpa blueprint.
            </p>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-[#1b2438] hover:bg-[#25314c] text-slate-300 text-sm cursor-pointer"
          >
            ✕
          </button>
        </div>

        {/* Mode Switcher & Quick Flow Action */}
        <div className="px-6 py-3 bg-[#0e131d] border-b border-[#1f2a40] flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              onClick={() => {
                setSelectedSlideIdx(activeSlideIndex);
                setViewMode('blueprint');
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                viewMode === 'blueprint'
                  ? 'bg-emerald-400 text-slate-950'
                  : 'bg-[#182133] text-slate-300 hover:text-white'
              }`}
            >
              📐 Alur Blueprint B&amp;W (Paling Presisi)
            </button>
            <button
              onClick={() => setViewMode('batch')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                viewMode === 'batch'
                  ? 'bg-amber-400 text-slate-950'
                  : 'bg-[#182133] text-slate-300 hover:text-white'
              }`}
            >
              ⚡ Per Batch
            </button>
            <button
              onClick={() => {
                setSelectedSlideIdx(activeSlideIndex);
                setViewMode('single');
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                viewMode === 'single'
                  ? 'bg-cyan-400 text-slate-950'
                  : 'bg-[#182133] text-slate-300 hover:text-white'
              }`}
            >
              🎯 1 per 1
            </button>
            <button
              onClick={() => setViewMode('master')}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
                viewMode === 'master'
                  ? 'bg-fuchsia-400 text-slate-950'
                  : 'bg-[#182133] text-slate-300 hover:text-white'
              }`}
            >
              Semua ({slides.length})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <a
              href="https://labs.google/fx/tools/flow"
              target="_blank"
              rel="noreferrer"
              className="px-3 py-1.5 rounded-xl bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-400/40 text-xs font-semibold text-indigo-200 transition"
            >
              ↗ Buka Google Flow
            </a>
            <button
              onClick={() => void copyText(displayedPrompt, displayedLabel)}
              className="px-4 py-1.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 text-xs font-bold shadow transition cursor-pointer"
            >
              📋 Copy Prompt Ini
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-6 flex-1 overflow-y-auto space-y-4">
          {/* BLUEPRINT 2-STEP GUIDED WORKFLOW */}
          {viewMode === 'blueprint' && (
            <div className="space-y-3">
              <div className="bg-emerald-950/30 border border-emerald-500/35 rounded-xl p-3 space-y-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <strong className="text-emerald-200">
                    Langkah 0 — Unduh Blueprint Hitam-Putih (Layout 1:1 Presisi):
                  </strong>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      onClick={() => onExportSingleBlueprint(safeIdx)}
                      className="px-2.5 py-1 rounded-lg bg-white text-slate-950 font-extrabold text-[11px] hover:bg-slate-200 cursor-pointer"
                    >
                      ⬇ Blueprint Slide #{String(safeIdx + 1).padStart(2, '0')} (.PNG)
                    </button>
                    <button
                      onClick={onExportAllBlueprints}
                      className="px-2.5 py-1 rounded-lg bg-emerald-400 text-slate-950 font-extrabold text-[11px] hover:bg-emerald-300 cursor-pointer"
                    >
                      ⬇ Semua {slides.length} Blueprint (.ZIP)
                    </button>
                  </div>
                </div>
                <p className="text-[11px] text-emerald-100/80 leading-relaxed">
                  <strong>Alur Anti-Meleset:</strong> Unduh Blueprint B&amp;W → unggah ke Google Flow bersama <strong>Tahap 1</strong> → balas hasilnya dengan <strong>Tahap 2 (Hapus Teks)</strong> → tarik gambar <em>Clean Plate</em> kembali ke kartu slide di panel kiri. Seluruh teks vektor font asli Anda otomatis jatuh <strong>100% pas tanpa geser ulang!</strong>
                </p>
              </div>

              {/* Sub-step selector */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                <button
                  onClick={() => setBlueprintSubMode('step1')}
                  className={`px-3 py-2 rounded-xl border text-left text-xs transition cursor-pointer ${
                    blueprintSubMode === 'step1'
                      ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200 font-bold'
                      : 'bg-[#161f30] border-[#263450] text-slate-300'
                  }`}
                >
                  <div>1️⃣ Tahap 1: Blueprint → Mockup</div>
                  <div className="text-[10px] text-slate-400 font-normal">Lampirkan PNG Hitam-Putih</div>
                </button>
                <button
                  onClick={() => setBlueprintSubMode('step2')}
                  className={`px-3 py-2 rounded-xl border text-left text-xs transition cursor-pointer ${
                    blueprintSubMode === 'step2'
                      ? 'bg-amber-400/20 border-amber-400 text-amber-200 font-bold'
                      : 'bg-[#161f30] border-[#263450] text-slate-300'
                  }`}
                >
                  <div>2️⃣ Tahap 2: Hapus Teks (Batch / Semua)</div>
                  <div className="text-[10px] text-slate-400 font-normal">Bersihkan hasil Tahap 1 sekaligus</div>
                </button>
                <button
                  onClick={() => setBlueprintSubMode('direct1')}
                  className={`px-3 py-2 rounded-xl border text-left text-xs transition cursor-pointer ${
                    blueprintSubMode === 'direct1'
                      ? 'bg-cyan-400/20 border-cyan-400 text-cyan-200 font-bold'
                      : 'bg-[#161f30] border-[#263450] text-slate-300'
                  }`}
                >
                  <div>⚡ Shortcut 1-Tahap Langsung</div>
                  <div className="text-[10px] text-slate-400 font-normal">Blueprint sebagai Safe-Zone saja</div>
                </button>
              </div>

              {blueprintSubMode === 'step2' && (
                <div className="bg-[#141c2c] border border-amber-400/35 rounded-xl p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {([
                        ['batch', '⚡ Per Batch'],
                        ['all', `📚 Semua (${slides.length} Slide)`],
                        ['single', '1 Gambar']
                      ] as const).map(([sc, lbl]) => (
                        <button
                          key={sc}
                          type="button"
                          onClick={() => {
                            setStep2Scope(sc);
                            setSelectedStep2BatchIdx(0);
                          }}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                            step2Scope === sc
                              ? 'bg-amber-400 text-slate-950'
                              : 'bg-[#0e1420] text-slate-300 hover:text-white'
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>

                    {step2Scope === 'batch' && (
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                        <span>Isi per batch:</span>
                        {[2, 3, 4].map(n => (
                          <button
                            key={n}
                            type="button"
                            onClick={() => {
                              setStep2BatchSize(n);
                              setSelectedStep2BatchIdx(0);
                            }}
                            className={`px-2 py-0.5 rounded font-mono font-bold cursor-pointer ${
                              step2BatchSize === n
                                ? 'bg-cyan-400 text-slate-950'
                                : 'bg-[#0e1420] text-slate-300'
                            }`}
                          >
                            {n}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {step2Scope === 'batch' && step2Batches.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {step2Batches.map((b, idx) => (
                        <button
                          key={b.batchIndex}
                          type="button"
                          onClick={() => setSelectedStep2BatchIdx(idx)}
                          className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition cursor-pointer ${
                            idx === Math.min(selectedStep2BatchIdx, step2Batches.length - 1)
                              ? 'bg-amber-400/20 border-amber-400 text-amber-200'
                              : 'bg-[#0e1420] border-[#263450] text-slate-300 hover:border-slate-400'
                          }`}
                        >
                          {b.label}
                        </button>
                      ))}
                    </div>
                  )}

                  <p className="text-[11px] text-amber-100/80 leading-relaxed">
                    <strong>Alur cepat:</strong> Setelah selesai membuat gambar Tahap 1 per slide, lampirkan beberapa hasilnya sekaligus sesuai batch di atas → tempel prompt ini → unduh semua hasil <em>Clean Plate</em> berurutan ke <strong>Flow-Inbox</strong> agar otomatis masuk ke slide yang tepat!
                  </p>
                </div>
              )}

              {blueprintSubMode !== 'step2' && (
                <div className="flex flex-wrap gap-1.5">
                  {slides.map((sl, idx) => (
                    <button
                      key={sl.id}
                      onClick={() => setSelectedSlideIdx(idx)}
                      className={`px-2.5 py-1 rounded-lg border text-[11px] transition cursor-pointer ${
                        idx === safeIdx
                          ? 'bg-emerald-400/20 border-emerald-400 text-emerald-200 font-bold'
                          : 'bg-[#182133] border-[#293754] text-slate-300 hover:bg-[#222f49]'
                      }`}
                    >
                      {getSlideNumberedFileTag(sl, idx)}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Batch Selector Pills */}
          {viewMode === 'batch' && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {batches.map((b, idx) => (
                    <button
                      key={b.batchIndex}
                      onClick={() => setSelectedBatchIdx(idx)}
                      className={`px-3 py-1.5 rounded-xl border text-xs font-bold transition cursor-pointer ${
                        idx === Math.min(selectedBatchIdx, batches.length - 1)
                          ? 'bg-amber-400/20 border-amber-400 text-amber-200'
                          : 'bg-[#161f30] border-[#263450] text-slate-300 hover:border-slate-400'
                      }`}
                    >
                      {b.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                  <span>Isi per batch:</span>
                  {[2, 3, 4].map(n => (
                    <button
                      key={n}
                      onClick={() => {
                        setBatchSize(n);
                        setSelectedBatchIdx(0);
                      }}
                      className={`px-2 py-0.5 rounded font-mono font-bold cursor-pointer ${
                        batchSize === n
                          ? 'bg-cyan-400 text-slate-950'
                          : 'bg-[#182235] text-slate-300'
                      }`}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>
              <p className="text-[11px] text-amber-200/85 bg-amber-950/25 border border-amber-500/30 rounded-xl px-3 py-2">
                💡 Jalankan <strong>Batch 1</strong> dulu di satu sesi Google Flow → lanjutkan <strong>Batch berikutnya</strong> di sesi yang sama agar warna &amp; pencahayaan terkunci seragam.
              </p>
            </div>
          )}

          {/* 1-by-1 Slide Selector Pills */}
          {viewMode === 'single' && (
            <div className="space-y-2">
              <div className="text-[11px] font-semibold text-cyan-300">
                Pilih slide untuk dibuat 1 per 1 (semuanya mengunci <em>Locked Style DNA</em> agar konsisten dengan Slide 01):
              </div>
              <div className="flex flex-wrap gap-1.5">
                {slides.map((sl, idx) => (
                  <button
                    key={sl.id}
                    onClick={() => setSelectedSlideIdx(idx)}
                    className={`px-2.5 py-1.5 rounded-lg border text-[11px] transition cursor-pointer ${
                      idx === safeIdx
                        ? 'bg-cyan-400/20 border-cyan-400 text-cyan-200 font-bold'
                        : 'bg-[#182133] border-[#293754] text-slate-300 hover:bg-[#222f49]'
                    }`}
                  >
                    {getSlideNumberedFileTag(sl, idx)}
                  </button>
                ))}
              </div>
            </div>
          )}

          <textarea
            readOnly
            value={displayedPrompt}
            rows={12}
            className="w-full bg-[#0a0d14] border border-[#24314a] rounded-xl p-3.5 text-xs font-mono text-slate-200 leading-relaxed outline-none resize-y"
          />

          {/* Quick 1-click copy buttons for batches */}
          {viewMode === 'blueprint' && blueprintSubMode === 'step2' && step2Scope === 'batch' && (
            <div className="flex flex-wrap gap-2">
              {step2Batches.map(b => (
                <button
                  key={b.batchIndex}
                  type="button"
                  onClick={() => void copyText(b.prompt, `Clean Plate ${b.label}`)}
                  className="px-3 py-1.5 rounded-lg bg-[#182236] hover:bg-[#23314d] border border-amber-400/35 text-[11px] font-semibold text-amber-200 cursor-pointer"
                >
                  📋 Copy {b.label}
                </button>
              ))}
            </div>
          )}

          {viewMode === 'batch' && (
            <div className="flex flex-wrap gap-2">
              {batches.map(b => (
                <button
                  key={b.batchIndex}
                  onClick={() => void copyText(b.prompt, b.label)}
                  className="px-3 py-1.5 rounded-lg bg-[#182236] hover:bg-[#23314d] border border-[#2c3d5e] text-[11px] font-semibold text-slate-200 cursor-pointer"
                >
                  📋 Copy {b.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-[#222e46] flex flex-wrap items-center justify-between gap-3">
          {settings.enableGeminiApi ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                disabled={isGeneratingApi || !settings.geminiApiKey}
                onClick={() => onGenerateViaApi('active')}
                className="px-3 py-1.5 rounded-xl bg-fuchsia-500/20 hover:bg-fuchsia-500/30 disabled:opacity-40 border border-fuchsia-400/40 text-xs font-semibold text-fuchsia-200 cursor-pointer"
              >
                {isGeneratingApi ? '⏳ Generating…' : '⚡ Generate Slide Ini via API'}
              </button>
              <button
                disabled={isGeneratingApi || !settings.geminiApiKey}
                onClick={() => onGenerateViaApi('all')}
                className="px-3 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 disabled:opacity-40 border border-amber-400/40 text-xs font-semibold text-amber-200 cursor-pointer"
              >
                ⚡ Generate Semua Slide via API
              </button>
            </div>
          ) : (
            <span className="text-[11px] text-slate-500">
              Mode Gratis Aktif (Slot API Key dimatikan secara default di Settings).
            </span>
          )}

          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl bg-[#1b2438] hover:bg-[#25314c] text-xs font-semibold text-slate-200 cursor-pointer"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
};
