import type {
  DeckGlobalMeta,
  FreeTextBlock,
  LightingOverlayKind,
  SlideBackgroundConfig,
  SlideConfig,
  SlideSpecimenLayout,
  SlideTextLayout,
  StudioBrandKit,
  TextEffectConfig
} from '../types/deck';
import type { LoadedDeckFont } from './fontInspector';
import { fontSupportsChar } from './fontInspector';
import { drawPerspectiveQuadCanvas, drawStyledVectorText, hexWithAlpha } from './vectorEffects';

export const DEFAULT_SLIDE_TEXT_LAYOUT: SlideTextLayout = {
  headlineX: 0,
  headlineY: 0,
  subX: 0,
  subY: 0,
  align: 'center',
  headlineLineHeight: 1.18,
  subScale: 1
};

export const DEFAULT_SPECIMEN_LAYOUT: SlideSpecimenLayout = {
  colGapScale: 1,
  rowGapScale: 1,
  sectionGapScale: 1,
  glyphScale: 1,
  showSectionLabels: true,
  customMultilingualChars: null,
  customMultilingualWords: null
};

export function getSlideTextLayout(slide: SlideConfig): SlideTextLayout {
  return {
    ...DEFAULT_SLIDE_TEXT_LAYOUT,
    ...(slide.textLayout || {})
  };
}

export function getSlideSpecimenLayout(slide: SlideConfig): SlideSpecimenLayout {
  return {
    ...DEFAULT_SPECIMEN_LAYOUT,
    ...(slide.specimenLayout || {})
  };
}

export interface RenderSlideOptions {
  slide: SlideConfig;
  slideIndex: number;
  totalSlides: number;
  globalMeta: DeckGlobalMeta;
  brandKit: StudioBrandKit;
  loadedFont: LoadedDeckFont;
  width: number;
  height: number;
  bgImage?: HTMLImageElement | null;
  logoImage?: HTMLImageElement | null;
  /** When true, renders crisp pure-white (#FFFFFF) bg + pure-black (#000000) layout blueprint for Google Flow! */
  blueprintMode?: boolean;
}

export function resolveSlideTokens(raw: string, globalMeta: DeckGlobalMeta, brandKit: StudioBrandKit): string {
  return (raw || '')
    .replace(/\{\{fontName\}\}/gi, globalMeta.fontName || 'Untitled')
    .replace(/\{\{tagline\}\}/gi, globalMeta.fontTagline || '')
    .replace(/\{\{studioName\}\}/gi, globalMeta.studioName || brandKit.studioName || 'Studio')
    .replace(/\{\{year\}\}/gi, globalMeta.year || '2026');
}

function adaptCaseIfAllCaps(text: string, isAllCaps: boolean): string {
  return isAllCaps ? text.toUpperCase() : text;
}

function drawProceduralBackground(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  bg: SlideBackgroundConfig,
  calmCenter: boolean
): void {
  const v = Math.abs(bg.proceduralVariant || 0);
  const blurScaled = bg.blurPx > 0 ? Math.round(bg.blurPx * (W / 1600)) : 0;

  ctx.save();
  if (blurScaled > 0) {
    ctx.filter = `blur(${blurScaled}px)`;
  }

  // Varied directional base gradient per slide variant so procedural slides feel distinct & alive
  const angleIdx = v % 4;
  const g0 =
    angleIdx === 0
      ? ctx.createLinearGradient(0, 0, W, H)
      : angleIdx === 1
        ? ctx.createLinearGradient(W, 0, 0, H)
        : angleIdx === 2
          ? ctx.createLinearGradient(0, H * 0.2, W, H * 0.8)
          : ctx.createLinearGradient(W * 0.5, 0, W * 0.5, H);
  g0.addColorStop(0, bg.bgBaseColor || '#111622');
  g0.addColorStop(1, bg.bgSecondaryColor || '#1d2537');
  ctx.fillStyle = g0;
  ctx.fillRect(-blurScaled * 2, -blurScaled * 2, W + blurScaled * 4, H + blurScaled * 4);

  // Sculpted ambient accent orbs & studio light sweeps
  const cx1 = W * (calmCenter ? 0.14 : 0.18 + ((v * 23) % 64) / 100);
  const cy1 = H * (calmCenter ? 0.16 : 0.18 + ((v * 31) % 62) / 100);
  const r1 = Math.max(W, H) * (calmCenter ? 0.48 : 0.62);

  const glow1 = ctx.createRadialGradient(cx1, cy1, 0, cx1, cy1, r1);
  glow1.addColorStop(0, hexWithAlpha(bg.bgAccentGlow || '#38bdf8', calmCenter ? 0.18 : 0.34));
  glow1.addColorStop(0.55, hexWithAlpha(bg.bgAccentGlow || '#38bdf8', calmCenter ? 0.06 : 0.11));
  glow1.addColorStop(1, hexWithAlpha(bg.bgAccentGlow || '#38bdf8', 0));
  ctx.fillStyle = glow1;
  ctx.fillRect(0, 0, W, H);

  const cx2 = W - cx1 * 0.65;
  const cy2 = H - cy1 * 0.65;
  const glow2 = ctx.createRadialGradient(cx2, cy2, 0, cx2, cy2, r1 * 0.82);
  glow2.addColorStop(0, hexWithAlpha(bg.bgAccentGlow || '#f59e0b', calmCenter ? 0.10 : 0.20));
  glow2.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow2;
  ctx.fillRect(0, 0, W, H);

  // Subtle geometric decorative studio motifs that vary by slide variant
  if (!calmCenter) {
    ctx.save();
    if (v % 4 === 0) {
      // Sculptural diagonal studio light beam
      const beam = ctx.createLinearGradient(0, 0, W * 0.75, H);
      beam.addColorStop(0, 'rgba(255,255,255,0)');
      beam.addColorStop(0.45, hexWithAlpha(bg.bgAccentGlow || '#ffffff', 0.14));
      beam.addColorStop(0.55, 'rgba(255,255,255,0)');
      ctx.fillStyle = beam;
      ctx.fillRect(0, 0, W, H);
    } else if (v % 4 === 2) {
      // Soft architectural arc ring in corner
      ctx.strokeStyle = hexWithAlpha(bg.bgAccentGlow || '#ffffff', 0.22);
      ctx.lineWidth = Math.max(2, W / 500);
      ctx.beginPath();
      ctx.arc(W * 0.88, H * 0.18, Math.min(W, H) * 0.34, 0, Math.PI * 2);
      ctx.stroke();
    } else if (v % 4 === 3) {
      // Soft side color-block accent bar
      ctx.fillStyle = hexWithAlpha(bg.bgAccentGlow || '#ffffff', 0.09);
      ctx.fillRect(0, 0, W * 0.16, H);
    }
    ctx.restore();
  }

  ctx.restore();
}

function drawCoverImageBackground(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  img: HTMLImageElement,
  bg: SlideBackgroundConfig
): void {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  if (!iw || !ih) return;

  const blurScaled = bg.blurPx > 0 ? Math.round(bg.blurPx * (W / 1600)) : 0;
  // Slightly overscale when blurred so edges never show dark/transparent blur fringes!
  const blurPad = blurScaled * 2.2;
  const zoom = Math.max(1, bg.zoom || 1);
  const scale = Math.max((W + blurPad * 2) / iw, (H + blurPad * 2) / ih) * zoom;
  const drawW = iw * scale;
  const drawH = ih * scale;
  const extraX = Math.max(0, drawW - W);
  const extraY = Math.max(0, drawH - H);
  const dx = (W - drawW) * 0.5 - (bg.panX || 0) * (extraX + W * 0.25);
  const dy = (H - drawH) * 0.5 - (bg.panY || 0) * (extraY + H * 0.25);

  ctx.save();
  if (blurScaled > 0) {
    ctx.filter = `blur(${blurScaled}px)`;
  }
  ctx.drawImage(img, dx, dy, drawW, drawH);
  ctx.restore();
}

