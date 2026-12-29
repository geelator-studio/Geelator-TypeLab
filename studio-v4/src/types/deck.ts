export type TypeLabRoute = 'home' | 'creator' | 'deck';

export type AspectRatioId = '3:2' | '16:9' | '4:5' | '1:1';

export interface AspectRatioPreset {
  id: AspectRatioId;
  label: string;
  marketplace: string;
  width: number;
  height: number;
}

export type FontGenreId =
  | 'luxury-serif'
  | 'clean-sans'
  | 'techno-scifi'
  | 'retro-vintage'
  | 'script-wedding'
  | 'street-horror'
  | 'playful-kids'
  | 'brutalist-display';

export type SlideKind =
  | 'blank'
  | 'cover'
  | 'editorial'
  | 'mockup'
  | 'charset'
  | 'numsym'
  | 'numsym-liga'
  | 'ligatures'
  | 'multilingual'
  | 'thankyou';

export type DeckTemplatePreset = 'compact-7' | 'full-12';

export type FillStyleMode =
  | 'solid'
  | 'gradient'
  | 'foil-gold'
  | 'foil-silver'
  | 'foil-rose';

export type MockupBlendMode =
  | 'source-over'
  | 'multiply'
  | 'screen'
  | 'overlay'
  | 'soft-light';

export type LightingOverlayKind =
  | 'none'
  | 'vignette'
  | 'window-blinds'
  | 'palm-leaf'
  | 'paper-grain'
  | 'gloss-sheen';

export interface NormalizedPoint {
  /** Normalized 0..1 relative to canvas width */
  x: number;
  /** Normalized 0..1 relative to canvas height */
  y: number;
}

/** 4 corners in normalized [0..1] canvas coordinates: [topLeft, topRight, bottomRight, bottomLeft] */
export type PerspectiveQuad = [
  NormalizedPoint,
  NormalizedPoint,
  NormalizedPoint,
  NormalizedPoint
];

export interface TextEffectConfig {
  fillMode: FillStyleMode;
  gradientEndColor: string;
  gradientAngleDeg: number;
  outlineWidth: number;
  outlineColor: string;
  outlineOnly: boolean;
  softShadow: boolean;
  softShadowBlur: number;
  softShadowOffsetX: number;
  softShadowOffsetY: number;
  softShadowColor: string;
  softShadowOpacity: number;
  retroShadow: boolean;
  retroDepth: number;
  retroAngleDeg: number;
  retroColor: string;
  /** Horizontal shear in degrees (-35 to +35) */
  skewXDeg: number;
  /** Vertical rise shear in degrees (-25 to +25) */
  skewYDeg: number;
  /** Sinusoidal wave amplitude in % of capHeight (0 to 45) */
  waveAmp: number;
  /** Wave cycles across text run (0.5 to 4) */
  waveFreq: number;
  /** Wave phase in degrees (0 to 360) */
  wavePhaseDeg: number;
  /** Circular arc bend (-100 to +100) */
  arcBend: number;
  /** Extra tracking in тысячных of UPM (-80 to +300) */
  trackingUnits: number;
  /** Font scale multiplier (0.5 to 1.8) */
  scaleMultiplier: number;
}

export interface SlideBackgroundConfig {
  /** 'procedural' uses genre theme art; 'image' uses uploaded / Flow-Inbox image */
  source: 'procedural' | 'image';
  proceduralVariant: number;
  bgBaseColor: string;
  bgSecondaryColor: string;
  bgAccentGlow: string;
  imageDataUrl: string | null;
  imageName: string | null;
  /** Pan focal point X (-0.5..+0.5, 0 = centered) */
  panX: number;
  /** Pan focal point Y (-0.5..+0.5, 0 = centered) */
  panY: number;
  /** Extra zoom >= 1.0 */
  zoom: number;
  /** Dimming overlay (-0.6 = brighten white, 0 = untouched, +0.75 = darken black) */
  dimAmount: number;
  blurPx: number;
  /** Optional Solid or 2-Color Gradient overlay placed over the background with adjustable opacity */
  overlayMode?: 'none' | 'solid' | 'gradient';
  overlayColor1?: string;
  overlayColor2?: string;
  overlayAngleDeg?: number;
  overlayOpacity?: number;
  lightingOverlay: LightingOverlayKind;
  lightingIntensity: number;
}

export interface MockupSurfaceConfig {
  scenarioId: string;
  usePerspective: boolean;
  quad: PerspectiveQuad;
  blendMode: MockupBlendMode;
  surfaceOpacity: number;
  /** Layout variant inside the mockup surface ('centered' | 'editorial' | 'badge' | 'minimal') */
  surfaceLayout: 'centered' | 'editorial' | 'badge' | 'minimal';
  showBorderFrame: boolean;
}

export interface FreeTextBlock {
  id: string;
  label: string;
  /** Supports \n multi-line Enter and {{fontName}}, {{studioName}}, {{tagline}}, {{year}} tokens */
  text: string;
  fontRole: 'primary' | 'pairing';
  /** Normalized 0..1 position on canvas */
  x: number;
  y: number;
  /** Size in % of min(width, height) (e.g. 2.2 for small pairing label, 9 for display slogan) */
  fontSizePct: number;
  align: 'left' | 'center' | 'right';
  colorRole: 'ink' | 'accent' | 'secondary' | 'custom';
  customColor: string;
  rotationDeg: number;
  useEffects: boolean;
  uppercase: boolean;
  lineHeight: number;
}

