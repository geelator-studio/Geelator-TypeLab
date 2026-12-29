import opentype from 'opentype.js';
import type { DeckFontProfile, FontGenreId, LigatureShowcaseItem } from '../types/deck';
import type { Contour, FontMeta, GlyphData } from '../types/studio';
import { buildOpenTypeFont } from '../engine/fontCompiler';
import { makeCornerPoint } from '../engine/geometry';

export interface LoadedDeckFont {
  font: opentype.Font;
  fontBuffer: ArrayBuffer;
  profile: DeckFontProfile;
}

const SHOWCASE_LIGATURE_DICTIONARY: string[] = [
  'AESTHETIC', 'STUDIO', 'INFINITE', 'MOONLIGHT', 'ALCHEMY', 'FLORA', 'ETHER',
  'STARLIGHT', 'CASCADE', 'CHRONICLE', 'COFFEE', 'OFFICIAL', 'AFFAIR', 'FLIGHT',
  'BLOOM', 'WOODLAND', 'THRONE', 'PHANTOM', 'SHADOW', 'CHATEAU', 'COUTURE',
  'NOCTURNE', 'HARMONY', 'SYMPHONY', 'VELVET', 'AURORA', 'HORIZON', 'GALAXY',
  'aesthetic', 'studio', 'infinite', 'moonlight', 'alchemy', 'flora', 'coffee',
  'official', 'affair', 'flight', 'bloom', 'throne', 'shadow', 'harmony', 'couture'
];

const MULTILINGUAL_WORD_CANDIDATES: string[] = [
  'Château', 'Straße', 'São Paulo', 'Łódź', 'Güneş', 'København',
  'Zürich', 'Crème Brûlée', 'Málaga', 'Vltava', 'Ålesund', 'Rīga',
  'Færøerne', 'Düsseldorf', 'València', 'Kraków', 'Tromsø', 'Český'
];

const LANGUAGE_REQUIREMENTS: Array<{ lang: string; requiredAny: string[] }> = [
  { lang: 'English', requiredAny: ['A', 'a'] },
  { lang: 'German', requiredAny: ['Ä', 'Ö', 'Ü', 'ß', 'ä', 'ö', 'ü'] },
  { lang: 'French', requiredAny: ['É', 'È', 'Ê', 'Ç', 'Œ', 'é', 'è', 'ê', 'ç'] },
  { lang: 'Spanish', requiredAny: ['Ñ', 'ñ', 'Á', 'É', 'Í', 'Ó', 'Ú', '¡', '¿'] },
  { lang: 'Italian', requiredAny: ['À', 'È', 'Ì', 'Ò', 'Ù', 'à', 'è', 'ò', 'ù'] },
  { lang: 'Portuguese', requiredAny: ['Ã', 'Õ', 'Ç', 'ã', 'õ', 'Á', 'Ê'] },
  { lang: 'Dutch', requiredAny: ['Ë', 'Ï', 'É', 'ë', 'ï'] },
  { lang: 'Danish & Norwegian', requiredAny: ['Æ', 'Ø', 'Å', 'æ', 'ø', 'å'] },
  { lang: 'Swedish & Finnish', requiredAny: ['Å', 'Ä', 'Ö', 'å', 'ä', 'ö'] },
  { lang: 'Polish', requiredAny: ['Ą', 'Ć', 'Ę', 'Ł', 'Ń', 'Ś', 'Ź', 'Ż', 'ł', 'ą', 'ę'] },
  { lang: 'Turkish', requiredAny: ['Ğ', 'İ', 'Ş', 'ğ', 'ı', 'ş'] },
  { lang: 'Czech & Slovak', requiredAny: ['Č', 'Ď', 'Ě', 'Ň', 'Ř', 'Š', 'Ť', 'Ž', 'č', 'ř', 'š', 'ž'] },
  { lang: 'Hungarian', requiredAny: ['Ő', 'Ű', 'ő', 'ű', 'Á', 'É', 'Ö', 'Ü'] },
  { lang: 'Romanian', requiredAny: ['Ă', 'Â', 'Î', 'Ș', 'Ț', 'ă', 'ș', 'ț'] },
  { lang: 'Icelandic', requiredAny: ['Ð', 'Þ', 'ð', 'þ', 'Æ'] }
];

const SYMBOL_PROBE_LIST = Array.from(
  '!?&@#$%+-=*×÷/\\|()[]{}<>.,:;…–—_~\'"‘’“”«»•°©®™€£¥¢¡¿§¶†‡‰±≠'
);

