import type {
  DeckGlobalMeta,
  DeckProjectJSON,
  SlideConfig,
  StudioBrandKit
} from '../types/deck';
import { downloadBlob } from '../engine/fontCompiler';
import { ASPECT_RATIO_PRESETS } from './brandKit';
import { renderDeckSlideToCanvas } from './deckRenderer';
import { arrayBufferToBase64, base64ToArrayBuffer, type LoadedDeckFont } from './fontInspector';
import { createZipArchive, type ZipEntry } from './zipCodec';

export function serializeDeckProjectJSON(
  globalMeta: DeckGlobalMeta,
  slides: SlideConfig[],
  loadedFont?: LoadedDeckFont | null
): { json: string; filename: string } {
  const payload: DeckProjectJSON = {
    typeLabDeckVersion: '1.0',
    savedAt: new Date().toISOString(),
    globalMeta,
    slides,
    embeddedFontBase64: loadedFont ? arrayBufferToBase64(loadedFont.fontBuffer) : null,
    embeddedFontName: loadedFont?.profile.sourceLabel ?? null
  };

  const safeName = (globalMeta.fontName || 'FontDeck').replace(/[^A-Za-z0-9_-]+/g, '_');
  return {
    json: JSON.stringify(payload, null, 2),
    filename: `${safeName}_MockupDeck.json`
  };
}

export function parseDeckProjectJSON(rawText: string): {
  globalMeta: DeckGlobalMeta;
  slides: SlideConfig[];
  embeddedFontBuffer: ArrayBuffer | null;
  embeddedFontName: string | null;
} {
  const parsed = JSON.parse(rawText) as DeckProjectJSON;
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.slides) || !parsed.globalMeta) {
    throw new Error('File JSON bukan proyek Mockup Deck yang valid.');
  }

  const embeddedFontBuffer = parsed.embeddedFontBase64
    ? base64ToArrayBuffer(parsed.embeddedFontBase64)
    : null;

  return {
    globalMeta: parsed.globalMeta,
    slides: parsed.slides,
    embeddedFontBuffer,
    embeddedFontName: parsed.embeddedFontName ?? null
  };
}

function loadHtmlImage(dataUrl: string): Promise<HTMLImageElement | null> {
  return new Promise(resolve => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

function canvasToEncodedBytes(
  canvas: HTMLCanvasElement,
  format: 'jpg' | 'png',
  jpgQuality = 0.93
): Promise<Uint8Array> {
  const mime = format === 'jpg' ? 'image/jpeg' : 'image/png';
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      async blob => {
        if (!blob) {
          reject(new Error('Gagal mengenkode slide menjadi gambar.'));
          return;
        }
        resolve(new Uint8Array(await blob.arrayBuffer()));
      },
      mime,
      format === 'jpg' ? jpgQuality : undefined
    );
  });
}

/**
 * Renders all slides at full marketplace resolution + optional 1:1 / 3:2 thumbnail
 * and packages them into `<FontName>-Previews-<Ratio>.zip`.
 */
export async function exportMarketplaceDeckZip(opts: {
  slides: SlideConfig[];
  globalMeta: DeckGlobalMeta;
  brandKit: StudioBrandKit;
  loadedFont: LoadedDeckFont;
  format: 'jpg' | 'png';
  includeThumbnail: boolean;
  onProgress?: (msg: string) => void;
}): Promise<{ filename: string; fileCount: number }> {
  const { slides, globalMeta, brandKit, loadedFont, format, includeThumbnail, onProgress } = opts;
  const preset = ASPECT_RATIO_PRESETS[globalMeta.aspectRatio];
  const logoImage = brandKit.logoDataUrl ? await loadHtmlImage(brandKit.logoDataUrl) : null;
  const entries: ZipEntry[] = [];

  for (let i = 0; i < slides.length; i++) {
    const sl = slides[i];
    const num = String(i + 1).padStart(2, '0');
    onProgress?.(`Merender Slide ${num}/${String(slides.length).padStart(2, '0')} (${preset.width}×${preset.height})…`);

    const bgImg =
      sl.background.source === 'image' && sl.background.imageDataUrl
        ? await loadHtmlImage(sl.background.imageDataUrl)
        : null;

    const canvas = renderDeckSlideToCanvas({
      slide: sl,
      slideIndex: i,
      totalSlides: slides.length,
      globalMeta,
      brandKit,
      loadedFont,
      width: preset.width,
      height: preset.height,
      bgImage: bgImg,
      logoImage
    });

    const bytes = await canvasToEncodedBytes(canvas, format, 0.93);
    const safeTitle = (sl.kind || 'slide').replace(/[^A-Za-z0-9_-]+/g, '-');
    entries.push({
      name: `${num}-${safeTitle}.${format}`,
      data: bytes
    });

    // Optional square 1200x1200 marketplace thumbnail derived from Slide 01 Cover
    if (i === 0 && includeThumbnail) {
      const thumbCanvas = renderDeckSlideToCanvas({
        slide: sl,
        slideIndex: 0,
        totalSlides: slides.length,
        globalMeta,
        brandKit,
        loadedFont,
        width: 1200,
        height: 1200,
        bgImage: bgImg,
        logoImage
      });
      const thumbBytes = await canvasToEncodedBytes(thumbCanvas, format, 0.93);
      entries.push({
        name: `00-Square-Thumbnail-1200x1200.${format}`,
        data: thumbBytes
      });
    }
  }

  onProgress?.('Membungkus paket ZIP marketplace…');
  const zipBytes = createZipArchive(entries);
  const safeFont = (globalMeta.fontName || 'Font').replace(/[^A-Za-z0-9_-]+/g, '_');
  const ratioSlug = globalMeta.aspectRatio.replace(':', 'x');
  const filename = `${safeFont}_Previews_${ratioSlug}_${format.toUpperCase()}.zip`;

  downloadBlob(new Blob([zipBytes.buffer as ArrayBuffer], { type: 'application/zip' }), filename);
  return { filename, fileCount: entries.length };
}

