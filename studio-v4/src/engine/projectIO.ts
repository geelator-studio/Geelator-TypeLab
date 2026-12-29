import type {
  Contour,
  ContourPoint,
  FontMeta,
  GlyphData,
  KerningState,
  LearnedTemplateBank,
  ProjectJSON
} from '../types/studio';
import { createDefaultKerningState } from './kerning';
import { DEFAULT_LIGATURES, GLYPH_DEF_MAP, GLYPH_DEFS, PUNCT_NAMES, registerGlyphDef, resolveTargetBoxKey } from './registry';
import { REC_MAX_LEARNED_PER_CHAR } from './recognizer';

export const DEFAULT_META: FontMeta = {
  family: 'NeoCondensed',
  style: 'Regular',
  designer: 'Studio Designer',
  version: '1.000',
  upm: 1000,
  ascender: 800,
  descender: -200,
  capHeight: 720,
  xHeight: 520,
  spaceWidth: 280,
  lineGap: 0,
  copyright: '© 2026 NeoCondensed',
  trademark: '',
  manufacturer: '',
  designerURL: ''
};

export function serializeProjectJSON(
  meta: FontMeta,
  glyphs: Record<string, GlyphData>,
  learned: LearnedTemplateBank,
  kerning?: KerningState
): { json: string; filename: string } {
  const customLigatures = GLYPH_DEFS.filter(
    d => d.category === 'ligatures' && d.ligatureSeq && !DEFAULT_LIGATURES.includes(d.ligatureSeq)
  ).map(d => d.ligatureSeq!);

  const payload: ProjectJSON = {
    studioVersion: '4.0',
    meta: {
      family: meta.family,
      familyName: meta.family,
      style: meta.style,
      styleName: meta.style,
      designer: meta.designer,
      version: meta.version,
      copyright: meta.copyright,
      trademark: meta.trademark ?? '',
      manufacturer: meta.manufacturer ?? '',
      designerURL: meta.designerURL ?? '',
      upm: meta.upm,
      unitsPerEm: meta.upm,
      ascender: meta.ascender,
      descender: meta.descender,
      capHeight: meta.capHeight,
      xHeight: meta.xHeight,
      spaceWidth: meta.spaceWidth,
      lineGap: meta.lineGap
    },
    customLigatures,
    recognitionTemplates: learned,
    ...(kerning ? { kerning } : {}),
    glyphs
  };

  const safeName = (meta.family || 'NeoCondensed').replace(/[^A-Za-z0-9_-]+/g, '_');
  return { json: JSON.stringify(payload, null, 2), filename: `${safeName}.json` };
}