const MULTILINGUAL_PROBE_LIST = Array.from(
  'ÀÁÂÃÄÅÆÇÈÉÊËÌÍÎÏÐÑÒÓÔÕÖØÙÚÛÜÝÞßàáâãäåæçèéêëìíîïðñòóôõöøùúûüýþÿ' +
  'ĄąĆćČčĎďĐđĒēĖėĘęĚěĞğĪīĮįİıŁłŃńŅņŇňŒœŐőŔŕŘřŚśŞşŠšŤťŪūŮůŰűŲųŹźŻżŽžȘșȚț'
);

function glyphHasInk(glyph: opentype.Glyph | null | undefined): boolean {
  if (!glyph || glyph.index === 0) return false;
  const cmds = glyph.path?.commands;
  return Array.isArray(cmds) && cmds.length >= 3;
}

export function fontSupportsChar(font: opentype.Font, ch: string): boolean {
  if (ch === ' ') return true;
  const g = font.charToGlyph(ch);
  return glyphHasInk(g);
}

function findShowcaseWordForLigature(seq: string, font: opentype.Font): string {
  const lowerSeq = seq.toLowerCase();
  const upperSeq = seq.toUpperCase();

  for (const candidate of SHOWCASE_LIGATURE_DICTIONARY) {
    if (candidate.includes(seq)) {
      if (Array.from(candidate).every(c => fontSupportsChar(font, c))) {
        return candidate;
      }
    }
  }
  for (const candidate of SHOWCASE_LIGATURE_DICTIONARY) {
    if (candidate.toLowerCase().includes(lowerSeq)) {
      const adjusted =
        seq === upperSeq ? candidate.toUpperCase() : seq === lowerSeq ? candidate.toLowerCase() : candidate;
      if (adjusted.includes(seq) && Array.from(adjusted).every(c => fontSupportsChar(font, c))) {
        return adjusted;
      }
    }
  }
  return seq;
}

function extractLigaturesFromFont(font: opentype.Font, explicitSeqs?: string[]): LigatureShowcaseItem[] {
  const found = new Set<string>();
  if (explicitSeqs) {
    explicitSeqs.forEach(s => {
      if (s && s.length >= 2) found.add(s);
    });
  }

  // Build reverse GID -> character map
  const gidToChar = new Map<number, string>();
  const numGlyphs = font.glyphs.length;
  for (let i = 1; i < numGlyphs; i++) {
    const g = font.glyphs.get(i);
    if (g && typeof g.unicode === 'number' && g.unicode >= 33 && g.unicode < 0xfb00) {
      gidToChar.set(i, String.fromCodePoint(g.unicode));
    }
  }

  // 1. Inspect GSUB LookupType 4 (Ligature Substitution)
  try {
    const gsub = (font.tables as unknown as {
      gsub?: {
        lookups?: Array<{
          lookupType?: number;
          subtables?: Array<{
            coverage?: { glyphs?: number[]; ranges?: Array<{ start: number; end: number }> };
            ligatureSets?: Array<Array<{ ligGlyph: number; components: number[] }>>;
          }>;
        }>;
      };
    }).gsub;

    if (gsub && Array.isArray(gsub.lookups)) {
      for (const lookup of gsub.lookups) {
        if (lookup.lookupType !== 4 || !Array.isArray(lookup.subtables)) continue;
        for (const sub of lookup.subtables) {
          const covGids: number[] = [];
          if (Array.isArray(sub.coverage?.glyphs)) {
            covGids.push(...sub.coverage!.glyphs!);
          } else if (Array.isArray(sub.coverage?.ranges)) {
            for (const r of sub.coverage!.ranges!) {
              for (let gid = r.start; gid <= r.end; gid++) covGids.push(gid);
            }
          }
          const sets = sub.ligatureSets || [];
          for (let sIdx = 0; sIdx < sets.length && sIdx < covGids.length; sIdx++) {
            const firstChar = gidToChar.get(covGids[sIdx]);
            if (!firstChar) continue;
            for (const lig of sets[sIdx] || []) {
              const restChars = (lig.components || []).map(id => gidToChar.get(id) || '');
              if (restChars.every(Boolean)) {
                const seq = firstChar + restChars.join('');
                const ligGlyph = font.glyphs.get(lig.ligGlyph);
                if (seq.length >= 2 && seq.length <= 6 && glyphHasInk(ligGlyph)) {
                  found.add(seq);
                }
              }
            }
          }
        }
      }
    }
  } catch {
    // Non-fatal if custom GSUB table layout differs
  }

  // 2. Fallback scan of glyph names (e.g. f_i, s_t, lig_st, fi, fl, ffi)
  const standardUnicodeLiga: Record<number, string> = {
    0xfb00: 'ff',
    0xfb01: 'fi',
    0xfb02: 'fl',
    0xfb03: 'ffi',
    0xfb04: 'ffl',
    0xfb05: 'ft',
    0xfb06: 'st'
  };
  for (let i = 1; i < numGlyphs; i++) {
    const g = font.glyphs.get(i);
    if (!glyphHasInk(g)) continue;
    if (g.unicode && standardUnicodeLiga[g.unicode]) {
      found.add(standardUnicodeLiga[g.unicode]);
      continue;
    }
    const nm = g.name || '';
    if (nm.startsWith('lig_') && nm.length >= 6) {
      const seq = nm.slice(4);
      if (/^[A-Za-z]{2,5}$/.test(seq)) found.add(seq);
    } else if (/^[A-Za-z](_[A-Za-z]){1,3}$/.test(nm)) {
      found.add(nm.replace(/_/g, ''));
    } else if (/^(fi|fl|ff|ffi|ffl)$/.test(nm)) {
      found.add(nm);
    }
  }

  return Array.from(found)
    .slice(0, 14)
    .map(seq => ({
      seq,
      word: findShowcaseWordForLigature(seq, font)
    }));
}

