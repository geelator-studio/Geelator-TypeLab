import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArrowLeftRight,
  ArrowUpDown,
  ChevronDown,
  Copy,
  Download,
  FolderOpen,
  Home,
  Images,
  Inbox,
  Move,
  PenTool,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Scan,
  Settings2,
  Sparkles,
  Type,
  Upload,
  X
} from 'lucide-react';
import { ToolbarTooltip, TooltipGroup } from '../ui/ToolbarTooltip';
import type {
  AspectRatioId,
  ColorSwatchRecommendation,
  DeckGlobalMeta,
  DeckTemplatePreset,
  FlowInboxItem,
  FontGenreId,
  PairingFontOption,
  PerspectiveQuad,
  SlideConfig,
  SlideKind,
  SlideSpecimenLayout,
  SlideTextLayout,
  StudioBrandKit,
  TextEffectConfig,
  TypeLabSettings
} from '../../types/deck';
import {
  ASPECT_RATIO_PRESETS,
  BUILTIN_PAIRING_FONTS,
  ensurePairingFontsLoaded,
  registerCustomPairingFont
} from '../../deck/brandKit';
import { recommendSwatchesForSlideBackground } from '../../deck/colorSwatches';
import { generateCombinatorialCopy } from '../../deck/copywritingBank';
import {
  exportAllBlueprintsZip,
  exportMarketplaceDeckZip,
  exportSingleBlueprintPng,
  parseDeckProjectJSON,
  serializeDeckProjectJSON
} from '../../deck/deckIO';
import {
  DEFAULT_SLIDE_TEXT_LAYOUT,
  getSlideSpecimenLayout,
  getSlideTextLayout,
  renderDeckSlideToCanvas
} from '../../deck/deckRenderer';
import {
  listArchivedBatches,
  loadInboxDirectoryHandle,
  saveDeckDraft,
  type ArchivedBatchRecord
} from '../../deck/draftStorage';
import {
  archiveCurrentBatchAndReset,
  ingestFilesToInboxItems,
  isFileSystemWatchSupported,
  pickFlowInboxDirectory,
  pollFlowInboxDirectory,
  restoreImagesFromArchiveZip,
  verifyDirectoryPermission,
  type InboxSortMode
} from '../../deck/flowInbox';
import {
  arrayBufferToBase64,
  createBuiltInDemoDeckFont,
  loadDeckFontFromBuffer,
  loadDeckFontFromFile,
  type LoadedDeckFont
} from '../../deck/fontInspector';
import {
  createDeckSlidesByPreset,
  createDefaultBackground,
  createDefaultDeckSlides,
  createFreeTextBlock,
  createSingleSlide,
  GENRE_CATALOG,
  MOCKUP_SCENARIOS
} from '../../deck/genreCatalog';
import {
  buildSingleSlideFlowPrompt,
  generateSlideImageViaGeminiApi
} from '../../deck/promptBuilder';
import { downloadBlob } from '../../engine/fontCompiler';
import { DeckInspectorPanel } from './DeckInspectorPanel';
import { DeckPromptModal } from './DeckPromptModal';
import { VisualImageMapperModal } from './VisualImageMapperModal';

interface MockupDeckWorkspaceProps {
  initialFont: LoadedDeckFont | null;
  initialRestoredDeck: {
    globalMeta: DeckGlobalMeta;
    slides: SlideConfig[];
    font: LoadedDeckFont | null;
  } | null;
  brandKit: StudioBrandKit;
  settings: TypeLabSettings;
  isDirty: boolean;
  onMarkDirty: (dirty: boolean) => void;
  onRegisterSaveHandler: (fn: () => void) => void;
  onStatsChange: (fontName: string, slideCount: number) => void;
  onRequestGoHome: () => void;
  onRequestGoCreator: () => void;
  onOpenBrandKit: () => void;
  onToast: (msg: string, type?: 'info' | 'success' | 'warn' | 'error') => void;
}

const SLIDE_ADD_OPTIONS: Array<{ kind: SlideKind; label: string }> = [
  { kind: 'blank', label: '+ Slide Kosong (Tanpa Template)' },
  { kind: 'mockup', label: '+ Slide Mockup Kontekstual' },
  { kind: 'editorial', label: '+ Slide Editorial / Quote' },
  { kind: 'cover', label: '+ Slide Hero Cover' },
  { kind: 'charset', label: '+ Slide Huruf A–Z & a–z' },
  { kind: 'numsym-liga', label: '+ Slide Angka + Simbol + Currency + Liga' },
  { kind: 'numsym', label: '+ Slide Angka 0–9 & Simbol' },
  { kind: 'ligatures', label: '+ Slide OpenType Ligatures' },
  { kind: 'multilingual', label: '+ Slide Multilingual Support' },
  { kind: 'thankyou', label: '+ Slide Thank You' }
];

