import type { GlyphDef } from '../types/studio';

export const PUNCT_NAMES: Record<string, string> = {
  '!': 'exclam',
  '"': 'quotedbl',
  '#': 'numbersign',
  '$': 'dollar',
  '%': 'percent',
  '&': 'ampersand',
  "'": 'quotesingle',
  '(': 'parenleft',
  ')': 'parenright',
  '*': 'asterisk',
  '+': 'plus',
  ',': 'comma',
  '-': 'hyphen',
  '—': 'emdash',
  '.': 'period',
  '/': 'slash',
  ':': 'colon',
  ';': 'semicolon',
  '<': 'less',
  '=': 'equal',
  '>': 'greater',
  '?': 'question',
  '@': 'at',
  '[': 'bracketleft',
  '\\': 'backslash',
  ']': 'bracketright',
  '^': 'asciicircum',
  '_': 'underscore',
  '{': 'braceleft',
  '|': 'bar',
  '}': 'braceright',
  '~': 'asciitilde'
};

export const EXTRA_SYMBOL_NAMES: Record<string, string> = {
  // Dashes, Quotes & Typographic Marks (Envato Recommended + Extended)
  '–': 'endash',
  '`': 'grave',
  '´': 'acute',
  '‘': 'quoteleft',
  '’': 'quoteright',
  '“': 'quotedblleft',
  '”': 'quotedblright',
  '„': 'quotedblbase',
  '‚': 'quotesinglbase',
  '‹': 'guilsinglleft',
  '›': 'guilsinglright',
  '«': 'guillemotleft',
  '»': 'guillemotright',
  '…': 'ellipsis',
  '•': 'bullet',
  '¡': 'exclamdown',
  '¿': 'questiondown',
  // Math, Currency, Marks & Fractions (Friend Standard + Envato Extended)
  '‰': 'perthousand',
  '±': 'plusminus',
  '×': 'multiply',
  '÷': 'divide',
  '≠': 'notequal',
  '≤': 'lessequal',
  '≥': 'greaterequal',
  '®': 'registered',
  '©': 'copyright',
  '™': 'trademark',
  '¢': 'cent',
  '€': 'Euro',
  '£': 'sterling',
  '¥': 'yen',
  '°': 'degree',
  '¹': 'onesuperior',
  '²': 'twosuperior',
  '³': 'threesuperior',
  '½': 'onehalf',
  '¼': 'onequarter',
  '¾': 'threequarters'
};

export type AccentType =
  | 'grave'
  | 'acute'
  | 'circumflex'
  | 'tilde'
  | 'dieresis'
  | 'ring'
  | 'cedilla'
  | 'caron'
  | 'slash'
  | 'dot'
  | 'breve'
  | 'ogonek'
  | 'hungarumlaut'
  | 'commaaccent'
  | 'macron'
  | 'hbar'
  | 'dotless'
  | 'ligmerge'
  | 'eszett'
  | 'ordinal';