/**
 * Exports all slides as crisp pure-White (#FFFFFF) + pure-Black (#000000) Blueprint PNGs in a ZIP
 * so the user can upload them to Google Flow as exact layout conditioning references!
 */
export async function exportAllBlueprintsZip(opts: {
  slides: SlideConfig[];
  globalMeta: DeckGlobalMeta;
  brandKit: StudioBrandKit;
  loadedFont: LoadedDeckFont;
  onProgress?: (msg: string) => void;
}): Promise<{ filename: string; fileCount: number }> {
  const { slides, globalMeta, brandKit, loadedFont, onProgress } = opts;
  const preset = ASPECT_RATIO_PRESETS[globalMeta.aspectRatio];
  const entries: ZipEntry[] = [];

  for (let i = 0; i < slides.length; i++) {
    const sl = slides[i];
    const num = String(i + 1).padStart(2, '0');
    onProgress?.(`Merender Blueprint B&W ${num}/${String(slides.length).padStart(2, '0')}…`);
    const canvas = renderDeckSlideToCanvas({
      slide: sl,
      slideIndex: i,
      totalSlides: slides.length,
      globalMeta,
      brandKit,
      loadedFont,
      width: preset.width,
      height: preset.height,
      blueprintMode: true
    });
    const bytes = await canvasToEncodedBytes(canvas, 'png');
    const safeKind = (sl.kind || 'slide').replace(/[^A-Za-z0-9_-]+/g, '-');
    entries.push({
      name: `${num}_Blueprint_${safeKind}.png`,
      data: bytes
    });
  }

  onProgress?.('Membungkus paket Blueprint Hitam-Putih (.ZIP)…');
  const zipBytes = createZipArchive(entries);
  const safeFont = (globalMeta.fontName || 'Font').replace(/[^A-Za-z0-9_-]+/g, '_');
  const ratioSlug = globalMeta.aspectRatio.replace(':', 'x');
  const filename = `${safeFont}_Blueprints_BW_${ratioSlug}.zip`;
  downloadBlob(new Blob([zipBytes.buffer as ArrayBuffer], { type: 'application/zip' }), filename);
  return { filename, fileCount: entries.length };
}

/**
 * Exports a single active slide as a pure-White + pure-Black Blueprint PNG for Google Flow.
 */
export async function exportSingleBlueprintPng(opts: {
  slide: SlideConfig;
  slideIndex: number;
  totalSlides: number;
  globalMeta: DeckGlobalMeta;
  brandKit: StudioBrandKit;
  loadedFont: LoadedDeckFont;
}): Promise<{ filename: string }> {
  const { slide, slideIndex, totalSlides, globalMeta, brandKit, loadedFont } = opts;
  const preset = ASPECT_RATIO_PRESETS[globalMeta.aspectRatio];
  const canvas = renderDeckSlideToCanvas({
    slide,
    slideIndex,
    totalSlides,
    globalMeta,
    brandKit,
    loadedFont,
    width: preset.width,
    height: preset.height,
    blueprintMode: true
  });
  const bytes = await canvasToEncodedBytes(canvas, 'png');
  const num = String(slideIndex + 1).padStart(2, '0');
  const safeFont = (globalMeta.fontName || 'Font').replace(/[^A-Za-z0-9_-]+/g, '_');
  const safeKind = (slide.kind || 'slide').replace(/[^A-Za-z0-9_-]+/g, '-');
  const filename = `${num}_Blueprint_${safeFont}_${safeKind}.png`;
  downloadBlob(new Blob([bytes.buffer as ArrayBuffer], { type: 'image/png' }), filename);
  return { filename };
}