function drawBackgroundColorOverlay(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  bg: SlideBackgroundConfig
): void {
  const mode = bg.overlayMode || 'none';
  const opacity = Math.max(0, Math.min(1, bg.overlayOpacity ?? 0));
  if (mode === 'none' || opacity <= 0.005) return;

  ctx.save();
  ctx.globalAlpha = opacity;
  if (mode === 'solid') {
    ctx.fillStyle = bg.overlayColor1 || '#0f172a';
    ctx.fillRect(0, 0, W, H);
  } else {
    const rad = (((bg.overlayAngleDeg ?? 135) - 90) * Math.PI) / 180;
    const cx = W * 0.5;
    const cy = H * 0.5;
    const half = Math.hypot(W, H) * 0.5;
    const dx = Math.cos(rad) * half;
    const dy = Math.sin(rad) * half;
    const grad = ctx.createLinearGradient(cx - dx, cy - dy, cx + dx, cy + dy);
    grad.addColorStop(0, bg.overlayColor1 || '#0f172a');
    grad.addColorStop(1, bg.overlayColor2 || '#312e81');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
  }
  ctx.restore();
}

function drawLightingOverlay(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  kind: LightingOverlayKind,
  intensity: number
): void {
  if (kind === 'none' || intensity <= 0.01) return;
  const alpha = Math.max(0, Math.min(0.85, intensity));

  ctx.save();
  if (kind === 'vignette') {
    const r = Math.hypot(W, H) * 0.55;
    const vg = ctx.createRadialGradient(W * 0.5, H * 0.5, r * 0.35, W * 0.5, H * 0.5, r);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, `rgba(0,0,0,${(alpha * 0.9).toFixed(3)})`);
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);
  } else if (kind === 'window-blinds') {
    ctx.translate(W * 0.5, H * 0.5);
    ctx.rotate(-0.34);
    ctx.fillStyle = `rgba(0, 0, 0, ${(alpha * 0.38).toFixed(3)})`;
    const stripeH = H * 0.095;
    for (let y = -H; y < H; y += stripeH * 1.9) {
      ctx.fillRect(-W, y, W * 2, stripeH);
    }
  } else if (kind === 'palm-leaf') {
    // Soft dappled diagonal sunlight & shadow
    const lg = ctx.createLinearGradient(0, 0, W, H * 0.85);
    lg.addColorStop(0, `rgba(0,0,0,${(alpha * 0.42).toFixed(3)})`);
    lg.addColorStop(0.32, 'rgba(255,255,255,0.03)');
    lg.addColorStop(0.58, `rgba(0,0,0,${(alpha * 0.25).toFixed(3)})`);
    lg.addColorStop(0.82, 'rgba(255,255,255,0.04)');
    lg.addColorStop(1, `rgba(0,0,0,${(alpha * 0.45).toFixed(3)})`);
    ctx.fillStyle = lg;
    ctx.fillRect(0, 0, W, H);
  } else if (kind === 'gloss-sheen') {
    const sg = ctx.createLinearGradient(0, 0, W * 0.85, H);
    sg.addColorStop(0, 'rgba(255,255,255,0)');
    sg.addColorStop(0.46, `rgba(255,255,255,${(alpha * 0.24).toFixed(3)})`);
    sg.addColorStop(0.53, 'rgba(255,255,255,0)');
    sg.addColorStop(1, 'rgba(0,0,0,0.12)');
    ctx.fillStyle = sg;
    ctx.fillRect(0, 0, W, H);
  } else if (kind === 'paper-grain') {
    // Deterministic crisp micro-stipple texture without heavy per-pixel allocation
    ctx.fillStyle = `rgba(255,255,255,${(alpha * 0.08).toFixed(3)})`;
    const step = Math.max(6, Math.round(W / 240));
    for (let y = 0; y < H; y += step) {
      for (let x = ((y * 7) % step); x < W; x += step * 2) {
        const hash = ((x * 374761393 + y * 668265263) >>> 0) % 100;
        if (hash < 28) {
          ctx.fillRect(x, y, 1.4, 1.4);
        }
      }
    }
  }
  ctx.restore();
}

export function wrapPairingLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxW: number
): string[] {
  const paragraphs = (text || '').replace(/\r\n/g, '\n').split('\n');
  const lines: string[] = [];

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      lines.push('');
      continue;
    }
    const words = trimmed.split(/[ \t]+/).filter(Boolean);
    let cur = words[0];
    for (let i = 1; i < words.length; i++) {
      const test = `${cur} ${words[i]}`;
      if (ctx.measureText(test).width <= maxW) {
        cur = test;
      } else {
        lines.push(cur);
        cur = words[i];
      }
    }
    lines.push(cur);
  }

  return lines;
}

function splitHeadlineLines(text: string, autoTwoLine: boolean): string[] {
  const normalized = (text || '').replace(/\r\n/g, '\n');
  if (normalized.includes('\n')) {
    const explicit = normalized.split('\n');
    return explicit.length ? explicit : [''];
  }
  if (autoTwoLine) {
    const words = normalized.trim().split(/\s+/).filter(Boolean);
    if (words.length >= 3 && normalized.length > 14) {
      const mid = Math.ceil(words.length / 2);
      return [words.slice(0, mid).join(' '), words.slice(mid).join(' ')];
    }
  }
  return [normalized];
}

function drawMultilineVectorHeadline(opts: {
  ctx: CanvasRenderingContext2D;
  font: LoadedDeckFont['font'];
  lines: string[];
  anchorX: number;
  centerBaselineY: number;
  fontSizePx: number;
  lineHeightMult: number;
  inkColor: string;
  effects: TextEffectConfig;
  align: 'center' | 'left' | 'right';
  maxWidthPx: number;
}): { bottomY: number } {
  const {
    ctx,
    font,
    lines,
    anchorX,
    centerBaselineY,
    fontSizePx,
    lineHeightMult,
    inkColor,
    effects,
    align,
    maxWidthPx
  } = opts;

  const nonEmptyCount = Math.max(1, lines.length);
  const scaleAdjusted = fontSizePx * (nonEmptyCount >= 3 ? 0.72 : nonEmptyCount === 2 ? 0.86 : 1);
  const stepY = Math.round(scaleAdjusted * (effects.scaleMultiplier || 1) * Math.max(0.85, lineHeightMult || 1.18));
  const totalBlockShift = ((nonEmptyCount - 1) * stepY) * 0.5;
  const firstBaseY = centerBaselineY - totalBlockShift;

  lines.forEach((ln, idx) => {
    if (!ln.trim()) return;
    drawStyledVectorText({
      ctx,
      font,
      text: ln,
      centerX: anchorX,
      baselineY: Math.round(firstBaseY + idx * stepY),
      fontSizePx: scaleAdjusted,
      inkColor,
      effects,
      align,
      maxWidthPx
    });
  });

  return { bottomY: Math.round(firstBaseY + (nonEmptyCount - 1) * stepY) };
}

const CLEAN_EFFECTS: TextEffectConfig = {
  fillMode: 'solid',
  gradientEndColor: '#ffffff',
  gradientAngleDeg: 135,
  outlineWidth: 0,
  outlineColor: '#000000',
  outlineOnly: false,
  softShadow: false,
  softShadowBlur: 0,
  softShadowOffsetX: 0,
  softShadowOffsetY: 0,
  softShadowColor: '#000000',
  softShadowOpacity: 0,
  retroShadow: false,
  retroDepth: 0,
  retroAngleDeg: 45,
  retroColor: '#000000',
  skewXDeg: 0,
  skewYDeg: 0,
  waveAmp: 0,
  waveFreq: 1.5,
  wavePhaseDeg: 0,
  arcBend: 0,
  trackingUnits: 0,
  scaleMultiplier: 1
};

