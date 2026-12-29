export type TabId = 'slicer' | 'glyphs' | 'editor' | 'kerning' | 'multi' | 'review';
export type GlyphCategory = 'upper' | 'lower' | 'numbers' | 'punct' | 'punctPro' | 'multi' | 'ligatures';
export type PresetGroupId = 'upper' | 'lower' | 'numbers' | 'punct' | 'punctPro' | 'ligatures';
export type LabelMode = 'shape' | 'hybrid' | 'position';
export type CandidateScope = 'target' | 'all';
export type TraceStyle = 'geometric' | 'smooth';
export type ScaleMode = 'unified' | 'perGroup' | 'perBox';
export type RowRole = 'ignore' | 'upper' | 'lower' | 'numbers' | 'punct' | 'punctPro' | 'ligatures' | 'mixed';
export type ShiftLockMode = 'hv' | 'hv45';
export type PointType = 'corner' | 'smooth' | 'asymmetric';

export interface Vec2 {
  x: number;
  y: number;
}

/** Bezier-ready contour node (100% compatible with NeoCondensed.json and future Comic/Script/Serif fonts) */
export interface ContourPoint {
  x: number;
  y: number;
  type: PointType;
  hIn: Vec2 | null;
  hOut: Vec2 | null;
}

export type Contour = ContourPoint[];

export interface GlyphData {
  contours: Contour[];
  advanceWidth: number;
}

export interface GlyphDef {
  key: string;
  label: string;
  char: string | null;
  unicode: number | null;
  name: string;
  category: GlyphCategory;
  ligatureSeq?: string;
}

export interface FontMeta {
  family: string;
  style: string;
  designer: string;
  version: string;
  upm: number;
  ascender: number;
  descender: number;
  capHeight: number;
  xHeight: number;
  spaceWidth: number;
  lineGap: number;
  copyright: string;
  trademark?: string;
  manufacturer?: string;
  designerURL?: string;
}

export interface CandidateMatch {
  char: string;
  cost: number;
}

export interface CropRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SlicerBox {
  id: number;
  rowIndex: number;
  x: number;
  y: number;
  w: number;
  h: number;
  rawTop: number;
  rawBottom: number;
  rawLeft: number;
  rawRight: number;
  char: string;
  charSource: 'shape' | 'position' | 'manual' | null;
  confidence: number | null;
  candidates: CandidateMatch[];
  locked: boolean;
  /** Internal cached ink analysis & feature (non-serialized) */
  _recInk?: unknown;
  _recFeat?: unknown;
}

export interface RowMeta {
  rowIndex: number;
  baselineY: number;
  manualBaseline: boolean;
  role: RowRole;
  manualRole: boolean;
  autoReason?: string;
  rowHeightPx: number;
  scaleOverride: number | null;
}

export interface RecognitionSummary {
  mode: LabelMode;
  total: number;
  active: number;
  ignored: number;
  green: number;
  amber: number;
  red: number;
  unknown: number;
  locked: number;
  missing: string[];
  extraDetected: string[];
  candCount: number;
  elapsedMs: number;
}

export interface SerializedTemplate {
  g: string;
  s: number[];
}

export type LearnedTemplateBank = Record<string, SerializedTemplate[]>;

export interface SlicerSettings {
  thresh: number;
  minArea: number;
  padBox: number;
  forcedRows: 'auto' | number;
  invert: boolean;
  autoPreset: boolean;
  autoImportLigatures: boolean;
  ligatureMerge: boolean;
  autoRowRoles: boolean;
  scaleMode: ScaleMode;
  traceStyle: TraceStyle;
  subpixelTrace: boolean;
  italicSnap: boolean;
  rdpEps: number;
  snapHV: number;
  curveSmoothness: number;
  lsbDef: number;
  rsbDef: number;
  labelMode: LabelMode;
  candidateScope: CandidateScope;
  useProjectTemplates: boolean;
}

export interface SvgSheetVectorData {
  /** Exact vector contours mapped into offCanvas image coordinates (Y-down), preserving cubic Bezier handles */
  contours: Contour[];
  contourBounds: Array<{ minX: number; maxX: number; minY: number; maxY: number }>;
}

export interface BatchSheetItem {
  id: string;
  name: string;
  thumbUrl: string;
  img: HTMLImageElement | HTMLCanvasElement;
  offCanvas: HTMLCanvasElement;
  imgW: number;
  imgH: number;
  /** Non-null when uploaded from a Full-Sheet .SVG file — enables 100% lossless vector extraction without pixel tracing! */
  svgVectorData?: SvgSheetVectorData | null;
  cropRect: CropRect | null;
  boxes: SlicerBox[];
  rowMeta: RowMeta[];
  unifiedScale: number | null;
  nextBoxId: number;
  selectedBoxId: number | null;
  targetGroups: PresetGroupId[];
  targetSeq: string;
  summary: RecognitionSummary | null;
  importedCount: number;
  status: 'ready' | 'imported';
}

export interface QAConfigResult {
  name: string;
  accuracy: number;
  correct: number;
  total: number;
  misreads: [string, number][];
  noiseStolen: number;
  noiseTotal: number;
  droppedHandled: number;
  droppedTotal: number;
}

export interface ToastItem {
  id: number;
  msg: string;
  type: 'info' | 'success' | 'warn' | 'error';
}

export interface KerningGroup {
  id: string;
  name: string;
  members: string[];
}

export interface KerningState {
  groups: KerningGroup[];
  /** Group-level kerning rules: "grp:<idL>|grp:<idR>" or "ch:<cL>|grp:<idR>" -> delta in font units */
  groupPairs: Record<string, number>;
  /** Exact pair overrides (win over groupPairs): "<charL>|<charR>" -> delta in font units */
  pairOverrides: Record<string, number>;
}

export interface ProjectJSON {
  studioVersion?: string;
  meta?: Partial<FontMeta> & {
    familyName?: string;
    styleName?: string;
    unitsPerEm?: number;
  };
  customLigatures?: string[];
  recognitionTemplates?: LearnedTemplateBank;
  kerning?: KerningState;
  glyphs: Record<string, {
    contours: Array<Array<{
      x: number;
      y: number;
      type?: PointType;
      hIn?: Vec2 | null;
      hOut?: Vec2 | null;
    }>>;
    advanceWidth?: number;
  }>;
}