export const MULTILINGUAL_RECIPES: Array<[string, string, AccentType]> = [
  // Western Europe Uppercase (36)
  ['À', 'A', 'grave'], ['Á', 'A', 'acute'], ['Â', 'A', 'circumflex'], ['Ã', 'A', 'tilde'], ['Ä', 'A', 'dieresis'], ['Å', 'A', 'ring'],
  ['È', 'E', 'grave'], ['É', 'E', 'acute'], ['Ê', 'E', 'circumflex'], ['Ë', 'E', 'dieresis'],
  ['Ì', 'I', 'grave'], ['Í', 'I', 'acute'], ['Î', 'I', 'circumflex'], ['Ï', 'I', 'dieresis'],
  ['Ñ', 'N', 'tilde'], ['Ç', 'C', 'cedilla'], ['Š', 'S', 'caron'], ['Ž', 'Z', 'caron'], ['Ý', 'Y', 'acute'], ['Ÿ', 'Y', 'dieresis'],
  ['Ò', 'O', 'grave'], ['Ó', 'O', 'acute'], ['Ô', 'O', 'circumflex'], ['Õ', 'O', 'tilde'], ['Ö', 'O', 'dieresis'], ['Ø', 'O', 'slash'],
  ['Ù', 'U', 'grave'], ['Ú', 'U', 'acute'], ['Û', 'U', 'circumflex'], ['Ü', 'U', 'dieresis'],
  ['Ć', 'C', 'acute'], ['Č', 'C', 'caron'], ['Ł', 'L', 'slash'], ['Ś', 'S', 'acute'], ['Ź', 'Z', 'acute'], ['Ż', 'Z', 'dot'],
  // Western Europe Lowercase (36)
  ['à', 'a', 'grave'], ['á', 'a', 'acute'], ['â', 'a', 'circumflex'], ['ã', 'a', 'tilde'], ['ä', 'a', 'dieresis'], ['å', 'a', 'ring'],
  ['è', 'e', 'grave'], ['é', 'e', 'acute'], ['ê', 'e', 'circumflex'], ['ë', 'e', 'dieresis'],
  ['ì', 'i', 'grave'], ['í', 'i', 'acute'], ['î', 'i', 'circumflex'], ['ï', 'i', 'dieresis'],
  ['ñ', 'n', 'tilde'], ['ç', 'c', 'cedilla'], ['š', 's', 'caron'], ['ž', 'z', 'caron'], ['ý', 'y', 'acute'], ['ÿ', 'y', 'dieresis'],
  ['ò', 'o', 'grave'], ['ó', 'o', 'acute'], ['ô', 'o', 'circumflex'], ['õ', 'o', 'tilde'], ['ö', 'o', 'dieresis'], ['ø', 'o', 'slash'],
  ['ù', 'u', 'grave'], ['ú', 'u', 'acute'], ['û', 'u', 'circumflex'], ['ü', 'u', 'dieresis'],
  ['ć', 'c', 'acute'], ['č', 'c', 'caron'], ['ł', 'l', 'slash'], ['ś', 's', 'acute'], ['ź', 'z', 'acute'], ['ż', 'z', 'dot'],
  // Envato Extended — Western Essential (Æ æ Œ œ ß ª º)
  ['Æ', 'AE', 'ligmerge'], ['æ', 'ae', 'ligmerge'],
  ['Œ', 'OE', 'ligmerge'], ['œ', 'oe', 'ligmerge'],
  ['ß', 'B', 'eszett'],
  ['ª', 'a', 'ordinal'], ['º', 'o', 'ordinal'],
  // Turkish, Polish, Czech, Slovak, Hungarian, Romanian, Croatian (30)
  ['Ğ', 'G', 'breve'], ['ğ', 'g', 'breve'],
  ['İ', 'I', 'dot'], ['ı', 'i', 'dotless'],
  ['Ş', 'S', 'cedilla'], ['ş', 's', 'cedilla'],
  ['Ą', 'A', 'ogonek'], ['ą', 'a', 'ogonek'],
  ['Ę', 'E', 'ogonek'], ['ę', 'e', 'ogonek'],
  ['Ă', 'A', 'breve'], ['ă', 'a', 'breve'],
  ['Ď', 'D', 'caron'], ['ď', 'd', 'caron'],
  ['Đ', 'D', 'hbar'], ['đ', 'd', 'hbar'],
  ['Ě', 'E', 'caron'], ['ě', 'e', 'caron'],
  ['Ň', 'N', 'caron'], ['ň', 'n', 'caron'],
  ['Ő', 'O', 'hungarumlaut'], ['ő', 'o', 'hungarumlaut'],
  ['Ř', 'R', 'caron'], ['ř', 'r', 'caron'],
  ['Ș', 'S', 'commaaccent'], ['ș', 's', 'commaaccent'],
  ['Ț', 'T', 'commaaccent'], ['ț', 't', 'commaaccent'],
  ['Ť', 'T', 'caron'], ['ť', 't', 'caron'],
  ['Ů', 'U', 'ring'], ['ů', 'u', 'ring'],
  ['Ű', 'U', 'hungarumlaut'], ['ű', 'u', 'hungarumlaut'],
  // Polish & Slovak & Romanian Essential Completion (10)
  ['Ĺ', 'L', 'acute'], ['ĺ', 'l', 'acute'],
  ['Ľ', 'L', 'caron'], ['ľ', 'l', 'caron'],
  ['Ń', 'N', 'acute'], ['ń', 'n', 'acute'],
  ['Ŕ', 'R', 'acute'], ['ŕ', 'r', 'acute'],
  ['Ţ', 'T', 'cedilla'], ['ţ', 't', 'cedilla'],
  // Macron — Japanese Romaji (Tōkyō/Ōsaka), Hawaiian, Maori, Latvian (10)
  ['Ā', 'A', 'macron'], ['ā', 'a', 'macron'],
  ['Ē', 'E', 'macron'], ['ē', 'e', 'macron'],
  ['Ī', 'I', 'macron'], ['ī', 'i', 'macron'],
  ['Ō', 'O', 'macron'], ['ō', 'o', 'macron'],
  ['Ū', 'U', 'macron'], ['ū', 'u', 'macron']
];

export const DEFAULT_LIGATURES = ['fi', 'fl', 'ff', 'ffi', 'AE', 'OE', 'OO', 'ST'];

export const GLYPH_DEFS: GlyphDef[] = [];
export const GLYPH_DEF_MAP: Record<string, GlyphDef> = {};