function drawTopBarHeader(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  leftBadge: string,
  rightBadge: string,
  pairingFont: string,
  accentColor: string,
  secondaryColor: string
): number {
  const padX = Math.round(W * 0.068);
  const topY = Math.round(H * 0.075);
  const fontSize = Math.max(11, Math.round(Math.min(W, H) * 0.0155));

  ctx.save();
  ctx.font = `600 ${fontSize}px "${pairingFont}", Inter, system-ui, sans-serif`;
  ctx.fillStyle = accentColor;
  ctx.textAlign = 'left';
  ctx.fillText(leftBadge.toUpperCase(), padX, topY);

  ctx.fillStyle = secondaryColor;
  ctx.textAlign = 'right';
  ctx.fillText(rightBadge.toUpperCase(), W - padX, topY);

  // Thin editorial divider rule
  ctx.strokeStyle = hexWithAlpha(secondaryColor, 0.25);
  ctx.lineWidth = Math.max(1, W / 1500);
  ctx.beginPath();
  ctx.moveTo(padX, topY + Math.round(H * 0.02));
  ctx.lineTo(W - padX, topY + Math.round(H * 0.02));
  ctx.stroke();
  ctx.restore();

  return topY + Math.round(H * 0.055);
}

function drawExtraFreeTextBlocks(opts: {
  ctx: CanvasRenderingContext2D;
  blocks: FreeTextBlock[];
  W: number;
  H: number;
  minDim: number;
  pairing: string;
  font: LoadedDeckFont['font'];
  isAllCaps: boolean;
  globalMeta: DeckGlobalMeta;
  brandKit: StudioBrandKit;
  inkColor: string;
  accentColor: string;
  secondaryColor: string;
  slideEffects: TextEffectConfig;
  blueprintMode: boolean;
}): void {
  const {
    ctx,
    blocks,
    W,
    H,
    minDim,
    pairing,
    font,
    isAllCaps,
    globalMeta,
    brandKit,
    inkColor,
    accentColor,
    secondaryColor,
    slideEffects,
    blueprintMode
  } = opts;

  if (!blocks || !blocks.length) return;

  for (const blk of blocks) {
    const resolved = resolveSlideTokens(blk.text, globalMeta, brandKit);
    if (!resolved.trim()) continue;
    const finalText = blk.uppercase ? resolved.toUpperCase() : resolved;
    const bx = Math.round(blk.x * W);
    const by = Math.round(blk.y * H);
    const sizePx = Math.max(10, Math.round(minDim * (Math.max(1.2, blk.fontSizePct || 2.4) / 100)));
    const blockColor = blueprintMode
      ? '#000000'
      : blk.colorRole === 'ink'
        ? inkColor
        : blk.colorRole === 'accent'
          ? accentColor
          : blk.colorRole === 'secondary'
            ? secondaryColor
            : blk.customColor || inkColor;

    ctx.save();
    ctx.translate(bx, by);
    if (blk.rotationDeg) {
      ctx.rotate((blk.rotationDeg * Math.PI) / 180);
    }

    if (blk.fontRole === 'primary') {
      const displayStr = adaptCaseIfAllCaps(finalText, isAllCaps);
      const lines = splitHeadlineLines(displayStr, false);
      const fx: TextEffectConfig = blueprintMode
        ? {
            ...CLEAN_EFFECTS,
            skewXDeg: blk.useEffects ? slideEffects.skewXDeg : 0,
            skewYDeg: blk.useEffects ? slideEffects.skewYDeg : 0,
            waveAmp: blk.useEffects ? slideEffects.waveAmp : 0,
            waveFreq: slideEffects.waveFreq,
            wavePhaseDeg: slideEffects.wavePhaseDeg,
            arcBend: blk.useEffects ? slideEffects.arcBend : 0,
            trackingUnits: blk.useEffects ? slideEffects.trackingUnits : 0
          }
        : blk.useEffects
          ? { ...slideEffects, scaleMultiplier: 1 }
          : CLEAN_EFFECTS;

      drawMultilineVectorHeadline({
        ctx,
        font,
        lines,
        anchorX: 0,
        centerBaselineY: 0,
        fontSizePx: sizePx,
        lineHeightMult: blk.lineHeight || 1.18,
        inkColor: blockColor,
        effects: fx,
        align: blk.align || 'center',
        maxWidthPx: W * 0.86
      });
    } else {
      ctx.font = `500 ${sizePx}px "${pairing}", Inter, sans-serif`;
      ctx.fillStyle = blockColor;
      ctx.textAlign = blk.align || 'center';
      const lines = wrapPairingLines(ctx, finalText, W * 0.78);
      const step = Math.round(sizePx * Math.max(1.1, blk.lineHeight || 1.45));
      const startY = -((lines.length - 1) * step) * 0.5;
      lines.slice(0, 8).forEach((ln, i) => {
        if (ln) ctx.fillText(ln, 0, Math.round(startY + i * step));
      });
    }
    ctx.restore();
  }
}

