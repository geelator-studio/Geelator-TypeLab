import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react';
import type {
  BatchSheetItem,
  CropRect,
  FontMeta,
  GlyphData,
  KerningState,
  LearnedTemplateBank,
  PresetGroupId,
  QAConfigResult,
  RowRole,
  SlicerBox,
  SlicerSettings,
  TabId,
  ToastItem
} from './types/studio';
import { createDemoSheet, type DemoSheetType } from './engine/demoSheets';
import {
  compileAndLoadLiveFont,
  downloadBlob,
  exportFontBinary
} from './engine/fontCompiler';
import { cloneContours, countNodes, getGlyphBounds } from './engine/geometry';
import { unionGlyphContours } from './engine/booleanOps';
import { createDefaultKerningState, resolveEffectiveKerningPairs } from './engine/kerning';
import { computeSheetMetrics } from './engine/metrics';
import {
  assembleLigatureFromGlyphs,
  generateGeometricPunctuationGlyphs,
  generateMultilingualGlyphs
} from './engine/multilingual';
import {
  buildSequenceFromGroups,
  detectGroupsFromTokens,
  FULL_SHEET_GROUPS,
  NUMSYM_GROUPS,
  parseTargetSequence,
  QUICK_SPLIT_PRESETS
} from './engine/presets';
import { DEFAULT_META, parseProjectJSON, serializeProjectJSON } from './engine/projectIO';
import { runShuffleQABenchmark } from './engine/qaHarness';
import {
  clearLearnedTemplateCache,
  clearProjectTemplateCache,
  learnFromBoxes,
  loadLearnedFromStorage,
  persistLearnedToStorage,
  type TemplateContext
} from './engine/recognizer';
import {
  isLigatureLabel,
  resolveTargetBoxKey,
  unregisterCustomLigature
} from './engine/registry';
import {
  createOffscreenCanvas,
  DEFAULT_SLICER_SETTINGS,
  loadImageFile,
  processSheetPipeline
} from './engine/sheetPipeline';
import { parseSvgStringToGlyph, resolveSvgFilenameToKey } from './engine/svgParser';
import { extractSvgBoxToFontGlyph, loadSvgSheetFile } from './engine/svgSheet';
import { traceBoxToFontGlyph } from './engine/tracer';
import { HeaderBar } from './components/HeaderBar';
import { SlicerTab } from './components/slicer/SlicerTab';
import { GlyphsTab } from './components/glyphs/GlyphsTab';
import { NodeEditorTab } from './components/editor/NodeEditorTab';
import { KerningTab } from './components/kerning/KerningTab';
import { MultiLigaTab } from './components/multi/MultiLigaTab';
import { ReviewExportTab } from './components/review/ReviewExportTab';
import { PromptBuilderModal } from './components/PromptBuilderModal';
import { TypeLabHome } from './components/hub/TypeLabHome';
import { SaveGuardModal } from './components/hub/SaveGuardModal';
import { BrandKitModal } from './components/hub/BrandKitModal';
import { MockupDeckWorkspace } from './components/deck/MockupDeckWorkspace';
import type {
  DeckGlobalMeta,
  SlideConfig,
  StudioBrandKit,
  TypeLabRoute,
  TypeLabSettings
} from './types/deck';
import {
  loadBrandKit,
  loadTypeLabSettings,
  saveBrandKit,
  saveTypeLabSettings
} from './deck/brandKit';
import {
  loadCreatorDraft,
  loadDeckDraft,
  saveCreatorDraft,
  type CreatorDraftRecord,
  type DeckDraftRecord
} from './deck/draftStorage';
import {
  base64ToArrayBuffer,
  loadDeckFontFromBuffer,
  loadDeckFontFromCreatorState,
  type LoadedDeckFont
} from './deck/fontInspector';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const ROLE_CYCLE: RowRole[] = ['upper', 'lower', 'numbers', 'punct', 'punctPro', 'ligatures', 'mixed', 'ignore'];