function detectRecommendedGenre(
  font: opentype.Font,
  familyName: string,
  uppercaseCount: number,
  lowercaseCount: number
): FontGenreId {
  const nameLower = familyName.toLowerCase();
  if (/(script|callig|brush|wedding|signat|hand|amour|bella)/.test(nameLower)) return 'script-wedding';
  if (/(cyber|tech|mecha|sci|neon|future|orbit|quant|pixel|robo|game)/.test(nameLower)) return 'techno-scifi';
  if (/(horror|metal|goth|dark|blood|grim|riot|thrash|raven|noir)/.test(nameLower)) return 'street-horror';
  if (/(kid|play|comic|chub|bubble|candy|happy|fun|pop|toon)/.test(nameLower)) return 'playful-kids';
  if (/(retro|vint|groovy|funky|artisan|rust|classic|western|brew)/.test(nameLower)) return 'retro-vintage';
  if (/(serif|vogue|roman|garamond|bodoni|editorial|luxe|maison)/.test(nameLower)) return 'luxury-serif';
  if (/(brutal|kinetic|avant|mono|poster)/.test(nameLower)) return 'brutalist-display';

  // Geometric / Curve heuristic from sample glyphs ('O', 'H', 'A', 'n')
  const probeChars = ['O', 'H', 'A', 'E', 'n', 'o'];
  let curveCmds = 0;
  let lineCmds = 0;
  let avgWidthRatio = 0;
  let measured = 0;
  const upm = Math.max(256, font.unitsPerEm || 1000);

  for (const ch of probeChars) {
    const g = font.charToGlyph(ch);
    if (!glyphHasInk(g)) continue;
    for (const cmd of g.path.commands) {
      if (cmd.type === 'C' || cmd.type === 'Q') curveCmds++;
      else if (cmd.type === 'L') lineCmds++;
    }
    avgWidthRatio += (g.advanceWidth || upm * 0.5) / upm;
    measured++;
  }

  if (measured > 0) avgWidthRatio /= measured;
  const totalSegs = Math.max(1, curveCmds + lineCmds);
  const curveRatio = curveCmds / totalSegs;

  const italicAngle = Number((font.tables as unknown as { post?: { italicAngle?: number } })?.post?.italicAngle || 0);
  if (Math.abs(italicAngle) >= 10 && curveRatio > 0.58) return 'script-wedding';
  if (curveRatio < 0.14) return uppercaseCount > 0 && lowercaseCount === 0 ? 'techno-scifi' : 'brutalist-display';
  if (curveRatio > 0.72) return avgWidthRatio > 0.68 ? 'playful-kids' : 'retro-vintage';
  if (curveRatio >= 0.42 && curveRatio <= 0.72) return 'luxury-serif';
  return 'clean-sans';
}