export function registerGlyphDef(def: GlyphDef): GlyphDef {
  if (GLYPH_DEF_MAP[def.key]) return GLYPH_DEF_MAP[def.key];
  GLYPH_DEFS.push(def);
  GLYPH_DEF_MAP[def.key] = def;
  return def;
}

export function unregisterCustomLigature(key: string): void {
  const def = GLYPH_DEF_MAP[key];
  if (!def || def.category !== 'ligatures') return;
  if (def.ligatureSeq && DEFAULT_LIGATURES.includes(def.ligatureSeq)) return;
  delete GLYPH_DEF_MAP[key];
  const idx = GLYPH_DEFS.findIndex(d => d.key === key);
  if (idx >= 0) GLYPH_DEFS.splice(idx, 1);
}

// Initialize built-in registry
for (let c = 65; c <= 90; c++) {
  const ch = String.fromCharCode(c);
  registerGlyphDef({ key: ch, label: ch, char: ch, unicode: c, name: ch, category: 'upper' });
}
for (let c = 97; c <= 122; c++) {
  const ch = String.fromCharCode(c);
  registerGlyphDef({ key: ch, label: ch, char: ch, unicode: c, name: ch, category: 'lower' });
}
for (let c = 48; c <= 57; c++) {
  const ch = String.fromCharCode(c);
  registerGlyphDef({ key: ch, label: ch, char: ch, unicode: c, name: 'num_' + ch, category: 'numbers' });
}
Object.keys(PUNCT_NAMES).forEach(ch => {
  registerGlyphDef({ key: ch, label: ch, char: ch, unicode: ch.charCodeAt(0), name: PUNCT_NAMES[ch], category: 'punct' });
});
Object.keys(EXTRA_SYMBOL_NAMES).forEach(ch => {
  registerGlyphDef({ key: ch, label: ch, char: ch, unicode: ch.charCodeAt(0), name: EXTRA_SYMBOL_NAMES[ch], category: 'punctPro' });
});
MULTILINGUAL_RECIPES.forEach(([ch]) => {
  registerGlyphDef({
    key: ch,
    label: ch,
    char: ch,
    unicode: ch.charCodeAt(0),
    name: 'uni' + ch.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0'),
    category: 'multi'
  });
});
DEFAULT_LIGATURES.forEach(seq => {
  registerGlyphDef({
    key: 'lig_' + seq,
    label: seq,
    char: null,
    unicode: null,
    name: seq.split('').join('_'),
    category: 'ligatures',
    ligatureSeq: seq
  });
});

export function isLigatureLabel(raw: string | null | undefined): boolean {
  const t = (raw || '').trim();
  if (!t) return false;
  return t.startsWith('lig_') ? t.length > 4 : (t.length >= 2 && t.length <= 8);
}

export function resolveTargetBoxKey(raw: string | null | undefined): string | null {
  const t = (raw || '').trim();
  if (!t) return null;
  if (isLigatureLabel(t)) {
    const seq = t.startsWith('lig_') ? t.slice(4) : t;
    if (seq.length < 2) return null;
    const key = 'lig_' + seq;
    if (!GLYPH_DEF_MAP[key]) {
      registerGlyphDef({
        key,
        label: seq,
        char: null,
        unicode: null,
        name: seq.split('').join('_'),
        category: 'ligatures',
        ligatureSeq: seq
      });
    }
    return key;
  }
  if (!GLYPH_DEF_MAP[t] && t.length === 1) {
    const code = t.charCodeAt(0);
    registerGlyphDef({
      key: t,
      label: t,
      char: t,
      unicode: code,
      name: PUNCT_NAMES[t] || EXTRA_SYMBOL_NAMES[t] || ('uni' + code.toString(16).toUpperCase().padStart(4, '0')),
      category: EXTRA_SYMBOL_NAMES[t] ? 'punctPro' : code > 127 ? 'multi' : 'punct'
    });
  }
  return t;
}

export function safePostScriptName(def: Partial<GlyphDef> | null | undefined): string {
  if (!def) return 'glyph';
  if (def.category === 'ligatures' && def.ligatureSeq) {
    return def.ligatureSeq
      .split('')
      .map(ch => {
        if (/^[A-Za-z0-9]$/.test(ch)) return ch;
        return PUNCT_NAMES[ch] || EXTRA_SYMBOL_NAMES[ch] || ('u' + ch.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0'));
      })
      .join('_');
  }
  if (def.name && /^[A-Za-z_][A-Za-z0-9._]*$/.test(def.name)) return def.name;
  if (def.unicode) return 'uni' + def.unicode.toString(16).toUpperCase().padStart(4, '0');
  return 'glyph_' + Math.random().toString(36).slice(2, 7);
}

export function getAllLigatureSequences(): string[] {
  return GLYPH_DEFS.filter(d => d.category === 'ligatures' && d.ligatureSeq).map(d => d.ligatureSeq!);
}