export const App: React.FC = () => {
  const [route, setRoute] = useState<TypeLabRoute>('home');
  const [deckVisited, setDeckVisited] = useState<boolean>(false);
  const [brandKit, setBrandKit] = useState<StudioBrandKit>(() => loadBrandKit());
  const [typeLabSettings, setTypeLabSettings] = useState<TypeLabSettings>(() => loadTypeLabSettings());
  const [brandKitModalOpen, setBrandKitModalOpen] = useState<boolean>(false);

  const [creatorDirty, setCreatorDirty] = useState<boolean>(false);
  const [deckDirty, setDeckDirty] = useState<boolean>(false);
  const [deckStats, setDeckStats] = useState<{ fontName: string; slideCount: number }>({
    fontName: 'Valkyrie Grid',
    slideCount: 0
  });
  const [handoffDeckFont, setHandoffDeckFont] = useState<LoadedDeckFont | null>(null);
  const [restoredDeckData, setRestoredDeckData] = useState<{
    globalMeta: DeckGlobalMeta;
    slides: SlideConfig[];
    font: LoadedDeckFont | null;
  } | null>(null);
  const deckSaveHandlerRef = useRef<(() => void) | null>(null);

  const [creatorDraft, setCreatorDraft] = useState<CreatorDraftRecord | null>(null);
  const [deckDraft, setDeckDraft] = useState<DeckDraftRecord | null>(null);

  const [saveGuard, setSaveGuard] = useState<{
    open: boolean;
    from: 'Type Creator' | 'Mockup Deck';
    targetRoute: TypeLabRoute;
    sendFontToDeck?: boolean;
  } | null>(null);

  const [activeTab, setActiveTab] = useState<TabId>('slicer');
  const [meta, setMeta] = useState<FontMeta>(DEFAULT_META);
  const [glyphs, setGlyphs] = useState<Record<string, GlyphData>>({});
  const [registryVersion, setRegistryVersion] = useState(0);
  const [activeEditorKey, setActiveEditorKey] = useState<string | null>(null);

  const [settings, setSettings] = useState<SlicerSettings>(DEFAULT_SLICER_SETTINGS);
  const [defaultGroups, setDefaultGroups] = useState<PresetGroupId[]>(NUMSYM_GROUPS);
  const [defaultSeq, setDefaultSeq] = useState<string>(() => buildSequenceFromGroups(NUMSYM_GROUPS));

  const [sheets, setSheets] = useState<BatchSheetItem[]>([]);
  const [activeSheetId, setActiveSheetId] = useState<string | null>(null);

  const [learned, setLearned] = useState<LearnedTemplateBank>(() => loadLearnedFromStorage());
  const [kerning, setKerning] = useState<KerningState>(() => createDefaultKerningState());
  const [ligaInfo, setLigaInfo] = useState<{ count: number; sequences: string[] }>({ count: 0, sequences: [] });
  const [kernCount, setKernCount] = useState<number>(0);
  const [promptModalOpen, setPromptModalOpen] = useState<boolean>(false);
  const [clipboardGlyph, setClipboardGlyph] = useState<{ key: string; glyph: GlyphData } | null>(null);
  const [qaResults, setQaResults] = useState<QAConfigResult[] | null>(null);
  const [qaProgress, setQaProgress] = useState<string | null>(null);

  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastIdRef = useRef(1);
  const sheetIdRef = useRef(1);
  const pendingLigatureUploadRef = useRef(false);
  const pngInputRef = useRef<HTMLInputElement | null>(null);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  // PWA install prompt listener & load auto-saved drafts
  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    void loadCreatorDraft().then(setCreatorDraft);
    void loadDeckDraft().then(setDeckDraft);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  // Mark Type Creator dirty when user builds glyphs or uploads sheets
  const creatorInitSkipRef = useRef(true);
  useEffect(() => {
    if (creatorInitSkipRef.current) {
      creatorInitSkipRef.current = false;
      return;
    }
    if (Object.keys(glyphs).length > 0 || sheets.length > 0) {
      setCreatorDirty(true);
    }
  }, [glyphs, meta, kerning, sheets.length]);

  // Auto-save Type Creator draft to IndexedDB (debounced)
  useEffect(() => {
    const gCount = Object.keys(glyphs).length;
    if (gCount === 0) return;
    const timer = window.setTimeout(() => {
      const { json } = serializeProjectJSON(meta, glyphs, learned, kerning);
      void saveCreatorDraft(meta.family, gCount, json);
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [glyphs, meta, learned, kerning]);

  const showToast = useCallback((msg: string, type: ToastItem['type'] = 'info') => {
    const id = toastIdRef.current++;
    setToasts(prev => [...prev, { id, msg, type }]);
    window.setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, 3600);
  }, []);

  const activeSheet = useMemo(
    () => sheets.find(s => s.id === activeSheetId) || null,
    [sheets, activeSheetId]
  );

  const learnedCount = useMemo(
    () => Object.values(learned).filter(arr => Array.isArray(arr) && arr.length > 0).length,
    [learned]
  );

  const makeTemplateCtx = useCallback(
    (overrideLearned?: LearnedTemplateBank, overrideGlyphs?: Record<string, GlyphData>, overrideSettings?: SlicerSettings): TemplateContext => ({
      learned: overrideLearned ?? learned,
      glyphs: overrideGlyphs ?? glyphs,
      meta,
      useProject: (overrideSettings ?? settings).useProjectTemplates
    }),
    [learned, glyphs, meta, settings]
  );

  const resolvedKerningPairs = useMemo(
    () => resolveEffectiveKerningPairs(kerning, glyphs),
    [kerning, glyphs]
  );

  const compilePreview = useCallback(
    async (
      nextGlyphs: Record<string, GlyphData>,
      nextMeta: FontMeta,
      notify = false,
      overrideKerning?: KerningState
    ) => {
      try {
        const effKern = resolveEffectiveKerningPairs(overrideKerning ?? kerning, nextGlyphs);
        const res = await compileAndLoadLiveFont(nextGlyphs, nextMeta, effKern);
        setLigaInfo({ count: res.activeLigaCount, sequences: res.ligSequences });
        setKernCount(res.activeKernCount);
        if (notify) {
          const n = Object.keys(nextGlyphs).length;
          showToast(
            n
              ? `Font live dikompilasi (${n} glyph${res.activeKernCount ? `, ${res.activeKernCount} GPOS kern` : ''}${res.activeLigaCount ? `, ${res.activeLigaCount} GSUB liga` : ''})!`
              : 'Belum ada glyph untuk dikompilasi.',
            n ? 'success' : 'warn'
          );
        }
      } catch (err) {
        console.error(err);
        if (notify) showToast('Gagal kompilasi font: ' + (err as Error).message, 'error');
      }
    },
    [kerning, showToast]
  );

  // Recompile live font whenever on Review tab or Kerning tab (debounced on Kerning tab so dragging stays 60fps!)
  useEffect(() => {
    if (activeTab === 'review') {
      void compilePreview(glyphs, meta, false);
      return;
    }
    if (activeTab === 'kerning') {
      const timer = window.setTimeout(() => {
        void compilePreview(glyphs, meta, false);
      }, 150);
      return () => window.clearTimeout(timer);
    }
  }, [activeTab, glyphs, meta, kerning, compilePreview]);

  const replaceActiveSheet = useCallback(
    (updater: (sheet: BatchSheetItem) => BatchSheetItem) => {
      if (!activeSheetId) return;
      setSheets(prev => prev.map(sh => (sh.id === activeSheetId ? updater(sh) : sh)));
    },
    [activeSheetId]
  );

  const traceSheetIntoGlyphs = useCallback(
    (
      sheet: BatchSheetItem,
      curGlyphs: Record<string, GlyphData>,
      curLearned: LearnedTemplateBank,
      curSettings: SlicerSettings
    ) => {
      const roleByRow = new Map<number, RowRole>();
      sheet.rowMeta.forEach(rm => roleByRow.set(rm.rowIndex, rm.role));

      const nextGlyphs = { ...curGlyphs };
      const tracedBoxes: SlicerBox[] = [];
      let imported = 0;
      let ligImported = 0;

      sheet.boxes.forEach(box => {
        if (roleByRow.get(box.rowIndex ?? 0) === 'ignore') return;
        const raw = (box.char || '').trim();
        const key = resolveTargetBoxKey(raw);
        if (!key) return;
        const g = sheet.svgVectorData
          ? extractSvgBoxToFontGlyph(sheet.svgVectorData, box, sheet.rowMeta, sheet.unifiedScale, meta, curSettings)
          : traceBoxToFontGlyph(sheet.offCanvas, box, sheet.rowMeta, sheet.unifiedScale, meta, curSettings);
        if (!g) return;
        nextGlyphs[key] = g;
        clearProjectTemplateCache(key);
        tracedBoxes.push(box);
        imported++;
        if (isLigatureLabel(raw)) ligImported++;
      });

      const learnRes = learnFromBoxes(sheet.offCanvas, tracedBoxes, curSettings, curLearned, { rowMeta: sheet.rowMeta });
      return {
        nextGlyphs,
        nextLearned: learnRes.learned,
        learnedAdded: learnRes.count,
        imported,
        ligImported
      };
    },
    [meta]
  );

  // --- Upload 1 or many PNGs / Full-Sheet SVGs into Batch Queue ---
  const handleUploadFiles = useCallback(
    async (fileList: FileList | File[], forceLigature = false) => {
      const isSvgFile = (f: File) => f.type === 'image/svg+xml' || /\.svg$/i.test(f.name);
      const validFiles = Array.from(fileList).filter(
        f => isSvgFile(f) || f.type.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(f.name)
      );
      if (!validFiles.length) {
        showToast('Pilih file gambar PNG/JPG/WebP atau Full-Sheet SVG.', 'warn');
        return;
      }

      let workingGlyphs = glyphs;
      let workingLearned = learned;
      const newItems: BatchSheetItem[] = [];
      let totalAutoLig = 0;
      let svgSheetCount = 0;

      for (const file of validFiles) {
        try {
          const svgMode = isSvgFile(file);
          let img: HTMLImageElement | HTMLCanvasElement;
          let offCanvas: HTMLCanvasElement;
          let thumbUrl: string;
          let imgW: number;
          let imgH: number;
          let svgVectorData: BatchSheetItem['svgVectorData'] = null;

          if (svgMode) {
            const loaded = await loadSvgSheetFile(file);
            img = loaded.offCanvas;
            offCanvas = loaded.offCanvas;
            thumbUrl = loaded.thumbUrl;
            imgW = loaded.imgW;
            imgH = loaded.imgH;
            svgVectorData = loaded.svgVectorData;
            svgSheetCount++;
          } else {
            const loadedImg = await loadImageFile(file);
            const canvasData = createOffscreenCanvas(loadedImg);
            img = loadedImg;
            offCanvas = canvasData.offCanvas;
            thumbUrl = canvasData.thumbUrl;
            imgW = canvasData.imgW;
            imgH = canvasData.imgH;
          }

          const initGroups: PresetGroupId[] = forceLigature ? ['ligatures'] : [...defaultGroups];
          const initSeq = forceLigature ? buildSequenceFromGroups(['ligatures']) : defaultSeq;

          const baseItem: BatchSheetItem = {
            id: `sheet_${Date.now()}_${sheetIdRef.current++}`,
            name: file.name,
            thumbUrl,
            img,
            offCanvas,
            imgW,
            imgH,
            svgVectorData,
            cropRect: null,
            boxes: [],
            rowMeta: [],
            unifiedScale: null,
            nextBoxId: 1,
            selectedBoxId: null,
            targetGroups: initGroups,
            targetSeq: initSeq,
            summary: null,
            importedCount: 0,
            status: 'ready'
          };

          let processed = processSheetPipeline({
            sheet: baseItem,
            settings,
            meta,
            templateCtx: makeTemplateCtx(workingLearned, workingGlyphs),
            fromUpload: true,
            forceLigature,
            redetectCCA: true
          });

          // Auto-trace & import Ligature PNG/SVG sheets immediately when enabled
          const hasLigaBoxes = processed.boxes.some(b => isLigatureLabel(b.char));
          if (hasLigaBoxes && settings.autoImportLigatures) {
            const res = traceSheetIntoGlyphs(processed, workingGlyphs, workingLearned, settings);
            workingGlyphs = res.nextGlyphs;
            workingLearned = res.nextLearned;
            totalAutoLig += res.ligImported;
            processed = { ...processed, importedCount: res.imported, status: 'imported' };
          }

          newItems.push(processed);
        } catch (err) {
          showToast((err as Error).message, 'error');
        }
      }

      if (!newItems.length) return;

      setSheets(prev => [...prev, ...newItems]);
      setActiveSheetId(newItems[0].id);
      setDefaultGroups(newItems[0].targetGroups);
      setDefaultSeq(newItems[0].targetSeq);
      setQaResults(null);

      if (workingGlyphs !== glyphs) {
        setGlyphs(workingGlyphs);
        setRegistryVersion(v => v + 1);
        void compilePreview(workingGlyphs, meta, false);
      }
      if (workingLearned !== learned) {
        setLearned(workingLearned);
        persistLearnedToStorage(workingLearned);
        clearLearnedTemplateCache();
      }

      if (totalAutoLig > 0) {
        showToast(
          `🔗 ${totalAutoLig} Ligatures otomatis terdeteksi & ditambahkan ke OpenType GSUB!`,
          'success'
        );
      } else if (newItems.length > 1) {
        const totalBoxes = newItems.reduce((s, sh) => s + (sh.summary?.active ?? sh.boxes.length), 0);
        showToast(
          `Batch: ${newItems.length} sheet dimuat${svgSheetCount ? ` (${svgSheetCount} SVG Lossless)` : ''} (${totalBoxes} kotak aktif).`,
          'success'
        );
      } else {
        const sh = newItems[0];
        const s = sh.summary;
        const skipped = sh.rowMeta.filter(r => r.role === 'ignore').length;
        const svgBadge = sh.svgVectorData ? '✦ SVG Vektor Asli (Lossless) · ' : '';
        showToast(
          `${svgBadge}"${sh.name}": ${s?.active ?? sh.boxes.length} kotak aktif${skipped ? ` (${skipped} baris judul diabaikan)` : ''}${s ? ` · 🟢${s.green} 🟡${s.amber} 🔴${s.red + s.unknown}` : ''}.`,
          'success'
        );
      }
    },
    [glyphs, learned, defaultGroups, defaultSeq, settings, meta, makeTemplateCtx, traceSheetIntoGlyphs, compilePreview, showToast]
  );

  const handleLoadDemo = useCallback(
    (type: DemoSheetType) => {
      const demo = createDemoSheet(type);
      const { offCanvas, thumbUrl, imgW, imgH } = createOffscreenCanvas(demo.canvas);
      const baseItem: BatchSheetItem = {
        id: `demo_${Date.now()}_${sheetIdRef.current++}`,
        name: demo.name,
        thumbUrl,
        img: demo.canvas,
        offCanvas,
        imgW,
        imgH,
        cropRect: null,
        boxes: [],
        rowMeta: [],
        unifiedScale: null,
        nextBoxId: 1,
        selectedBoxId: null,
        targetGroups: demo.groups,
        targetSeq: demo.seq,
        summary: null,
        importedCount: 0,
        status: 'ready'
      };

      const processed = processSheetPipeline({
        sheet: baseItem,
        settings,
        meta,
        templateCtx: makeTemplateCtx(),
        fromUpload: true,
        forceLigature: type === 'ligatures',
        redetectCCA: true
      });

      setSheets(prev => [...prev, processed]);
      setActiveSheetId(processed.id);
      setDefaultGroups(processed.targetGroups);
      setDefaultSeq(processed.targetSeq);
      setQaResults(null);
      const skipped = processed.rowMeta.filter(r => r.role === 'ignore').length;
      showToast(
        `${demo.name}: ${processed.summary?.active ?? processed.boxes.length} kotak aktif${skipped ? ` (${skipped} baris judul otomatis diabaikan)` : ''}.`,
        'success'
      );
    },
    [settings, meta, makeTemplateCtx, showToast]
  );

  // --- Settings & Preset Modular updates ---
  const handleUpdateSettings = useCallback(
    (patch: Partial<SlicerSettings>, redetect = false, relabelOnly = false) => {
      const nextSettings = { ...settings, ...patch };
      setSettings(nextSettings);
      if (activeSheet && (redetect || relabelOnly || patch.scaleMode)) {
        replaceActiveSheet(sh => {
          if (redetect || relabelOnly) {
            return processSheetPipeline({
              sheet: sh,
              settings: nextSettings,
              meta,
              templateCtx: makeTemplateCtx(undefined, undefined, nextSettings),
              fromUpload: false,
              redetectCCA: redetect
            });
          }
          const m = computeSheetMetrics(sh.boxes, sh.rowMeta, meta, nextSettings.scaleMode, true);
          return { ...sh, rowMeta: m.rowMeta, unifiedScale: m.unifiedScale };
        });
      }
    },
    [settings, activeSheet, meta, makeTemplateCtx, replaceActiveSheet]
  );

  const applyGroupsAndSeqToActive = useCallback(
    (groups: PresetGroupId[], seq: string, redetectRoles = false) => {
      setDefaultGroups(groups);
      setDefaultSeq(seq);
      if (!activeSheet) return;
      replaceActiveSheet(sh => {
        const updated: BatchSheetItem = { ...sh, targetGroups: groups, targetSeq: seq };
        return processSheetPipeline({
          sheet: updated,
          settings,
          meta,
          templateCtx: makeTemplateCtx(),
          fromUpload: false,
          redetectCCA: redetectRoles
        });
      });
    },
    [activeSheet, settings, meta, makeTemplateCtx, replaceActiveSheet]
  );

  const handleToggleGroupChip = useCallback(
    (group: PresetGroupId) => {
      const cur = activeSheet ? activeSheet.targetGroups : defaultGroups;
      const next = cur.includes(group) ? cur.filter(g => g !== group) : [...cur, group];
      const safeNext = next.length ? next : [group];
      applyGroupsAndSeqToActive(safeNext, buildSequenceFromGroups(safeNext), false);
    },
    [activeSheet, defaultGroups, applyGroupsAndSeqToActive]
  );

  const handleApplyFullSheet = useCallback(() => {
    applyGroupsAndSeqToActive(FULL_SHEET_GROUPS, buildSequenceFromGroups(FULL_SHEET_GROUPS), true);
  }, [applyGroupsAndSeqToActive]);

  const handleApplyQuickSplit = useCallback(
    (splitId: string) => {
      const p = QUICK_SPLIT_PRESETS[splitId];
      if (!p) return;
      const seq = splitId === 'ligatures' ? buildSequenceFromGroups(['ligatures']) : p.seq;
      applyGroupsAndSeqToActive(p.groups, seq, splitId === 'full');
    },
    [applyGroupsAndSeqToActive]
  );

  const handleChangeTargetSeq = useCallback(
    (seq: string) => {
      const groups = detectGroupsFromTokens(parseTargetSequence(seq));
      applyGroupsAndSeqToActive(groups.length ? groups : defaultGroups, seq, false);
    },
    [defaultGroups, applyGroupsAndSeqToActive]
  );

  const handleRunCCA = useCallback(() => {
    if (!activeSheet) { showToast('Unggah sheet PNG atau muat Demo terlebih dahulu.', 'warn'); return; }
    replaceActiveSheet(sh =>
      processSheetPipeline({
        sheet: sh,
        settings,
        meta,
        templateCtx: makeTemplateCtx(),
        fromUpload: false,
        redetectCCA: true
      })
    );
    showToast('Deteksi CCA & pengenalan label diperbarui.', 'info');
  }, [activeSheet, settings, meta, makeTemplateCtx, replaceActiveSheet, showToast]);

  const handleRelabel = useCallback(() => {
    if (!activeSheet) return;
    replaceActiveSheet(sh =>
      processSheetPipeline({
        sheet: sh,
        settings,
        meta,
        templateCtx: makeTemplateCtx(),
        fromUpload: false,
        redetectCCA: false
      })
    );
    showToast('Label dikenali ulang dari bentuk.', 'info');
  }, [activeSheet, settings, meta, makeTemplateCtx, replaceActiveSheet, showToast]);

  const handleConfirmAll = useCallback(() => {
    if (!activeSheet) return;
    const roleByRow = new Map<number, RowRole>();
    activeSheet.rowMeta.forEach(rm => roleByRow.set(rm.rowIndex, rm.role));
    const activeLabeled = activeSheet.boxes.filter(b => roleByRow.get(b.rowIndex) !== 'ignore' && (b.char || '').trim());
    if (!activeLabeled.length) { showToast('Belum ada kotak berlabel untuk dikonfirmasi.', 'warn'); return; }

    const lockedBoxes = activeSheet.boxes.map(b => {
      if (roleByRow.get(b.rowIndex) === 'ignore' || !(b.char || '').trim()) return b;
      return { ...b, locked: true, charSource: 'manual' as const, confidence: 1 };
    });

    const { learned: nextLearned, count } = learnFromBoxes(
      activeSheet.offCanvas,
      lockedBoxes,
      settings,
      learned,
      { force: true, rowMeta: activeSheet.rowMeta }
    );
    setLearned(nextLearned);
    persistLearnedToStorage(nextLearned);
    clearLearnedTemplateCache();

    replaceActiveSheet(sh =>
      processSheetPipeline({
        sheet: { ...sh, boxes: lockedBoxes },
        settings,
        meta,
        templateCtx: makeTemplateCtx(nextLearned),
        fromUpload: false,
        redetectCCA: false
      })
    );
    showToast(`${activeLabeled.length} label dikunci & ${count} contoh bentuk disimpan (Kalibrasi Sekali).`, 'success');
  }, [activeSheet, settings, learned, meta, makeTemplateCtx, replaceActiveSheet, showToast]);

  const handleRunQA = useCallback(async () => {
    if (!activeSheet) { showToast('Muat sheet terlebih dahulu untuk menjalankan QA.', 'warn'); return; }
    setQaResults(null);
    setQaProgress('Memulai QA Acak Sheet…');
    const results = await runShuffleQABenchmark({
      offCanvas: activeSheet.offCanvas,
      boxes: activeSheet.boxes,
      rowMeta: activeSheet.rowMeta,
      targetSeq: activeSheet.targetSeq,
      settings,
      templateCtx: makeTemplateCtx(),
      trials: 5,
      onProgress: msg => setQaProgress(msg)
    });
    setQaProgress(null);
    setQaResults(results);
  }, [activeSheet, settings, makeTemplateCtx, showToast]);

  const handleResetLearned = useCallback(() => {
    if (!learnedCount) { showToast('Belum ada contoh bentuk yang dipelajari.', 'info'); return; }
    if (!window.confirm(`Hapus contoh bentuk untuk ${learnedCount} karakter yang sudah dipelajari?`)) return;
    setLearned({});
    persistLearnedToStorage({});
    clearLearnedTemplateCache();
    if (activeSheet) {
      replaceActiveSheet(sh =>
        processSheetPipeline({
          sheet: sh,
          settings,
          meta,
          templateCtx: makeTemplateCtx({}),
          fromUpload: false,
          redetectCCA: false
        })
      );
    }
    showToast('Semua contoh bentuk yang dipelajari dihapus.', 'info');
  }, [learnedCount, activeSheet, settings, meta, makeTemplateCtx, replaceActiveSheet, showToast]);

  // --- Box & Row-Role interactions ---
  const handleSetRowRole = useCallback(
    (rowIndex: number, role: RowRole) => {
      replaceActiveSheet(sh => {
        const nextRows = sh.rowMeta.map(rm =>
          rm.rowIndex === rowIndex ? { ...rm, role, manualRole: true, autoReason: 'Manual' } : rm
        );
        return processSheetPipeline({
          sheet: { ...sh, rowMeta: nextRows },
          settings,
          meta,
          templateCtx: makeTemplateCtx(),
          fromUpload: false,
          redetectCCA: false
        });
      });
    },
    [settings, meta, makeTemplateCtx, replaceActiveSheet]
  );

  const handleCycleRowRole = useCallback(
    (rowIndex: number) => {
      if (!activeSheet) return;
      const rm = activeSheet.rowMeta.find(r => r.rowIndex === rowIndex);
      const idx = rm ? ROLE_CYCLE.indexOf(rm.role) : 0;
      handleSetRowRole(rowIndex, ROLE_CYCLE[(idx + 1) % ROLE_CYCLE.length]);
    },
    [activeSheet, handleSetRowRole]
  );

  const handleToggleRowIgnore = useCallback(
    (rowIndex: number) => {
      if (!activeSheet) return;
      const rm = activeSheet.rowMeta.find(r => r.rowIndex === rowIndex);
      if (!rm) return;
      handleSetRowRole(rowIndex, rm.role === 'ignore' ? 'mixed' : 'ignore');
    },
    [activeSheet, handleSetRowRole]
  );

  const handleUpdateCropRect = useCallback(
    (rect: CropRect | null) => {
      replaceActiveSheet(sh =>
        processSheetPipeline({
          sheet: { ...sh, cropRect: rect },
          settings,
          meta,
          templateCtx: makeTemplateCtx(),
          fromUpload: false,
          redetectCCA: true
        })
      );
      showToast(rect ? 'Area crop diterapkan dan CCA dijalankan ulang.' : 'Crop area direset.', 'info');
    },
    [settings, meta, makeTemplateCtx, replaceActiveSheet, showToast]
  );

  const handleUpdateBoxChar = useCallback(
    (boxId: number, ch: string) => {
      replaceActiveSheet(sh => {
        const locked = !!(ch || '').trim();
        const nextBoxes = sh.boxes.map(b =>
          b.id === boxId ? { ...b, char: ch, locked, charSource: 'manual' as const, confidence: locked ? 1 : 0 } : b
        );
        return processSheetPipeline({
          sheet: { ...sh, boxes: nextBoxes },
          settings,
          meta,
          templateCtx: makeTemplateCtx(),
          fromUpload: false,
          redetectCCA: false
        });
      });
    },
    [settings, meta, makeTemplateCtx, replaceActiveSheet]
  );

  const handleToggleLockBox = useCallback(
    (boxId: number) => {
      replaceActiveSheet(sh => {
        const nextBoxes = sh.boxes.map(b => {
          if (b.id !== boxId) return b;
          const nextLocked = !b.locked;
          return { ...b, locked: nextLocked, charSource: nextLocked ? ('manual' as const) : b.charSource, confidence: nextLocked ? 1 : b.confidence };
        });
        return processSheetPipeline({
          sheet: { ...sh, boxes: nextBoxes },
          settings,
          meta,
          templateCtx: makeTemplateCtx(),
          fromUpload: false,
          redetectCCA: false
        });
      });
    },
    [settings, meta, makeTemplateCtx, replaceActiveSheet]
  );

  const handleSwapBoxes = useCallback(
    (srcId: number, dstId: number) => {
      replaceActiveSheet(sh => {
        const src = sh.boxes.find(b => b.id === srcId);
        const dst = sh.boxes.find(b => b.id === dstId);
        if (!src || !dst) return sh;
        const nextBoxes = sh.boxes.map(b => {
          if (b.id === srcId) return { ...b, char: dst.char, locked: !!(dst.char || '').trim(), charSource: 'manual' as const, confidence: 1 };
          if (b.id === dstId) return { ...b, char: src.char, locked: !!(src.char || '').trim(), charSource: 'manual' as const, confidence: 1 };
          return b;
        });
        return processSheetPipeline({
          sheet: { ...sh, boxes: nextBoxes, selectedBoxId: dstId },
          settings,
          meta,
          templateCtx: makeTemplateCtx(),
          fromUpload: false,
          redetectCCA: false
        });
      });
      showToast('Label 2 kotak ditukar & dikunci.', 'success');
    },
    [settings, meta, makeTemplateCtx, replaceActiveSheet, showToast]
  );

  const handleUpdateBoxGeom = useCallback(
    (boxId: number, x: number, y: number, w: number, h: number, commit: boolean) => {
      replaceActiveSheet(sh => {
        const nextBoxes = sh.boxes.map(b =>
          b.id === boxId
            ? {
                ...b,
                x, y, w, h,
                ...(commit ? { rawLeft: x, rawRight: x + w, rawTop: y, rawBottom: y + h, _recInk: undefined } : {})
              }
            : b
        );
        return { ...sh, boxes: nextBoxes };
      });
    },
    [replaceActiveSheet]
  );

  const handleAddManualBox = useCallback(
    (rect: CropRect) => {
      replaceActiveSheet(sh => {
        const cy = rect.y + rect.h * 0.5;
        let bestRow = 0, bestD = Infinity;
        sh.rowMeta.forEach(rm => {
          const d = Math.abs(cy - rm.baselineY);
          if (d < bestD) { bestD = d; bestRow = rm.rowIndex; }
        });
        const newBox: SlicerBox = {
          id: sh.nextBoxId,
          rowIndex: bestRow,
          x: Math.max(0, Math.round(rect.x)),
          y: Math.max(0, Math.round(rect.y)),
          w: Math.round(rect.w),
          h: Math.round(rect.h),
          rawLeft: rect.x,
          rawRight: rect.x + rect.w,
          rawTop: rect.y,
          rawBottom: rect.y + rect.h,
          char: '',
          charSource: null,
          confidence: null,
          candidates: [],
          locked: false
        };
        return processSheetPipeline({
          sheet: { ...sh, boxes: [...sh.boxes, newBox], nextBoxId: sh.nextBoxId + 1, selectedBoxId: newBox.id },
          settings,
          meta,
          templateCtx: makeTemplateCtx(),
          fromUpload: false,
          redetectCCA: false
        });
      });
    },
    [settings, meta, makeTemplateCtx, replaceActiveSheet]
  );

  const handleUpdateBaseline = useCallback(
    (rowIndex: number, baselineY: number) => {
      replaceActiveSheet(sh => {
        const nextRows = sh.rowMeta.map(rm =>
          rm.rowIndex === rowIndex ? { ...rm, baselineY, manualBaseline: true } : rm
        );
        const m = computeSheetMetrics(sh.boxes, nextRows, meta, settings.scaleMode, true);
        return { ...sh, rowMeta: m.rowMeta, unifiedScale: m.unifiedScale };
      });
    },
    [meta, settings.scaleMode, replaceActiveSheet]
  );

  const handleMergeNextBox = useCallback(() => {
    replaceActiveSheet(sh => {
      const idx = sh.boxes.findIndex(b => b.id === sh.selectedBoxId);
      if (idx < 0 || idx >= sh.boxes.length - 1) { showToast('Tidak ada kotak berikutnya untuk digabung.', 'warn'); return sh; }
      const a = sh.boxes[idx], b = sh.boxes[idx + 1];
      const x0 = Math.min(a.x, b.x), y0 = Math.min(a.y, b.y);
      const x1 = Math.max(a.x + a.w, b.x + b.w), y1 = Math.max(a.y + a.h, b.y + b.h);
      const merged: SlicerBox = {
        ...a,
        x: x0, y: y0, w: x1 - x0, h: y1 - y0,
        rawLeft: Math.min(a.rawLeft, b.rawLeft),
        rawRight: Math.max(a.rawRight, b.rawRight),
        rawTop: Math.min(a.rawTop, b.rawTop),
        rawBottom: Math.max(a.rawBottom, b.rawBottom),
        locked: false,
        _recInk: undefined
      };
      const nextBoxes = [...sh.boxes];
      nextBoxes.splice(idx, 2, merged);
      return processSheetPipeline({
        sheet: { ...sh, boxes: nextBoxes },
        settings,
        meta,
        templateCtx: makeTemplateCtx(),
        fromUpload: false,
        redetectCCA: false
      });
    });
  }, [settings, meta, makeTemplateCtx, replaceActiveSheet, showToast]);

  const handleSplitBox = useCallback(
    (dir: 'lr' | 'tb') => {
      replaceActiveSheet(sh => {
        const idx = sh.boxes.findIndex(b => b.id === sh.selectedBoxId);
        if (idx < 0) return sh;
        const a = sh.boxes[idx];
        let b1: SlicerBox, b2: SlicerBox;
        if (dir === 'lr') {
          const hw = Math.max(6, Math.floor(a.w * 0.5));
          b1 = { ...a, w: hw, rawLeft: a.x, rawRight: a.x + hw, locked: false, _recInk: undefined };
          b2 = { ...a, id: sh.nextBoxId, x: a.x + hw, w: Math.max(6, a.w - hw), rawLeft: a.x + hw, rawRight: a.x + a.w, char: '', locked: false, candidates: [], _recInk: undefined };
        } else {
          const hh = Math.max(6, Math.floor(a.h * 0.5));
          b1 = { ...a, h: hh, rawTop: a.y, rawBottom: a.y + hh, locked: false, _recInk: undefined };
          b2 = { ...a, id: sh.nextBoxId, y: a.y + hh, h: Math.max(6, a.h - hh), rowIndex: a.rowIndex + 1, rawTop: a.y + hh, rawBottom: a.y + a.h, char: '', locked: false, candidates: [], _recInk: undefined };
        }
        const nextBoxes = [...sh.boxes];
        nextBoxes.splice(idx, 1, b1, b2);
        return processSheetPipeline({
          sheet: { ...sh, boxes: nextBoxes, nextBoxId: sh.nextBoxId + 1 },
          settings,
          meta,
          templateCtx: makeTemplateCtx(),
          fromUpload: false,
          redetectCCA: false
        });
      });
    },
    [settings, meta, makeTemplateCtx, replaceActiveSheet]
  );

  const handleDeleteBox = useCallback(() => {
    replaceActiveSheet(sh => {
      const idx = sh.boxes.findIndex(b => b.id === sh.selectedBoxId);
      if (idx < 0) return sh;
      const nextBoxes = sh.boxes.filter((_, i) => i !== idx);
      const nextSel = nextBoxes[Math.min(idx, nextBoxes.length - 1)]?.id ?? null;
      return processSheetPipeline({
        sheet: { ...sh, boxes: nextBoxes, selectedBoxId: nextSel },
        settings,
        meta,
        templateCtx: makeTemplateCtx(),
        fromUpload: false,
        redetectCCA: false
      });
    });
  }, [settings, meta, makeTemplateCtx, replaceActiveSheet]);

  // --- Tracing single box, active sheet, or ALL sheets in Batch Queue ---
  const handleTraceSelectedBox = useCallback(() => {
    if (!activeSheet) return;
    const box = activeSheet.boxes.find(b => b.id === activeSheet.selectedBoxId);
    if (!box) { showToast('Pilih satu kotak terlebih dahulu.', 'warn'); return; }
    const raw = (box.char || '').trim();
    const key = resolveTargetBoxKey(raw);
    if (!key) { showToast('Isi target karakter di Inspektor Kotak terlebih dahulu.', 'warn'); return; }
    const g = activeSheet.svgVectorData
      ? extractSvgBoxToFontGlyph(activeSheet.svgVectorData, box, activeSheet.rowMeta, activeSheet.unifiedScale, meta, settings)
      : traceBoxToFontGlyph(activeSheet.offCanvas, box, activeSheet.rowMeta, activeSheet.unifiedScale, meta, settings);
    if (!g) { showToast('Tidak ada bentuk yang bisa diimpor pada kotak ini.', 'warn'); return; }

    const nextGlyphs = { ...glyphs, [key]: g };
    clearProjectTemplateCache(key);
    const lr = learnFromBoxes(activeSheet.offCanvas, [box], settings, learned, { force: true, rowMeta: activeSheet.rowMeta });
    setGlyphs(nextGlyphs);
    setLearned(lr.learned);
    persistLearnedToStorage(lr.learned);
    clearLearnedTemplateCache();
    setRegistryVersion(v => v + 1);
    void compilePreview(nextGlyphs, meta, false);
    const verb = activeSheet.svgVectorData ? 'diimpor lossless dari SVG' : 'berhasil di-trace';
    showToast(`${isLigatureLabel(raw) ? 'Ligature' : 'Glyph'} "${raw}" ${verb} (${countNodes(g.contours)} node)!`, 'success');
  }, [activeSheet, meta, settings, glyphs, learned, compilePreview, showToast]);

  const handleTraceActiveSheet = useCallback(() => {
    if (!activeSheet) { showToast('Belum ada sheet aktif.', 'warn'); return; }
    const res = traceSheetIntoGlyphs(activeSheet, glyphs, learned, settings);
    setGlyphs(res.nextGlyphs);
    setLearned(res.nextLearned);
    persistLearnedToStorage(res.nextLearned);
    clearLearnedTemplateCache();
    setRegistryVersion(v => v + 1);
    replaceActiveSheet(sh => ({ ...sh, importedCount: res.imported, status: 'imported' }));
    void compilePreview(res.nextGlyphs, meta, false);
    const msg = res.ligImported > 0
      ? `Berhasil trace & impor ${res.imported} glyph (${res.ligImported} OpenType Ligatures siap di Tab 5 & Live Review)!`
      : `Berhasil trace & impor ${res.imported} glyph${res.learnedAdded ? ` · ${res.learnedAdded} contoh bentuk disimpan` : ''}!`;
    showToast(msg, res.imported > 0 ? 'success' : 'warn');
  }, [activeSheet, glyphs, learned, settings, meta, traceSheetIntoGlyphs, replaceActiveSheet, compilePreview, showToast]);

  const handleTraceAllSheets = useCallback(() => {
    if (!sheets.length) return;
    let workingGlyphs = glyphs;
    let workingLearned = learned;
    let totalImported = 0;
    let totalLig = 0;

    const updatedSheets = sheets.map(sh => {
      const res = traceSheetIntoGlyphs(sh, workingGlyphs, workingLearned, settings);
      workingGlyphs = res.nextGlyphs;
      workingLearned = res.nextLearned;
      totalImported += res.imported;
      totalLig += res.ligImported;
      return { ...sh, importedCount: res.imported, status: 'imported' as const };
    });

    setSheets(updatedSheets);
    setGlyphs(workingGlyphs);
    setLearned(workingLearned);
    persistLearnedToStorage(workingLearned);
    clearLearnedTemplateCache();
    setRegistryVersion(v => v + 1);
    void compilePreview(workingGlyphs, meta, false);
    showToast(
      `Batch selesai: ${totalImported} glyph dari ${sheets.length} sheet diimpor${totalLig ? ` (${totalLig} Ligatures)` : ''}!`,
      totalImported > 0 ? 'success' : 'warn'
    );
  }, [sheets, glyphs, learned, settings, meta, traceSheetIntoGlyphs, compilePreview, showToast]);

  // --- Tab 2, 3, 4, 5 & Project Save/Load handlers ---
  const handleImportBulkSvg = useCallback(
    async (files: FileList) => {
      const nextGlyphs = { ...glyphs };
      const sheetSvgs: File[] = [];
      let count = 0;

      for (const file of Array.from(files)) {
        const key = resolveSvgFilenameToKey(file.name);
        if (!key) {
          if (file.type === 'image/svg+xml' || /\.svg$/i.test(file.name)) {
            sheetSvgs.push(file);
          }
          continue;
        }
        const g = parseSvgStringToGlyph(await file.text(), meta);
        if (g) {
          nextGlyphs[key] = g;
          clearProjectTemplateCache(key);
          count++;
        }
      }

      if (count > 0) {
        setGlyphs(nextGlyphs);
        setRegistryVersion(v => v + 1);
        void compilePreview(nextGlyphs, meta, false);
        showToast(`Bulk SVG: ${count} glyph berhasil diimpor.`, 'success');
      }

      // Auto-route Full-Sheet SVGs (e.g. uppercase.svg, lowercase.svg, font_sheet.svg) into Tab 1 Slicer Lossless!
      if (sheetSvgs.length > 0) {
        setActiveTab('slicer');
        await handleUploadFiles(sheetSvgs, false);
        showToast(
          `✦ ${sheetSvgs.length} Full-Sheet SVG diarahkan ke Tab 1 Smart Slicer (Lossless Vektor Asli)!`,
          'info'
        );
      } else if (count === 0) {
        showToast('Tidak ada file SVG yang valid atau dikenali.', 'warn');
      }
    },
    [glyphs, meta, compilePreview, handleUploadFiles, showToast]
  );

  const handleGeneratePunct = useCallback(() => {
    const { nextGlyphs, added, addedKeys } = generateGeometricPunctuationGlyphs(glyphs, meta, {
      lsb: settings.lsbDef
    });
    setGlyphs(nextGlyphs);
    void compilePreview(nextGlyphs, meta, false);
    showToast(
      added
        ? `⚡ Smart Auto-Rakit selesai: ${added} simbol & tanda baca baru (${addedKeys.slice(0, 12).join(' ')}${addedKeys.length > 12 ? '…' : ''}) dirakit dari bentuk asli font Anda!`
        : 'Semua simbol yang bisa dirakit otomatis sudah terisi.',
      'success'
    );
  }, [glyphs, meta, settings.lsbDef, compilePreview, showToast]);

  const handleMergeAllOverlaps = useCallback(() => {
    const keys = Object.keys(glyphs);
    if (!keys.length) { showToast('Belum ada glyph di proyek.', 'warn'); return; }
    const nextGlyphs: Record<string, GlyphData> = {};
    let mergedGlyphs = 0;
    keys.forEach(k => {
      const g = glyphs[k];
      if (!g || g.contours.length < 2) {
        nextGlyphs[k] = g;
        return;
      }
      const u = unionGlyphContours(g.contours);
      if (u.length !== g.contours.length || JSON.stringify(u) !== JSON.stringify(g.contours)) {
        mergedGlyphs++;
      }
      nextGlyphs[k] = { ...g, contours: u };
      clearProjectTemplateCache(k);
    });
    setGlyphs(nextGlyphs);
    void compilePreview(nextGlyphs, meta, false);
    showToast(
      `⊞ Merge Overlap selesai: ${mergedGlyphs} glyph dibersihkan & disatukan menjadi outline utuh tanpa ruang bolong!`,
      'success'
    );
  }, [glyphs, meta, compilePreview, showToast]);

  const handleCopyGlyph = useCallback(
    (key: string) => {
      const g = glyphs[key];
      if (!g) { showToast(`Glyph "${key}" masih kosong.`, 'warn'); return; }
      setClipboardGlyph({
        key,
        glyph: { contours: cloneContours(g.contours), advanceWidth: g.advanceWidth }
      });
      showToast(`📋 Glyph "${key}" disalin — klik Paste di slot kosong atau di Node Editor.`, 'info');
    },
    [glyphs, showToast]
  );

  const handlePasteGlyph = useCallback(
    (targetKey: string) => {
      if (!clipboardGlyph) { showToast('Clipboard masih kosong — Copy glyph terlebih dahulu.', 'warn'); return; }
      const cloned: GlyphData = {
        contours: cloneContours(clipboardGlyph.glyph.contours),
        advanceWidth: clipboardGlyph.glyph.advanceWidth
      };
      clearProjectTemplateCache(targetKey);
      const next = { ...glyphs, [targetKey]: cloned };
      setGlyphs(next);
      setRegistryVersion(v => v + 1);
      showToast(`📥 Salinan "${clipboardGlyph.key}" ditempel ke "${targetKey}"!`, 'success');
    },
    [clipboardGlyph, glyphs, showToast]
  );

  const handleAddEmptyGlyph = useCallback((key: string) => {
    setActiveEditorKey(key);
    setActiveTab('editor');
  }, []);

  const handleImportSingleSvg = useCallback(
    async (targetKey: string, file: File) => {
      const g = parseSvgStringToGlyph(await file.text(), meta);
      if (!g) { showToast('Gagal membaca path dari file SVG tersebut.', 'error'); return; }
      clearProjectTemplateCache(targetKey);
      const next = { ...glyphs, [targetKey]: g };
      setGlyphs(next);
      setRegistryVersion(v => v + 1);
      void compilePreview(next, meta, false);
      showToast(`File "${file.name}" diimpor ke "${targetKey}"!`, 'success');
    },
    [glyphs, meta, compilePreview, showToast]
  );

  const handleAutoSpaceAll = useCallback(() => {
    const lsb = settings.lsbDef, rsb = settings.rsbDef;
    const nextGlyphs: Record<string, GlyphData> = {};
    let n = 0;
    Object.entries(glyphs).forEach(([k, g]) => {
      const b = getGlyphBounds(g.contours);
      if (!b) { nextGlyphs[k] = g; return; }
      const dx = Math.round(lsb - b.minX);
      const nextC = cloneContours(g.contours);
      nextC.forEach(c => c.forEach(p => {
        p.x += dx;
        if (p.hIn) p.hIn.x += dx;
        if (p.hOut) p.hOut.x += dx;
      }));
      nextGlyphs[k] = { contours: nextC, advanceWidth: Math.max(120, Math.round(b.width + lsb + rsb)) };
      n++;
    });
    setGlyphs(nextGlyphs);
    void compilePreview(nextGlyphs, meta, false);
    showToast(`Auto-spacing diterapkan ke ${n} glyph (LSB=${lsb}, RSB=${rsb}).`, 'success');
  }, [glyphs, settings.lsbDef, settings.rsbDef, meta, compilePreview, showToast]);

  const handleBatchMatchScale = useCallback(
    (refKey: string, targetsRaw: string) => {
      const refG = glyphs[refKey.trim()];
      if (!refG) { showToast(`Glyph referensi "${refKey}" belum ada.`, 'warn'); return; }
      const refB = getGlyphBounds(refG.contours);
      if (!refB || refB.maxY <= 10) { showToast('Glyph referensi tidak valid.', 'warn'); return; }

      const targets = targetsRaw.includes(' ') ? targetsRaw.split(/\s+/) : targetsRaw.split('');
      const nextGlyphs = { ...glyphs };
      let updated = 0;

      targets.forEach(t => {
        const k = resolveTargetBoxKey(t);
        if (!k || !nextGlyphs[k]) return;
        const g = nextGlyphs[k];
        const b = getGlyphBounds(g.contours);
        if (!b || b.maxY <= 10) return;
        const factor = refB.maxY / b.maxY;
        const nextC = cloneContours(g.contours);
        const sc = (p: { x: number; y: number }) => ({
          x: Math.round((p.x - b.minX) * factor + settings.lsbDef),
          y: Math.round(p.y * factor)
        });
        nextC.forEach(c => c.forEach(p => {
          const np = sc(p);
          p.x = np.x; p.y = np.y;
          if (p.hIn) p.hIn = sc(p.hIn);
          if (p.hOut) p.hOut = sc(p.hOut);
        }));
        const nb = getGlyphBounds(nextC);
        nextGlyphs[k] = { contours: nextC, advanceWidth: Math.max(120, Math.round((nb ? nb.width : 300) + settings.lsbDef + settings.rsbDef)) };
        clearProjectTemplateCache(k);
        updated++;
      });

      setGlyphs(nextGlyphs);
      void compilePreview(nextGlyphs, meta, false);
      showToast(`${updated} glyph disamakan ke "${refKey}" (maxY=${Math.round(refB.maxY)}).`, updated ? 'success' : 'warn');
    },
    [glyphs, settings.lsbDef, settings.rsbDef, meta, compilePreview, showToast]
  );

  const handleSaveProject = useCallback(() => {
    const { json, filename } = serializeProjectJSON(meta, glyphs, learned, kerning);
    downloadBlob(new Blob([json], { type: 'application/json' }), filename);
    setCreatorDirty(false);
    const kCount = Object.keys(resolvedKerningPairs).length;
    showToast(
      `Proyek disimpan (${Object.keys(glyphs).length} glyph${kCount ? `, ${kCount} kern pairs` : ''}) ke ${filename}.`,
      'success'
    );
  }, [meta, glyphs, learned, kerning, resolvedKerningPairs, showToast]);

  const handleLoadProject = useCallback(
    async (file: File) => {
      try {
        const parsed = parseProjectJSON(await file.text());
        setMeta(parsed.meta);
        setGlyphs(parsed.glyphs);
        setKerning(parsed.kerning);
        clearProjectTemplateCache();
        if (parsed.learned) {
          const merged = { ...learned, ...parsed.learned };
          setLearned(merged);
          persistLearnedToStorage(merged);
          clearLearnedTemplateCache();
        }
        const firstKey = Object.keys(parsed.glyphs)[0] || null;
        setActiveEditorKey(firstKey);
        setRegistryVersion(v => v + 1);
        setCreatorDirty(false);
        void compilePreview(parsed.glyphs, parsed.meta, false, parsed.kerning);
        const kCount = Object.keys(resolveEffectiveKerningPairs(parsed.kerning, parsed.glyphs)).length;
        showToast(
          `Proyek "${file.name}" dimuat (${Object.keys(parsed.glyphs).length} glyph${kCount ? `, ${kCount} kern pairs` : ''})!`,
          'success'
        );
      } catch (err) {
        showToast('Gagal membuka JSON: ' + (err as Error).message, 'error');
      }
    },
    [learned, compilePreview, showToast]
  );

  const handleExportFont = useCallback(
    (format: 'otf' | 'ttf' | 'woff') => {
      const total = Object.keys(glyphs).length;
      if (!total) { showToast('Belum ada glyph untuk diekspor.', 'warn'); return; }
      try {
        const { filename, activeLigaCount, activeKernCount } = exportFontBinary(
          format,
          glyphs,
          meta,
          resolvedKerningPairs
        );
        showToast(
          `Berhasil ekspor ${filename} (${total} glyph${activeKernCount ? `, ${activeKernCount} GPOS kern` : ''}${activeLigaCount ? `, ${activeLigaCount} GSUB liga` : ''})!`,
          'success'
        );
      } catch (err) {
        showToast('Gagal ekspor font: ' + (err as Error).message, 'error');
      }
    },
    [glyphs, meta, resolvedKerningPairs, showToast]
  );

  const handleInstallPwa = useCallback(async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    setInstallPrompt(null);
  }, [installPrompt]);

  const performRouteTransition = useCallback(
    (targetRoute: TypeLabRoute, sendFontToDeck = false) => {
      if (sendFontToDeck && Object.keys(glyphs).length > 0) {
        try {
          const deckFont = loadDeckFontFromCreatorState(glyphs, meta, resolvedKerningPairs);
          setHandoffDeckFont(deckFont);
          showToast(`✒️ Font "${meta.family}" dikirim langsung ke Mockup Deck!`, 'success');
        } catch (err) {
          showToast('Gagal menyiapkan font untuk Mockup Deck: ' + (err as Error).message, 'error');
        }
      }
      if (targetRoute === 'deck') {
        setDeckVisited(true);
        setDeckDirty(true);
      }
      if (targetRoute === 'home') {
        void loadCreatorDraft().then(setCreatorDraft);
        void loadDeckDraft().then(setDeckDraft);
      }
      setRoute(targetRoute);
    },
    [glyphs, meta, resolvedKerningPairs, showToast]
  );

  const requestNavigate = useCallback(
    (targetRoute: TypeLabRoute, opts?: { sendFontToDeck?: boolean }) => {
      if (route === 'creator') {
        const hasCreatorWork = creatorDirty || Object.keys(glyphs).length > 0 || sheets.length > 0;
        if (hasCreatorWork && creatorDirty) {
          setSaveGuard({
            open: true,
            from: 'Type Creator',
            targetRoute,
            sendFontToDeck: opts?.sendFontToDeck
          });
          return;
        }
      } else if (route === 'deck') {
        if (deckDirty) {
          setSaveGuard({
            open: true,
            from: 'Mockup Deck',
            targetRoute,
            sendFontToDeck: opts?.sendFontToDeck
          });
          return;
        }
      }
      performRouteTransition(targetRoute, opts?.sendFontToDeck);
    },
    [route, creatorDirty, glyphs, sheets.length, deckDirty, performRouteTransition]
  );

  const handleRestoreCreatorDraft = useCallback(() => {
    if (!creatorDraft) return;
    try {
      const parsed = parseProjectJSON(creatorDraft.projectJson);
      setMeta(parsed.meta);
      setGlyphs(parsed.glyphs);
      setKerning(parsed.kerning);
      setRegistryVersion(v => v + 1);
      setCreatorDirty(true);
      void compilePreview(parsed.glyphs, parsed.meta, false, parsed.kerning);
      setRoute('creator');
      showToast(`Draft "${creatorDraft.fontName}" (${creatorDraft.glyphCount} glyph) dipulihkan!`, 'success');
    } catch (err) {
      showToast('Gagal memulihkan draft: ' + (err as Error).message, 'error');
    }
  }, [creatorDraft, compilePreview, showToast]);

  const handleRestoreDeckDraft = useCallback(() => {
    if (!deckDraft) return;
    try {
      let font: LoadedDeckFont | null = null;
      if (deckDraft.deck.embeddedFontBase64) {
        font = loadDeckFontFromBuffer(
          base64ToArrayBuffer(deckDraft.deck.embeddedFontBase64),
          deckDraft.deck.embeddedFontName || `${deckDraft.fontName}.otf`
        );
      }
      setRestoredDeckData({
        globalMeta: deckDraft.deck.globalMeta,
        slides: deckDraft.deck.slides,
        font
      });
      setDeckVisited(true);
      setDeckDirty(true);
      setRoute('deck');
      showToast(`Draft Mockup Deck "${deckDraft.fontName}" (${deckDraft.slideCount} slide) dipulihkan!`, 'success');
    } catch (err) {
      showToast('Gagal memulihkan draft Mockup Deck: ' + (err as Error).message, 'error');
    }
  }, [deckDraft, showToast]);

  return (
    <div className="min-h-screen flex flex-col overflow-x-hidden">
      {/* ROUTE 0: GEELATOR TYPELAB HOMEPAGE (2 DOORS) */}
      {route === 'home' && (
        <TypeLabHome
          brandKit={brandKit}
          settings={typeLabSettings}
          creatorGlyphCount={Object.keys(glyphs).length}
          creatorFontName={meta.family}
          deckSlideCount={deckStats.slideCount}
          deckFontName={deckStats.fontName}
          creatorDraft={creatorDraft}
          deckDraft={deckDraft}
          canInstallPwa={!!installPrompt}
          onEnterCreator={() => performRouteTransition('creator')}
          onEnterDeck={() => performRouteTransition('deck')}
          onSendActiveCreatorToDeck={() => performRouteTransition('deck', true)}
          onRestoreCreatorDraft={handleRestoreCreatorDraft}
          onRestoreDeckDraft={handleRestoreDeckDraft}
          onOpenBrandKit={() => setBrandKitModalOpen(true)}
          onInstallPwa={() => void handleInstallPwa()}
        />
      )}

      {/* ROUTE 1: TYPE CREATOR */}
      {route === 'creator' && (
        <>
          <HeaderBar
            activeTab={activeTab}
            onSelectTab={setActiveTab}
            meta={meta}
            onChangeFamily={family => setMeta(m => ({ ...m, family }))}
            glyphCount={Object.keys(glyphs).length}
            batchCount={sheets.length}
            kernPairCount={Object.keys(resolvedKerningPairs).length}
            onRequestGoHome={() => requestNavigate('home')}
            onSendToMockupDeck={() => requestNavigate('deck', { sendFontToDeck: true })}
            onOpenPromptBuilder={() => setPromptModalOpen(true)}
            onSaveProject={handleSaveProject}
            onLoadProject={f => void handleLoadProject(f)}
            onExportFont={handleExportFont}
            canInstallPwa={!!installPrompt}
            onInstallPwa={() => void handleInstallPwa()}
          />

      <main className="flex-1 flex flex-col min-h-0">
        {activeTab === 'slicer' && (
          <SlicerTab
            sheets={sheets}
            activeSheet={activeSheet}
            settings={settings}
            learnedCount={learnedCount}
            qaResults={qaResults}
            qaProgress={qaProgress}
            onUpdateSettings={handleUpdateSettings}
            onUploadFiles={(f, fl) => void handleUploadFiles(f, fl)}
            onLoadDemo={handleLoadDemo}
            onSelectSheet={id => { setActiveSheetId(id); setQaResults(null); }}
            onRemoveSheet={id => {
              setSheets(prev => {
                const next = prev.filter(s => s.id !== id);
                if (activeSheetId === id) setActiveSheetId(next[0]?.id ?? null);
                return next;
              });
            }}
            onClearQueue={() => { setSheets([]); setActiveSheetId(null); setQaResults(null); }}
            onToggleGroupChip={handleToggleGroupChip}
            onApplyFullSheet={handleApplyFullSheet}
            onApplyQuickSplit={handleApplyQuickSplit}
            onChangeTargetSeq={handleChangeTargetSeq}
            onRunCCA={handleRunCCA}
            onRelabel={handleRelabel}
            onConfirmAll={handleConfirmAll}
            onRunQA={() => void handleRunQA()}
            onCloseQA={() => setQaResults(null)}
            onResetLearned={handleResetLearned}
            onSelectBox={id => replaceActiveSheet(sh => ({ ...sh, selectedBoxId: id }))}
            onUpdateBoxChar={handleUpdateBoxChar}
            onPickCandidate={handleUpdateBoxChar}
            onToggleLockBox={handleToggleLockBox}
            onSwapBoxes={handleSwapBoxes}
            onUpdateBoxGeom={handleUpdateBoxGeom}
            onAddManualBox={handleAddManualBox}
            onUpdateCropRect={handleUpdateCropRect}
            onUpdateBaseline={handleUpdateBaseline}
            onCycleRowRole={handleCycleRowRole}
            onSetRowRole={handleSetRowRole}
            onToggleRowIgnore={handleToggleRowIgnore}
            onMergeNextBox={handleMergeNextBox}
            onSplitBox={handleSplitBox}
            onDeleteBox={handleDeleteBox}
            onTraceSelectedBox={handleTraceSelectedBox}
            onTraceActiveSheet={handleTraceActiveSheet}
            onTraceAllSheets={handleTraceAllSheets}
            pendingLigatureUploadRef={pendingLigatureUploadRef}
            pngInputRef={pngInputRef}
          />
        )}

        {activeTab === 'glyphs' && (
          <GlyphsTab
            glyphs={glyphs}
            meta={meta}
            registryVersion={registryVersion}
            clipboardKey={clipboardGlyph?.key ?? null}
            onImportBulkSvg={f => void handleImportBulkSvg(f)}
            onGeneratePunct={handleGeneratePunct}
            onMergeAllOverlaps={handleMergeAllOverlaps}
            onAutoSpaceAll={handleAutoSpaceAll}
            onClearAllGlyphs={() => {
              setGlyphs({});
              setActiveEditorKey(null);
              clearProjectTemplateCache();
              showToast('Semua glyph berhasil dihapus.', 'info');
            }}
            onBatchMatchScale={handleBatchMatchScale}
            onOpenGlyphInEditor={key => { setActiveEditorKey(key); setActiveTab('editor'); }}
            onAddEmptyGlyph={handleAddEmptyGlyph}
            onCopyGlyph={handleCopyGlyph}
            onPasteGlyph={handlePasteGlyph}
            onDeleteGlyph={key => {
              const next = { ...glyphs };
              delete next[key];
              clearProjectTemplateCache(key);
              setGlyphs(next);
              if (activeEditorKey === key) setActiveEditorKey(null);
            }}
          />
        )}

        {activeTab === 'editor' && (
          <NodeEditorTab
            glyphs={glyphs}
            activeKey={activeEditorKey || Object.keys(glyphs)[0] || null}
            meta={meta}
            defaultLsb={settings.lsbDef}
            defaultRsb={settings.rsbDef}
            defaultSnapDeg={settings.snapHV}
            clipboardKey={clipboardGlyph?.key ?? null}
            onSelectGlyph={setActiveEditorKey}
            onUpdateGlyph={(key, next) => {
              clearProjectTemplateCache(key);
              setGlyphs(prev => ({ ...prev, [key]: next }));
            }}
            onCopyGlyph={handleCopyGlyph}
            onPasteGlyph={handlePasteGlyph}
            onImportSingleSvg={(key, f) => void handleImportSingleSvg(key, f)}
            onToast={showToast}
          />
        )}

        {activeTab === 'kerning' && (
          <KerningTab
            glyphs={glyphs}
            meta={meta}
            kerning={kerning}
            resolvedPairs={resolvedKerningPairs}
            defaultLsb={settings.lsbDef}
            onUpdateGlyphs={(nextGlyphs, msg) => {
              setGlyphs(nextGlyphs);
              if (msg) showToast(msg, 'success');
            }}
            onUpdateKerning={(nextKerning, msg) => {
              setKerning(nextKerning);
              if (msg) showToast(msg, 'success');
            }}
            onChangeMeta={patch => setMeta(m => ({ ...m, ...patch }))}
            onJumpToReview={() => setActiveTab('review')}
          />
        )}

        {activeTab === 'multi' && (
          <MultiLigaTab
            glyphs={glyphs}
            meta={meta}
            registryVersion={registryVersion}
            onRunAutoMultilingual={(gap, scalePct) => {
              const { nextGlyphs, created } = generateMultilingualGlyphs(glyphs, gap, scalePct);
              setGlyphs(nextGlyphs);
              void compilePreview(nextGlyphs, meta, false);
              showToast(
                created > 0
                  ? `Berhasil merakit ${created} karakter Multilingual (Latin-Extended)!`
                  : 'Impor huruf dasar (A-Z / a-z) terlebih dahulu.',
                created > 0 ? 'success' : 'warn'
              );
            }}
            onOpenLigaturePngImporter={() => {
              setActiveTab('slicer');
              pendingLigatureUploadRef.current = true;
              window.setTimeout(() => pngInputRef.current?.click(), 50);
            }}
            onAddCustomLigature={seq => {
              const clean = seq.replace(/\s+/g, '');
              if (clean.length < 2 || clean.length > 8) {
                showToast('Masukkan 2 hingga 8 karakter untuk ligature.', 'warn');
                return;
              }
              resolveTargetBoxKey('lig_' + clean);
              setRegistryVersion(v => v + 1);
              showToast(`Ligature "${clean}" ditambahkan.`, 'success');
            }}
            onRemoveCustomLigature={key => {
              unregisterCustomLigature(key);
              const next = { ...glyphs };
              delete next[key];
              setGlyphs(next);
              setRegistryVersion(v => v + 1);
            }}
            onAutoAssembleLigature={key => {
              const { glyph, missing } = assembleLigatureFromGlyphs(key, glyphs, settings.lsbDef, settings.rsbDef);
              if (missing.length) { showToast(`Huruf dasar belum lengkap: ${missing.join(', ')}.`, 'warn'); return; }
              if (!glyph) return;
              const next = { ...glyphs, [key]: glyph };
              setGlyphs(next);
              void compilePreview(next, meta, false);
              showToast('Ligature dirakit otomatis & masuk ke GSUB liga!', 'success');
            }}
            onUploadLigatureSvg={async (key, file) => {
              const g = parseSvgStringToGlyph(await file.text(), meta);
              if (!g) { showToast('Gagal membaca path SVG ligature.', 'error'); return; }
              const next = { ...glyphs, [key]: g };
              setGlyphs(next);
              void compilePreview(next, meta, false);
              showToast('SVG ligature berhasil diimpor!', 'success');
            }}
            onOpenGlyphInEditor={key => { setActiveEditorKey(key); setActiveTab('editor'); }}
            onDeleteGlyph={key => {
              const next = { ...glyphs };
              delete next[key];
              setGlyphs(next);
            }}
          />
        )}

        {activeTab === 'review' && (
          <ReviewExportTab
            glyphs={glyphs}
            meta={meta}
            kerningPairs={resolvedKerningPairs}
            ligaInfo={ligaInfo}
            kernCount={kernCount}
            onChangeMeta={patch => setMeta(m => ({ ...m, ...patch }))}
            onCompileLive={() => void compilePreview(glyphs, meta, true)}
            onApplyGlobalTracking={() => {
              const keys = Object.keys(glyphs);
              if (!keys.length) { showToast('Belum ada glyph di proyek.', 'warn'); return; }
              const raw = window.prompt('Tambahkan tracking global ke semua glyph (font units, mis. 10 atau -10):', '10');
              if (raw === null) return;
              const delta = Number(raw);
              if (isNaN(delta)) { showToast('Nilai tracking harus angka.', 'warn'); return; }
              const next: Record<string, GlyphData> = {};
              keys.forEach(k => {
                const g = glyphs[k];
                next[k] = { ...g, advanceWidth: Math.max(60, Math.round((g.advanceWidth || 400) + delta)) };
              });
              setGlyphs(next);
              void compilePreview(next, meta, false);
              showToast(`Tracking global (${delta >= 0 ? '+' : ''}${delta}) diterapkan ke ${keys.length} glyph.`, 'success');
            }}
            onExportFont={handleExportFont}
            onRunSmartSymbols={handleGeneratePunct}
            onJumpToTab={tab => setActiveTab(tab)}
            onToast={showToast}
          />
        )}
      </main>

      <PromptBuilderModal
        open={promptModalOpen}
        glyphs={glyphs}
        onClose={() => setPromptModalOpen(false)}
        onToast={showToast}
      />
        </>
      )}

      {/* ROUTE 2: MOCKUP DECK (kept mounted once visited so session & Flow-Inbox stay live!) */}
      {(deckVisited || route === 'deck') && (
        <div className={route === 'deck' ? 'block' : 'hidden'}>
          <MockupDeckWorkspace
            initialFont={handoffDeckFont}
            initialRestoredDeck={restoredDeckData}
            brandKit={brandKit}
            settings={typeLabSettings}
            isDirty={deckDirty}
            onMarkDirty={setDeckDirty}
            onRegisterSaveHandler={fn => {
              deckSaveHandlerRef.current = fn;
            }}
            onStatsChange={(fontName, slideCount) => {
              setDeckStats(prev =>
                prev.fontName === fontName && prev.slideCount === slideCount
                  ? prev
                  : { fontName, slideCount }
              );
            }}
            onRequestGoHome={() => requestNavigate('home')}
            onRequestGoCreator={() => requestNavigate('creator')}
            onOpenBrandKit={() => setBrandKitModalOpen(true)}
            onToast={showToast}
          />
        </div>
      )}

      {/* SAVE-GUARD .JSON REMINDER MODAL */}
      <SaveGuardModal
        open={!!saveGuard?.open}
        workspaceName={saveGuard?.from || 'Type Creator'}
        destinationLabel={
          saveGuard?.targetRoute === 'home'
            ? 'Homepage Geelator TypeLab'
            : saveGuard?.targetRoute === 'deck'
              ? 'Mockup Deck'
              : 'Type Creator'
        }
        projectLabel={
          saveGuard?.from === 'Type Creator'
            ? meta.family || 'TypeCreator'
            : `${deckStats.fontName || 'Font'}_MockupDeck`
        }
        onSaveAndProceed={() => {
          if (!saveGuard) return;
          if (saveGuard.from === 'Type Creator') {
            handleSaveProject();
          } else {
            deckSaveHandlerRef.current?.();
          }
          const { targetRoute, sendFontToDeck } = saveGuard;
          setSaveGuard(null);
          performRouteTransition(targetRoute, sendFontToDeck);
        }}
        onProceedWithoutSaving={() => {
          if (!saveGuard) return;
          const { targetRoute, sendFontToDeck } = saveGuard;
          setSaveGuard(null);
          performRouteTransition(targetRoute, sendFontToDeck);
        }}
        onCancel={() => setSaveGuard(null)}
      />

      {/* STUDIO BRAND KIT & SETTINGS MODAL */}
      <BrandKitModal
        open={brandKitModalOpen}
        brandKit={brandKit}
        settings={typeLabSettings}
        onSave={(nextKit, nextSettings) => {
          setBrandKit(nextKit);
          saveBrandKit(nextKit);
          setTypeLabSettings(nextSettings);
          saveTypeLabSettings(nextSettings);
          showToast('⚙️ Studio Brand Kit & Pengaturan berhasil disimpan!', 'success');
        }}
        onClose={() => setBrandKitModalOpen(false)}
      />

      {/* Toasts */}
      <div className="fixed bottom-5 right-4 z-50 flex flex-col gap-2 max-w-sm pointer-events-none">
        {toasts.map(t => {
          const badge =
            t.type === 'success'
              ? { icon: CheckCircle2, color: 'text-lime-400', ring: 'border-lime-400/25' }
              : t.type === 'warn'
                ? { icon: AlertTriangle, color: 'text-amber-400', ring: 'border-amber-400/25' }
                : t.type === 'error'
                  ? { icon: XCircle, color: 'text-rose-400', ring: 'border-rose-400/30' }
                  : { icon: Info, color: 'text-violet-400', ring: 'border-violet-400/25' };
          const ToastIcon = badge.icon;
          return (
            <div
              key={t.id}
              className={`saas-toast pointer-events-auto px-3.5 py-2.5 rounded-2xl bg-[#14141a]/95 border ${badge.ring} text-xs font-medium text-zinc-100 shadow-2xl shadow-black/70 backdrop-blur-md flex items-start gap-2.5`}
            >
              <ToastIcon className={`w-4 h-4 shrink-0 mt-0.5 ${badge.color}`} />
              <span className="leading-snug">{t.msg}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default App;