export function inspectOpenTypeFont(
  font: opentype.Font,
  sourceLabel: string,
  explicitLigaSeqs?: string[]
): DeckFontProfile {
  const names = font.names;
  const familyName =
    names?.fontFamily?.en ||
    Object.values(names?.fontFamily || {})[0] ||
    sourceLabel.replace(/\.(otf|ttf|woff)$/i, '') ||
    'Untitled Font';
  const styleName =
    names?.fontSubfamily?.en ||
    Object.values(names?.fontSubfamily || {})[0] ||
    'Regular';

  const uppercase = Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ').filter(c => fontSupportsChar(font, c));
  const lowercase = Array.from('abcdefghijklmnopqrstuvwxyz').filter(c => fontSupportsChar(font, c));
  const numerals = Array.from('0123456789').filter(c => fontSupportsChar(font, c));
  const symbols = SYMBOL_PROBE_LIST.filter(c => fontSupportsChar(font, c));
  const multilingualChars = MULTILINGUAL_PROBE_LIST.filter(c => fontSupportsChar(font, c));

  // Check if lowercase simply duplicates uppercase or is absent
  const isAllCaps = uppercase.length >= 10 && lowercase.length === 0;

  const supportedLanguages = LANGUAGE_REQUIREMENTS.filter(req =>
    req.requiredAny.some(c => fontSupportsChar(font, c))
  ).map(r => r.lang);

  const multilingualWords = MULTILINGUAL_WORD_CANDIDATES.filter(word =>
    Array.from(word).every(ch => ch === ' ' || fontSupportsChar(font, ch))
  );

  const ligatures = extractLigaturesFromFont(font, explicitLigaSeqs);

  let inkGlyphCount = 0;
  for (let i = 1; i < font.glyphs.length; i++) {
    if (glyphHasInk(font.glyphs.get(i))) inkGlyphCount++;
  }

  const recommendedGenre = detectRecommendedGenre(font, familyName, uppercase.length, lowercase.length);

  return {
    sourceLabel,
    familyName,
    styleName,
    upm: Math.max(256, font.unitsPerEm || 1000),
    ascender: font.ascender || 800,
    descender: font.descender || -200,
    totalGlyphs: inkGlyphCount,
    uppercase,
    lowercase,
    numerals,
    symbols,
    multilingualChars,
    supportedLanguages,
    multilingualWords,
    ligatures,
    recommendedGenre,
    isAllCaps
  };
}

export async function loadDeckFontFromFile(file: File): Promise<LoadedDeckFont> {
  const buffer = await file.arrayBuffer();
  const font = opentype.parse(buffer);
  const profile = inspectOpenTypeFont(font, file.name);
  return { font, fontBuffer: buffer, profile };
}

export function loadDeckFontFromBuffer(
  buffer: ArrayBuffer,
  sourceLabel: string,
  explicitLigaSeqs?: string[]
): LoadedDeckFont {
  const font = opentype.parse(buffer);
  const profile = inspectOpenTypeFont(font, sourceLabel, explicitLigaSeqs);
  return { font, fontBuffer: buffer, profile };
}

export function loadDeckFontFromCreatorState(
  glyphs: Record<string, GlyphData>,
  meta: FontMeta,
  kerningPairs?: Record<string, number>
): LoadedDeckFont {
  const compiled = buildOpenTypeFont(glyphs, meta, kerningPairs);
  const parsed = opentype.parse(compiled.sfntBuffer);
  const profile = inspectOpenTypeFont(
    parsed,
    `${meta.family || 'CreatorFont'}.otf`,
    compiled.ligSequences
  );
  return {
    font: parsed,
    fontBuffer: compiled.sfntBuffer,
    profile
  };
}

export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

export function base64ToArrayBuffer(b64: string): ArrayBuffer {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out.buffer;
}

/**
 * Generates a crisp built-in geometric Display Demo Font so Mockup Deck renders
 * live vector headlines, A-Z, 0-9, Ligatures & Multilingual immediately on first launch!
 */