export function parseProjectJSON(rawText: string): {
  meta: FontMeta;
  glyphs: Record<string, GlyphData>;
  learned: LearnedTemplateBank | null;
  kerning: KerningState;
} {
  const data = JSON.parse(rawText) as ProjectJSON;
  if (!data || typeof data !== 'object' || !data.glyphs) {
    throw new Error('Format file JSON proyek tidak valid.');
  }

  const m = data.meta || {};
  const meta: FontMeta = {
    family: (m.family || m.familyName || DEFAULT_META.family).trim(),
    style: (m.style || m.styleName || DEFAULT_META.style).trim(),
    designer: (m.designer || DEFAULT_META.designer).trim(),
    version: (m.version || DEFAULT_META.version).trim(),
    copyright: (m.copyright ?? DEFAULT_META.copyright).trim(),
    trademark: (m.trademark ?? '').trim(),
    manufacturer: (m.manufacturer ?? '').trim(),
    designerURL: (m.designerURL ?? '').trim(),
    upm: Math.max(256, Number(m.upm || m.unitsPerEm) || 1000),
    ascender: Number(m.ascender) || 800,
    descender: Number(m.descender) || -200,
    capHeight: Number(m.capHeight) || 720,
    xHeight: Number(m.xHeight) || 520,
    spaceWidth: Math.max(
      40,
      Math.round(
        typeof m.spaceWidth === 'number' && isFinite(m.spaceWidth) && m.spaceWidth > 0
          ? m.spaceWidth
          : Math.max(256, Number(m.upm || m.unitsPerEm) || 1000) * 0.28
      )
    ),
    lineGap: Math.max(
      -600,
      Math.min(2000, Math.round(typeof m.lineGap === 'number' && isFinite(m.lineGap) ? m.lineGap : 0))
    )
  };

  if (Array.isArray(data.customLigatures)) {
    data.customLigatures.forEach(seq => resolveTargetBoxKey('lig_' + seq));
  }

  const glyphs: Record<string, GlyphData> = {};
  Object.entries(data.glyphs).forEach(([rawKey, val]) => {
    if (!val || !Array.isArray(val.contours)) return;
    let key = rawKey;
    if (!GLYPH_DEF_MAP[key]) {
      if (key.startsWith('lig_') || key.length > 1) {
        key = resolveTargetBoxKey(key) || rawKey;
      } else if (key.length === 1) {
        const code = key.charCodeAt(0);
        registerGlyphDef({
          key,
          label: key,
          char: key,
          unicode: code,
          name: PUNCT_NAMES[key] || 'uni' + code.toString(16).toUpperCase().padStart(4, '0'),
          category: code > 127 ? 'multi' : 'punct'
        });
      }
    }

    const cleanContours: Contour[] = val.contours
      .map(c =>
        Array.isArray(c)
          ? c.map((p): ContourPoint => ({
              x: Math.round(Number(p.x) || 0),
              y: Math.round(Number(p.y) || 0),
              type: p.type === 'smooth' || p.type === 'asymmetric' ? p.type : 'corner',
              hIn: p.hIn ? { x: Math.round(Number(p.hIn.x) || 0), y: Math.round(Number(p.hIn.y) || 0) } : null,
              hOut: p.hOut ? { x: Math.round(Number(p.hOut.x) || 0), y: Math.round(Number(p.hOut.y) || 0) } : null
            }))
          : []
      )
      .filter(c => c.length >= 3);

    if (cleanContours.length) {
      glyphs[key] = {
        contours: cleanContours,
        advanceWidth: Math.max(40, Math.round(Number(val.advanceWidth) || 400))
      };
    }
  });

  let learned: LearnedTemplateBank | null = null;
  if (data.recognitionTemplates && typeof data.recognitionTemplates === 'object') {
    learned = {};
    Object.entries(data.recognitionTemplates).forEach(([k, arr]) => {
      if (!Array.isArray(arr)) return;
      const sliced = arr.slice(0, REC_MAX_LEARNED_PER_CHAR);
      if (sliced.length) learned![k] = sliced;
    });
  }

  const kerning = createDefaultKerningState();
  if (data.kerning && typeof data.kerning === 'object') {
    if (Array.isArray(data.kerning.groups) && data.kerning.groups.length > 0) {
      kerning.groups = data.kerning.groups
        .filter(g => g && typeof g.id === 'string' && typeof g.name === 'string' && Array.isArray(g.members))
        .map(g => ({
          id: g.id,
          name: g.name,
          members: g.members.filter((m): m is string => typeof m === 'string' && m.length === 1)
        }));
    }
    if (data.kerning.groupPairs && typeof data.kerning.groupPairs === 'object') {
      Object.entries(data.kerning.groupPairs).forEach(([k, v]) => {
        if (typeof v === 'number' && isFinite(v)) kerning.groupPairs[k] = Math.round(v);
      });
    }
    if (data.kerning.pairOverrides && typeof data.kerning.pairOverrides === 'object') {
      Object.entries(data.kerning.pairOverrides).forEach(([k, v]) => {
        if (typeof v === 'number' && isFinite(v)) kerning.pairOverrides[k] = Math.round(v);
      });
    }
  }

  return { meta, glyphs, learned, kerning };
}