export interface SlideTextLayout {
  /** Horizontal offset of Headline relative to canvas width (-0.45..+0.45) */
  headlineX: number;
  /** Vertical offset of Headline relative to canvas height (-0.45..+0.45) */
  headlineY: number;
  /** Horizontal offset of Subheadline relative to canvas width (-0.45..+0.45) */
  subX: number;
  /** Vertical offset of Subheadline relative to canvas height (-0.45..+0.45) */
  subY: number;
  /** Horizontal alignment for Headline & Subheadline */
  align: 'center' | 'left' | 'right';
  /** Line height multiplier for multi-line Headline (0.85..1.8) */
  headlineLineHeight: number;
  /** Font size multiplier for Subheadline (0.6..1.8) */
  subScale: number;
}

export interface SlideSpecimenLayout {
  /** Horizontal spacing / span scale (0.55..1.5, default 1.0) */
  colGapScale: number;
  /** Vertical row spacing scale (0.55..1.6, default 1.0) */
  rowGapScale: number;
  /** Spacing between sections e.g. Uppercase <-> Lowercase (0.3..1.8, default 1.0) */
  sectionGapScale: number;
  /** Glyph size scale multiplier (0.5..1.6, default 1.0) */
  glyphScale: number;
  /** Show small section titles like UPPERCASE (A-Z) */
  showSectionLabels: boolean;
  /** Custom user-edited multilingual character list (null/undefined = auto from font) */
  customMultilingualChars?: string | null;
  /** Custom user-edited multilingual showcase words (newline/comma separated; '' = hide words; null/undefined = auto) */
  customMultilingualWords?: string | null;
}

export interface SlideConfig {
  id: string;
  kind: SlideKind;
  title: string;
  /** Optional top header bar & divider line (OFF by default for clean clutter-free slides!) */
  showHeaderBar?: boolean;
  /** Main headline text (supports {{fontName}}, {{studioName}}, {{tagline}}, {{year}} and \n newlines) */
  headline: string;
  /** Secondary text / quote / mockup sub-copy (supports \n newlines) */
  subheadline: string;
  /** Optional small kicker / badge / metadata line */
  badgeText: string;
  /** Primary ink color for display font */
  inkColor: string;
  /** Accent color for badges, dividers, & highlights */
  accentColor: string;
  /** Pairing / secondary text color */
  secondaryColor: string;
  /** Specific toggle & color for Ligatures slide highlight */
  highlightLigatures: boolean;
  ligatureHighlightColor: string;
  textEffects: TextEffectConfig;
  textLayout?: SlideTextLayout;
  /** Adjustable spacing & custom character controls for specimen slides */
  specimenLayout?: SlideSpecimenLayout;
  /** Unlimited additional free-positioned text layers per slide */
  extraBlocks?: FreeTextBlock[];
  background: SlideBackgroundConfig;
  mockup: MockupSurfaceConfig;
}

export interface ColorSwatchRecommendation {
  id: string;
  label: string;
  inkColor: string;
  accentColor: string;
  secondaryColor: string;
  contrastRatio: number;
}

export interface StudioBrandKit {
  studioName: string;
  studioTagline: string;
  studioFooter: string;
  logoDataUrl: string | null;
  showLogoOnCover: boolean;
  showLogoOnThankYou: boolean;
}

export interface TypeLabSettings {
  /** Off by default per user requirement */
  enableGeminiApi: boolean;
  geminiApiKey: string;
  geminiImageModel: string;
  defaultInboxFolderName: string;
}

export interface PairingFontOption {
  id: string;
  family: string;
  category: 'sans' | 'serif' | 'custom';
  label: string;
  customDataUrl?: string;
}

export interface DeckGlobalMeta {
  fontName: string;
  fontTagline: string;
  studioName: string;
  year: string;
  featurePills: string;
  genre: FontGenreId;
  pairingFontFamily: string;
  aspectRatio: AspectRatioId;
}

export interface LigatureShowcaseItem {
  seq: string;
  word: string;
}

export interface DeckFontProfile {
  sourceLabel: string;
  familyName: string;
  styleName: string;
  upm: number;
  ascender: number;
  descender: number;
  totalGlyphs: number;
  uppercase: string[];
  lowercase: string[];
  numerals: string[];
  symbols: string[];
  multilingualChars: string[];
  supportedLanguages: string[];
  multilingualWords: string[];
  ligatures: LigatureShowcaseItem[];
  recommendedGenre: FontGenreId;
  isAllCaps: boolean;
}

export interface FlowInboxItem {
  id: string;
  name: string;
  dataUrl: string;
  addedAt: number;
  assignedSlideId: string | null;
}

export interface DeckProjectJSON {
  typeLabDeckVersion: string;
  savedAt: string;
  globalMeta: DeckGlobalMeta;
  slides: SlideConfig[];
  embeddedFontBase64?: string | null;
  embeddedFontName?: string | null;
}