export function createBuiltInDemoDeckFont(): LoadedDeckFont {
  const rect = (x0: number, y0: number, x1: number, y1: number): Contour => [
    makeCornerPoint(x0, y0),
    makeCornerPoint(x1, y0),
    makeCornerPoint(x1, y1),
    makeCornerPoint(x0, y1)
  ];

  // Clean architectural stencil/display block generator from 5x7 bitmap stems
  const BITMAPS: Record<string, string[]> = {
    A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
    B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
    C: ['01111', '10000', '10000', '10000', '10000', '10000', '01111'],
    D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
    E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
    F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
    G: ['01111', '10000', '10000', '10111', '10001', '10001', '01111'],
    H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
    I: ['111', '010', '010', '010', '010', '010', '111'],
    J: ['00111', '00010', '00010', '00010', '10010', '10010', '01100'],
    K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
    L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
    M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
    N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
    O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
    P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
    Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
    R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
    S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
    T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
    U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
    V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
    W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
    X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
    Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
    Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
    '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
    '1': ['010', '110', '010', '010', '010', '010', '111'],
    '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
    '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
    '4': ['10010', '10010', '10010', '11111', '00010', '00010', '00010'],
    '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
    '6': ['01110', '10000', '10000', '11110', '10001', '10001', '01110'],
    '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
    '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
    '9': ['01110', '10001', '10001', '01111', '00001', '00001', '01110'],
    '!': ['1', '1', '1', '1', '1', '0', '1'],
    '?': ['01110', '10001', '00010', '00100', '00100', '00000', '00100'],
    '.': ['0', '0', '0', '0', '0', '0', '1'],
    ',': ['0', '0', '0', '0', '0', '1', '1'],
    ':': ['0', '0', '1', '0', '0', '1', '0'],
    '-': ['000', '000', '000', '111', '000', '000', '000'],
    '&': ['01100', '10010', '10100', '01000', '10101', '10010', '01101']
  };

  const glyphs: Record<string, GlyphData> = {};
  const buildBitmapGlyph = (grid: string[], cellW: number, cellH: number, yOffset = 0): GlyphData => {
    const contours: Contour[] = [];
    const rows = grid.length;
    const cols = grid[0].length;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (grid[r][c] === '1') {
          const x0 = 45 + c * cellW;
          const y0 = yOffset + (rows - 1 - r) * cellH;
          contours.push(rect(x0, y0, x0 + cellW - 4, y0 + cellH - 4));
        }
      }
    }
    return {
      contours,
      advanceWidth: 90 + cols * cellW
    };
  };

  Object.entries(BITMAPS).forEach(([ch, grid]) => {
    glyphs[ch] = buildBitmapGlyph(grid, 92, 102, 0);
    if (/^[A-Z]$/.test(ch)) {
      glyphs[ch.toLowerCase()] = buildBitmapGlyph(grid, 78, 80, 0);
    }
  });

  // Add sample ligatures & accents so Demo Deck showcases all 12 slides!
  const addAccent = (base: string, target: string) => {
    const g = glyphs[base];
    if (!g) return;
    const topY = /^[A-Z]$/.test(base) ? 740 : 590;
    glyphs[target] = {
      contours: [...g.contours.map(c => c.map(p => ({ ...p }))), rect(150, topY, 270, topY + 55)],
      advanceWidth: g.advanceWidth
    };
  };
  [
    ['A', 'Á'], ['A', 'À'], ['A', 'Â'], ['A', 'Ä'], ['A', 'Ã'], ['A', 'Å'],
    ['E', 'É'], ['E', 'È'], ['E', 'Ê'], ['O', 'Ö'], ['O', 'Ø'], ['U', 'Ü'],
    ['N', 'Ñ'], ['C', 'Ç'], ['S', 'Ş'], ['L', 'Ł'],
    ['a', 'á'], ['a', 'à'], ['a', 'â'], ['a', 'ä'], ['a', 'ã'], ['a', 'å'],
    ['e', 'é'], ['e', 'è'], ['e', 'ê'], ['o', 'ö'], ['o', 'ø'], ['u', 'ü'],
    ['n', 'ñ'], ['c', 'ç'], ['s', 'ş'], ['l', 'ł']
  ].forEach(([b, t]) => addAccent(b, t));

  // Ligatures fi, fl, ST, OO (matching built-in DEFAULT_LIGATURES without mutating global registry)
  ['fi', 'fl', 'ST', 'OO'].forEach(seq => {
    const a = glyphs[seq[0]];
    const b = glyphs[seq[1]];
    if (a && b) {
      const shiftedB = b.contours.map(c =>
        c.map(p => ({ ...p, x: p.x + a.advanceWidth - 55 }))
      );
      glyphs['lig_' + seq] = {
        contours: [
          ...a.contours.map(c => c.map(p => ({ ...p }))),
          ...shiftedB,
          rect(100, 520, a.advanceWidth + 140, 565)
        ],
        advanceWidth: a.advanceWidth + b.advanceWidth - 55
      };
    }
  });

  const demoMeta: FontMeta = {
    family: 'Valkyrie Grid',
    style: 'Display',
    designer: 'Geelator Foundry',
    version: '1.000',
    upm: 1000,
    ascender: 820,
    descender: -180,
    capHeight: 714,
    xHeight: 560,
    spaceWidth: 260,
    lineGap: 0,
    copyright: '© 2026 Geelator TypeLab'
  };

  return loadDeckFontFromCreatorState(glyphs, demoMeta);
}
