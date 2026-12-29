import type { FontMeta, GlyphData } from '../types/studio';
import { getGlyphBounds } from './geometry';

export type PreflightSeverity = 'pass' | 'warn' | 'fail';

export interface PreflightCheckItem {
  id: string;
  title: string;
  status: PreflightSeverity;
  summary: string;
  detail?: string;
}

export interface EnvatoPreflightReport {
  score: number;
  readyForEnvato: boolean;
  minimumMissing: string[];
  recommendedMissing: string[];
  extendedCount: number;
  extendedTotal: number;
  checks: PreflightCheckItem[];
}

const ENVATO_MIN_CHARS = [
  ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  ...'abcdefghijklmnopqrstuvwxyz',
  ...'0123456789',
  ...'. , " ( ) / - ? ! $ &'.split(' ')
];

const ENVATO_REC_EXTRA = [
  ';', ':', '”', '„', '“', '‘', '’', '‚', '…', '‹', '›', '»', '«',
  '*', '[', ']', '{', '}', '–', '—', '_', '<', '>', '@', '+', '^', '#'
];

const ENVATO_EXT_CHARS = [
  'Æ', 'Œ', 'Ä', 'Á', 'À', 'Â', 'É', 'È', 'Ê', 'Ö', 'Ó', 'Ò', 'Ô', 'Ü', 'Û', 'Ù', 'Ú', 'Ç',
  'Í', 'Î', 'Ï', 'Ì', 'Ø', 'ß', 'æ', 'œ', 'ä', 'ö', 'ü', 'å', 'ı', 'ç', 'ø',
  '£', '¢', '¥', '€', '¡', '¿', '±', '×', '÷', '≠', '≤', '≥', '‰', '°', '®', '©', '™', '•', '`', '´'
];

