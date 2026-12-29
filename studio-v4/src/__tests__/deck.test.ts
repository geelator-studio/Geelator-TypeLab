import { describe, expect, it } from 'vitest';
import {
  ASPECT_RATIO_PRESETS,
  BUILTIN_PAIRING_FONTS,
  DEFAULT_BRAND_KIT,
  DEFAULT_TYPELAB_SETTINGS
} from '../deck/brandKit';
import {
  cmykToRgb,
  hexToRgbSafe,
  hsbToRgb,
  normalizeHexInput,
  rgbToCmyk,
  rgbToHexSafe,
  rgbToHsb
} from '../deck/colorMath';
import {
  recommendSwatchesForSlideBackground,
  wcagContrastRatio,
  hexToRgb
} from '../deck/colorSwatches';
import { parseDeckProjectJSON, serializeDeckProjectJSON } from '../deck/deckIO';
import { getSlideSpecimenLayout, wrapPairingLines } from '../deck/deckRenderer';
import { sanitizeFontArchiveSlug } from '../deck/draftStorage';
import { sortIncomingFiles } from '../deck/flowInbox';
import { createBuiltInDemoDeckFont } from '../deck/fontInspector';
import {
  generateCombinatorialCopy,
  generateHeadlineVariantsForSlide
} from '../deck/copywritingBank';
import {
  createCompact7DeckSlides,
  createDefaultDeckSlides,
  createFreeTextBlock,
  createSingleSlide,
  pickRandomSampleForSlide
} from '../deck/genreCatalog';
import {
  buildBlueprintStep1Prompt,
  buildBlueprintStep2BatchCleanPlatePrompts,
  buildBlueprintStep2CleanPlatePrompt,
  buildGoogleFlowBatchPrompts,
  buildGoogleFlowMasterPrompt,
  buildSingleSlideFlowPrompt
} from '../deck/promptBuilder';
import { createZipArchive, extractZipArchive } from '../deck/zipCodec';
import type { DeckGlobalMeta } from '../types/deck';

