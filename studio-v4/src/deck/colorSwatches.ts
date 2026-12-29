import type { ColorSwatchRecommendation, SlideBackgroundConfig } from '../types/deck';

interface RGB {
  r: number;
  g: number;
  b: number;
}

interface HSL {
  h: number;
  s: number;
  l: number;
}

export function hexToRgb(hex: string): RGB {
  const clean = (hex || '#000000').replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2]
      : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return { r: 15, g: 23, b: 42 };
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255
  };
}

export function rgbToHex({ r, g, b }: RGB): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map(v => v.toString(16).padStart(2, '0'))
      .join('')
  );
}

export function rgbToHsl({ r, g, b }: RGB): HSL {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      default:
        h = (rn - gn) / d + 4;
        break;
    }
    h /= 6;
  }
  return { h: h * 360, s, l };
}

export function hslToRgb({ h, s, l }: HSL): RGB {
  const hn = (((h % 360) + 360) % 360) / 360;
  const sn = Math.max(0, Math.min(1, s));
  const ln = Math.max(0, Math.min(1, l));
  if (sn === 0) {
    const v = Math.round(ln * 255);
    return { r: v, g: v, b: v };
  }
  const hue2rgb = (p: number, q: number, t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  const q = ln < 0.5 ? ln * (1 + sn) : ln + sn - ln * sn;
  const p = 2 * ln - q;
  return {
    r: Math.round(hue2rgb(p, q, hn + 1 / 3) * 255),
    g: Math.round(hue2rgb(p, q, hn) * 255),
    b: Math.round(hue2rgb(p, q, hn - 1 / 3) * 255)
  };
}

export function relativeLuminance({ r, g, b }: RGB): number {
  const chan = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * chan(r) + 0.7152 * chan(g) + 0.0722 * chan(b);
}

export function wcagContrastRatio(a: RGB, b: RGB): number {
  const l1 = relativeLuminance(a);
  const l2 = relativeLuminance(b);
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return Number(((hi + 0.05) / (lo + 0.05)).toFixed(2));
}

/**
 * Generates 7 harmonious, high-legibility font color swatches tailored to a background's
 * center luminance, dominant hue, and most vibrant accent cluster.
 */
export function buildSwatchesFromColors(
  centerBg: RGB,
  vibrantCluster: RGB,
  secondaryCluster: RGB
): ColorSwatchRecommendation[] {
  const bgLum = relativeLuminance(centerBg);
  const isDarkBg = bgLum < 0.34;
  const baseHsl = rgbToHsl(centerBg);
  const vibHsl = rgbToHsl(vibrantCluster);
  const secHsl = rgbToHsl(secondaryCluster);

  const mk = (id: string, label: string, inkHsl: HSL, accHsl: HSL, secTextHsl: HSL): ColorSwatchRecommendation => {
    const inkRgb = hslToRgb(inkHsl);
    return {
      id,
      label,
      inkColor: rgbToHex(inkRgb),
      accentColor: rgbToHex(hslToRgb(accHsl)),
      secondaryColor: rgbToHex(hslToRgb(secTextHsl)),
      contrastRatio: wcagContrastRatio(inkRgb, centerBg)
    };
  };

  if (isDarkBg) {
    return [
      mk(
        'auto-harmony',
        'Auto Harmony (Senada BG)',
        { h: baseHsl.h, s: Math.min(0.28, baseHsl.s * 0.5 + 0.08), l: 0.95 },
        { h: vibHsl.h, s: Math.max(0.55, vibHsl.s), l: 0.68 },
        { h: baseHsl.h, s: Math.min(0.22, baseHsl.s * 0.5), l: 0.74 }
      ),
      mk(
        'champagne-gold',
        'Warm Ivory & Gold',
        { h: 38, s: 0.45, l: 0.94 },
        { h: 39, s: 0.62, l: 0.64 },
        { h: 35, s: 0.22, l: 0.72 }
      ),
      mk(
        'crisp-editorial',
        'Crisp Editorial White',
        { h: 210, s: 0.2, l: 0.98 },
        { h: (baseHsl.h + 180) % 360, s: 0.72, l: 0.66 },
        { h: 215, s: 0.16, l: 0.74 }
      ),
      mk(
        'vibrant-extract',
        'Vibrant Highlight Tint',
        { h: vibHsl.h, s: 0.35, l: 0.92 },
        { h: (vibHsl.h + 32) % 360, s: 0.82, l: 0.65 },
        { h: secHsl.h, s: 0.24, l: 0.72 }
      ),
      mk(
        'cyber-cyan',
        'Electric Ice & Cyan',
        { h: 188, s: 0.55, l: 0.95 },
        { h: 189, s: 0.88, l: 0.58 },
        { h: 198, s: 0.32, l: 0.72 }
      ),
      mk(
        'crimson-cream',
        'Bone Cream & Rose',
        { h: 32, s: 0.28, l: 0.93 },
        { h: 348, s: 0.82, l: 0.64 },
        { h: 24, s: 0.16, l: 0.70 }
      )
    ].sort((a, b) => b.contrastRatio - a.contrastRatio);
  }

  // Light / Pastel / Cream Background
  return [
    mk(
      'auto-ink-dark',
      'Deep Tone Ink (Senada BG)',
      { h: baseHsl.h, s: Math.min(0.38, baseHsl.s + 0.12), l: 0.13 },
      { h: vibHsl.h, s: Math.max(0.55, vibHsl.s), l: 0.38 },
      { h: baseHsl.h, s: Math.min(0.24, baseHsl.s + 0.06), l: 0.36 }
    ),
    mk(
      'espresso-bronze',
      'Espresso & Bronze',
      { h: 24, s: 0.32, l: 0.14 },
      { h: 28, s: 0.58, l: 0.42 },
      { h: 24, s: 0.20, l: 0.38 }
    ),
    mk(
      'obsidian-slate',
      'Obsidian Editorial',
      { h: 222, s: 0.35, l: 0.11 },
      { h: (baseHsl.h + 180) % 360, s: 0.65, l: 0.40 },
      { h: 220, s: 0.18, l: 0.36 }
    ),
    mk(
      'botanical-forest',
      'Botanical Forest & Terracotta',
      { h: 154, s: 0.36, l: 0.15 },
      { h: 16, s: 0.64, l: 0.46 },
      { h: 152, s: 0.18, l: 0.36 }
    ),
    mk(
      'royal-plum',
      'Velvet Plum & Coral',
      { h: 274, s: 0.36, l: 0.16 },
      { h: 348, s: 0.75, l: 0.48 },
      { h: 272, s: 0.20, l: 0.38 }
    ),
    mk(
      'cobalt-ink',
      'Gallery Cobalt & Amber',
      { h: 226, s: 0.62, l: 0.20 },
      { h: 34, s: 0.85, l: 0.44 },
      { h: 224, s: 0.28, l: 0.38 }
    )
  ].sort((a, b) => b.contrastRatio - a.contrastRatio);
}

/**
 * Extracts smart color swatches from an actual background image element (if loaded)
 * or from the slide's procedural background configuration (respecting dimAmount!).
 */
export function recommendSwatchesForSlideBackground(
  bg: SlideBackgroundConfig,
  loadedImg?: HTMLImageElement | null
): ColorSwatchRecommendation[] {
  const applyDimAndOverlay = (rgb: RGB, cfg: SlideBackgroundConfig): RGB => {
    let cur = { ...rgb };
    const dim = cfg.dimAmount || 0;
    if (dim > 0) {
      const f = 1 - Math.min(0.9, dim);
      cur = { r: cur.r * f, g: cur.g * f, b: cur.b * f };
    } else if (dim < 0) {
      const f = Math.min(0.9, -dim);
      cur = {
        r: cur.r + (255 - cur.r) * f,
        g: cur.g + (255 - cur.g) * f,
        b: cur.b + (255 - cur.b) * f
      };
    }

    const op = Math.max(0, Math.min(1, cfg.overlayOpacity ?? 0));
    if (cfg.overlayMode && cfg.overlayMode !== 'none' && op > 0.01) {
      const c1 = hexToRgb(cfg.overlayColor1 || '#0f172a');
      const ov =
        cfg.overlayMode === 'gradient'
          ? (() => {
              const c2 = hexToRgb(cfg.overlayColor2 || cfg.overlayColor1 || '#1e293b');
              return {
                r: (c1.r + c2.r) * 0.5,
                g: (c1.g + c2.g) * 0.5,
                b: (c1.b + c2.b) * 0.5
              };
            })()
          : c1;
      cur = {
        r: cur.r * (1 - op) + ov.r * op,
        g: cur.g * (1 - op) + ov.g * op,
        b: cur.b * (1 - op) + ov.b * op
      };
    }
    return cur;
  };

  if (bg.source === 'image' && loadedImg && loadedImg.naturalWidth > 0 && typeof document !== 'undefined') {
    try {
      const sampleSize = 48;
      const c = document.createElement('canvas');
      c.width = sampleSize;
      c.height = sampleSize;
      const ctx = c.getContext('2d');
      if (ctx) {
        ctx.drawImage(loadedImg, 0, 0, sampleSize, sampleSize);
        const data = ctx.getImageData(0, 0, sampleSize, sampleSize).data;

        let cR = 0, cG = 0, cB = 0, cCount = 0;
        let bestSat = -1;
        let vib: RGB = { r: 212, g: 175, b: 114 };
        let sR = 0, sG = 0, sB = 0, sCount = 0;

        for (let y = 0; y < sampleSize; y++) {
          for (let x = 0; x < sampleSize; x++) {
            const idx = (y * sampleSize + x) * 4;
            const px = applyDimAndOverlay({ r: data[idx], g: data[idx + 1], b: data[idx + 2] }, bg);
            const inCenter = x >= 12 && x <= 36 && y >= 12 && y <= 36;
            if (inCenter) {
              cR += px.r;
              cG += px.g;
              cB += px.b;
              cCount++;
            } else {
              sR += px.r;
              sG += px.g;
              sB += px.b;
              sCount++;
            }
            const hsl = rgbToHsl(px);
            const score = hsl.s * (1 - Math.abs(hsl.l - 0.52));
            if (score > bestSat) {
              bestSat = score;
              vib = px;
            }
          }
        }

        const centerAvg: RGB = cCount
          ? { r: cR / cCount, g: cG / cCount, b: cB / cCount }
          : { r: 24, g: 24, b: 32 };
        const edgeAvg: RGB = sCount
          ? { r: sR / sCount, g: sG / sCount, b: sB / sCount }
          : centerAvg;

        return buildSwatchesFromColors(centerAvg, vib, edgeAvg);
      }
    } catch {
      // Fallback to procedural palette below
    }
  }

  const base = applyDimAndOverlay(hexToRgb(bg.bgBaseColor), bg);
  const sec = applyDimAndOverlay(hexToRgb(bg.bgSecondaryColor), bg);
  const glow = hexToRgb(bg.bgAccentGlow);
  const blendedCenter: RGB = {
    r: base.r * 0.65 + sec.r * 0.35,
    g: base.g * 0.65 + sec.g * 0.35,
    b: base.b * 0.65 + sec.b * 0.35
  };
  return buildSwatchesFromColors(blendedCenter, glow, sec);
}