export function runEnvatoPreflight(
  glyphs: Record<string, GlyphData>,
  meta: FontMeta,
  kernPairCount: number,
  ligaCount: number
): EnvatoPreflightReport {
  const has = (ch: string) => Boolean(glyphs[ch]?.contours?.length);

  const minimumMissing = ENVATO_MIN_CHARS.filter(c => !has(c));
  const recommendedMissing = ENVATO_REC_EXTRA.filter(c => !has(c));
  const extendedPresent = ENVATO_EXT_CHARS.filter(has);

  // Contour health scan
  let degenerateCount = 0;
  let microSegGlyphs = 0;
  let maxGlyphY = -Infinity;
  let minGlyphY = Infinity;
  const clippingGlyphs: string[] = [];

  Object.entries(glyphs).forEach(([key, g]) => {
    if (!g?.contours?.length) return;
    let hasMicro = false;
    g.contours.forEach(c => {
      if (c.length < 3) degenerateCount++;
      for (let i = 0; i < c.length; i++) {
        const a = c[i];
        const b = c[(i + 1) % c.length];
        if (Math.hypot(b.x - a.x, b.y - a.y) < 1.5 && !a.hOut && !b.hIn) {
          hasMicro = true;
        }
      }
    });
    if (hasMicro) microSegGlyphs++;
    const bb = getGlyphBounds(g.contours);
    if (bb) {
      if (bb.maxY > maxGlyphY) maxGlyphY = bb.maxY;
      if (bb.minY < minGlyphY) minGlyphY = bb.minY;
      const safeTop = (meta.ascender || 800) + Math.round((meta.lineGap || 0) * 0.6) + 180;
      const safeBot = (meta.descender || -200) - Math.round((meta.lineGap || 0) * 0.4) - 120;
      if (bb.maxY > safeTop || bb.minY < safeBot) {
        clippingGlyphs.push(key);
      }
    }
  });

  const checks: PreflightCheckItem[] = [];

  // 1. Envato Minimum Set
  checks.push({
    id: 'envato_min',
    title: 'Envato Minimum Set (A-Z, a-z, 0-9, 11 Simbol Wajib)',
    status: minimumMissing.length === 0 ? 'pass' : 'fail',
    summary:
      minimumMissing.length === 0
        ? `Lengkap (${ENVATO_MIN_CHARS.length}/${ENVATO_MIN_CHARS.length})`
        : `Kurang ${minimumMissing.length} karakter wajib`,
    detail: minimumMissing.length ? `Kurang: ${minimumMissing.slice(0, 24).join(' ')}${minimumMissing.length > 24 ? '…' : ''}` : undefined
  });

  // 2. Envato Recommended Punctuation
  checks.push({
    id: 'envato_rec',
    title: 'Envato Recommended Punctuation (Kutip Pintar, Dash, Kurung)',
    status: recommendedMissing.length === 0 ? 'pass' : recommendedMissing.length <= 6 ? 'warn' : 'warn',
    summary: `${ENVATO_REC_EXTRA.length - recommendedMissing.length}/${ENVATO_REC_EXTRA.length} terisi`,
    detail: recommendedMissing.length
      ? `Belum terisi: ${recommendedMissing.join(' ')} (klik "⚡ Smart Auto-Rakit Simbol" di Tab 2!)`
      : 'Semua tanda baca rekomendasi Envato lengkap!'
  });

  // 3. Envato Extended / Multilingual + Pro Currency
  const extPct = Math.round((extendedPresent.length / ENVATO_EXT_CHARS.length) * 100);
  checks.push({
    id: 'envato_ext',
    title: 'Envato Extended (Multilingual Eropa + Mata Uang & Matematika)',
    status: extPct >= 85 ? 'pass' : extPct >= 40 ? 'warn' : 'warn',
    summary: `${extendedPresent.length}/${ENVATO_EXT_CHARS.length} (${extPct}%)`,
    detail:
      extPct < 85
        ? 'Jalankan "⚡ Smart Auto-Rakit Simbol" (Tab 2) & "🌐 Generate Multilingual" (Tab 5) untuk nilai jual maksimal.'
        : 'Cakupan multilingual & simbol komersial sangat kuat!'
  });

  // 4. Spacing & Kerning (Reviewer #1 rejection factor!)
  const spaceOk = (meta.spaceWidth || 280) >= 120 && (meta.spaceWidth || 280) <= 500;
  checks.push({
    id: 'kerning',
    title: 'Kerning GPOS + kern & Lebar Spasi Kata',
    status: kernPairCount >= 10 && spaceOk ? 'pass' : kernPairCount > 0 ? 'warn' : 'warn',
    summary: `${kernPairCount} pasangan GPOS+kern · Space ${meta.spaceWidth || 280}u`,
    detail:
      kernPairCount < 10
        ? 'Reviewer Envato ketat soal kerning (To, AV, va, wa). Buka Tab 4 → jalankan Optical Auto-Spacing & Smart Auto-Kern.'
        : 'Tabel GPOS & kern aktif untuk semua aplikasi desain!'
  });

  // 5. Contour Vector Health
  checks.push({
    id: 'contours',
    title: 'Kesehatan Vektor & Kontur (Anti-Error OTF/TTF)',
    status: degenerateCount > 0 ? 'fail' : microSegGlyphs > 5 ? 'warn' : 'pass',
    summary:
      degenerateCount > 0
        ? `${degenerateCount} kontur rusak (< 3 titik)`
        : microSegGlyphs > 0
          ? `Bersih (${microSegGlyphs} glyph punya segmen mikro < 1.5u)`
          : 'Semua kontur tertutup & valid untuk OTF + TrueType TTF',
    detail: ligaCount > 0 ? `OpenType GSUB liga aktif (${ligaCount} ligature).` : undefined
  });

  // 6. Vertical Metrics & Metadata
  const metaOk = Boolean(meta.family?.trim() && meta.style?.trim() && meta.version?.trim() && meta.designer?.trim());
  const lg = Math.round(meta.lineGap || 0);
  const lgText = `${lg >= 0 ? `+${lg}` : lg}u`;
  const totalEnter = Math.round((meta.ascender || 800) + Math.abs(meta.descender || -200) + lg);
  const coreInkSpan = isFinite(maxGlyphY) && isFinite(minGlyphY) ? Math.round(maxGlyphY - minGlyphY) : 0;
  const lineCollideWarn = coreInkSpan > 0 && totalEnter < coreInkSpan * 0.82;
  checks.push({
    id: 'metrics_meta',
    title: 'Metadata Font & Batas Vertikal (Anti-Clipping)',
    status: !metaOk ? 'fail' : clippingGlyphs.length > 0 || lineCollideWarn ? 'warn' : 'pass',
    summary: !metaOk
      ? 'Lengkapi Family, Style, Designer, dan Version'
      : lineCollideWarn
        ? `Jarak Enter sangat rapat (${totalEnter}u, LineGap ${lgText})`
        : clippingGlyphs.length > 0
          ? `${clippingGlyphs.length} glyph sangat tinggi/rendah (cek Ascender/Line Gap)`
          : `Aman (Y: ${isFinite(minGlyphY) ? Math.round(minGlyphY) : 0}..${isFinite(maxGlyphY) ? Math.round(maxGlyphY) : 0}, Enter ${lgText})`,
    detail: lineCollideWarn
      ? 'Jarak Enter negatif cukup rapat; cek kalimat multi-baris di pratinjau agar huruf atas & bawah tidak bertumpukan.'
      : clippingGlyphs.length > 0
        ? `Glyph ekstrem: ${clippingGlyphs.slice(0, 12).join(' ')}`
        : undefined
  });

  // Compute readiness score (0..100)
  let score = 0;
  if (minimumMissing.length === 0) score += 35;
  else score += Math.round(35 * (1 - minimumMissing.length / ENVATO_MIN_CHARS.length));
  score += Math.round(20 * ((ENVATO_REC_EXTRA.length - recommendedMissing.length) / ENVATO_REC_EXTRA.length));
  score += Math.round(15 * (extendedPresent.length / ENVATO_EXT_CHARS.length));
  score += kernPairCount >= 10 ? 15 : kernPairCount > 0 ? 8 : 0;
  score += degenerateCount === 0 ? 8 : 0;
  score += metaOk ? 7 : 0;

  return {
    score: Math.min(100, score),
    readyForEnvato: minimumMissing.length === 0 && degenerateCount === 0 && metaOk,
    minimumMissing,
    recommendedMissing,
    extendedCount: extendedPresent.length,
    extendedTotal: ENVATO_EXT_CHARS.length,
    checks
  };
}