describe('Geelator TypeLab — Mockup Deck Engine', () => {
  it('bundles 5 Sans-Serif and 5 Serif Google Fonts and disables Gemini API by default', () => {
    const sans = BUILTIN_PAIRING_FONTS.filter(f => f.category === 'sans');
    const serif = BUILTIN_PAIRING_FONTS.filter(f => f.category === 'serif');
    expect(sans).toHaveLength(5);
    expect(serif).toHaveLength(5);
    expect(DEFAULT_TYPELAB_SETTINGS.enableGeminiApi).toBe(false);
    expect(DEFAULT_TYPELAB_SETTINGS.defaultInboxFolderName).toBe('Downloads\\Flow-Inbox');
  });

  it('roundtrips PKZIP archives cleanly for both text (DEFLATE) and binary images (STORE)', () => {
    const txt = new TextEncoder().encode('Hello Geelator TypeLab! '.repeat(20));
    const fakeJpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 6]);
    const zip = createZipArchive([
      { name: 'meta.json', data: txt },
      { name: '01-cover.jpg', data: fakeJpg }
    ]);

    const extracted = extractZipArchive(zip);
    expect(extracted).toHaveLength(2);
    expect(extracted[0].name).toBe('meta.json');
    expect(new TextDecoder().decode(extracted[0].data)).toBe('Hello Geelator TypeLab! '.repeat(20));
    expect(extracted[1].name).toBe('01-cover.jpg');
    expect(Array.from(extracted[1].data)).toEqual(Array.from(fakeJpg));
  });

  it('inspects built-in demo font glyphs, GSUB ligatures, and multilingual coverage accurately', () => {
    const demo = createBuiltInDemoDeckFont();
    expect(demo.profile.uppercase.length).toBe(26);
    expect(demo.profile.lowercase.length).toBe(26);
    expect(demo.profile.numerals.length).toBe(10);
    expect(demo.profile.ligatures.map(l => l.seq)).toEqual(expect.arrayContaining(['fi', 'fl', 'ST', 'OO']));
    expect(demo.profile.multilingualChars.length).toBeGreaterThan(15);
    expect(demo.profile.supportedLanguages.length).toBeGreaterThanOrEqual(6);
  });

  it('builds a full 12-slide default deck (combined A-Z/a-z, numerals/symbols, ligatures, multilingual, thankyou) and dynamically scales Master Prompt when slides change', () => {
    const demo = createBuiltInDemoDeckFont();
    const slides = createDefaultDeckSlides('luxury-serif', demo.profile, DEFAULT_BRAND_KIT);
    expect(slides).toHaveLength(12);
    expect(slides[0].kind).toBe('cover');
    expect(slides[7].kind).toBe('charset');
    expect(slides[8].kind).toBe('numsym');
    expect(slides[9].kind).toBe('ligatures');
    expect(slides[10].kind).toBe('multilingual');
    expect(slides[11].kind).toBe('thankyou');

    const meta: DeckGlobalMeta = {
      fontName: 'Valkyrie Serif',
      fontTagline: 'Modern Editorial Serif',
      studioName: 'Geelator Foundry',
      year: '2026',
      featurePills: 'OTF · TTF · WOFF',
      genre: 'luxury-serif',
      pairingFontFamily: 'Plus Jakarta Sans',
      aspectRatio: '3:2'
    };

    const prompt12 = buildGoogleFlowMasterPrompt(slides, meta, demo.profile);
    expect(prompt12).toContain('COHESIVE 12-SLIDE FONT PREVIEW DECK');
    expect(prompt12).toContain('Slide 12/12');
    expect(prompt12).toContain('LOCKED SERIES STYLE DNA');

    // Batch mode splits 12 slides into 3 cohesive batches (1-4, 5-8, 9-12) sharing identical Style DNA
    const batches = buildGoogleFlowBatchPrompts(slides, meta, demo.profile, 4);
    expect(batches).toHaveLength(3);
    expect(batches[0].label).toBe('Batch 1 (Slide 01–04)');
    expect(batches[2].label).toBe('Batch 3 (Slide 09–12)');
    expect(batches[1].prompt).toContain('LOCKED SERIES STYLE DNA');

    // Single-slide mode also locks Style DNA for 1-by-1 consistency
    const single4 = buildSingleSlideFlowPrompt(slides[3], 3, slides.length, meta, demo.profile);
    expect(single4).toContain('LOCKED SERIES STYLE DNA');
    expect(single4).toContain('MATCH SLIDE 01 STYLE');

    // Add 1 extra mockup slide -> prompt automatically adjusts to 13 slides!
    const extended = [...slides, createSingleSlide('mockup', 'luxury-serif', 12)];
    const prompt13 = buildGoogleFlowMasterPrompt(extended, meta, demo.profile);
    expect(prompt13).toContain('COHESIVE 13-SLIDE FONT PREVIEW DECK');
    expect(prompt13).toContain('Slide 13/13');
  });

  it('recommends high-contrast color swatches tailored to dark and light backgrounds', () => {
    const demo = createBuiltInDemoDeckFont();
    const darkSlide = createSingleSlide('cover', 'techno-scifi', 0, { fontProfile: demo.profile });
    const darkSwatches = recommendSwatchesForSlideBackground(darkSlide.background);
    expect(darkSwatches.length).toBeGreaterThanOrEqual(5);
    expect(
      wcagContrastRatio(hexToRgb(darkSwatches[0].inkColor), hexToRgb(darkSlide.background.bgBaseColor))
    ).toBeGreaterThan(7);

    const lightSlide = createSingleSlide('cover', 'playful-kids', 0, { fontProfile: demo.profile });
    const lightSwatches = recommendSwatchesForSlideBackground(lightSlide.background);
    expect(
      wcagContrastRatio(hexToRgb(lightSwatches[0].inkColor), hexToRgb(lightSlide.background.bgBaseColor))
    ).toBeGreaterThan(7);

    // Putting a dark Solid Color Overlay (85% opacity) on top of a light background flips swatches to light ink!
    const overlaidSwatches = recommendSwatchesForSlideBackground({
      ...lightSlide.background,
      overlayMode: 'solid',
      overlayColor1: '#0b1020',
      overlayOpacity: 0.85
    });
    expect(
      wcagContrastRatio(hexToRgb(overlaidSwatches[0].inkColor), hexToRgb('#0b1020'))
    ).toBeGreaterThan(7);
  });

  it('serializes and restores DeckProjectJSON with embedded font binary and sanitizes archive slugs', () => {
    const demo = createBuiltInDemoDeckFont();
    const slides = createDefaultDeckSlides('retro-vintage', demo.profile, DEFAULT_BRAND_KIT);
    const sample = pickRandomSampleForSlide(slides[3], 'retro-vintage');
    expect(sample.headline.length).toBeGreaterThan(0);

    const meta: DeckGlobalMeta = {
      fontName: 'Golden Roast!',
      fontTagline: 'Vintage Font',
      studioName: 'Geelator',
      year: '2026',
      featurePills: 'OTF · TTF',
      genre: 'retro-vintage',
      pairingFontFamily: 'DM Sans',
      aspectRatio: '16:9'
    };

    expect(sanitizeFontArchiveSlug(meta.fontName)).toBe('golden_roast');
    expect(ASPECT_RATIO_PRESETS[meta.aspectRatio].width).toBe(1920);

    const { json, filename } = serializeDeckProjectJSON(meta, slides, demo);
    expect(filename).toBe('Golden_Roast__MockupDeck.json');
    const parsed = parseDeckProjectJSON(json);
    expect(parsed.globalMeta.fontName).toBe('Golden Roast!');
    expect(parsed.slides).toHaveLength(12);
    expect(parsed.embeddedFontBuffer?.byteLength).toBeGreaterThan(500);
  });

  it('preserves explicit Enter newlines in wrapPairingLines and sorts random Google Flow filenames by download time', () => {
    const fakeCtx = {
      measureText: (s: string) => ({ width: s.length * 10 })
    } as unknown as CanvasRenderingContext2D;

    const lines = wrapPairingLines(fakeCtx, 'Baris Pertama\nBaris Kedua\n\nBaris Keempat', 500);
    expect(lines).toEqual(['Baris Pertama', 'Baris Kedua', '', 'Baris Keempat']);

    // Random Google Flow UUID filenames -> auto mode must sort by lastModified ascending!
    const randomFlowFiles = [
      { name: 'z9f8c1_flow.png', lastModified: 1000 },
      { name: 'a1b2c3_flow.png', lastModified: 2000 },
      { name: 'm5k7p2_flow.png', lastModified: 3000 }
    ];
    expect(sortIncomingFiles(randomFlowFiles, 'auto').map(f => f.name)).toEqual([
      'z9f8c1_flow.png',
      'a1b2c3_flow.png',
      'm5k7p2_flow.png'
    ]);

    // Explicitly numbered filenames -> auto mode sorts numerically (01 -> 02 -> 10)!
    const numberedFiles = [
      { name: '10_Ligatures.png', lastModified: 1000 },
      { name: '02_Editorial.png', lastModified: 3000 },
      { name: '01_Hero_Cover.png', lastModified: 2000 }
    ];
    expect(sortIncomingFiles(numberedFiles, 'auto').map(f => f.name)).toEqual([
      '01_Hero_Cover.png',
      '02_Editorial.png',
      '10_Ligatures.png'
    ]);
  });

  it('builds Compact 7-Slide Deck (Cover, 3 Mockup/Display, A-Z/a-z, Combined Numbers/Symbols/Currency/Ligatures, Multilingual), Blueprint 2-step prompts, free text blocks, and fact-locked /headline-variants', () => {
    const demo = createBuiltInDemoDeckFont();
    const compact7 = createCompact7DeckSlides('playful-kids', demo.profile, DEFAULT_BRAND_KIT);
    expect(compact7).toHaveLength(7);
    expect(compact7[0].kind).toBe('cover');
    expect(compact7[4].kind).toBe('charset');
    expect(compact7[5].kind).toBe('numsym-liga');
    expect(compact7[6].kind).toBe('multilingual');

    const extra = createFreeTextBlock('slogan', 1);
    expect(extra.text.length).toBeGreaterThan(0);

    const meta: DeckGlobalMeta = {
      fontName: 'Mochi Pop',
      fontTagline: 'Playful Display Font',
      studioName: 'Geelator Foundry',
      year: '2026',
      featurePills: 'OTF · TTF · WOFF',
      genre: 'playful-kids',
      pairingFontFamily: 'Plus Jakarta Sans',
      aspectRatio: '3:2'
    };

    // Combinatorial copy bank yields varied international titles + English subtitles
    const c1 = generateCombinatorialCopy('playful-kids', 'mockup', demo.profile, 11);
    const c2 = generateCombinatorialCopy('playful-kids', 'mockup', demo.profile, 42);
    expect(c1.headline).not.toBe(c2.headline);

    // /headline-variants produces 5 distinct angles with strict Fact-Lock passing
    const variants = generateHeadlineVariantsForSlide('cover', meta, demo.profile, 7);
    expect(variants.candidates).toHaveLength(5);
    expect(new Set(variants.candidates.map(c => c.angle)).size).toBe(5);
    expect(variants.candidates.every(c => c.accuracyPass)).toBe(true);
    expect(variants.factLockSummary).toContain(String(demo.profile.totalGlyphs));

    // Blueprint 2-Step prompts lock exact layout & cleanly remove text in Step 2
    const step1 = buildBlueprintStep1Prompt(compact7[5], 5, compact7.length, meta, demo.profile);
    expect(step1).toContain('EXACT LAYOUT LOCK');
    expect(step1).toContain('06_Numbers_Symbols_Currency_Ligatures');
    const step2 = buildBlueprintStep2CleanPlatePrompt();
    expect(step2).toContain('Remove ALL text');

    // Step 2 Batch & All Clean Plate prompts enumerate every slide cleanly
    const step2Batches = buildBlueprintStep2BatchCleanPlatePrompts(compact7, meta, 4);
    expect(step2Batches).toHaveLength(2);
    expect(step2Batches[0].label).toBe('Batch 1 (Slide 01–04)');
    expect(step2Batches[1].label).toBe('Batch 2 (Slide 05–07)');
    expect(step2Batches[1].prompt).toContain('06_Numbers_Symbols_Currency_Ligatures');
    expect(step2Batches[1].prompt).toContain('PIXEL-EXACT LOCK');

    const step2All = buildBlueprintStep2BatchCleanPlatePrompts(compact7, meta, compact7.length);
    expect(step2All).toHaveLength(1);
    expect(step2All[0].label).toBe('Semua (01–07)');
    expect(step2All[0].prompt).toContain('Output exactly 7 clean, text-free images');

    // Default slides omit top header bar & divider line, and blank slide starts completely template-free
    expect(compact7.every(sl => sl.showHeaderBar === false)).toBe(true);
    const blankSlide = createSingleSlide('blank', 'luxury-serif', 0, { fontProfile: demo.profile });
    expect(blankSlide.kind).toBe('blank');
    expect(blankSlide.headline).toBe('');
    expect(blankSlide.subheadline).toBe('');
    expect(blankSlide.badgeText).toBe('');
    expect(blankSlide.showHeaderBar).toBe(false);

    // Specimen layout defaults & custom multilingual overrides
    const specDef = getSlideSpecimenLayout(compact7[6]);
    expect(specDef.colGapScale).toBe(1);
    expect(specDef.rowGapScale).toBe(1);
    expect(specDef.customMultilingualChars).toBeNull();
  });

  it('converts colors accurately across HEX, RGB, HSB, and CMYK for the Photoshop-style ProColorPicker', () => {
    // Normalize 3-digit & 6-digit hex with or without leading '#'
    expect(normalizeHexInput('bc0000')).toBe('#bc0000');
    expect(normalizeHexInput('#BC0000')).toBe('#bc0000');
    expect(normalizeHexInput('#f0A')).toBe('#ff00aa');
    expect(normalizeHexInput('xyz123')).toBeNull();

    // Matches Adobe Photoshop reference values for #bc0000: R=188 G=0 B=0, H=0 S=100 B=74
    const rgb = hexToRgbSafe('#bc0000');
    expect(rgb).toEqual({ r: 188, g: 0, b: 0 });
    expect(rgbToHexSafe(rgb)).toBe('#bc0000');

    const hsb = rgbToHsb(rgb);
    expect(hsb).toEqual({ h: 0, s: 100, b: 74 });
    const backFromHsb = hsbToRgb(hsb);
    expect(Math.abs(backFromHsb.r - rgb.r)).toBeLessThanOrEqual(2);
    expect(backFromHsb.g).toBe(0);
    expect(backFromHsb.b).toBe(0);

    // CMYK roundtrip for pure black, white, and arbitrary accent color
    expect(rgbToCmyk({ r: 0, g: 0, b: 0 })).toEqual({ c: 0, m: 0, y: 0, k: 100 });
    expect(cmykToRgb({ c: 0, m: 0, y: 0, k: 100 })).toEqual({ r: 0, g: 0, b: 0 });
    expect(rgbToCmyk({ r: 255, g: 255, b: 255 })).toEqual({ c: 0, m: 0, y: 0, k: 0 });

    const accentRgb = hexToRgbSafe('#3b82f6');
    const accentCmyk = rgbToCmyk(accentRgb);
    const backFromCmyk = cmykToRgb(accentCmyk);
    expect(Math.abs(backFromCmyk.r - accentRgb.r)).toBeLessThanOrEqual(3);
    expect(Math.abs(backFromCmyk.g - accentRgb.g)).toBeLessThanOrEqual(3);
    expect(Math.abs(backFromCmyk.b - accentRgb.b)).toBeLessThanOrEqual(3);
  });
});