export const MockupDeckWorkspace: React.FC<MockupDeckWorkspaceProps> = ({
  initialFont,
  initialRestoredDeck,
  brandKit,
  settings,
  onMarkDirty,
  onRegisterSaveHandler,
  onStatsChange,
  onRequestGoHome,
  onRequestGoCreator,
  onOpenBrandKit,
  onToast
}) => {
  const [loadedFont, setLoadedFont] = useState<LoadedDeckFont>(() => {
    if (initialRestoredDeck?.font) return initialRestoredDeck.font;
    if (initialFont) return initialFont;
    return createBuiltInDemoDeckFont();
  });

  const [pairingFonts, setPairingFonts] = useState<PairingFontOption[]>(BUILTIN_PAIRING_FONTS);

  const [globalMeta, setGlobalMeta] = useState<DeckGlobalMeta>(() => {
    if (initialRestoredDeck?.globalMeta) return initialRestoredDeck.globalMeta;
    const f = initialFont || createBuiltInDemoDeckFont();
    const genre = f.profile.recommendedGenre;
    const gDef = GENRE_CATALOG[genre];
    return {
      fontName: f.profile.familyName,
      fontTagline: gDef.taglines[0],
      studioName: brandKit.studioName,
      year: String(new Date().getFullYear()),
      featurePills: `OTF · TTF · WOFF${f.profile.ligatures.length ? ' · LIGATURES' : ''}${
        f.profile.multilingualChars.length ? ' · MULTILINGUAL' : ''
      }`,
      genre,
      pairingFontFamily: gDef.defaultPairingFont,
      aspectRatio: '3:2'
    };
  });

  const [slides, setSlides] = useState<SlideConfig[]>(() => {
    if (initialRestoredDeck?.slides?.length) return initialRestoredDeck.slides;
    const f = initialFont || createBuiltInDemoDeckFont();
    return createDefaultDeckSlides(f.profile.recommendedGenre, f.profile, brandKit);
  });

  const [activeIdx, setActiveIdx] = useState<number>(0);
  const [promptOpen, setPromptOpen] = useState<boolean>(false);
  const [addMenuOpen, setAddMenuOpen] = useState<boolean>(false);
  const [exportMenuOpen, setExportMenuOpen] = useState<boolean>(false);
  const [exportFormat, setExportFormat] = useState<'jpg' | 'png'>('jpg');
  const [includeThumb, setIncludeThumb] = useState<boolean>(true);
  const [exportProgress, setExportProgress] = useState<string | null>(null);
  const [editingQuad, setEditingQuad] = useState<boolean>(false);
  const [blueprintPreview, setBlueprintPreview] = useState<boolean>(false);
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(null);
  const [draggingCornerIdx, setDraggingCornerIdx] = useState<number | null>(null);
  const [canvasDragMode, setCanvasDragMode] = useState<'all' | 'headline' | 'sub' | 'block'>('all');
  const [textDragState, setTextDragState] = useState<{
    startClientX: number;
    startClientY: number;
    initLayout: SlideTextLayout;
    initQuad: PerspectiveQuad;
    initBlockPos?: { id: string; x: number; y: number } | null;
  } | null>(null);
  const [dragSlideIdx, setDragSlideIdx] = useState<number | null>(null);
  const [dropHoverSlideIdx, setDropHoverSlideIdx] = useState<number | null>(null);
  const [dragMode, setDragMode] = useState<'slide' | 'bg'>('bg');
  const [isGeneratingApi, setIsGeneratingApi] = useState<boolean>(false);

  // Flow-Inbox auto-watch state
  const [inboxExpanded, setInboxExpanded] = useState<boolean>(true);
  const [inboxSortMode, setInboxSortMode] = useState<InboxSortMode>('auto');
  const [visualMapperOpen, setVisualMapperOpen] = useState<boolean>(false);
  const [dirHandle, setDirHandle] = useState<FileSystemDirectoryHandle | null>(null);
  const [savedDirHandle, setSavedDirHandle] = useState<FileSystemDirectoryHandle | null>(null);
  const [inboxItems, setInboxItems] = useState<FlowInboxItem[]>([]);
  const [archivedBatches, setArchivedBatches] = useState<ArchivedBatchRecord[]>([]);
  const seenFileSigsRef = useRef<Set<string>>(new Set());
  const trackedRawFilenamesRef = useRef<string[]>([]);

  // Decoded HTMLImageElement cache for instant 60fps canvas redraws
  const imageCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const [imageCacheTick, setImageCacheTick] = useState<number>(0);

  const stageCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageWrapRef = useRef<HTMLDivElement | null>(null);
  const fontInputRef = useRef<HTMLInputElement | null>(null);
  const deckJsonInputRef = useRef<HTMLInputElement | null>(null);
  const bulkBgInputRef = useRef<HTMLInputElement | null>(null);
  const exportWrapRef = useRef<HTMLDivElement | null>(null);
  const addWrapRef = useRef<HTMLDivElement | null>(null);

  // Close Export ZIP and +Slide popovers on outside click or Escape
  useEffect(() => {
    if (!exportMenuOpen && !addMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (exportMenuOpen && exportWrapRef.current && !exportWrapRef.current.contains(t)) {
        setExportMenuOpen(false);
      }
      if (addMenuOpen && addWrapRef.current && !addWrapRef.current.contains(t)) {
        setAddMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setExportMenuOpen(false);
        setAddMenuOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [exportMenuOpen, addMenuOpen]);

  // Ensure bundled pairing fonts are loaded
  useEffect(() => {
    void ensurePairingFontsLoaded().then(() => setImageCacheTick(t => t + 1));
    void loadInboxDirectoryHandle().then(h => {
      if (h) setSavedDirHandle(h);
    });
    void listArchivedBatches().then(setArchivedBatches);
  }, []);

  // Sync incoming live font from Type Creator when user clicks "Kirim ke Mockup Deck"
  const prevInitialFontRef = useRef<LoadedDeckFont | null>(initialFont);
  useEffect(() => {
    if (initialFont && initialFont !== prevInitialFontRef.current) {
      prevInitialFontRef.current = initialFont;
      setLoadedFont(initialFont);
      const recGenre = initialFont.profile.recommendedGenre;
      const gDef = GENRE_CATALOG[recGenre];
      setGlobalMeta(prev => ({
        ...prev,
        fontName: initialFont.profile.familyName,
        fontTagline: gDef.taglines[0],
        studioName: brandKit.studioName,
        genre: recGenre,
        pairingFontFamily: gDef.defaultPairingFont,
        featurePills: `OTF · TTF · WOFF${initialFont.profile.ligatures.length ? ' · LIGATURES' : ''}${
          initialFont.profile.multilingualChars.length ? ' · MULTILINGUAL' : ''
        }`
      }));
      setSlides(createDefaultDeckSlides(recGenre, initialFont.profile, brandKit));
      setActiveIdx(0);
      onMarkDirty(true);
    }
  }, [initialFont, brandKit, onMarkDirty]);

  // Keep studioName synced if user updates Brand Kit while still using default
  useEffect(() => {
    onStatsChange(globalMeta.fontName, slides.length);
  }, [globalMeta.fontName, slides.length, onStatsChange]);

  // Pre-decode any image DataURLs used by slides or Brand Kit logo
  useEffect(() => {
    const urlsToLoad: string[] = [];
    if (brandKit.logoDataUrl && !imageCacheRef.current.has(brandKit.logoDataUrl)) {
      urlsToLoad.push(brandKit.logoDataUrl);
    }
    slides.forEach(sl => {
      if (
        sl.background.source === 'image' &&
        sl.background.imageDataUrl &&
        !imageCacheRef.current.has(sl.background.imageDataUrl)
      ) {
        urlsToLoad.push(sl.background.imageDataUrl);
      }
    });
    if (!urlsToLoad.length) return;

    urlsToLoad.forEach(url => {
      const img = new Image();
      img.onload = () => {
        imageCacheRef.current.set(url, img);
        setImageCacheTick(t => t + 1);
      };
      img.src = url;
    });
  }, [slides, brandKit.logoDataUrl]);

  // Auto-save Deck draft to IndexedDB (debounced 1.2s)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void saveDeckDraft({
        typeLabDeckVersion: '1.0',
        savedAt: new Date().toISOString(),
        globalMeta,
        slides,
        embeddedFontBase64: arrayBufferToBase64(loadedFont.fontBuffer),
        embeddedFontName: loadedFont.profile.sourceLabel
      });
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [globalMeta, slides, loadedFont]);

  const activeSlide = slides[activeIdx] || slides[0];
  const ratioPreset = ASPECT_RATIO_PRESETS[globalMeta.aspectRatio];

  // Save .json handler (also registered with parent Save-Guard modal!)
  const handleSaveDeckJson = useCallback(() => {
    const { json, filename } = serializeDeckProjectJSON(globalMeta, slides, loadedFont);
    downloadBlob(new Blob([json], { type: 'application/json' }), filename);
    onMarkDirty(false);
    onToast(`💾 Proyek Mockup Deck disimpan ke ${filename}.`, 'success');
  }, [globalMeta, slides, loadedFont, onMarkDirty, onToast]);

  useEffect(() => {
    onRegisterSaveHandler(handleSaveDeckJson);
  }, [handleSaveDeckJson, onRegisterSaveHandler]);

  // Render active slide to interactive Center Stage Canvas
  useEffect(() => {
    const target = stageCanvasRef.current;
    if (!target || !activeSlide) return;

    const previewBase = 1160;
    const aspect = ratioPreset.width / ratioPreset.height;
    const w = aspect >= 1 ? previewBase : Math.round(previewBase * aspect);
    const h = aspect >= 1 ? Math.round(previewBase / aspect) : previewBase;

    const bgImg =
      activeSlide.background.source === 'image' && activeSlide.background.imageDataUrl
        ? imageCacheRef.current.get(activeSlide.background.imageDataUrl) ?? null
        : null;
    const logoImg = brandKit.logoDataUrl
      ? imageCacheRef.current.get(brandKit.logoDataUrl) ?? null
      : null;

    const rendered = renderDeckSlideToCanvas({
      slide: activeSlide,
      slideIndex: activeIdx,
      totalSlides: slides.length,
      globalMeta,
      brandKit,
      loadedFont,
      width: w,
      height: h,
      bgImage: bgImg,
      logoImage: logoImg,
      blueprintMode: blueprintPreview
    });

    target.width = rendered.width;
    target.height = rendered.height;
    const ctx = target.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, target.width, target.height);
      ctx.drawImage(rendered, 0, 0);
    }
  }, [
    activeSlide,
    activeIdx,
    slides.length,
    globalMeta,
    brandKit,
    loadedFont,
    ratioPreset,
    imageCacheTick,
    blueprintPreview
  ]);

  // Smart color swatches computed dynamically from the active slide's background!
  const smartSwatches = useMemo(() => {
    if (!activeSlide) return [];
    const bgImg =
      activeSlide.background.source === 'image' && activeSlide.background.imageDataUrl
        ? imageCacheRef.current.get(activeSlide.background.imageDataUrl) ?? null
        : null;
    return recommendSwatchesForSlideBackground(activeSlide.background, bgImg);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSlide, imageCacheTick]);

  // Distribute newly ingested Flow-Inbox images sequentially into slides that don't yet have an image
  const distributeInboxItemsToSlides = useCallback(
    (newItems: FlowInboxItem[]) => {
      if (!newItems.length) return;
      setSlides(prevSlides => {
        const nextSlides = [...prevSlides];
        let itemCursor = 0;

        // First fill slides without a custom image
        for (let i = 0; i < nextSlides.length && itemCursor < newItems.length; i++) {
          if (nextSlides[i].background.source !== 'image' || !nextSlides[i].background.imageDataUrl) {
            const it = newItems[itemCursor++];
            it.assignedSlideId = nextSlides[i].id;
            nextSlides[i] = {
              ...nextSlides[i],
              background: {
                ...nextSlides[i].background,
                source: 'image',
                imageDataUrl: it.dataUrl,
                imageName: it.name
              }
            };
          }
        }
        return nextSlides;
      });

      setInboxItems(prev => [...prev, ...newItems]);
      onMarkDirty(true);
    },
    [onMarkDirty]
  );

  // Poll connected Flow-Inbox folder automatically every 1.6s!
  useEffect(() => {
    if (!dirHandle) return;
    let cancelled = false;

    const tick = async () => {
      if (cancelled) return;
      try {
        const { newItems, rawFilenames } = await pollFlowInboxDirectory(
          dirHandle,
          seenFileSigsRef.current,
          inboxSortMode
        );
        if (!cancelled && newItems.length > 0) {
          trackedRawFilenamesRef.current.push(...rawFilenames);
          distributeInboxItemsToSlides(newItems);
          onToast(
            `📥 Flow-Inbox: ${newItems.length} gambar baru otomatis masuk ke slide!`,
            'success'
          );
        }
      } catch {
        // Folder permission revoked or busy
      }
    };

    void tick();
    const timer = window.setInterval(() => void tick(), 1600);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [dirHandle, inboxSortMode, distributeInboxItemsToSlides, onToast]);

  const handleConnectFlowInbox = async () => {
    if (!isFileSystemWatchSupported()) {
      onToast(
        'Browser ini tidak mendukung Auto-Watch Folder langsung. Gunakan tombol "+ Pilih Gambar / ZIP" di sebelahnya.',
        'warn'
      );
      return;
    }
    try {
      const handle = await pickFlowInboxDirectory();
      if (!handle) return;
      seenFileSigsRef.current.clear();
      trackedRawFilenamesRef.current = [];
      setDirHandle(handle);
      setSavedDirHandle(handle);
      onToast(
        `📁 Folder "${handle.name}" terhubung! Setiap unduhan dari Google Flow ke folder ini langsung masuk otomatis.`,
        'success'
      );
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        onToast('Gagal menghubungkan folder: ' + (err as Error).message, 'error');
      }
    }
  };

  const handleReconnectSavedFolder = async () => {
    if (!savedDirHandle) return;
    const ok = await verifyDirectoryPermission(savedDirHandle, true);
    if (!ok) {
      onToast('Izin folder ditolak. Silakan pilih ulang folder Flow-Inbox.', 'warn');
      return;
    }
    seenFileSigsRef.current.clear();
    trackedRawFilenamesRef.current = [];
    setDirHandle(savedDirHandle);
    onToast(`📁 Tersambung kembali ke folder "${savedDirHandle.name}"!`, 'success');
  };

  const handleArchiveAndResetBatch = async () => {
    try {
      const res = await archiveCurrentBatchAndReset({
        fontName: globalMeta.fontName,
        slides,
        inboxItems,
        dirHandle,
        trackedRawFilenames: trackedRawFilenamesRef.current
      });

      // Reset all slides back to clean procedural theme backgrounds ready for next generation!
      setSlides(prev =>
        prev.map((sl, idx) => ({
          ...sl,
          background: createDefaultBackground(
            globalMeta.genre,
            idx,
            sl.kind === 'charset' ||
              sl.kind === 'numsym' ||
              sl.kind === 'ligatures' ||
              sl.kind === 'multilingual'
          )
        }))
      );
      setInboxItems([]);
      seenFileSigsRef.current.clear();
      trackedRawFilenamesRef.current = [];
      setArchivedBatches(await listArchivedBatches());
      onMarkDirty(true);

      onToast(
        res.savedToFolder
          ? `📦 ${res.archivedCount} gambar diarsipkan ke folder sebagai "${res.archiveFilename}" & kanvas siap untuk batch baru!`
          : `📦 ${res.archivedCount} gambar diarsipkan sebagai "${res.archiveFilename}" & kanvas direset untuk batch baru!`,
        'success'
      );
    } catch (err) {
      onToast((err as Error).message, 'warn');
    }
  };

  const handleRestoreArchivedBatch = async (rec: ArchivedBatchRecord) => {
    try {
      const restored = await restoreImagesFromArchiveZip(rec.zipBytes);
      if (!restored.length) {
        onToast('Arsip tidak berisi gambar.', 'warn');
        return;
      }
      setSlides(prev =>
        prev.map((sl, idx) => {
          const item = restored[idx];
          if (!item) return sl;
          return {
            ...sl,
            background: {
              ...sl.background,
              source: 'image',
              imageDataUrl: item.dataUrl,
              imageName: item.name
            }
          };
        })
      );
      setInboxItems(restored);
      onMarkDirty(true);
      onToast(`📂 Batch "${rec.filename}" (${restored.length} gambar) dipulihkan!`, 'success');
    } catch (err) {
      onToast('Gagal memulihkan arsip: ' + (err as Error).message, 'error');
    }
  };

  const handleUploadFontFile = async (file: File) => {
    try {
      const loaded = await loadDeckFontFromFile(file);
      setLoadedFont(loaded);
      const recGenre = loaded.profile.recommendedGenre;
      const gDef = GENRE_CATALOG[recGenre];
      setGlobalMeta(prev => ({
        ...prev,
        fontName: loaded.profile.familyName,
        fontTagline: gDef.taglines[0],
        genre: recGenre,
        pairingFontFamily: gDef.defaultPairingFont,
        featurePills: `OTF · TTF · WOFF${loaded.profile.ligatures.length ? ' · LIGATURES' : ''}${
          loaded.profile.multilingualChars.length ? ' · MULTILINGUAL' : ''
        }`
      }));
      onMarkDirty(true);
      onToast(
        `✒️ Font "${loaded.profile.familyName}" dimuat (${loaded.profile.totalGlyphs} glyph · ${loaded.profile.ligatures.length} ligatures · Rekomendasi: ${gDef.label})!`,
        'success'
      );
    } catch (err) {
      onToast('Gagal membaca file font: ' + (err as Error).message, 'error');
    }
  };

  const handleLoadDeckJsonFile = async (file: File) => {
    try {
      const parsed = parseDeckProjectJSON(await file.text());
      setGlobalMeta(parsed.globalMeta);
      setSlides(parsed.slides);
      setActiveIdx(0);
      if (parsed.embeddedFontBuffer) {
        const restoredFont = loadDeckFontFromBuffer(
          parsed.embeddedFontBuffer,
          parsed.embeddedFontName || `${parsed.globalMeta.fontName}.otf`
        );
        setLoadedFont(restoredFont);
      }
      onMarkDirty(false);
      onToast(`📂 Proyek Mockup Deck "${file.name}" (${parsed.slides.length} slide) berhasil dimuat!`, 'success');
    } catch (err) {
      onToast('Gagal membuka JSON Deck: ' + (err as Error).message, 'error');
    }
  };

  const updateActiveSlide = useCallback(
    (patch: Partial<SlideConfig>) => {
      setSlides(prev =>
        prev.map((sl, idx) => (idx === activeIdx ? { ...sl, ...patch } : sl))
      );
      onMarkDirty(true);
    },
    [activeIdx, onMarkDirty]
  );

  const updateActiveEffects = useCallback(
    (patch: Partial<TextEffectConfig>) => {
      setSlides(prev =>
        prev.map((sl, idx) =>
          idx === activeIdx
            ? { ...sl, textEffects: { ...sl.textEffects, ...patch } }
            : sl
        )
      );
      onMarkDirty(true);
    },
    [activeIdx, onMarkDirty]
  );

  const updateActiveTextLayout = useCallback(
    (patch: Partial<SlideTextLayout>) => {
      setSlides(prev =>
        prev.map((sl, idx) =>
          idx === activeIdx
            ? { ...sl, textLayout: { ...getSlideTextLayout(sl), ...patch } }
            : sl
        )
      );
      onMarkDirty(true);
    },
    [activeIdx, onMarkDirty]
  );

  const updateActiveSpecimenLayout = useCallback(
    (patch: Partial<SlideSpecimenLayout>) => {
      setSlides(prev =>
        prev.map((sl, idx) =>
          idx === activeIdx
            ? { ...sl, specimenLayout: { ...getSlideSpecimenLayout(sl), ...patch } }
            : sl
        )
      );
      onMarkDirty(true);
    },
    [activeIdx, onMarkDirty]
  );

  const handleApplyGenreThemeToDeck = (genre: FontGenreId) => {
    const gDef = GENRE_CATALOG[genre];
    const pal = gDef.palette;
    const recScenarios = gDef.recommendedScenarios;
    let mockupCounter = 0;

    setGlobalMeta(prev => ({
      ...prev,
      genre,
      fontTagline: gDef.taglines[0],
      pairingFontFamily: gDef.defaultPairingFont
    }));

    setSlides(prev =>
      prev.map((sl, idx) => {
        const calm =
          sl.kind === 'charset' ||
          sl.kind === 'numsym' ||
          sl.kind === 'numsym-liga' ||
          sl.kind === 'ligatures' ||
          sl.kind === 'multilingual';
        const keepImage = sl.background.source === 'image' && sl.background.imageDataUrl;
        const baseBg = createDefaultBackground(genre, idx, calm);

        if (sl.kind === 'mockup') {
          const scId = recScenarios[mockupCounter % recScenarios.length] || sl.mockup.scenarioId;
          mockupCounter++;
          const sc = MOCKUP_SCENARIOS[scId] || MOCKUP_SCENARIOS['fashion-magazine'];
          const copy = sc.sampleCopies[0];
          return {
            ...sl,
            title: `Mockup: ${sc.label}`,
            headline: copy.headline,
            subheadline: copy.subheadline,
            badgeText: copy.badge,
            inkColor: pal.ink,
            accentColor: pal.accent,
            secondaryColor: pal.secondary,
            ligatureHighlightColor: pal.accent,
            background: keepImage
              ? { ...sl.background, bgBaseColor: pal.bgBase, bgSecondaryColor: pal.bgSecondary, bgAccentGlow: pal.bgAccentGlow }
              : baseBg,
            mockup: {
              ...sl.mockup,
              scenarioId: scId,
              blendMode: sc.defaultBlend,
              surfaceLayout: sc.surfaceLayout,
              quad: sc.defaultQuad.map(p => ({ ...p })) as PerspectiveQuad
            }
          };
        }

        const nextCopy =
          sl.kind === 'editorial'
            ? gDef.editorialSamples[idx % gDef.editorialSamples.length]
            : null;

        return {
          ...sl,
          ...(nextCopy
            ? {
                headline: nextCopy.headline,
                subheadline: nextCopy.subheadline,
                badgeText: nextCopy.badge
              }
            : sl.kind === 'cover'
              ? { subheadline: gDef.taglines[0] }
              : {}),
          inkColor: pal.ink,
          accentColor: pal.accent,
          secondaryColor: pal.secondary,
          ligatureHighlightColor: pal.accent,
          background: keepImage
            ? { ...sl.background, bgBaseColor: pal.bgBase, bgSecondaryColor: pal.bgSecondary, bgAccentGlow: pal.bgAccentGlow }
            : baseBg
        };
      })
    );

    onMarkDirty(true);
    onToast(`✨ Seluruh slide & rekomendasi mockup disesuaikan ke tema "${gDef.label}"!`, 'success');
  };

  const handleChangeMockupScenario = (scenarioId: string) => {
    const sc = MOCKUP_SCENARIOS[scenarioId];
    if (!sc || !activeSlide) return;
    const copy = sc.sampleCopies[0];
    updateActiveSlide({
      title: `Mockup: ${sc.label}`,
      headline: copy.headline,
      subheadline: copy.subheadline,
      badgeText: copy.badge,
      mockup: {
        ...activeSlide.mockup,
        scenarioId,
        blendMode: sc.defaultBlend,
        surfaceLayout: sc.surfaceLayout,
        quad: sc.defaultQuad.map(p => ({ ...p })) as PerspectiveQuad,
        showBorderFrame: sc.surfaceLayout === 'badge' || sc.surfaceLayout === 'editorial'
      }
    });
  };

  const handleApplySwatch = (sw: ColorSwatchRecommendation, applyAll: boolean) => {
    if (applyAll) {
      setSlides(prev =>
        prev.map(sl => ({
          ...sl,
          inkColor: sw.inkColor,
          accentColor: sw.accentColor,
          secondaryColor: sw.secondaryColor,
          ligatureHighlightColor: sw.accentColor
        }))
      );
      onToast(`🎨 Swatch "${sw.label}" diterapkan ke seluruh ${slides.length} slide!`, 'success');
    } else {
      updateActiveSlide({
        inkColor: sw.inkColor,
        accentColor: sw.accentColor,
        secondaryColor: sw.secondaryColor,
        ligatureHighlightColor: sw.accentColor
      });
      onToast(`🎨 Swatch "${sw.label}" diterapkan ke Slide #${activeIdx + 1}.`, 'info');
    }
    onMarkDirty(true);
  };

  const handleAddSlide = (kind: SlideKind) => {
    const newSlide = createSingleSlide(kind, globalMeta.genre, slides.length, {
      fontProfile: loadedFont.profile,
      brandKit
    });
    const insertAt = Math.min(slides.length, activeIdx + 1);
    const next = [...slides];
    next.splice(insertAt, 0, newSlide);
    setSlides(next);
    setActiveIdx(insertAt);
    setAddMenuOpen(false);
    onMarkDirty(true);
    onToast(`➕ Slide "${newSlide.title}" ditambahkan (Master Prompt otomatis diperbarui ke ${next.length} slide).`, 'success');
  };

  const handleDuplicateSlide = (idx: number) => {
    const src = slides[idx];
    if (!src) return;
    const copy: SlideConfig = JSON.parse(JSON.stringify(src));
    copy.id = `${src.kind}_copy_${Date.now().toString(36)}`;
    copy.title = `${src.title} (Copy)`;
    const next = [...slides];
    next.splice(idx + 1, 0, copy);
    setSlides(next);
    setActiveIdx(idx + 1);
    onMarkDirty(true);
  };

  const handleDeleteSlide = (idx: number) => {
    if (slides.length <= 1) {
      onToast('Minimal harus ada 1 slide di dalam deck.', 'warn');
      return;
    }
    const removed = slides[idx];
    const next = slides.filter((_, i) => i !== idx);
    setSlides(next);
    setActiveIdx(Math.max(0, Math.min(activeIdx, next.length - 1)));
    onMarkDirty(true);
    onToast(`🗑️ Slide "${removed.title}" dihapus (Master Prompt kini ${next.length} slide).`, 'info');
  };

  // Drag & Drop External Files (from PC / Windows Explorer), Inbox Tray, Slide Order, OR Swap BG!
  const handleDropOnSlideCard = async (targetIdx: number, e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDropHoverSlideIdx(null);

    // 1. External files dropped directly from OS folder onto a specific slide card!
    const droppedFiles = Array.from(e.dataTransfer.files || []);
    if (droppedFiles.length > 0) {
      const fontFile = droppedFiles.find(f => /\.(otf|ttf|woff)$/i.test(f.name));
      if (fontFile) {
        await handleUploadFontFile(fontFile);
        return;
      }
      const items = await ingestFilesToInboxItems(droppedFiles, inboxSortMode);
      if (items.length > 0) {
        setSlides(prev => {
          const next = [...prev];
          items.forEach((it, offset) => {
            const idx = targetIdx + offset;
            if (idx >= next.length) return;
            it.assignedSlideId = next[idx].id;
            next[idx] = {
              ...next[idx],
              background: {
                ...next[idx].background,
                source: 'image',
                imageDataUrl: it.dataUrl,
                imageName: it.name
              }
            };
          });
          return next;
        });
        setInboxItems(prev => [...prev, ...items]);
        setActiveIdx(targetIdx);
        onMarkDirty(true);
        onToast(
          items.length === 1
            ? `🖼️ "${items[0].name}" langsung dipasang ke Slide #${String(targetIdx + 1).padStart(2, '0')}!`
            : `🖼️ ${items.length} gambar dipasang berurutan mulai dari Slide #${String(targetIdx + 1).padStart(2, '0')}!`,
          'success'
        );
      }
      return;
    }

    // 2. Dragged from Inbox Tray
    const inboxId = e.dataTransfer.getData('text/inbox-id');
    if (inboxId) {
      const item = inboxItems.find(it => it.id === inboxId);
      if (item) {
        setSlides(prev =>
          prev.map((sl, i) =>
            i === targetIdx
              ? {
                  ...sl,
                  background: {
                    ...sl.background,
                    source: 'image',
                    imageDataUrl: item.dataUrl,
                    imageName: item.name
                  }
                }
              : sl
          )
        );
        setActiveIdx(targetIdx);
        onMarkDirty(true);
        onToast(`🖼️ Gambar "${item.name}" dipasang ke Slide #${targetIdx + 1}.`, 'success');
      }
      return;
    }

    if (dragSlideIdx === null || dragSlideIdx === targetIdx) return;

    if (dragMode === 'bg') {
      // Swap ONLY background layers so Slide 1 remains Cover and Slide 8 remains A-Z!
      setSlides(prev => {
        const next = [...prev];
        const bgA = { ...next[dragSlideIdx].background };
        const bgB = { ...next[targetIdx].background };
        next[dragSlideIdx] = { ...next[dragSlideIdx], background: bgB };
        next[targetIdx] = { ...next[targetIdx], background: bgA };
        return next;
      });
      onToast(
        `⇄ Background Slide #${dragSlideIdx + 1} dan Slide #${targetIdx + 1} berhasil ditukar!`,
        'info'
      );
    } else {
      // Reorder entire slides
      setSlides(prev => {
        const next = [...prev];
        const [moved] = next.splice(dragSlideIdx, 1);
        next.splice(targetIdx, 0, moved);
        return next;
      });
      setActiveIdx(targetIdx);
      onToast(`↕ Urutan slide dipindahkan ke posisi #${targetIdx + 1}.`, 'info');
    }
    setDragSlideIdx(null);
    onMarkDirty(true);
  };

  // Interactive 4-Corner Perspective Quad & Direct Text/Mockup/ExtraBlock Dragging on Stage
  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (editingQuad || !activeSlide) return;

    const activeBlk =
      canvasDragMode === 'block' && selectedBlockId
        ? (activeSlide.extraBlocks || []).find(b => b.id === selectedBlockId) || null
        : null;

    const isDraggableSlide =
      !!activeBlk ||
      activeSlide.kind === 'cover' ||
      activeSlide.kind === 'editorial' ||
      activeSlide.kind === 'mockup' ||
      activeSlide.kind === 'thankyou';
    if (!isDraggableSlide) return;

    setTextDragState({
      startClientX: e.clientX,
      startClientY: e.clientY,
      initLayout: getSlideTextLayout(activeSlide),
      initQuad: activeSlide.mockup.quad.map(p => ({ ...p })) as PerspectiveQuad,
      initBlockPos: activeBlk ? { id: activeBlk.id, x: activeBlk.x, y: activeBlk.y } : null
    });
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!stageCanvasRef.current || !activeSlide) return;
    const rect = stageCanvasRef.current.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    if (draggingCornerIdx !== null) {
      const nx = Math.max(0.03, Math.min(0.97, (e.clientX - rect.left) / rect.width));
      const ny = Math.max(0.03, Math.min(0.97, (e.clientY - rect.top) / rect.height));
      const nextQuad = activeSlide.mockup.quad.map((pt, i) =>
        i === draggingCornerIdx ? { x: nx, y: ny } : pt
      ) as PerspectiveQuad;
      updateActiveSlide({
        mockup: {
          ...activeSlide.mockup,
          usePerspective: true,
          quad: nextQuad
        }
      });
      return;
    }

    if (textDragState) {
      const dx = (e.clientX - textDragState.startClientX) / rect.width;
      const dy = (e.clientY - textDragState.startClientY) / rect.height;
      const clamp = (v: number) => Math.max(-0.45, Math.min(0.45, Number(v.toFixed(3))));

      if (canvasDragMode === 'block' && textDragState.initBlockPos) {
        const { id, x, y } = textDragState.initBlockPos;
        const nx = Math.max(0.04, Math.min(0.96, Number((x + dx).toFixed(3))));
        const ny = Math.max(0.04, Math.min(0.96, Number((y + dy).toFixed(3))));
        updateActiveSlide({
          extraBlocks: (activeSlide.extraBlocks || []).map(b =>
            b.id === id ? { ...b, x: nx, y: ny } : b
          )
        });
        return;
      }

      if (activeSlide.kind === 'mockup' && canvasDragMode === 'all') {
        // Move entire mockup surface box across the photo!
        const minX = Math.min(...textDragState.initQuad.map(p => p.x));
        const maxX = Math.max(...textDragState.initQuad.map(p => p.x));
        const minY = Math.min(...textDragState.initQuad.map(p => p.y));
        const maxY = Math.max(...textDragState.initQuad.map(p => p.y));
        const clampedDx = Math.max(0.01 - minX, Math.min(0.99 - maxX, dx));
        const clampedDy = Math.max(0.01 - minY, Math.min(0.99 - maxY, dy));
        const shiftedQuad = textDragState.initQuad.map(pt => ({
          x: Number((pt.x + clampedDx).toFixed(4)),
          y: Number((pt.y + clampedDy).toFixed(4))
        })) as PerspectiveQuad;
        updateActiveSlide({
          mockup: { ...activeSlide.mockup, quad: shiftedQuad }
        });
        return;
      }

      if (canvasDragMode === 'headline') {
        updateActiveTextLayout({
          headlineX: clamp(textDragState.initLayout.headlineX + dx),
          headlineY: clamp(textDragState.initLayout.headlineY + dy)
        });
      } else if (canvasDragMode === 'sub') {
        updateActiveTextLayout({
          subX: clamp(textDragState.initLayout.subX + dx),
          subY: clamp(textDragState.initLayout.subY + dy)
        });
      } else {
        updateActiveTextLayout({
          headlineX: clamp(textDragState.initLayout.headlineX + dx),
          headlineY: clamp(textDragState.initLayout.headlineY + dy),
          subX: clamp(textDragState.initLayout.subX + dx),
          subY: clamp(textDragState.initLayout.subY + dy)
        });
      }
    }
  };

  const handleApplyDeckTemplatePreset = (preset: DeckTemplatePreset) => {
    const nextSlides = createDeckSlidesByPreset(preset, globalMeta.genre, loadedFont.profile, brandKit);
    setSlides(nextSlides);
    setActiveIdx(0);
    setSelectedBlockId(null);
    onMarkDirty(true);
    onToast(
      preset === 'compact-7'
        ? '📐 Template Deck Ringkas 7 Slide dimuat (Cover, 3 Mockup/Display, A–Z/a–z, Angka+Simbol+Currency+Liga, Multilingual)!'
        : '📐 Template Deck Lengkap 12 Slide dimuat!',
      'success'
    );
  };

  const handleExportAllBlueprints = async () => {
    setExportMenuOpen(false);
    setExportProgress('Merender semua Blueprint Hitam-Putih…');
    try {
      const { filename, fileCount } = await exportAllBlueprintsZip({
        slides,
        globalMeta,
        brandKit,
        loadedFont,
        onProgress: msg => setExportProgress(msg)
      });
      setExportProgress(null);
      onToast(`📐 ${fileCount} Blueprint Hitam-Putih disimpan ke ${filename}!`, 'success');
    } catch (err) {
      setExportProgress(null);
      onToast('Gagal ekspor Blueprint ZIP: ' + (err as Error).message, 'error');
    }
  };

  const handleExportSingleBlueprint = async (slideIndex: number) => {
    const sl = slides[slideIndex];
    if (!sl) return;
    try {
      const { filename } = await exportSingleBlueprintPng({
        slide: sl,
        slideIndex,
        totalSlides: slides.length,
        globalMeta,
        brandKit,
        loadedFont
      });
      onToast(`📐 Blueprint B&W Slide #${String(slideIndex + 1).padStart(2, '0')} disimpan ke ${filename}!`, 'success');
    } catch (err) {
      onToast('Gagal ekspor Blueprint PNG: ' + (err as Error).message, 'error');
    }
  };

  const handleExportZip = async () => {
    setExportMenuOpen(false);
    setExportProgress('Menyiapkan ekspor resolusi penuh…');
    try {
      const { filename, fileCount } = await exportMarketplaceDeckZip({
        slides,
        globalMeta,
        brandKit,
        loadedFont,
        format: exportFormat,
        includeThumbnail: includeThumb,
        onProgress: msg => setExportProgress(msg)
      });
      setExportProgress(null);
      onToast(`🎉 Berhasil mengekspor ${fileCount} file ke ${filename}!`, 'success');
    } catch (err) {
      setExportProgress(null);
      onToast('Gagal ekspor ZIP: ' + (err as Error).message, 'error');
    }
  };

  const handleExportCurrentSlideOnly = () => {
    if (!activeSlide) return;
    const bgImg =
      activeSlide.background.source === 'image' && activeSlide.background.imageDataUrl
        ? imageCacheRef.current.get(activeSlide.background.imageDataUrl) ?? null
        : null;
    const logoImg = brandKit.logoDataUrl
      ? imageCacheRef.current.get(brandKit.logoDataUrl) ?? null
      : null;

    const fullCanvas = renderDeckSlideToCanvas({
      slide: activeSlide,
      slideIndex: activeIdx,
      totalSlides: slides.length,
      globalMeta,
      brandKit,
      loadedFont,
      width: ratioPreset.width,
      height: ratioPreset.height,
      bgImage: bgImg,
      logoImage: logoImg
    });

    const mime = exportFormat === 'jpg' ? 'image/jpeg' : 'image/png';
    fullCanvas.toBlob(
      blob => {
        if (!blob) return;
        const num = String(activeIdx + 1).padStart(2, '0');
        const safeFont = (globalMeta.fontName || 'Font').replace(/[^A-Za-z0-9_-]+/g, '_');
        downloadBlob(blob, `${safeFont}_${num}_${activeSlide.kind}.${exportFormat}`);
        onToast(`⬇ Slide #${num} (${ratioPreset.width}×${ratioPreset.height}) diunduh!`, 'success');
      },
      mime,
      exportFormat === 'jpg' ? 0.93 : undefined
    );
  };

  const handleGenerateViaApi = async (mode: 'active' | 'all') => {
    if (!settings.enableGeminiApi || !settings.geminiApiKey) {
      onToast('Aktifkan & isi Gemini API Key di Studio Settings terlebih dahulu.', 'warn');
      return;
    }
    setIsGeneratingApi(true);
    try {
      const indices = mode === 'active' ? [activeIdx] : slides.map((_, i) => i);
      for (const idx of indices) {
        const sl = slides[idx];
        const prompt = buildSingleSlideFlowPrompt(sl, idx, slides.length, globalMeta);
        const dataUrl = await generateSlideImageViaGeminiApi({
          apiKey: settings.geminiApiKey,
          model: settings.geminiImageModel,
          prompt
        });
        setSlides(prev =>
          prev.map((item, i) =>
            i === idx
              ? {
                  ...item,
                  background: {
                    ...item.background,
                    source: 'image',
                    imageDataUrl: dataUrl,
                    imageName: `gemini_slide_${String(idx + 1).padStart(2, '0')}.png`
                  }
                }
              : item
          )
        );
      }
      onMarkDirty(true);
      onToast('⚡ Background berhasil di-generate via Gemini Image API!', 'success');
    } catch (err) {
      onToast('API Error: ' + (err as Error).message, 'error');
    } finally {
      setIsGeneratingApi(false);
    }
  };

  const customImageSlideCount = slides.filter(
    s => s.background.source === 'image' && !!s.background.imageDataUrl
  ).length;

  return (
    <div className="h-screen flex flex-col bg-[#09090b] text-zinc-100 overflow-hidden">
      {/* TOP SAAS WORKSPACE HEADER */}
      <header className="shrink-0 bg-[#09090b]/95 backdrop-blur-md border-b border-white/[0.08] px-3.5 lg:px-4 h-14 flex items-center justify-between gap-2 z-30">
        <TooltipGroup>
          {/* Left: Home + Creator Switch + Title + Load Font + Inline Global Meta */}
          <div className="flex items-center gap-2 min-w-0 shrink-0">
            <ToolbarTooltip label="Homepage" sublabel="Kembali ke Geelator TypeLab" align="left">
              <button
                id="btnDeckBackHome"
                type="button"
                onClick={onRequestGoHome}
                aria-label="Kembali ke Homepage Geelator TypeLab"
                className="pressable w-8 h-8 rounded-full bg-[#15151b] hover:bg-[#1e1e27] border border-white/[0.08] text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer shrink-0"
              >
                <Home className="w-3.5 h-3.5" />
              </button>
            </ToolbarTooltip>

            <ToolbarTooltip label="Type Creator" sublabel="Beralih ke editor font">
              <button
                type="button"
                onClick={onRequestGoCreator}
                className="hidden xl:inline-flex pressable h-8 px-2.5 rounded-full bg-[#15151b] hover:bg-[#1e1e27] border border-white/[0.08] text-xs font-medium text-zinc-300 hover:text-white items-center gap-1.5 cursor-pointer"
              >
                <PenTool className="w-3.5 h-3.5 text-violet-400" />
                <span>Creator</span>
              </button>
            </ToolbarTooltip>

            <div className="flex items-center gap-2 pr-1">
              <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-violet-500 to-purple-700 flex items-center justify-center font-bold text-white text-[11px] shadow-sm shadow-violet-500/30 shrink-0 select-none">
                MD
              </div>
              <span className="hidden sm:inline text-xs font-semibold text-white tracking-tight">
                Mockup Deck
              </span>
            </div>

            <div className="h-4 w-px bg-white/[0.08] hidden md:block" />

            {/* Load OTF/TTF/WOFF Font */}
            <ToolbarTooltip label="Muat Font" sublabel="Unggah .OTF, .TTF, atau .WOFF">
              <button
                type="button"
                onClick={() => fontInputRef.current?.click()}
                className="pressable h-8 px-3 rounded-full bg-white hover:bg-zinc-200 text-zinc-950 text-xs font-semibold flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Muat Font</span>
              </button>
            </ToolbarTooltip>
            <input
              ref={fontInputRef}
              type="file"
              accept=".otf,.ttf,.woff"
              className="hidden"
              onChange={e => {
                const f = e.target.files?.[0];
                if (f) void handleUploadFontFile(f);
                e.target.value = '';
              }}
            />

            {/* Live Global Variables (Font Name & Studio Name) */}
            <div className="hidden 2xl:flex items-center gap-1.5 bg-[#121218] border border-white/[0.08] rounded-full px-3 h-8">
              <span className="text-[10px] text-zinc-500">Judul</span>
              <input
                type="text"
                value={globalMeta.fontName}
                onChange={e => {
                  setGlobalMeta(p => ({ ...p, fontName: e.target.value }));
                  onMarkDirty(true);
                }}
                className="bg-transparent text-xs font-semibold text-zinc-100 w-24 outline-none"
                title="Ubah judul/nama font di seluruh slide sekaligus"
              />
              <span className="h-3 w-px bg-white/[0.1]" />
              <span className="text-[10px] text-zinc-500">Studio</span>
              <input
                type="text"
                value={globalMeta.studioName}
                onChange={e => {
                  setGlobalMeta(p => ({ ...p, studioName: e.target.value }));
                  onMarkDirty(true);
                }}
                className="bg-transparent text-xs font-medium text-violet-300 w-24 outline-none"
                title="Ubah nama studio di seluruh slide sekaligus"
              />
            </div>
          </div>

          {/* Center: Auto Aspect-Ratio Segmented Pill */}
          <div className="hidden lg:flex items-center bg-[#131318] border border-white/[0.08] rounded-full p-1 gap-0.5">
            {(['3:2', '16:9', '4:5', '1:1'] as AspectRatioId[]).map(rid => {
              const active = globalMeta.aspectRatio === rid;
              return (
                <ToolbarTooltip key={rid} label={`Rasio ${rid}`} sublabel={ASPECT_RATIO_PRESETS[rid].marketplace}>
                  <button
                    type="button"
                    onClick={() => {
                      setGlobalMeta(p => ({ ...p, aspectRatio: rid }));
                      onMarkDirty(true);
                    }}
                    className={`pressable h-7 px-2.5 rounded-full text-[11px] font-mono font-semibold cursor-pointer ${
                      active
                        ? 'bg-white text-zinc-950 font-bold shadow-sm'
                        : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.05]'
                    }`}
                  >
                    {rid}
                  </button>
                </ToolbarTooltip>
              );
            })}
          </div>

          {/* Right: Compact Action Cluster + Export ZIP CTA */}
          <div className="flex items-center gap-1.5 shrink-0">
            <div className="flex items-center gap-1 bg-[#131318] border border-white/[0.08] rounded-full p-1">
              <ToolbarTooltip label="Prompt Flow" sublabel={`Buat prompt ${slides.length} slide untuk Google Flow`}>
                <button
                  type="button"
                  onClick={() => setPromptOpen(true)}
                  className="pressable h-7 px-2.5 rounded-full text-xs font-medium text-zinc-200 hover:text-white hover:bg-white/[0.08] flex items-center gap-1.5 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 text-violet-400" />
                  <span className="hidden xl:inline">Prompt</span>
                  <span className="text-[10px] font-mono text-zinc-400">({slides.length})</span>
                </button>
              </ToolbarTooltip>

              <ToolbarTooltip label="Flow-Inbox" sublabel={dirHandle ? `Memantau ${dirHandle.name}` : 'Tampilkan/sembunyikan bar Flow-Inbox'}>
                <button
                  type="button"
                  onClick={() => setInboxExpanded(v => !v)}
                  className={`pressable h-7 px-2.5 rounded-full text-xs font-medium flex items-center gap-1.5 cursor-pointer ${
                    dirHandle
                      ? 'bg-[#a3e635]/16 text-[#bef264]'
                      : inboxExpanded
                        ? 'bg-white/[0.08] text-white'
                        : 'text-zinc-300 hover:text-white hover:bg-white/[0.06]'
                  }`}
                >
                  <Inbox className="w-3.5 h-3.5" />
                  <span className="hidden xl:inline">Inbox</span>
                  {dirHandle && <span className="w-1.5 h-1.5 rounded-full bg-[#a3e635]" />}
                </button>
              </ToolbarTooltip>

              <div className="h-4 w-px bg-white/[0.08] mx-0.5" />

              <ToolbarTooltip label="Simpan .json" sublabel="Simpan proyek Mockup Deck">
                <button
                  type="button"
                  onClick={handleSaveDeckJson}
                  aria-label="Simpan proyek Mockup Deck"
                  className="pressable w-7 h-7 rounded-full text-zinc-300 hover:text-white hover:bg-white/[0.08] flex items-center justify-center cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                </button>
              </ToolbarTooltip>

              <ToolbarTooltip label="Buka .json" sublabel="Muat proyek Mockup Deck">
                <button
                  type="button"
                  onClick={() => deckJsonInputRef.current?.click()}
                  aria-label="Buka proyek Mockup Deck"
                  className="pressable w-7 h-7 rounded-full text-zinc-300 hover:text-white hover:bg-white/[0.08] flex items-center justify-center cursor-pointer"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                </button>
              </ToolbarTooltip>
              <input
                ref={deckJsonInputRef}
                type="file"
                accept=".json"
                className="hidden"
                onChange={e => {
                  const f = e.target.files?.[0];
                  if (f) void handleLoadDeckJsonFile(f);
                  e.target.value = '';
                }}
              />

              <ToolbarTooltip label="Brand Kit" sublabel="Pengaturan studio & API" align="right">
                <button
                  type="button"
                  onClick={onOpenBrandKit}
                  aria-label="Studio Brand Kit & Settings"
                  className="pressable w-7 h-7 rounded-full text-zinc-300 hover:text-white hover:bg-white/[0.08] flex items-center justify-center cursor-pointer"
                >
                  <Settings2 className="w-3.5 h-3.5" />
                </button>
              </ToolbarTooltip>
            </div>

            {/* Export Marketplace ZIP Dropdown */}
            <div ref={exportWrapRef} className="relative">
              <button
                type="button"
                onClick={() => setExportMenuOpen(v => !v)}
                disabled={!!exportProgress}
                className="saas-cta h-9 px-3.5 rounded-full text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{exportProgress ? 'Rendering…' : 'Export ZIP'}</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 opacity-80 transition-transform duration-150 ${
                    exportMenuOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {exportMenuOpen && (
                <div className="saas-popover origin-top-right absolute right-0 mt-2 w-72 bg-[#131319]/98 backdrop-blur-xl border border-white/[0.1] rounded-2xl p-4 shadow-2xl shadow-black/80 z-50 space-y-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-white">Paket Marketplace</span>
                    <span className="font-mono text-[10px] text-zinc-400">
                      {ratioPreset.width}×{ratioPreset.height}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-1 bg-[#09090b] border border-white/[0.08] rounded-full p-0.5">
                    <button
                      type="button"
                      onClick={() => setExportFormat('jpg')}
                      className={`pressable h-7 rounded-full text-[11px] font-semibold cursor-pointer ${
                        exportFormat === 'jpg'
                          ? 'bg-white text-zinc-950'
                          : 'text-zinc-400 hover:text-zinc-100'
                      }`}
                    >
                      JPG 93% (&lt;2MB)
                    </button>
                    <button
                      type="button"
                      onClick={() => setExportFormat('png')}
                      className={`pressable h-7 rounded-full text-[11px] font-semibold cursor-pointer ${
                        exportFormat === 'png'
                          ? 'bg-white text-zinc-950'
                          : 'text-zinc-400 hover:text-zinc-100'
                      }`}
                    >
                      PNG Lossless
                    </button>
                  </div>

                  <label className="flex items-center gap-2 text-[11px] text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeThumb}
                      onChange={e => setIncludeThumb(e.target.checked)}
                      className="accent-[#a3e635]"
                    />
                    <span>Sertakan 00-Square-Thumbnail (1200×1200)</span>
                  </label>

                  <button
                    type="button"
                    onClick={() => void handleExportZip()}
                    className="saas-cta w-full h-9 rounded-full font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Unduh Semua ({slides.length} Slide .ZIP)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setExportMenuOpen(false);
                      handleExportCurrentSlideOnly();
                    }}
                    className="pressable w-full h-8 rounded-full bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.09] text-zinc-200 font-medium cursor-pointer"
                  >
                    Unduh Slide Aktif (#{String(activeIdx + 1).padStart(2, '0')})
                  </button>

                  <div className="pt-2 border-t border-white/[0.08] space-y-1.5">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                      Blueprint Hitam-Putih (Google Flow)
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleExportAllBlueprints()}
                      className="pressable w-full h-8 rounded-full bg-white text-zinc-950 font-bold text-[11px] hover:bg-zinc-200 cursor-pointer"
                    >
                      📐 Semua Blueprint B&amp;W ({slides.length} .ZIP)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setExportMenuOpen(false);
                        void handleExportSingleBlueprint(activeIdx);
                      }}
                      className="pressable w-full h-8 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-zinc-200 font-medium text-[11px] cursor-pointer"
                    >
                      📐 Blueprint Slide Ini (#{String(activeIdx + 1).padStart(2, '0')} .PNG)
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </TooltipGroup>
      </header>

      {/* FLOW-INBOX AUTO-WATCH & VERSION ARCHIVER BAR */}
      {inboxExpanded && (
        <div className="shrink-0 bg-[#0d0d11] border-b border-white/[0.07] px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-semibold text-zinc-200 flex items-center gap-1.5 mr-1">
              <Inbox className="w-3.5 h-3.5 text-violet-400" />
              <span>Flow-Inbox</span>
            </span>

            {dirHandle ? (
              <span className="px-2.5 py-0.5 rounded-full bg-[#a3e635]/15 border border-[#a3e635]/35 text-[#bef264] font-mono text-[10px] font-semibold inline-flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-[#a3e635]" />
                <span>{dirHandle.name}</span>
              </span>
            ) : (
              <span className="text-[11px] text-zinc-500 hidden xl:inline">
                Default: <code className="text-zinc-300">{settings.defaultInboxFolderName}</code>
              </span>
            )}

            <button
              type="button"
              onClick={() => void handleConnectFlowInbox()}
              className="pressable h-7 px-2.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.09] text-[11px] font-medium text-zinc-200 flex items-center gap-1.5 cursor-pointer"
            >
              <FolderOpen className="w-3 h-3 text-violet-400" />
              <span>{dirHandle ? 'Ganti Folder' : 'Hubungkan Folder'}</span>
            </button>

            {!dirHandle && savedDirHandle && (
              <button
                type="button"
                onClick={() => void handleReconnectSavedFolder()}
                className="pressable h-7 px-2.5 rounded-full bg-[#a3e635]/14 hover:bg-[#a3e635]/24 border border-[#a3e635]/30 text-[11px] font-medium text-[#bef264] flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Sambung &quot;{savedDirHandle.name}&quot;</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => bulkBgInputRef.current?.click()}
              className="pressable h-7 px-2.5 rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-[11px] text-zinc-200 flex items-center gap-1 cursor-pointer"
              title="Pilih banyak gambar sekaligus atau 1 file ZIP"
            >
              <Plus className="w-3 h-3" />
              <span>Gambar / ZIP</span>
            </button>
            <input
              ref={bulkBgInputRef}
              type="file"
              multiple
              accept="image/png,image/jpeg,image/webp,.zip"
              className="hidden"
              onChange={async e => {
                const files = Array.from(e.target.files || []);
                e.target.value = '';
                if (!files.length) return;
                const items = await ingestFilesToInboxItems(files, inboxSortMode);
                distributeInboxItemsToSlides(items);
                onToast(`${items.length} gambar didistribusikan ke slide!`, 'success');
              }}
            />

            <select
              value={inboxSortMode}
              onChange={e => setInboxSortMode(e.target.value as InboxSortMode)}
              className="h-7 bg-[#09090b] border border-white/[0.09] rounded-full px-2.5 text-[11px] text-zinc-300 outline-none cursor-pointer"
              title="Urutan gambar baru dari Google Flow"
            >
              <option value="auto" className="bg-[#09090b]">Urut: Auto</option>
              <option value="time" className="bg-[#09090b]">Urut: Waktu Unduh</option>
              <option value="name" className="bg-[#09090b]">Urut: Nama File</option>
            </select>

            <button
              type="button"
              onClick={() => setVisualMapperOpen(true)}
              className="pressable h-7 px-2.5 rounded-full bg-violet-500/18 hover:bg-violet-500/28 border border-violet-400/35 text-[11px] font-semibold text-violet-200 flex items-center gap-1.5 cursor-pointer"
              title="Pasangkan gambar ke slide yang tepat lewat galeri visual"
            >
              <Images className="w-3 h-3" />
              <span>Visual ({inboxItems.length})</span>
            </button>
          </div>

          {/* Right side of Flow-Inbox: BG Progress + Version Archiver */}
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`px-2.5 py-0.5 rounded-full text-[10px] font-mono font-semibold tabular-nums ${
                customImageSlideCount > 0
                  ? 'bg-[#a3e635]/15 border border-[#a3e635]/30 text-[#bef264]'
                  : 'bg-white/[0.05] border border-white/[0.08] text-zinc-400'
              }`}
            >
              BG {customImageSlideCount}/{slides.length}
            </span>

            {customImageSlideCount > 0 && (
              <button
                type="button"
                onClick={() => void handleArchiveAndResetBatch()}
                className="pressable h-7 px-2.5 rounded-full bg-rose-500/[0.1] hover:bg-rose-500/20 border border-rose-500/25 text-[11px] font-medium text-rose-300 flex items-center gap-1.5 cursor-pointer"
                title="Arsipkan gambar saat ini ke ZIP & kosongkan slide untuk batch baru"
              >
                <Archive className="w-3 h-3" />
                <span>Arsipkan &amp; Reset</span>
              </button>
            )}

            {archivedBatches.length > 0 && (
              <select
                value=""
                onChange={e => {
                  const rec = archivedBatches.find(b => b.filename === e.target.value);
                  if (rec) void handleRestoreArchivedBatch(rec);
                }}
                className="h-7 bg-[#09090b] border border-white/[0.09] rounded-full px-2.5 text-[11px] text-zinc-300 outline-none cursor-pointer"
              >
                <option value="" className="bg-[#09090b]">Riwayat Arsip ({archivedBatches.length})…</option>
                {archivedBatches.map(b => (
                  <option key={b.filename + b.createdAt} value={b.filename} className="bg-[#09090b]">
                    {b.filename} ({b.imageCount} img)
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>
      )}

      {/* Export Progress Banner */}
      {exportProgress && (
        <div className="shrink-0 bg-[#a3e635]/15 border-b border-[#a3e635]/35 px-4 py-1.5 text-center text-xs font-semibold text-[#bef264]">
          {exportProgress}
        </div>
      )}

      {/* MAIN 3-COLUMN STUDIO WORKSPACE */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
        {/* LEFT SIDEBAR: SLIDE FILMSTRIP */}
        <aside className="w-full lg:w-60 shrink-0 bg-[#0d0d11] border-b lg:border-b-0 lg:border-r border-white/[0.08] flex flex-col max-h-48 lg:max-h-full">
          <div className="p-2.5 border-b border-white/[0.07] flex items-center justify-between gap-1.5">
            <div className="flex items-center gap-0.5 bg-[#09090b] border border-white/[0.08] rounded-full p-0.5 text-[10px]">
              <button
                type="button"
                onClick={() => setDragMode('bg')}
                className={`pressable h-6 px-2 rounded-full font-medium flex items-center gap-1 cursor-pointer ${
                  dragMode === 'bg' ? 'bg-white text-zinc-950 font-semibold' : 'text-zinc-400 hover:text-zinc-200'
                }`}
                title="Tarik slide ke slide lain untuk menukar gambar background-nya saja"
              >
                <ArrowLeftRight className="w-2.5 h-2.5" />
                <span>BG</span>
              </button>
              <button
                type="button"
                onClick={() => setDragMode('slide')}
                className={`pressable h-6 px-2 rounded-full font-medium flex items-center gap-1 cursor-pointer ${
                  dragMode === 'slide' ? 'bg-white text-zinc-950 font-semibold' : 'text-zinc-400 hover:text-zinc-200'
                }`}
                title="Tarik slide untuk mengubah urutan nomor slide"
              >
                <ArrowUpDown className="w-2.5 h-2.5" />
                <span>Urut</span>
              </button>
            </div>

            <div ref={addWrapRef} className="relative">
              <button
                type="button"
                onClick={() => setAddMenuOpen(v => !v)}
                className="saas-cta h-7 px-2.5 rounded-full text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                <span>Slide</span>
              </button>
              {addMenuOpen && (
                <div className="saas-popover origin-top-right absolute left-0 lg:left-auto lg:right-0 mt-1.5 w-56 bg-[#131319]/98 backdrop-blur-xl border border-white/[0.1] rounded-2xl p-1.5 shadow-2xl shadow-black/80 z-50 space-y-0.5">
                  {SLIDE_ADD_OPTIONS.map(opt => (
                    <button
                      key={opt.kind}
                      type="button"
                      onClick={() => handleAddSlide(opt.kind)}
                      className="pressable w-full text-left px-2.5 py-1.5 rounded-xl hover:bg-white/[0.07] text-xs text-zinc-200 cursor-pointer"
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Starter Deck Preset Switcher (7 Slide Ringkas vs 12 Slide Lengkap) */}
          <div className="px-2.5 py-1.5 bg-[#0a0a0e] border-b border-white/[0.06] flex items-center justify-between gap-1">
            <span className="text-[10px] text-zinc-500">Template:</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => handleApplyDeckTemplatePreset('compact-7')}
                className={`pressable px-2 py-0.5 rounded-full text-[10px] font-semibold cursor-pointer ${
                  slides.length === 7
                    ? 'bg-[#a3e635] text-zinc-950 font-bold'
                    : 'bg-white/[0.06] text-zinc-300 hover:bg-white/[0.12]'
                }`}
                title="1 Cover, 2–4 Mockup/Display, 5 A–Z/a–z, 6 Angka+Simbol+Currency+Liga, 7 Multilingual"
              >
                7 Slide
              </button>
              <button
                type="button"
                onClick={() => handleApplyDeckTemplatePreset('full-12')}
                className={`pressable px-2 py-0.5 rounded-full text-[10px] font-semibold cursor-pointer ${
                  slides.length === 12
                    ? 'bg-violet-400 text-zinc-950 font-bold'
                    : 'bg-white/[0.06] text-zinc-300 hover:bg-white/[0.12]'
                }`}
                title="Deck Lengkap 12 Slide termasuk Thank You & Ligatures terpisah"
              >
                12 Slide
              </button>
            </div>
          </div>

          {/* Slide Cards List */}
          <div className="px-3 py-1 bg-[#0a0a0e] border-b border-white/[0.06] text-[10px] text-zinc-500">
            Tarik gambar dari folder ke kartu slide di bawah
          </div>
          <div className="flex-1 overflow-x-auto lg:overflow-y-auto p-2 flex lg:flex-col gap-2">
            {slides.map((sl, idx) => {
              const active = idx === activeIdx;
              const isDropTarget = dropHoverSlideIdx === idx;
              const hasImg = sl.background.source === 'image' && !!sl.background.imageDataUrl;
              return (
                <div
                  key={sl.id}
                  draggable
                  onDragStart={() => setDragSlideIdx(idx)}
                  onDragEnd={() => {
                    setDragSlideIdx(null);
                    setDropHoverSlideIdx(null);
                  }}
                  onDragOver={e => {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'copy';
                    if (dropHoverSlideIdx !== idx) setDropHoverSlideIdx(idx);
                  }}
                  onDragLeave={e => {
                    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                      setDropHoverSlideIdx(cur => (cur === idx ? null : cur));
                    }
                  }}
                  onDrop={e => void handleDropOnSlideCard(idx, e)}
                  onClick={() => {
                    setActiveIdx(idx);
                    setEditingQuad(false);
                    setSelectedBlockId(null);
                  }}
                  className={`group relative shrink-0 w-44 lg:w-full rounded-2xl border p-2 transition-[border-color,background-color] duration-150 cursor-pointer select-none ${
                    isDropTarget
                      ? 'bg-violet-500/20 border-violet-400 ring-2 ring-violet-400/50'
                      : active
                        ? 'bg-[#171720] border-violet-400/75 shadow-md shadow-violet-950/30'
                        : 'bg-[#111116] border-white/[0.07] hover:border-white/[0.16]'
                  }`}
                >
                  {isDropTarget && (
                    <div className="pointer-events-none absolute inset-0 z-20 rounded-2xl bg-violet-950/85 flex items-center justify-center text-[11px] font-semibold text-violet-100 border border-violet-400">
                      Lepas ke Slide #{String(idx + 1).padStart(2, '0')}
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-1 mb-1.5">
                    <span
                      className={`text-[10px] font-mono font-bold px-2 py-0.2 rounded-full ${
                        active ? 'bg-white text-zinc-950' : 'bg-white/[0.06] text-zinc-400'
                      }`}
                    >
                      #{String(idx + 1).padStart(2, '0')}
                    </span>
                    <div className="flex items-center gap-0.5 opacity-70 group-hover:opacity-100">
                      <button
                        type="button"
                        onClick={e => {
                          e.stopPropagation();
                          handleDuplicateSlide(idx);
                        }}
                        className="pressable w-5 h-5 rounded-full hover:bg-white/[0.1] text-zinc-400 hover:text-zinc-100 flex items-center justify-center cursor-pointer"
                        title="Duplikat slide"
                      >
                        <Copy className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={e => {
                          e.stopPropagation();
                          handleDeleteSlide(idx);
                        }}
                        className="pressable w-5 h-5 rounded-full hover:bg-rose-500/20 text-zinc-400 hover:text-rose-300 flex items-center justify-center cursor-pointer"
                        title="Hapus slide"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  </div>

                  {/* Mini visual preview thumbnail */}
                  <div
                    className="w-full h-16 rounded-xl border border-white/[0.09] overflow-hidden relative flex items-center justify-center"
                    style={{
                      background: hasImg
                        ? undefined
                        : `linear-gradient(135deg, ${sl.background.bgBaseColor}, ${sl.background.bgSecondaryColor})`
                    }}
                  >
                    {hasImg && sl.background.imageDataUrl && (
                      <img
                        src={sl.background.imageDataUrl}
                        alt={sl.title}
                        className="absolute inset-0 w-full h-full object-cover opacity-85"
                      />
                    )}
                    <span
                      className="relative z-10 text-[9px] font-bold px-2 py-0.5 rounded-full bg-black/60 backdrop-blur-xs truncate max-w-[90%]"
                      style={{ color: sl.inkColor }}
                    >
                      {sl.kind.toUpperCase()}
                    </span>
                  </div>

                  <div className="mt-1.5 flex items-center justify-between gap-1 px-0.5">
                    <span className="text-[11px] font-medium text-zinc-200 truncate">
                      {sl.title}
                    </span>
                    {hasImg && (
                      <span
                        className="w-2 h-2 rounded-full bg-[#a3e635] shadow-[0_0_6px_rgba(163,230,53,0.7)] shrink-0"
                        title="Gambar BG terpasang"
                      />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </aside>

        {/* CENTER INTERACTIVE STAGE */}
        <main
          ref={stageWrapRef}
          onPointerMove={handleStagePointerMove}
          onPointerUp={() => {
            setDraggingCornerIdx(null);
            setTextDragState(null);
          }}
          onPointerLeave={() => {
            setDraggingCornerIdx(null);
            setTextDragState(null);
          }}
          onDragOver={e => e.preventDefault()}
          onDrop={async e => {
            e.preventDefault();
            const files = Array.from(e.dataTransfer.files || []);
            if (!files.length) return;
            const fontFile = files.find(f => /\.(otf|ttf|woff)$/i.test(f.name));
            if (fontFile) {
              await handleUploadFontFile(fontFile);
              return;
            }
            if (files.length === 1 && /\.(png|jpe?g|webp)$/i.test(files[0].name)) {
              const items = await ingestFilesToInboxItems(files, inboxSortMode);
              if (items[0]) {
                updateActiveSlide({
                  background: {
                    ...activeSlide.background,
                    source: 'image',
                    imageDataUrl: items[0].dataUrl,
                    imageName: items[0].name
                  }
                });
                onToast(`Background Slide #${activeIdx + 1} diperbarui!`, 'success');
              }
              return;
            }
            const items = await ingestFilesToInboxItems(files, inboxSortMode);
            distributeInboxItemsToSlides(items);
            onToast(`${items.length} gambar didistribusikan ke slide!`, 'success');
          }}
          className="flex-1 bg-[#09090b] flex flex-col items-center justify-center p-4 sm:p-5 overflow-auto relative select-none"
        >
          {/* Active Font & Slide Info Pills */}
          <div className="mb-2.5 flex flex-wrap items-center justify-center gap-1.5 text-[11px] text-zinc-400">
            <span className="px-2.5 py-1 rounded-full bg-[#121216] border border-white/[0.08] text-zinc-200 font-medium">
              <strong className="text-white">{loadedFont.profile.familyName}</strong>{' '}
              <span className="text-zinc-500 font-mono">
                ({loadedFont.profile.totalGlyphs}g · {loadedFont.profile.ligatures.length} liga)
              </span>
            </span>
            <span className="px-2.5 py-1 rounded-full bg-[#121216] border border-white/[0.08]">
              #{String(activeIdx + 1).padStart(2, '0')}: <strong className="text-violet-300">{activeSlide?.title}</strong>
            </span>
            <span className="px-2.5 py-1 rounded-full bg-[#121216] border border-white/[0.08] font-mono text-zinc-300">
              {ratioPreset.width}×{ratioPreset.height} ({ratioPreset.id})
            </span>
          </div>

          {activeSlide && (
            <div className="mb-3 flex flex-wrap items-center justify-center gap-1 bg-[#121216] border border-white/[0.08] rounded-full p-1 text-[11px]">
              {(activeSlide.kind === 'cover' ||
                activeSlide.kind === 'editorial' ||
                activeSlide.kind === 'mockup' ||
                activeSlide.kind === 'thankyou') && (
                <>
                  {([
                    ['all', activeSlide.kind === 'mockup' ? 'Area Mockup' : 'Semua Teks', Move],
                    ['headline', 'Judul', Type],
                    ['sub', 'Sub-Judul', Type]
                  ] as const).map(([m, label, Icon]) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => {
                        setEditingQuad(false);
                        setCanvasDragMode(m);
                      }}
                      className={`pressable h-7 px-2.5 rounded-full font-medium flex items-center gap-1 cursor-pointer ${
                        !editingQuad && canvasDragMode === m
                          ? 'bg-white text-zinc-950 font-semibold'
                          : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.05]'
                      }`}
                    >
                      <Icon className="w-3 h-3" />
                      <span>{label}</span>
                    </button>
                  ))}
                </>
              )}

              {(activeSlide.extraBlocks || []).map((blk, bIdx) => (
                <button
                  key={blk.id}
                  type="button"
                  onClick={() => {
                    setEditingQuad(false);
                    setSelectedBlockId(blk.id);
                    setCanvasDragMode('block');
                  }}
                  className={`pressable h-7 px-2.5 rounded-full font-medium flex items-center gap-1 cursor-pointer ${
                    !editingQuad && canvasDragMode === 'block' && selectedBlockId === blk.id
                      ? 'bg-[#a3e635] text-zinc-950 font-bold'
                      : 'text-[#bef264] hover:bg-[#a3e635]/15'
                  }`}
                  title={`Tarik di kanvas untuk memindahkan ${blk.label}`}
                >
                  <Move className="w-3 h-3" />
                  <span>Blok #{bIdx + 1}</span>
                </button>
              ))}

              {activeSlide.kind === 'mockup' && (
                <button
                  type="button"
                  onClick={() => setEditingQuad(v => !v)}
                  className={`pressable h-7 px-2.5 rounded-full font-medium flex items-center gap-1 cursor-pointer ${
                    editingQuad
                      ? 'bg-[#a3e635] text-zinc-950 font-bold'
                      : 'text-violet-300 hover:bg-violet-500/15'
                  }`}
                >
                  <Scan className="w-3 h-3" />
                  <span>4 Sudut</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setBlueprintPreview(v => !v)}
                className={`pressable h-7 px-2.5 rounded-full font-semibold flex items-center gap-1 cursor-pointer ${
                  blueprintPreview
                    ? 'bg-white text-zinc-950 ring-2 ring-violet-400'
                    : 'text-zinc-300 hover:bg-white/[0.08]'
                }`}
                title="Preview mode Blueprint Hitam-Putih murni (Background Putih + Teks Hitam) untuk Google Flow"
              >
                <span>📐 Blueprint B&amp;W</span>
              </button>

              {blueprintPreview && (
                <button
                  type="button"
                  onClick={() => void handleExportSingleBlueprint(activeIdx)}
                  className="pressable h-7 px-2.5 rounded-full bg-[#a3e635] text-zinc-950 font-bold flex items-center gap-1 cursor-pointer"
                  title="Unduh Blueprint Hitam-Putih Slide ini sebagai PNG"
                >
                  <Download className="w-3 h-3" />
                  <span>PNG</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  updateActiveTextLayout({ ...DEFAULT_SLIDE_TEXT_LAYOUT });
                  if (activeSlide.kind === 'mockup') {
                    const sc = MOCKUP_SCENARIOS[activeSlide.mockup.scenarioId];
                    if (sc) {
                      updateActiveSlide({
                        mockup: {
                          ...activeSlide.mockup,
                          usePerspective: false,
                          quad: sc.defaultQuad.map(p => ({ ...p })) as PerspectiveQuad
                        }
                      });
                    }
                  }
                }}
                className="pressable h-7 px-2.5 rounded-full text-zinc-400 hover:text-white hover:bg-white/[0.07] flex items-center gap-1 cursor-pointer"
                title="Kembalikan posisi judul & sub-judul ke tengah"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset</span>
              </button>
            </div>
          )}

          {/* Canvas Container + 4-Corner Perspective Pin Overlay */}
          <div className="relative max-w-full max-h-[70vh] flex items-center justify-center shadow-2xl shadow-black/70 rounded-2xl overflow-hidden border border-white/[0.1]">
            <canvas
              ref={stageCanvasRef}
              onPointerDown={handleCanvasPointerDown}
              className={`max-w-full max-h-[68vh] w-auto h-auto block bg-[#121216] ${
                !editingQuad &&
                ((canvasDragMode === 'block' && !!selectedBlockId) ||
                  activeSlide?.kind === 'cover' ||
                  activeSlide?.kind === 'editorial' ||
                  activeSlide?.kind === 'mockup' ||
                  activeSlide?.kind === 'thankyou')
                  ? textDragState
                    ? 'cursor-grabbing'
                    : 'cursor-grab'
                  : ''
              }`}
            />

            {editingQuad && activeSlide?.kind === 'mockup' && (
              <div className="absolute inset-0 pointer-events-none">
                <svg className="w-full h-full" viewBox="0 0 100 100" preserveAspectRatio="none">
                  <polygon
                    points={activeSlide.mockup.quad
                      .map(p => `${p.x * 100},${p.y * 100}`)
                      .join(' ')}
                    fill="rgba(163, 230, 53, 0.08)"
                    stroke="#a3e635"
                    strokeWidth="0.4"
                    strokeDasharray="1.2 0.8"
                  />
                </svg>
                {activeSlide.mockup.quad.map((pt, cIdx) => {
                  const labels = ['TL', 'TR', 'BR', 'BL'];
                  return (
                    <button
                      key={cIdx}
                      type="button"
                      onPointerDown={e => {
                        e.stopPropagation();
                        setDraggingCornerIdx(cIdx);
                      }}
                      style={{
                        left: `${pt.x * 100}%`,
                        top: `${pt.y * 100}%`
                      }}
                      className="pointer-events-auto -translate-x-1/2 -translate-y-1/2 absolute w-6 h-6 rounded-full bg-[#a3e635] text-zinc-950 font-mono font-extrabold text-[9px] border-2 border-white shadow-lg cursor-grab active:cursor-grabbing flex items-center justify-center"
                      title={`Tarik titik sudut ${labels[cIdx]}`}
                    >
                      {labels[cIdx]}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Extra Inbox Tray */}
          {inboxItems.length > 0 && (
            <div className="mt-3 max-w-3xl w-full bg-[#121216]/95 border border-white/[0.08] rounded-2xl px-3 py-2 flex items-center gap-2 overflow-x-auto no-scrollbar">
              <span className="text-[10px] font-medium text-zinc-400 shrink-0">
                Tray ({inboxItems.length}):
              </span>
              {inboxItems.map(item => (
                <button
                  key={item.id}
                  type="button"
                  draggable
                  onDragStart={e => e.dataTransfer.setData('text/inbox-id', item.id)}
                  onClick={() => {
                    updateActiveSlide({
                      background: {
                        ...activeSlide.background,
                        source: 'image',
                        imageDataUrl: item.dataUrl,
                        imageName: item.name
                      }
                    });
                    onToast(`"${item.name}" dipasang ke Slide #${activeIdx + 1}.`, 'info');
                  }}
                  className="pressable shrink-0 w-12 h-9 rounded-xl border border-white/[0.12] hover:border-violet-400 overflow-hidden cursor-pointer"
                  title={`${item.name} (Klik untuk pasang ke Slide #${activeIdx + 1})`}
                >
                  <img src={item.dataUrl} alt={item.name} className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </main>

        {/* RIGHT SIDEBAR: INSPECTOR PANEL */}
        {activeSlide && (
          <DeckInspectorPanel
            slide={activeSlide}
            globalMeta={globalMeta}
            fontProfile={loadedFont.profile}
            pairingFonts={pairingFonts}
            swatches={smartSwatches}
            editingQuad={editingQuad}
            selectedBlockId={selectedBlockId}
            onSelectBlockId={id => {
              setSelectedBlockId(id);
              if (id) {
                setEditingQuad(false);
                setCanvasDragMode('block');
              } else {
                setCanvasDragMode('all');
              }
            }}
            onToggleEditingQuad={() => setEditingQuad(v => !v)}
            onChangeGlobalMeta={patch => {
              setGlobalMeta(prev => ({ ...prev, ...patch }));
              onMarkDirty(true);
            }}
            onApplyGenreThemeToDeck={handleApplyGenreThemeToDeck}
            onUpdateSlide={updateActiveSlide}
            onUpdateTextLayout={updateActiveTextLayout}
            onUpdateSpecimenLayout={updateActiveSpecimenLayout}
            onUpdateEffects={updateActiveEffects}
            onApplyEffectsToAllHeadlines={() => {
              const fx = JSON.parse(JSON.stringify(activeSlide.textEffects)) as TextEffectConfig;
              setSlides(prev =>
                prev.map(sl =>
                  sl.kind === 'cover' || sl.kind === 'editorial' || sl.kind === 'thankyou'
                    ? { ...sl, textEffects: { ...fx } }
                    : sl
                )
              );
              onMarkDirty(true);
              onToast('✨ Efek teks diterapkan ke slide Cover, Editorial & Thank You!', 'success');
            }}
            onRandomizeSlideCopy={() => {
              const sample = generateCombinatorialCopy(
                globalMeta.genre,
                activeSlide.kind,
                loadedFont.profile
              );
              updateActiveSlide({
                headline: sample.headline,
                subheadline: sample.subheadline,
                badgeText: sample.badgeText
              });
            }}
            onApplyCopyVariant={(variant, addAsExtraBlock) => {
              if (addAsExtraBlock) {
                const existing = activeSlide.extraBlocks || [];
                const blk = createFreeTextBlock('slogan', existing.length + 1);
                blk.label = `${variant.angleLabel} Slogan`;
                blk.text = variant.bonusSlogan || variant.subheadline;
                blk.y = Math.min(0.88, 0.74 + existing.length * 0.05);
                updateActiveSlide({ extraBlocks: [...existing, blk] });
                setSelectedBlockId(blk.id);
                setCanvasDragMode('block');
                onToast(`➕ Slogan "${variant.angleLabel}" ditambahkan sebagai Blok Teks Bebas!`, 'success');
              } else {
                updateActiveSlide({
                  headline: variant.headline,
                  subheadline: variant.subheadline,
                  badgeText: variant.badgeText
                });
                onToast(`✨ Variasi "${variant.angleLabel}" diterapkan ke Slide #${activeIdx + 1}!`, 'success');
              }
            }}
            onChangeMockupScenario={handleChangeMockupScenario}
            onApplySwatch={handleApplySwatch}
            onUploadSlideBackground={async file => {
              const items = await ingestFilesToInboxItems([file]);
              if (items[0]) {
                updateActiveSlide({
                  background: {
                    ...activeSlide.background,
                    source: 'image',
                    imageDataUrl: items[0].dataUrl,
                    imageName: items[0].name
                  }
                });
                onToast(`🖼️ Background "${items[0].name}" diterapkan!`, 'success');
              }
            }}
            onClearSlideBackground={() => {
              const calm =
                activeSlide.kind === 'charset' ||
                activeSlide.kind === 'numsym' ||
                activeSlide.kind === 'numsym-liga' ||
                activeSlide.kind === 'ligatures' ||
                activeSlide.kind === 'multilingual';
              updateActiveSlide({
                background: createDefaultBackground(globalMeta.genre, activeIdx, calm)
              });
            }}
            onApplyBgOverlayToAllSlides={() => {
              const srcBg = activeSlide.background;
              setSlides(prev =>
                prev.map(sl => ({
                  ...sl,
                  background: {
                    ...sl.background,
                    blurPx: srcBg.blurPx,
                    dimAmount: srcBg.dimAmount,
                    overlayMode: srcBg.overlayMode,
                    overlayColor1: srcBg.overlayColor1,
                    overlayColor2: srcBg.overlayColor2,
                    overlayAngleDeg: srcBg.overlayAngleDeg,
                    overlayOpacity: srcBg.overlayOpacity
                  }
                }))
              );
              onMarkDirty(true);
              onToast('🎨 Blur & Overlay Warna Background diterapkan ke semua slide!', 'success');
            }}
            onUploadCustomPairingFont={async file => {
              try {
                const opt = await registerCustomPairingFont(file);
                setPairingFonts(prev => [...prev, opt]);
                setGlobalMeta(prev => ({ ...prev, pairingFontFamily: opt.family }));
                setImageCacheTick(t => t + 1);
                onMarkDirty(true);
                onToast(`✒️ Font pendamping "${opt.label}" berhasil ditambahkan!`, 'success');
              } catch (err) {
                onToast('Gagal memuat font pendamping: ' + (err as Error).message, 'error');
              }
            }}
          />
        )}
      </div>

      {/* DYNAMIC GOOGLE FLOW MASTER PROMPT MODAL */}
      <DeckPromptModal
        open={promptOpen}
        slides={slides}
        activeSlideIndex={activeIdx}
        globalMeta={globalMeta}
        fontProfile={loadedFont.profile}
        settings={settings}
        isGeneratingApi={isGeneratingApi}
        onGenerateViaApi={mode => void handleGenerateViaApi(mode)}
        onExportSingleBlueprint={idx => void handleExportSingleBlueprint(idx)}
        onExportAllBlueprints={() => void handleExportAllBlueprints()}
        onClose={() => setPromptOpen(false)}
        onToast={onToast}
      />

      {/* VISUAL IMAGE MAPPER MODAL */}
      <VisualImageMapperModal
        open={visualMapperOpen}
        slides={slides}
        inboxItems={inboxItems}
        onAssignImageToSlide={(slideIdx, item) => {
          setSlides(prev =>
            prev.map((sl, i) =>
              i === slideIdx
                ? {
                    ...sl,
                    background: {
                      ...sl.background,
                      source: 'image',
                      imageDataUrl: item.dataUrl,
                      imageName: item.name
                    }
                  }
                : sl
            )
          );
          setActiveIdx(slideIdx);
          onMarkDirty(true);
          onToast(`🖼️ "${item.name}" dipasang ke Slide #${String(slideIdx + 1).padStart(2, '0')}!`, 'success');
        }}
        onAutoAssignAllInOrder={() => {
          setSlides(prev =>
            prev.map((sl, idx) => {
              const item = inboxItems[idx];
              if (!item) return sl;
              return {
                ...sl,
                background: {
                  ...sl.background,
                  source: 'image',
                  imageDataUrl: item.dataUrl,
                  imageName: item.name
                }
              };
            })
          );
          onMarkDirty(true);
          onToast('✨ Seluruh gambar dipasangkan berurutan ke Slide 01 → akhir!', 'success');
        }}
        onClose={() => setVisualMapperOpen(false)}
      />
    </div>
  );
};