export function renderDeckSlideToCanvas(opts: RenderSlideOptions): HTMLCanvasElement {
  const {
    slide,
    slideIndex,
    totalSlides,
    globalMeta,
    brandKit,
    loadedFont,
    width,
    height,
    bgImage,
    logoImage,
    blueprintMode = false
  } = opts;

  const W = Math.max(320, Math.round(width));
  const H = Math.max(240, Math.round(height));
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  const { font, profile } = loadedFont;
  const pairing = globalMeta.pairingFontFamily || 'Inter';
  const minDim = Math.min(W, H);
  const padX = Math.round(W * 0.07);
  const calmCenter =
    slide.kind === 'charset' ||
    slide.kind === 'numsym' ||
    slide.kind === 'numsym-liga' ||
    slide.kind === 'ligatures' ||
    slide.kind === 'multilingual';

  // Effective colors & effects (in Blueprint Mode: pure #FFFFFF bg + pure #000000 ink!)
  const effInk = blueprintMode ? '#000000' : slide.inkColor;
  const effAccent = blueprintMode ? '#000000' : slide.accentColor;
  const effSecondary = blueprintMode ? '#111111' : slide.secondaryColor;
  const effEffects: TextEffectConfig = blueprintMode
    ? {
        ...CLEAN_EFFECTS,
        skewXDeg: slide.textEffects.skewXDeg,
        skewYDeg: slide.textEffects.skewYDeg,
        waveAmp: slide.textEffects.waveAmp,
        waveFreq: slide.textEffects.waveFreq,
        wavePhaseDeg: slide.textEffects.wavePhaseDeg,
        arcBend: slide.textEffects.arcBend,
        trackingUnits: slide.textEffects.trackingUnits,
        scaleMultiplier: slide.textEffects.scaleMultiplier
      }
    : slide.textEffects;

  // --- LAYER 0: CLEAN BACKGROUND (or Pure White Blueprint Canvas) ---
  if (blueprintMode) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);
  } else {
    if (slide.background.source === 'image' && bgImage && (bgImage.naturalWidth || bgImage.width)) {
      drawCoverImageBackground(ctx, W, H, bgImage, slide.background);
    } else {
      drawProceduralBackground(ctx, W, H, slide.background, calmCenter);
    }

    // Optional Solid or 2-Color Gradient Overlay (with adjustable 0–100% opacity!)
    drawBackgroundColorOverlay(ctx, W, H, slide.background);

    // Optional background dim/brighten veil (keeps font crisp over busy AI art!)
    if (Math.abs(slide.background.dimAmount) > 0.01) {
      ctx.save();
      if (slide.background.dimAmount > 0) {
        ctx.fillStyle = `rgba(5, 8, 15, ${Math.min(0.88, slide.background.dimAmount).toFixed(3)})`;
      } else {
        ctx.fillStyle = `rgba(255, 255, 255, ${Math.min(0.88, -slide.background.dimAmount).toFixed(3)})`;
      }
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
  }

  const headlineText = adaptCaseIfAllCaps(resolveSlideTokens(slide.headline, globalMeta, brandKit), profile.isAllCaps);
  const subText = resolveSlideTokens(slide.subheadline, globalMeta, brandKit);
  const badgeText = resolveSlideTokens(slide.badgeText, globalMeta, brandKit);
  const slideCounter = `${String(slideIndex + 1).padStart(2, '0')} / ${String(totalSlides).padStart(2, '0')}`;
  const layout = getSlideTextLayout(slide);
  const spec = getSlideSpecimenLayout(slide);
  const showHeader = Boolean(slide.showHeaderBar);
  const maybeHeader = (leftLabel: string, rightLabel: string): number =>
    showHeader
      ? drawTopBarHeader(ctx, W, H, leftLabel, rightLabel, pairing, effAccent, effSecondary)
      : Math.round(H * 0.085);
  const baseAnchorX =
    layout.align === 'left' ? padX : layout.align === 'right' ? W - padX : W * 0.5;

  // --- LAYER 1 & 2: DYNAMIC FONT & SPECIMEN / MOCKUP LAYER ---
  if (slide.kind === 'blank') {
    // Pure blank canvas: renders only user-added free text blocks (extraBlocks) over Layer 0 background!
    if (showHeader) {
      drawTopBarHeader(ctx, W, H, badgeText, `${globalMeta.fontName} · ${slideCounter}`, pairing, effAccent, effSecondary);
    }
  } else if (slide.kind === 'cover') {
    maybeHeader(badgeText, globalMeta.studioName || brandKit.studioName);

    // Optional Studio Logo Emblem (omitted in pure B&W blueprint if transparent/colored)
    if (!blueprintMode && brandKit.logoDataUrl && brandKit.showLogoOnCover && logoImage && logoImage.naturalWidth > 0) {
      const logoH = Math.round(minDim * 0.068);
      const logoW = Math.round((logoImage.naturalWidth / logoImage.naturalHeight) * logoH);
      ctx.drawImage(logoImage, Math.round((W - logoW) * 0.5), Math.round(H * 0.17), logoW, logoH);
    }

    // Hero Giant Font Title (supports Enter newlines & custom X/Y drag positioning!)
    const heroLines = splitHeadlineLines(headlineText, false);
    const heroFontSize = Math.round(minDim * 0.215);
    const heroAnchorX = baseAnchorX + layout.headlineX * W;
    const heroBaseY = Math.round(H * 0.54 + layout.headlineY * H);
    const { bottomY } = drawMultilineVectorHeadline({
      ctx,
      font,
      lines: heroLines,
      anchorX: heroAnchorX,
      centerBaselineY: heroBaseY,
      fontSizePx: heroFontSize,
      lineHeightMult: layout.headlineLineHeight,
      inkColor: effInk,
      effects: effEffects,
      align: layout.align,
      maxWidthPx: W - padX * 2
    });

    // Subtitle Tagline in Pairing Font (supports Enter newlines & custom X/Y drag positioning!)
    ctx.save();
    const tagSize = Math.max(13, Math.round(minDim * 0.027 * (layout.subScale || 1)));
    ctx.font = `500 ${tagSize}px "${pairing}", Inter, sans-serif`;
    ctx.fillStyle = effSecondary;
    ctx.textAlign = layout.align;
    const subLines = wrapPairingLines(ctx, subText, W - padX * 2.2);
    const subAnchorX = baseAnchorX + layout.subX * W;
    const subBaseY = Math.round(Math.max(H * 0.69, bottomY + H * 0.10) + layout.subY * H);
    subLines.slice(0, 6).forEach((ln, idx) => {
      if (ln) ctx.fillText(ln, subAnchorX, subBaseY + idx * Math.round(tagSize * 1.48));
    });

    // Bottom Feature Pills
    const pills = (globalMeta.featurePills || 'OTF · TTF · WOFF · LIGATURES · MULTILINGUAL')
      .split(/[·•|]/)
      .map(s => s.trim())
      .filter(Boolean);
    if (pills.length) {
      const pillFontSize = Math.max(10, Math.round(minDim * 0.0145));
      ctx.font = `600 ${pillFontSize}px "${pairing}", Inter, sans-serif`;
      const gap = Math.round(W * 0.012);
      const padPillX = Math.round(minDim * 0.018);
      const pillH = Math.round(minDim * 0.036);
      const widths = pills.map(p => ctx.measureText(p.toUpperCase()).width + padPillX * 2);
      const totalW = widths.reduce((a, b) => a + b, 0) + gap * (pills.length - 1);
      let px = (W - totalW) * 0.5;
      const py = Math.round(H * 0.855);

      pills.forEach((p, idx) => {
        const pw = widths[idx];
        ctx.fillStyle = blueprintMode ? 'rgba(0,0,0,0)' : hexWithAlpha(effAccent, 0.14);
        ctx.strokeStyle = blueprintMode ? '#000000' : hexWithAlpha(effAccent, 0.48);
        ctx.lineWidth = Math.max(1, W / 1400);
        ctx.beginPath();
        ctx.roundRect(px, py - pillH * 0.68, pw, pillH, pillH * 0.5);
        if (!blueprintMode) ctx.fill();
        ctx.stroke();
        ctx.fillStyle = effInk;
        ctx.textAlign = 'center';
        ctx.fillText(p.toUpperCase(), px + pw * 0.5, py);
        px += pw + gap;
      });
    }
    ctx.restore();
  } else if (slide.kind === 'editorial') {
    maybeHeader(badgeText, `${globalMeta.fontName} · ${slideCounter}`);

    const edLines = splitHeadlineLines(headlineText, true);
    const dispSize = Math.round(minDim * 0.155);
    const edAnchorX = baseAnchorX + layout.headlineX * W;
    const edBaseY = Math.round(H * 0.49 + layout.headlineY * H);
    const { bottomY } = drawMultilineVectorHeadline({
      ctx,
      font,
      lines: edLines,
      anchorX: edAnchorX,
      centerBaselineY: edBaseY,
      fontSizePx: dispSize,
      lineHeightMult: layout.headlineLineHeight,
      inkColor: effInk,
      effects: effEffects,
      align: layout.align,
      maxWidthPx: W - padX * 2.1
    });

    // Editorial Body Paragraph in Pairing Font (preserves Enter newlines!)
    ctx.save();
    const bodySize = Math.max(12, Math.round(minDim * 0.0235 * (layout.subScale || 1)));
    ctx.font = `400 ${bodySize}px "${pairing}", Inter, sans-serif`;
    ctx.fillStyle = effSecondary;
    ctx.textAlign = layout.align;
    const lines = wrapPairingLines(ctx, subText, W * 0.68);
    const subAnchorX = baseAnchorX + layout.subX * W;
    const baseBodyY = Math.round(Math.max(H * 0.68, bottomY + H * 0.095) + layout.subY * H);
    lines.slice(0, 8).forEach((ln, i) => {
      if (ln) ctx.fillText(ln, subAnchorX, baseBodyY + i * Math.round(bodySize * 1.52));
    });
    ctx.restore();
  } else if (slide.kind === 'mockup') {
    // Render flat high-res surface composition onto an offscreen surface canvas, then place or perspective-warp!
    const q = slide.mockup.quad;
    const quadPx: [{ x: number; y: number }, { x: number; y: number }, { x: number; y: number }, { x: number; y: number }] = [
      { x: q[0].x * W, y: q[0].y * H },
      { x: q[1].x * W, y: q[1].y * H },
      { x: q[2].x * W, y: q[2].y * H },
      { x: q[3].x * W, y: q[3].y * H }
    ];

    const estW = Math.max(240, Math.round(Math.hypot(quadPx[1].x - quadPx[0].x, quadPx[1].y - quadPx[0].y)));
    const estH = Math.max(200, Math.round(Math.hypot(quadPx[3].x - quadPx[0].x, quadPx[3].y - quadPx[0].y)));

    const surf = document.createElement('canvas');
    surf.width = estW;
    surf.height = estH;
    const sctx = surf.getContext('2d')!;
    const sMin = Math.min(estW, estH);
    const sPad = Math.round(sMin * 0.08);

    // If background is procedural (no uploaded photo object yet) and not blueprintMode, draw a subtle realistic card/label backing!
    if (!blueprintMode && slide.background.source === 'procedural') {
      sctx.save();
      sctx.fillStyle = hexWithAlpha(slide.background.bgSecondaryColor, 0.72);
      sctx.strokeStyle = hexWithAlpha(effAccent, 0.36);
      sctx.lineWidth = Math.max(1.5, sMin / 320);
      sctx.beginPath();
      sctx.roundRect(4, 4, estW - 8, estH - 8, Math.round(sMin * 0.03));
      sctx.fill();
      sctx.stroke();
      sctx.restore();
    } else if (slide.mockup.showBorderFrame) {
      sctx.save();
      sctx.strokeStyle = blueprintMode ? '#000000' : hexWithAlpha(effAccent, 0.52);
      sctx.lineWidth = Math.max(1.5, sMin / 280);
      sctx.strokeRect(sPad * 0.65, sPad * 0.65, estW - sPad * 1.3, estH - sPad * 1.3);
      sctx.restore();
    }

    // Kicker badge inside surface
    sctx.save();
    const kickerSize = Math.max(10, Math.round(sMin * 0.034));
    sctx.font = `600 ${kickerSize}px "${pairing}", Inter, sans-serif`;
    sctx.fillStyle = effAccent;
    sctx.textAlign = 'center';
    const topKickerY =
      slide.mockup.surfaceLayout === 'editorial'
        ? Math.round(estH * 0.16)
        : Math.round(estH * 0.27);
    sctx.fillText(badgeText.toUpperCase(), estW * 0.5, topKickerY);
    sctx.restore();

    // Main font headline on surface (supports Enter newlines & internal X/Y offset!)
    const sAnchorX =
      layout.align === 'left' ? sPad : layout.align === 'right' ? estW - sPad : estW * 0.5;
    const mockLines = splitHeadlineLines(headlineText, estH > estW * 1.05);
    const mFontSize = Math.round(sMin * 0.185);
    const { bottomY: mockBottomY } = drawMultilineVectorHeadline({
      ctx: sctx,
      font,
      lines: mockLines,
      anchorX: sAnchorX + layout.headlineX * estW,
      centerBaselineY: Math.round(estH * 0.53 + layout.headlineY * estH),
      fontSizePx: mFontSize,
      lineHeightMult: layout.headlineLineHeight,
      inkColor: effInk,
      effects: effEffects,
      align: layout.align,
      maxWidthPx: estW - sPad * 2.1
    });

    // Sub-copy on surface (supports Enter newlines & internal X/Y offset!)
    sctx.save();
    const subSize = Math.max(10, Math.round(sMin * 0.038 * (layout.subScale || 1)));
    sctx.font = `400 ${subSize}px "${pairing}", Inter, sans-serif`;
    sctx.fillStyle = effSecondary;
    sctx.textAlign = layout.align;
    const sLines = wrapPairingLines(sctx, subText, estW - sPad * 2.3);
    const sBaseY = Math.round(Math.max(estH * 0.71, mockBottomY + estH * 0.10) + layout.subY * estH);
    sLines.slice(0, 6).forEach((ln, idx) => {
      if (ln) sctx.fillText(ln, sAnchorX + layout.subX * estW, sBaseY + idx * Math.round(subSize * 1.45));
    });
    sctx.restore();

    // Project surface onto destination slide with chosen blend mode & opacity
    ctx.save();
    ctx.globalAlpha = blueprintMode ? 1 : Math.max(0.15, Math.min(1, slide.mockup.surfaceOpacity ?? 0.96));
    ctx.globalCompositeOperation =
      !blueprintMode && slide.background.source === 'image' ? slide.mockup.blendMode : 'source-over';
    if (slide.mockup.usePerspective) {
      drawPerspectiveQuadCanvas(ctx, surf, quadPx, 12);
    } else {
      const minX = Math.min(quadPx[0].x, quadPx[3].x);
      const minY = Math.min(quadPx[0].y, quadPx[1].y);
      ctx.drawImage(surf, minX, minY, estW, estH);
    }
    ctx.restore();
  } else if (slide.kind === 'charset') {
    const contentTop = maybeHeader(badgeText, `UPPERCASE & LOWERCASE · ${slideCounter}`);

    const upper = profile.uppercase.length
      ? profile.uppercase
      : Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ').filter(c => fontSupportsChar(font, c));
    const lower = profile.lowercase.filter(c => fontSupportsChar(font, c));

    const usableW = W - padX * 2;
    const spanW = Math.min(W - padX * 0.7, usableW * Math.max(0.48, Math.min(1.12, spec.colGapScale)));
    const startX = (W - spanW) * 0.5;
    const usableH = H - contentTop - Math.round(H * 0.07);
    const hasLower = lower.length > 0 && !profile.isAllCaps;
    const lblSize = Math.max(10, Math.round(minDim * 0.014));

    const drawGridBlock = (chars: string[], label: string, topY: number, blockH: number): number => {
      if (!chars.length) return topY;
      let gridTop = topY;
      if (spec.showSectionLabels) {
        ctx.save();
        ctx.font = `700 ${lblSize}px "${pairing}", Inter, sans-serif`;
        ctx.fillStyle = effAccent;
        ctx.textAlign = 'left';
        ctx.fillText(label, startX, topY + lblSize);
        ctx.restore();
        gridTop += Math.round(lblSize * 1.9);
      }

      const gridH = Math.max(40, blockH - (spec.showSectionLabels ? Math.round(lblSize * 2.1) : 0));
      const cols = W >= H ? 13 : 9;
      const rows = Math.ceil(chars.length / cols);
      const cellW = spanW / cols;
      const baseCellH = gridH / Math.max(1, rows);
      const rowStep = baseCellH * Math.max(0.55, Math.min(1.6, spec.rowGapScale));
      const gSize = Math.min(baseCellH * 0.68, cellW * 0.72) * Math.max(0.5, Math.min(1.6, spec.glyphScale));

      chars.forEach((ch, idx) => {
        const c = idx % cols;
        const r = Math.floor(idx / cols);
        const cx = startX + (c + 0.5) * cellW;
        const by = gridTop + r * rowStep + baseCellH * 0.74;
        drawStyledVectorText({
          ctx,
          font,
          text: ch,
          centerX: cx,
          baselineY: by,
          fontSizePx: gSize,
          inkColor: effInk,
          effects: blueprintMode
            ? CLEAN_EFFECTS
            : { ...CLEAN_EFFECTS, fillMode: slide.textEffects.fillMode, gradientEndColor: slide.textEffects.gradientEndColor }
        });
      });

      return gridTop + rows * rowStep;
    };

    if (hasLower) {
      const halfH = usableH * 0.45;
      const endUpper = drawGridBlock(upper, 'UPPERCASE (A–Z)', contentTop, halfH);
      const secGap = Math.round(usableH * 0.06 * Math.max(0.25, Math.min(2.0, spec.sectionGapScale)));
      drawGridBlock(lower, 'LOWERCASE (a–z)', endUpper + secGap, halfH);
    } else {
      drawGridBlock(upper, 'ALL-CAPS CHARACTER SET (A–Z)', contentTop + usableH * 0.04, usableH * 0.88);
    }
  } else if (slide.kind === 'numsym') {
    const contentTop = maybeHeader(badgeText, `FIGURES & PUNCTUATION · ${slideCounter}`);

    const nums = profile.numerals.length
      ? profile.numerals
      : Array.from('0123456789').filter(c => fontSupportsChar(font, c));
    const syms = profile.symbols;
    const usableW = W - padX * 2;
    const spanW = Math.min(W - padX * 0.7, usableW * Math.max(0.48, Math.min(1.12, spec.colGapScale)));
    const startX = (W - spanW) * 0.5;
    const usableH = H - contentTop - Math.round(H * 0.075);
    const lblSize = Math.max(10, Math.round(minDim * 0.014));

    let curY = contentTop;
    if (spec.showSectionLabels) {
      ctx.save();
      ctx.font = `700 ${lblSize}px "${pairing}", Inter, sans-serif`;
      ctx.fillStyle = effAccent;
      ctx.textAlign = 'left';
      ctx.fillText('NUMERALS (0–9)', startX, curY + lblSize);
      ctx.restore();
      curY += Math.round(lblSize * 1.8);
    }

    const numBlockH = (syms.length ? usableH * 0.30 : usableH * 0.72) * Math.max(0.6, Math.min(1.45, spec.rowGapScale));
    if (nums.length) {
      const numCellW = spanW / nums.length;
      const numSize = Math.min(numBlockH * 0.68, numCellW * 0.82) * Math.max(0.5, Math.min(1.6, spec.glyphScale));
      nums.forEach((n, idx) => {
        drawStyledVectorText({
          ctx,
          font,
          text: n,
          centerX: startX + (idx + 0.5) * numCellW,
          baselineY: curY + numBlockH * 0.72,
          fontSizePx: numSize,
          inkColor: effInk,
          effects: effEffects
        });
      });
    }

    if (syms.length) {
      const secGap = Math.round(H * 0.055 * Math.max(0.25, Math.min(2.0, spec.sectionGapScale)));
      let symTop = curY + numBlockH + secGap;
      if (spec.showSectionLabels) {
        ctx.save();
        ctx.font = `700 ${lblSize}px "${pairing}", Inter, sans-serif`;
        ctx.fillStyle = effAccent;
        ctx.textAlign = 'left';
        ctx.fillText(`PUNCTUATION & SYMBOLS (${syms.length})`, startX, symTop);
        ctx.restore();
        symTop += Math.round(lblSize * 1.7);
      }

      const gridH = Math.max(60, H - symTop - Math.round(H * 0.075));
      const cols = Math.max(8, Math.min(16, Math.ceil(Math.sqrt(syms.length * (spanW / Math.max(1, gridH))))));
      const rows = Math.ceil(syms.length / cols);
      const cellW = spanW / cols;
      const baseCellH = gridH / Math.max(1, rows);
      const rowStep = baseCellH * Math.max(0.55, Math.min(1.6, spec.rowGapScale));
      const sSize = Math.min(baseCellH * 0.62, cellW * 0.66) * Math.max(0.5, Math.min(1.6, spec.glyphScale));

      syms.forEach((ch, idx) => {
        const c = idx % cols;
        const r = Math.floor(idx / cols);
        drawStyledVectorText({
          ctx,
          font,
          text: ch,
          centerX: startX + (c + 0.5) * cellW,
          baselineY: symTop + r * rowStep + baseCellH * 0.74,
          fontSizePx: sSize,
          inkColor: effInk,
          effects: CLEAN_EFFECTS
        });
      });
    }
  } else if (slide.kind === 'numsym-liga') {
    // Combined Compact Slide: Numbers (0-9) + Currency + Symbols + OpenType Ligatures!
    const contentTop = maybeHeader(badgeText, `NUMBERS · SYMBOLS · CURRENCY · LIGATURES · ${slideCounter}`);

    const usableW = W - padX * 2;
    const spanW = Math.min(W - padX * 0.7, usableW * Math.max(0.48, Math.min(1.12, spec.colGapScale)));
    const startX = (W - spanW) * 0.5;
    const usableH = H - contentTop - Math.round(H * 0.065);
    const lblSize = Math.max(10, Math.round(minDim * 0.0135));
    const secGap = Math.round(usableH * 0.045 * Math.max(0.25, Math.min(2.0, spec.sectionGapScale)));
    const gMult = Math.max(0.5, Math.min(1.6, spec.glyphScale));

    const nums = profile.numerals.length ? profile.numerals : Array.from('0123456789').filter(c => fontSupportsChar(font, c));
    const currencies = Array.from('$€£¥¢').filter(c => fontSupportsChar(font, c));
    const otherSyms = profile.symbols.filter(c => !'$€£¥¢'.includes(c));
    const ligItems = profile.ligatures.length
      ? profile.ligatures.slice(0, 4)
      : [
          { seq: 'fi', word: adaptCaseIfAllCaps('INFINITE', profile.isAllCaps) },
          { seq: 'st', word: adaptCaseIfAllCaps('STUDIO', profile.isAllCaps) },
          { seq: 'oo', word: adaptCaseIfAllCaps('MOONLIGHT', profile.isAllCaps) },
          { seq: 'fl', word: adaptCaseIfAllCaps('FLORA', profile.isAllCaps) }
        ];

    // BAND 1: Numerals (left 72%) + Currency (right 25%)
    const band1H = usableH * 0.26;
    const numAreaW = currencies.length ? spanW * 0.72 : spanW;
    if (spec.showSectionLabels) {
      ctx.save();
      ctx.font = `700 ${lblSize}px "${pairing}", Inter, sans-serif`;
      ctx.fillStyle = effAccent;
      ctx.textAlign = 'left';
      ctx.fillText('NUMERALS (0–9)', startX, contentTop + lblSize);
      if (currencies.length) {
        ctx.fillText('CURRENCY', startX + spanW * 0.76, contentTop + lblSize);
      }
      ctx.restore();
    }

    const b1BaseY = contentTop + (spec.showSectionLabels ? lblSize * 1.6 : 0) + band1H * 0.68;
    if (nums.length) {
      const nCellW = numAreaW / nums.length;
      const nSize = Math.min(band1H * 0.62, nCellW * 0.84) * gMult;
      nums.forEach((n, idx) => {
        drawStyledVectorText({
          ctx,
          font,
          text: n,
          centerX: startX + (idx + 0.5) * nCellW,
          baselineY: b1BaseY,
          fontSizePx: nSize,
          inkColor: effInk,
          effects: CLEAN_EFFECTS
        });
      });
    }
    if (currencies.length) {
      const curStartX = startX + spanW * 0.76;
      const curW = spanW * 0.24;
      const cCellW = curW / currencies.length;
      const cSize = Math.min(band1H * 0.58, cCellW * 0.84) * gMult;
      currencies.forEach((ch, idx) => {
        drawStyledVectorText({
          ctx,
          font,
          text: ch,
          centerX: curStartX + (idx + 0.5) * cCellW,
          baselineY: b1BaseY,
          fontSizePx: cSize,
          inkColor: effAccent,
          effects: CLEAN_EFFECTS
        });
      });
    }

    // BAND 2: Punctuation & Symbols
    const band2Top = contentTop + band1H + secGap;
    const band2H = usableH * 0.31;
    if (spec.showSectionLabels) {
      ctx.save();
      ctx.font = `700 ${lblSize}px "${pairing}", Inter, sans-serif`;
      ctx.fillStyle = effAccent;
      ctx.textAlign = 'left';
      ctx.fillText(`PUNCTUATION & SYMBOLS (${otherSyms.length})`, startX, band2Top + lblSize);
      ctx.restore();
    }

    let band2End = band2Top + band2H;
    if (otherSyms.length) {
      const gTop = band2Top + (spec.showSectionLabels ? lblSize * 1.8 : 0);
      const gH = band2H - (spec.showSectionLabels ? lblSize * 2 : 0);
      const cols = Math.min(18, Math.max(10, Math.ceil(otherSyms.length / 2)));
      const rows = Math.ceil(otherSyms.length / cols);
      const cellW = spanW / cols;
      const baseCellH = gH / Math.max(1, rows);
      const rowStep = baseCellH * Math.max(0.55, Math.min(1.6, spec.rowGapScale));
      const sSize = Math.min(baseCellH * 0.62, cellW * 0.68) * gMult;
      otherSyms.forEach((ch, idx) => {
        const c = idx % cols;
        const r = Math.floor(idx / cols);
        drawStyledVectorText({
          ctx,
          font,
          text: ch,
          centerX: startX + (c + 0.5) * cellW,
          baselineY: gTop + r * rowStep + baseCellH * 0.74,
          fontSizePx: sSize,
          inkColor: effInk,
          effects: CLEAN_EFFECTS
        });
      });
      band2End = gTop + rows * rowStep;
    }

    // BAND 3: OpenType Ligatures Row
    const band3Top = band2End + secGap;
    const band3H = Math.max(80, Math.min(usableH * 0.30, H - band3Top - Math.round(H * 0.05)));
    if (spec.showSectionLabels) {
      ctx.save();
      ctx.font = `700 ${lblSize}px "${pairing}", Inter, sans-serif`;
      ctx.fillStyle = effAccent;
      ctx.textAlign = 'left';
      ctx.fillText(`OPENTYPE LIGATURES (${profile.ligatures.length || ligItems.length})`, startX, band3Top + lblSize);
      ctx.restore();
    }

    const hlColor = blueprintMode
      ? '#000000'
      : slide.highlightLigatures
        ? (slide.ligatureHighlightColor || effAccent)
        : effInk;
    const lCols = Math.min(4, ligItems.length);
    const lCellW = spanW / Math.max(1, lCols);
    const lTop = band3Top + (spec.showSectionLabels ? lblSize * 1.8 : 0);
    const lH = Math.max(50, band3H - (spec.showSectionLabels ? lblSize * 1.9 : 0));
    const lWordSize = Math.min(lH * 0.44, lCellW * 0.23) * gMult;

    ligItems.slice(0, 4).forEach((item, idx) => {
      const cx = startX + (idx + 0.5) * lCellW;
      if (!blueprintMode) {
        ctx.save();
        ctx.fillStyle = hexWithAlpha(effInk, 0.04);
        ctx.strokeStyle = hexWithAlpha(effSecondary, 0.16);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(startX + idx * lCellW + lCellW * 0.03, lTop, lCellW * 0.94, lH, Math.round(minDim * 0.014));
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
      drawStyledVectorText({
        ctx,
        font,
        text: item.word,
        centerX: cx,
        baselineY: lTop + lH * 0.58,
        fontSizePx: lWordSize,
        inkColor: effInk,
        effects: CLEAN_EFFECTS,
        highlightSubstring: slide.highlightLigatures ? item.seq : null,
        highlightColor: hlColor,
        maxWidthPx: lCellW * 0.86
      });

      ctx.save();
      const capSize = Math.max(9, Math.round(minDim * 0.013));
      ctx.font = `600 ${capSize}px "${pairing}", Inter, sans-serif`;
      ctx.fillStyle = slide.highlightLigatures ? hlColor : effSecondary;
      ctx.textAlign = 'center';
      ctx.fillText(`${Array.from(item.seq).join(' + ')} → ${item.seq}`, cx, lTop + lH * 0.84);
      ctx.restore();
    });
  } else if (slide.kind === 'ligatures') {
    const contentTop = maybeHeader(badgeText, `OPENTYPE LIGATURES · ${slideCounter}`);

    const usableW = W - padX * 2;
    const spanW = Math.min(W - padX * 0.7, usableW * Math.max(0.48, Math.min(1.12, spec.colGapScale)));
    const startX = (W - spanW) * 0.5;
    const usableH = H - contentTop - Math.round(H * 0.08);
    const items = profile.ligatures.length
      ? profile.ligatures.slice(0, 8)
      : [
          { seq: 'fi', word: adaptCaseIfAllCaps('INFINITE', profile.isAllCaps) },
          { seq: 'st', word: adaptCaseIfAllCaps('STUDIO', profile.isAllCaps) },
          { seq: 'oo', word: adaptCaseIfAllCaps('MOONLIGHT', profile.isAllCaps) },
          { seq: 'fl', word: adaptCaseIfAllCaps('FLORA', profile.isAllCaps) }
        ];

    const cols = items.length <= 3 ? 1 : 2;
    const rows = Math.ceil(items.length / cols);
    const cellW = spanW / cols;
    const baseCellH = usableH / Math.max(1, rows);
    const rowStep = baseCellH * Math.max(0.65, Math.min(1.4, spec.rowGapScale));
    const wordSize = Math.min(baseCellH * 0.44, cellW * 0.22) * Math.max(0.5, Math.min(1.6, spec.glyphScale));
    const hlColor = blueprintMode
      ? '#000000'
      : slide.highlightLigatures
        ? (slide.ligatureHighlightColor || effAccent)
        : effInk;

    items.forEach((item, idx) => {
      const c = idx % cols;
      const r = Math.floor(idx / cols);
      const cx = startX + (c + 0.5) * cellW;
      const cy = contentTop + r * rowStep;

      if (!blueprintMode) {
        ctx.save();
        ctx.fillStyle = hexWithAlpha(effInk, 0.035);
        ctx.strokeStyle = hexWithAlpha(effSecondary, 0.16);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(
          startX + c * cellW + cellW * 0.03,
          cy + baseCellH * 0.08,
          cellW * 0.94,
          baseCellH * 0.84,
          Math.round(minDim * 0.016)
        );
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      drawStyledVectorText({
        ctx,
        font,
        text: item.word,
        centerX: cx,
        baselineY: cy + baseCellH * 0.58,
        fontSizePx: wordSize,
        inkColor: effInk,
        effects: CLEAN_EFFECTS,
        highlightSubstring: slide.highlightLigatures ? item.seq : null,
        highlightColor: hlColor,
        maxWidthPx: cellW * 0.84
      });

      ctx.save();
      const capSize = Math.max(10, Math.round(minDim * 0.0145));
      ctx.font = `600 ${capSize}px "${pairing}", Inter, sans-serif`;
      ctx.fillStyle = slide.highlightLigatures ? hlColor : effSecondary;
      ctx.textAlign = 'center';
      const formula = `${Array.from(item.seq).join(' + ')}  →  ${item.seq}`;
      ctx.fillText(formula, cx, cy + baseCellH * 0.80);
      ctx.restore();
    });
  } else if (slide.kind === 'multilingual') {
    // Clean Multilingual Slide (NO "SUPPORTED LANGUAGES 13+" footer, customizable spacing & custom character editing!)
    const contentTop = maybeHeader(badgeText, `MULTILINGUAL SUPPORT · ${slideCounter}`);

    const usableW = W - padX * 2;
    const spanW = Math.min(W - padX * 0.7, usableW * Math.max(0.48, Math.min(1.12, spec.colGapScale)));
    const startX = (W - spanW) * 0.5;
    const usableH = H - contentTop - Math.round(H * 0.075);
    const gMult = Math.max(0.5, Math.min(1.6, spec.glyphScale));

    // Resolve words (user custom words override, '' hides words completely, null/undefined = auto from font)
    const words: string[] =
      spec.customMultilingualWords !== null && spec.customMultilingualWords !== undefined
        ? spec.customMultilingualWords
            .split(/[\n,]+/)
            .map(w => w.trim())
            .filter(Boolean)
        : profile.multilingualWords.length
          ? profile.multilingualWords.slice(0, 6)
          : ['Château', 'Straße', 'São Paulo', 'København', 'Zürich', 'Málaga'].map(w =>
              adaptCaseIfAllCaps(w, profile.isAllCaps)
            );

    // Resolve multilingual character list (user can freely add/remove characters!)
    const accents: string[] =
      spec.customMultilingualChars !== null && spec.customMultilingualChars !== undefined
        ? Array.from(spec.customMultilingualChars).filter(ch => !/\s/.test(ch))
        : profile.multilingualChars.slice(0, 48);

    let cursorY = contentTop;

    // 1. Showcase international accented words (if present)
    if (words.length > 0) {
      const wordAreaH = accents.length > 0 ? usableH * 0.42 : usableH * 0.85;
      const wCols = W >= H ? Math.min(3, words.length) : Math.min(2, words.length);
      const wRows = Math.ceil(words.length / Math.max(1, wCols));
      const wCellW = spanW / Math.max(1, wCols);
      const baseWCellH = wordAreaH / Math.max(1, wRows);
      const wRowStep = baseWCellH * Math.max(0.55, Math.min(1.6, spec.rowGapScale));
      const wFontSize = Math.min(baseWCellH * 0.50, wCellW * 0.24) * gMult;

      words.forEach((word, idx) => {
        const c = idx % wCols;
        const r = Math.floor(idx / wCols);
        drawStyledVectorText({
          ctx,
          font,
          text: adaptCaseIfAllCaps(word, profile.isAllCaps),
          centerX: startX + (c + 0.5) * wCellW,
          baselineY: cursorY + r * wRowStep + baseWCellH * 0.72,
          fontSizePx: wFontSize,
          inkColor: effInk,
          effects: CLEAN_EFFECTS,
          maxWidthPx: wCellW * 0.88
        });
      });

      const secGap = Math.round(usableH * 0.075 * Math.max(0.25, Math.min(2.0, spec.sectionGapScale)));
      cursorY += wRows * wRowStep + secGap;
    }

    // 2. Multilingual Accented Character Grid (editable add/remove + adjustable spacing!)
    if (accents.length > 0) {
      const remH = Math.max(80, H - cursorY - Math.round(H * 0.075));
      const stripCols = Math.min(W >= H ? 16 : 10, Math.max(6, Math.ceil(Math.sqrt(accents.length * (spanW / Math.max(1, remH))))));
      const stripRows = Math.ceil(accents.length / stripCols);
      const sCellW = spanW / stripCols;
      const baseSCellH = remH / Math.max(1, stripRows);
      const sRowStep = baseSCellH * Math.max(0.55, Math.min(1.6, spec.rowGapScale));
      const aSize = Math.min(baseSCellH * 0.68, sCellW * 0.74) * gMult;

      accents.forEach((ch, idx) => {
        const c = idx % stripCols;
        const r = Math.floor(idx / stripCols);
        drawStyledVectorText({
          ctx,
          font,
          text: ch,
          centerX: startX + (c + 0.5) * sCellW,
          baselineY: cursorY + r * sRowStep + baseSCellH * 0.74,
          fontSizePx: aSize,
          inkColor: words.length > 0 ? effAccent : effInk,
          effects: CLEAN_EFFECTS
        });
      });
    }
  } else if (slide.kind === 'thankyou') {
    maybeHeader(globalMeta.studioName || brandKit.studioName, `${globalMeta.fontName} · ${slideCounter}`);

    if (!blueprintMode && brandKit.logoDataUrl && brandKit.showLogoOnThankYou && logoImage && logoImage.naturalWidth > 0) {
      const logoH = Math.round(minDim * 0.075);
      const logoW = Math.round((logoImage.naturalWidth / logoImage.naturalHeight) * logoH);
      ctx.drawImage(logoImage, Math.round((W - logoW) * 0.5), Math.round(H * 0.20), logoW, logoH);
    }

    // Giant "Thank You" in the font itself (supports Enter newlines & X/Y drag positioning!)
    const tyLines = splitHeadlineLines(headlineText, false);
    const tySize = Math.round(minDim * 0.175);
    const { bottomY: tyBottomY } = drawMultilineVectorHeadline({
      ctx,
      font,
      lines: tyLines,
      anchorX: baseAnchorX + layout.headlineX * W,
      centerBaselineY: Math.round(H * 0.52 + layout.headlineY * H),
      fontSizePx: tySize,
      lineHeightMult: layout.headlineLineHeight,
      inkColor: effInk,
      effects: effEffects,
      align: layout.align,
      maxWidthPx: W - padX * 2
    });

    // Font Name + Studio Name subtitle (supports Enter newlines & X/Y drag positioning!)
    ctx.save();
    const subSize = Math.max(13, Math.round(minDim * 0.026 * (layout.subScale || 1)));
    ctx.font = `600 ${subSize}px "${pairing}", Inter, sans-serif`;
    ctx.fillStyle = effAccent;
    ctx.textAlign = layout.align;
    const tySubLines = wrapPairingLines(ctx, subText, W - padX * 2.2);
    const tySubY = Math.round(Math.max(H * 0.67, tyBottomY + H * 0.095) + layout.subY * H);
    tySubLines.slice(0, 6).forEach((ln, idx) => {
      if (ln) ctx.fillText(ln, baseAnchorX + layout.subX * W, tySubY + idx * Math.round(subSize * 1.48));
    });

    const footSize = Math.max(11, Math.round(minDim * 0.0155));
    ctx.font = `400 ${footSize}px "${pairing}", Inter, sans-serif`;
    ctx.fillStyle = effSecondary;
    ctx.textAlign = 'center';
    ctx.fillText(badgeText, W * 0.5, Math.round(H * 0.84));
    ctx.restore();
  }

  // --- LAYER 2B: UNLIMITED EXTRA FREE-FORM TEXT BLOCKS ---
  if (slide.extraBlocks?.length) {
    drawExtraFreeTextBlocks({
      ctx,
      blocks: slide.extraBlocks,
      W,
      H,
      minDim,
      pairing,
      font,
      isAllCaps: profile.isAllCaps,
      globalMeta,
      brandKit,
      inkColor: effInk,
      accentColor: effAccent,
      secondaryColor: effSecondary,
      slideEffects: effEffects,
      blueprintMode
    });
  }

  // --- LAYER 3: TOP REALISM LIGHTING & TEXTURE OVERLAY (disabled in pure B&W Blueprint Mode) ---
  if (!blueprintMode) {
    drawLightingOverlay(
      ctx,
      W,
      H,
      slide.background.lightingOverlay,
      slide.background.lightingIntensity
    );
  }

  return canvas;
}
