export interface RgbColor {
  r: number; // 0..255
  g: number; // 0..255
  b: number; // 0..255
}

export interface HsbColor {
  h: number; // 0..360
  s: number; // 0..100
  b: number; // 0..100
}

export interface CmykColor {
  c: number; // 0..100
  m: number; // 0..100
  y: number; // 0..100
  k: number; // 0..100
}

const SWATCHES_STORAGE_KEY = 'geelator_typelab_custom_swatches_v1';

export const DEFAULT_USER_SWATCHES: string[] = [
  '#ffffff',
  '#f7f1e5',
  '#09090b',
  '#161311',
  '#d4af72',
  '#a3e635',
  '#22d3ee',
  '#8b5cf6',
  '#f43f5e',
  '#f59e0b',
  '#bc0000',
  '#1e3a8a'
];

export function clampNum(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, val));
}

/** Normalizes 3-digit or 6-digit hex (with or without `#`) into `#rrggbb`, or returns null if invalid. */
export function normalizeHexInput(raw: string): string | null {
  const clean = (raw || '').trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    const exp = clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2];
    return `#${exp.toLowerCase()}`;
  }
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return `#${clean.toLowerCase()}`;
  }
  return null;
}

export function hexToRgbSafe(hex: string): RgbColor {
  const norm = normalizeHexInput(hex) || '#000000';
  const n = parseInt(norm.slice(1), 16);
  return {
    r: (n >> 16) & 255,
    g: (n >> 8) & 255,
    b: n & 255
  };
}

export function rgbToHexSafe(rgb: RgbColor): string {
  const r = Math.round(clampNum(rgb.r, 0, 255));
  const g = Math.round(clampNum(rgb.g, 0, 255));
  const b = Math.round(clampNum(rgb.b, 0, 255));
  return `#${[r, g, b].map(v => v.toString(16).padStart(2, '0')).join('')}`;
}

export function rgbToHsb(rgb: RgbColor): HsbColor {
  const r = clampNum(rgb.r, 0, 255) / 255;
  const g = clampNum(rgb.g, 0, 255) / 255;
  const b = clampNum(rgb.b, 0, 255) / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;

  let h = 0;
  if (d !== 0) {
    if (max === r) {
      h = ((g - b) / d) % 6;
    } else if (max === g) {
      h = (b - r) / d + 2;
    } else {
      h = (r - g) / d + 4;
    }
    h *= 60;
    if (h < 0) h += 360;
  }

  const s = max === 0 ? 0 : (d / max) * 100;
  const br = max * 100;

  return {
    h: Math.round(h) % 360,
    s: Math.round(s),
    b: Math.round(br)
  };
}

export function hsbToRgb(hsb: HsbColor): RgbColor {
  const h = ((hsb.h % 360) + 360) % 360;
  const s = clampNum(hsb.s, 0, 100) / 100;
  const v = clampNum(hsb.b, 0, 100) / 100;

  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;

  let r1 = 0;
  let g1 = 0;
  let b1 = 0;

  if (h < 60) {
    r1 = c; g1 = x; b1 = 0;
  } else if (h < 120) {
    r1 = x; g1 = c; b1 = 0;
  } else if (h < 180) {
    r1 = 0; g1 = c; b1 = x;
  } else if (h < 240) {
    r1 = 0; g1 = x; b1 = c;
  } else if (h < 300) {
    r1 = x; g1 = 0; b1 = c;
  } else {
    r1 = c; g1 = 0; b1 = x;
  }

  return {
    r: Math.round((r1 + m) * 255),
    g: Math.round((g1 + m) * 255),
    b: Math.round((b1 + m) * 255)
  };
}

export function rgbToCmyk(rgb: RgbColor): CmykColor {
  const r = clampNum(rgb.r, 0, 255) / 255;
  const g = clampNum(rgb.g, 0, 255) / 255;
  const b = clampNum(rgb.b, 0, 255) / 255;

  const k = 1 - Math.max(r, g, b);
  if (k >= 0.9999) {
    return { c: 0, m: 0, y: 0, k: 100 };
  }
  const c = (1 - r - k) / (1 - k);
  const m = (1 - g - k) / (1 - k);
  const y = (1 - b - k) / (1 - k);

  return {
    c: Math.round(c * 100),
    m: Math.round(m * 100),
    y: Math.round(y * 100),
    k: Math.round(k * 100)
  };
}

export function cmykToRgb(cmyk: CmykColor): RgbColor {
  const c = clampNum(cmyk.c, 0, 100) / 100;
  const m = clampNum(cmyk.m, 0, 100) / 100;
  const y = clampNum(cmyk.y, 0, 100) / 100;
  const k = clampNum(cmyk.k, 0, 100) / 100;

  return {
    r: Math.round(255 * (1 - c) * (1 - k)),
    g: Math.round(255 * (1 - m) * (1 - k)),
    b: Math.round(255 * (1 - y) * (1 - k))
  };
}

export function loadUserSwatches(): string[] {
  try {
    const raw = localStorage.getItem(SWATCHES_STORAGE_KEY);
    if (!raw) return [...DEFAULT_USER_SWATCHES];
    const arr = JSON.parse(raw) as unknown;
    if (!Array.isArray(arr)) return [...DEFAULT_USER_SWATCHES];
    const clean = arr
      .map(item => (typeof item === 'string' ? normalizeHexInput(item) : null))
      .filter((x): x is string => Boolean(x));
    return clean.length ? clean : [...DEFAULT_USER_SWATCHES];
  } catch {
    return [...DEFAULT_USER_SWATCHES];
  }
}

export function saveUserSwatch(hex: string): string[] {
  const norm = normalizeHexInput(hex);
  const current = loadUserSwatches();
  if (!norm) return current;
  const next = [norm, ...current.filter(c => c !== norm)].slice(0, 32);
  try {
    localStorage.setItem(SWATCHES_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Non-fatal
  }
  return next;
}

export function removeUserSwatch(hex: string): string[] {
  const norm = normalizeHexInput(hex);
  const current = loadUserSwatches();
  const next = norm ? current.filter(c => c !== norm) : current;
  try {
    localStorage.setItem(SWATCHES_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Non-fatal
  }
  return next;
}
