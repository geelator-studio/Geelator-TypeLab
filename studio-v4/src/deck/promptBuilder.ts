import type {
  DeckFontProfile,
  DeckGlobalMeta,
  FontGenreId,
  SlideConfig
} from '../types/deck';
import { ASPECT_RATIO_PRESETS } from './brandKit';
import { GENRE_CATALOG, MOCKUP_SCENARIOS } from './genreCatalog';

const GLOBAL_ANTI_TEXT_RULE =
  'STRICT NO-TEXT RULE: Paint ZERO text, ZERO letters, ZERO numbers, ZERO logos, ZERO fake squiggle typography, and ZERO watermarks inside the image itself. Keep the designated typography focal zone unobstructed and readable.';

interface GenreVisualDna {
  seriesAnchor: string;
  colorPaletteSpec: string;
  lightingAndLens: string;
  heroProps: string;
  editorialPropsA: string;
  editorialPropsB: string;
  specimenEdgeProps: string;
  closingProps: string;
}

const GENRE_VISUAL_DNA: Record<FontGenreId, GenreVisualDna> = {
  'luxury-serif': {
    seriesAnchor: 'High-Fashion Parisian Editorial & Architectural Monograph Photography',
    colorPaletteSpec: 'warm espresso charcoal, travertine cream, champagne ivory, brushed antique gold highlights',
    lightingAndLens: 'dramatic golden-hour architectural sunlight with soft window-shadow chiaroscuro, 50mm editorial lens with creamy shallow depth-of-field',
    heroProps: 'sculptural curved travertine stone archway, draped champagne silk folds at the lower edges, and subtle warm brass specular light glints framing a dramatic spacious dark-velvet center stage',
    editorialPropsA: 'asymmetric sunlit limestone plinth on the far left edge, delicate dried botanical shadows sweeping diagonally across warm textured archival stone, rich tonal depth',
    editorialPropsB: 'macro close-up of rippled champagne satin fabric and soft amber glass caustic reflections hugging the outer frame corners with moody editorial bokeh',
    specimenEdgeProps: 'soft sunlit travertine stone texture with faint botanical leaf shadows resting delicately along the outer 12% border while keeping the center smoothly lit and calm',
    closingProps: 'warm golden-hour architectural alcove echoing Slide 01, glowing sunset light rays across silk and travertine edges with an inviting open center stage'
  },
  'clean-sans': {
    seriesAnchor: 'Swiss Modernist Architectural & Industrial Design Studio Photography',
    colorPaletteSpec: 'deep midnight slate, cool alabaster silver, frosted architectural glass, electric sky-blue light caustics',
    lightingAndLens: 'crisp Scandinavian studio daylight with sculpted geometric shadows and subtle prism light dispersion, 35mm architectural lens',
    heroProps: 'layered translucent fluted glass panels, brushed anodized aluminum fins, and crisp diagonal daylight rays framing an ultra-clean dark architectural center focal plane',
    editorialPropsA: 'minimalist stacked matte stone and brushed chrome geometric blocks positioned gracefully along the left and bottom edges with soft sky-blue light refraction',
    editorialPropsB: 'abstract close-up of curved white architectural concrete ribs catching soft cyan ambient studio bounce light with clean negative space in the middle',
    specimenEdgeProps: 'refined matte architectural surface with subtle frosted glass refraction bands and crisp hair-thin light beams along the outer edges, completely smooth center',
    closingProps: 'serene architectural skylight studio scene echoing Slide 01 with balanced symmetrical fluted glass reflections at the edges and clean central space'
  },
  'techno-scifi': {
    seriesAnchor: 'Cinematic Cyberpunk Industrial Design & Volumetric Neon Studio Art',
    colorPaletteSpec: 'obsidian carbon black, deep indigo steel, electric cyan laser glow, warm tactical amber rim accents',
    lightingAndLens: 'cinematic volumetric studio light beams, specular metallic reflections, subtle anamorphic lens flare and atmospheric depth haze',
    heroProps: 'sculpted dark carbon-fiber and titanium bevel panels framing the perimeter, glowing cyan and amber optical light strips with floating micro-bokeh sparks around an open dark center',
    editorialPropsA: 'futuristic angled glass prism monoliths on the outer sides refracting sharp neon cyan light streaks across brushed dark alloy texture',
    editorialPropsB: 'dramatic macro view of sleek matte-black mechanical louver vents bathed in moody blue-amber volumetric rim lighting with generous dark focal space',
    specimenEdgeProps: 'sleek dark anodized titanium plate with subtle glowing cyan micro-bevel accents only near the outer corners and a smooth low-contrast matte center',
    closingProps: 'epic futuristic hangar light-portal silhouette echoing Slide 01 with soft volumetric cyan-amber glow framing a clean dark central space'
  },
  'retro-vintage': {
    seriesAnchor: 'Warm 1970s Analog 35mm Film & Artisanal Heritage Studio Photography',
    colorPaletteSpec: 'rich roasted espresso, burnt terracotta, warm mustard ochre, sun-baked cream parchment',
    lightingAndLens: 'authentic 35mm Kodak Portra film warmth, golden late-afternoon sunbeams, subtle organic film grain and rich tactile shadows',
    heroProps: 'nostalgic sunlit mid-century walnut wood trim, warm terracotta ceramic curves, and retro radial studio light flares framing a rich moody center canvas',
    editorialPropsA: 'vintage analog studio table scene with warm Venetian blind sunlight stripes, tactile kraft paper layers, and golden dust motes along the edges',
    editorialPropsB: 'colorful 70s groovy wavy layered paper-cut curves in burnt orange, ochre, and cream hugging the top and bottom borders with tactile halftone grain',
    specimenEdgeProps: 'warm archival cream-or-espresso textured letterpress stock with subtle sun-faded vintage border framing and gentle organic film grain, smooth calm middle',
    closingProps: 'golden-hour nostalgic sunset studio backdrop echoing Slide 01 with warm walnut and amber prism light framing an open closing stage'
  },
  'script-wedding': {
    seriesAnchor: 'Romantic Italian Villa Fine-Art Bridal & Botanical Flat-Lay Photography',
    colorPaletteSpec: 'warm ivory cotton, dusty champagne blush, sage olive green, soft antique bronze shadows',
    lightingAndLens: 'airy sunlit Mediterranean morning light, soft dappled olive-leaf shadows, fine-art medium-format film lens with dreamy depth',
    heroProps: 'flowing sheer ivory silk ribbon folds, delicate dried white botanical sprigs, and dappled golden window shadows gracefully framing an open warm cotton-paper center',
    editorialPropsA: 'romantic sunlit travertine tabletop with soft flowing chiffon fabric waves on the right side and delicate glass sunlight caustics across warm cream plaster',
    editorialPropsB: 'soft botanical watercolor-meets-photography atmosphere with blurred blush petals and warm sunlit linen texture framing a dreamy open center',
    specimenEdgeProps: 'tactile handmade cotton paper texture with faint botanical olive-branch shadows along the outer corners and a super clean uniform ivory center',
    closingProps: 'warm golden-hour silk ribbon and botanical frame echoing Slide 01 with gentle dappled sunlight welcoming the closing thank-you message'
  },
  'street-horror': {
    seriesAnchor: 'Gritty Cinematic Underground Thriller & Urban Streetwear Editorial Photography',
    colorPaletteSpec: 'charcoal asphalt black, cold steel smoke, dramatic crimson red accents, stark silver rim light',
    lightingAndLens: 'moody cinematic low-key thriller lighting, atmospheric mist, gritty tactile concrete and metallic reflections, 35mm cinema lens',
    heroProps: 'rain-slicked dark brutalist concrete framing, dramatic crimson volumetric backlight cutting through swirling edge mist, torn distressed paper borders around a stark dark center',
    editorialPropsA: 'intense underground alleyway studio lighting with diagonal harsh silver spotlight beam, textured distressed metal and raw concrete edges',
    editorialPropsB: 'dramatic dark liquid-ink smoke plumes tinted with subtle crimson embers curling along the left and right edges, leaving a bold clean dark middle',
    specimenEdgeProps: 'matte dark charcoal distressed concrete texture with subtle smoky crimson edge vignette and a clean uniformly dark readable middle',
    closingProps: 'cinematic backlit mist and stark urban shadow frame echoing Slide 01 with dramatic high-contrast edge glow and clean center'
  },
  'playful-kids': {
    seriesAnchor: 'Vibrant Tactile 3D Clay-Craft & Colorful Playful Toy Studio Photography',
    colorPaletteSpec: 'warm buttercream yellow, cheerful coral pink, sky mint blue, soft lavender and sunny peach pops',
    lightingAndLens: 'bright joyful softbox studio sunlight, bouncy tactile matte-clay and glossy pastel highlights, whimsical depth-of-field',
    heroProps: 'playful 3D sculpted pastel clay clouds, floating colorful confetti spheres, curvy paper-craft rainbow ribbons, and bouncy toy blocks framing a bright clean sunny center stage',
    editorialPropsA: 'cheerful layered cut-paper diorama hills in coral, mint, and butter yellow framing the bottom and corners with soft playful drop shadows and floating 3D star beads',
    editorialPropsB: 'vibrant studio set with glossy pastel balloon curves, colorful matte clay swirls, and sunny warm light rays peeking from the outer edges, leaving a clear middle',
    specimenEdgeProps: 'bright cheerful warm pastel studio backdrop with tiny cute floating pastel clay confetti dots and soft rounded paper waves only at the outer 10% edge, super clean calm center',
    closingProps: 'celebratory colorful pastel confetti and fluffy 3D clay clouds echoing Slide 01 in warm joyful sunlight around a spacious center'
  },
  'brutalist-display': {
    seriesAnchor: 'Avant-Garde Contemporary Art Gallery & Neo-Brutalist Kinetic Studio Art',
    colorPaletteSpec: 'raw architectural concrete, matte obsidian, liquid chrome silver, sharp acid-lime gallery light accents',
    lightingAndLens: 'bold museum gallery spotlighting, crisp sculptural shadows, glossy chrome reflections, avant-garde editorial framing',
    heroProps: 'raw brutalist concrete plinth corners, floating liquid-chrome metallic blobs, and sharp acid-lime glass prism streaks framing an intense dark center stage',
    editorialPropsA: 'asymmetric contemporary sculpture pedestal with stark diagonal gallery spotlight and iridescent metallic foil reflections along the side border',
    editorialPropsB: 'kinetic ribbed glass refraction over raw dark architectural concrete with bold high-contrast geometric shadow play at the perimeter',
    specimenEdgeProps: 'refined matte dark concrete gallery wall texture with subtle chrome and acid-lime corner light glints and a crisp uniform center',
    closingProps: 'bold gallery spotlight architectural frame echoing Slide 01 with sculptural chrome highlights and spacious central focal zone'
  }
};

export interface PromptBatchChunk {
  batchIndex: number;
  startSlide: number; // 1-indexed
  endSlide: number;   // 1-indexed
  label: string;
  prompt: string;
}

export function getSlideNumberedFileTag(slide: SlideConfig, index: number): string {
  const num = String(index + 1).padStart(2, '0');
  if (slide.kind === 'mockup') {
    const sc = MOCKUP_SCENARIOS[slide.mockup.scenarioId];
    const slug = (sc?.id || 'mockup').replace(/[^a-z0-9]+/gi, '_');
    return `${num}_Mockup_${slug}`;
  }
  const map: Record<SlideConfig['kind'], string> = {
    blank: 'Custom_Blank',
    cover: 'Hero_Cover',
    editorial: 'Editorial',
    mockup: 'Mockup',
    charset: 'Charset_AZ',
    numsym: 'Numerals_Symbols',
    'numsym-liga': 'Numbers_Symbols_Currency_Ligatures',
    ligatures: 'Ligatures',
    multilingual: 'Multilingual',
    thankyou: 'Thank_You'
  };
  return `${num}_${map[slide.kind]}`;
}

export function buildLockedStyleDnaBlock(
  globalMeta: DeckGlobalMeta,
  totalSlides: number,
  fontProfile?: DeckFontProfile
): string {
  const gDef = GENRE_CATALOG[globalMeta.genre];
  const dna = GENRE_VISUAL_DNA[globalMeta.genre];
  const ratio = ASPECT_RATIO_PRESETS[globalMeta.aspectRatio];
  const seriesCode = (globalMeta.fontName || 'FONT')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .slice(0, 14);

  return [
    `LOCKED SERIES STYLE DNA [${seriesCode}_DECK_${totalSlides}]:`,
    `- Art Style & World: ${dna.seriesAnchor} (${gDef.label}${fontProfile?.isAllCaps ? ', All-Caps Display' : ''}).`,
    `- Fixed Color Palette: ${dna.colorPaletteSpec}.`,
    `- Fixed Lighting & Camera: ${dna.lightingAndLens}.`,
    `- Aspect Ratio: ${ratio.id} (${ratio.width}x${ratio.height}px).`,
    `- Consistency Rule: Every slide MUST look like it was photographed/art-directed in the exact same studio shoot, color grade, and material world — lively, dimensional, and richly styled, NEVER flat or monotonous.`
  ].join('\n');
}

export function describeSlidePromptBody(
  slide: SlideConfig,
  index: number,
  total: number,
  globalMeta: DeckGlobalMeta
): string {
  const dna = GENRE_VISUAL_DNA[globalMeta.genre];
  const ratio = ASPECT_RATIO_PRESETS[globalMeta.aspectRatio];
  const num = String(index + 1).padStart(2, '0');
  const fileTag = getSlideNumberedFileTag(slide, index);

  switch (slide.kind) {
    case 'blank':
      return `[${fileTag}] Slide ${num}/${total} — CUSTOM FREEFORM BACKDROP (${ratio.id}): Lively, atmospheric studio backdrop matching the Locked Series Style DNA (${dna.colorPaletteSpec}; ${dna.lightingAndLens}), enriched with subtle dimensional framing at the outer edges while keeping a clean, flexible open canvas for custom typography placement. Zero text inside the image.`;

    case 'cover':
      return `[${fileTag}] Slide ${num}/${total} — HERO COVER (${ratio.id}): Show-stopping, dynamic hero studio scene featuring ${dna.heroProps}. Rich 3D depth, dramatic studio lighting, and tactile materiality around the outer frame, while keeping the central focal stage spacious and clean for a giant display font title. Zero text inside the image.`;

    case 'editorial': {
      const props = index % 2 === 1 ? dna.editorialPropsA : dna.editorialPropsB;
      return `[${fileTag}] Slide ${num}/${total} — LIVELY EDITORIAL BACKDROP (${ratio.id}): Visually distinct editorial composition featuring ${props}. Dynamic lighting rhythm and rich depth-of-field so the slide feels alive and magazine-worthy, with a clean readable focal space for headline & quote typography. Zero text inside the image.`;
    }

    case 'mockup': {
      const sc = MOCKUP_SCENARIOS[slide.mockup.scenarioId] || MOCKUP_SCENARIOS['fashion-magazine'];
      return `[${fileTag}] Slide ${num}/${total} — STYLED REAL-WORLD MOCKUP: ${sc.label.toUpperCase()} (${ratio.id}): ${sc.flowObjectPrompt}. Art-directed with lively editorial lifestyle styling matching the Locked Series Style DNA (${dna.colorPaletteSpec}; ${dna.lightingAndLens}), enriched with subtle complementary props and realistic directional shadows around the outer scene so it feels vibrant and real. The printable surface of the object must face the camera cleanly, centered in frame, and remain 100% blank and unprinted with zero text, zero graphics, and zero logos.`;
    }

    case 'charset':
      return `[${fileTag}] Slide ${num}/${total} — SPECIMEN BACKDROP: A–Z & a–z (${ratio.id}): Lively yet highly legible specimen backdrop featuring ${dna.specimenEdgeProps}. Styled with real tactile material depth along the outer border so it matches the series without looking plain, while keeping the central 80% smooth and even for dense A–Z / a–z lettering. Zero text inside the image.`;

    case 'numsym':
      return `[${fileTag}] Slide ${num}/${total} — SPECIMEN BACKDROP: NUMERALS 0–9 & SYMBOLS (${ratio.id}): Cohesive tactile backdrop with angled soft lighting sweep and subtle corner studio props matching ${dna.colorPaletteSpec}, leaving an ultra-clean readable middle canvas for large numerals and small punctuation marks. Zero text inside the image.`;

    case 'numsym-liga':
      return `[${fileTag}] Slide ${num}/${total} — SPECIMEN BACKDROP: NUMBERS, SYMBOLS, CURRENCY & LIGATURES (${ratio.id}): Refined tactile editorial surface featuring ${dna.specimenEdgeProps} with balanced ambient depth along the outer border and an ultra-clean uniform center canvas for numerals, currency marks, punctuation, and OpenType ligatures. Zero text inside the image.`;

    case 'ligatures':
      return `[${fileTag}] Slide ${num}/${total} — SPECIMEN BACKDROP: OPENTYPE LIGATURES (${ratio.id}): Stylish editorial studio backdrop matching the Locked Style DNA with rich ambient gradient depth and gentle decorative lighting accents at the top/bottom edges, keeping the center smooth for ligature showcase cards. Zero text inside the image.`;

    case 'multilingual':
      return `[${fileTag}] Slide ${num}/${total} — SPECIMEN BACKDROP: MULTILINGUAL SUPPORT (${ratio.id}): Atmospheric studio surface with subtle warm-cool rim lighting and tasteful edge textures matching ${dna.seriesAnchor}, leaving an open uncluttered center field for accented international typography. Zero text inside the image.`;

    case 'thankyou':
      return `[${fileTag}] Slide ${num}/${total} — CLOSING THANK YOU (${ratio.id}): Memorable, uplifting finale scene featuring ${dna.closingProps}. Directly echoes Slide 01's lighting and hero energy to close the presentation beautifully, with a clean central stage for the Thank You headline and studio signature. Zero text inside the image.`;
  }
}

/**
 * Generates the complete 1-Click Multi-Paragraph Master Prompt for all slides.
 */
export function buildGoogleFlowMasterPrompt(
  slides: SlideConfig[],
  globalMeta: DeckGlobalMeta,
  fontProfile?: DeckFontProfile
): string {
  const ratio = ASPECT_RATIO_PRESETS[globalMeta.aspectRatio];
  const total = slides.length;
  const dnaBlock = buildLockedStyleDnaBlock(globalMeta, total, fontProfile);
  const lastTag = slides.length ? getSlideNumberedFileTag(slides[total - 1], total - 1) : '12_Thank_You';

  const header = [
    `COHESIVE ${total}-SLIDE FONT PREVIEW DECK — FULL MASTER PROMPT`,
    dnaBlock,
    `LABELING RULE: Clearly label each output in text/caption (and filename if supported) with its numbered tag ([01_Hero_Cover] ... [${lastTag}]) strictly in order 01 -> ${String(total).padStart(2, '0')}. NEVER draw numbers or text inside the image.`,
    GLOBAL_ANTI_TEXT_RULE
  ].join('\n\n');

  const body = slides
    .map((sl, idx) => describeSlidePromptBody(sl, idx, total, globalMeta))
    .join('\n\n');

  const footer = `OUTPUT CHECKLIST: Generate all ${total} vibrant, distinct yet visually unified images sequentially (01 through ${String(total).padStart(2, '0')}) in ${ratio.id} aspect ratio, with 0% text inside any image.`;

  return `${header}\n\n${body}\n\n${footer}`;
}

/**
 * Splits the deck into cohesive batches (default 4 slides per batch: 1–4, 5–8, 9–12, etc.)
 * with the exact same Locked Series Style DNA repeated in every batch for rock-solid consistency!
 */
export function buildGoogleFlowBatchPrompts(
  slides: SlideConfig[],
  globalMeta: DeckGlobalMeta,
  fontProfile?: DeckFontProfile,
  batchSize = 4
): PromptBatchChunk[] {
  const total = slides.length;
  const size = Math.max(1, Math.min(6, Math.round(batchSize)));
  const dnaBlock = buildLockedStyleDnaBlock(globalMeta, total, fontProfile);
  const ratio = ASPECT_RATIO_PRESETS[globalMeta.aspectRatio];
  const chunks: PromptBatchChunk[] = [];

  for (let start = 0; start < total; start += size) {
    const end = Math.min(total, start + size);
    const batchIndex = Math.floor(start / size) + 1;
    const totalBatches = Math.ceil(total / size);
    const slice = slides.slice(start, end);
    const startNum = String(start + 1).padStart(2, '0');
    const endNum = String(end).padStart(2, '0');

    const continuityNote =
      batchIndex === 1
        ? `BATCH ${batchIndex}/${totalBatches} (Slides ${startNum}–${endNum} of ${total}): Establish the signature visual world, exact color grade, and lighting mood for the entire ${total}-slide deck.`
        : `BATCH ${batchIndex}/${totalBatches} (Slides ${startNum}–${endNum} of ${total}): Continue the EXACT same visual series, color grade, lighting mood, and material world established in Batch 1 (Slides 01–${String(Math.min(size, total)).padStart(2, '0')}), while giving each slide below its own fresh, lively composition.`;

    const body = slice
      .map((sl, offset) => describeSlidePromptBody(sl, start + offset, total, globalMeta))
      .join('\n\n');

    const prompt = [
      continuityNote,
      dnaBlock,
      GLOBAL_ANTI_TEXT_RULE,
      body,
      `Generate these ${slice.length} images strictly in order (${startNum} to ${endNum}) in ${ratio.id} aspect ratio, labeled clearly in text/caption with their numbered tags outside the images.`
    ].join('\n\n');

    chunks.push({
      batchIndex,
      startSlide: start + 1,
      endSlide: end,
      label: `Batch ${batchIndex} (Slide ${startNum}–${endNum})`,
      prompt
    });
  }

  return chunks;
}

/**
 * Generates a single-slide prompt WITH the Locked Series Style DNA anchored in,
 * so even generating 1 image at a time stays 100% consistent across all slides!
 */
export function buildSingleSlideFlowPrompt(
  slide: SlideConfig,
  index: number,
  total: number,
  globalMeta: DeckGlobalMeta,
  fontProfile?: DeckFontProfile
): string {
  const ratio = ASPECT_RATIO_PRESETS[globalMeta.aspectRatio];
  const dnaBlock = buildLockedStyleDnaBlock(globalMeta, total, fontProfile);
  const num = String(index + 1).padStart(2, '0');
  const continuity =
    index === 0
      ? `SINGLE IMAGE (Slide 01 of ${total} — SERIES ANCHOR): Generate 1 vibrant, high-impact hero image in ${ratio.id} that sets the exact color palette, lighting, and material language for the entire ${total}-slide deck.`
      : `SINGLE IMAGE (Slide ${num} of ${total} — MATCH SLIDE 01 STYLE): Generate 1 lively, distinct image in ${ratio.id} that strictly matches the exact color palette, lighting mood, camera grade, and tactile material world of Slide 01 (same visual series), while showing the specific scene below.`;

  return [
    continuity,
    dnaBlock,
    describeSlidePromptBody(slide, index, total, globalMeta),
    GLOBAL_ANTI_TEXT_RULE
  ].join('\n\n');
}

/**
 * BLUEPRINT WORKFLOW — STEP 1 PROMPT:
 * User attaches the Black-and-White Blueprint PNG(s) exported from Mockup Deck into Google Flow.
 * Google Flow designs a rich, dimensional mockup/editorial visual world STRICTLY respecting the
 * exact spatial coordinates of the black text in the uploaded Blueprint!
 */
export function buildBlueprintStep1Prompt(
  slide: SlideConfig,
  index: number,
  total: number,
  globalMeta: DeckGlobalMeta,
  fontProfile?: DeckFontProfile
): string {
  const dna = GENRE_VISUAL_DNA[globalMeta.genre];
  const dnaBlock = buildLockedStyleDnaBlock(globalMeta, total, fontProfile);
  const ratio = ASPECT_RATIO_PRESETS[globalMeta.aspectRatio];
  const fileTag = getSlideNumberedFileTag(slide, index);
  const sc = slide.kind === 'mockup' ? MOCKUP_SCENARIOS[slide.mockup.scenarioId] : null;

  const sceneDirective =
    slide.kind === 'mockup' && sc
      ? `Transform this attached black-and-white layout image into a photorealistic styled real-world mockup: ${sc.label}. Build the physical object and surrounding scene (${sc.flowObjectPrompt}) so the printable surface aligns EXACTLY behind the black text layout positions from the blueprint.`
      : slide.kind === 'cover'
        ? `Transform this attached black-and-white layout image into a show-stopping Hero Cover poster scene featuring ${dna.heroProps}, framed cleanly around the exact positions of the black typography.`
        : slide.kind === 'editorial'
          ? `Transform this attached black-and-white layout image into a lively editorial magazine/poster scene featuring ${index % 2 === 1 ? dna.editorialPropsA : dna.editorialPropsB}, harmonizing lighting and props cleanly around the exact typography positions.`
          : slide.kind === 'thankyou'
            ? `Transform this attached black-and-white layout image into a memorable closing Thank You scene featuring ${dna.closingProps}, framing the exact text positions gracefully.`
            : `Transform this attached black-and-white specimen layout image into a rich tactile studio specimen card featuring ${dna.specimenEdgeProps}, keeping the entire central typography area clearly readable and aligned 1:1 with the blueprint.`;

  return [
    `BLUEPRINT STEP 1 — STYLE & MOCKUP FROM ATTACHED B&W LAYOUT [${fileTag} · ${ratio.id}]`,
    dnaBlock,
    `EXACT LAYOUT LOCK: Use the attached white-and-black blueprint image as a strict 1:1 pixel-accurate spatial layout guide. Keep EVERY text block in the exact same position, scale, and proportion while replacing the plain white canvas with a vivid, dimensional, professionally lit scene.`,
    sceneDirective,
    `Keep the exact camera crop and aspect ratio (${ratio.id}) identical to the attached blueprint so we can cleanly extract a pixel-aligned Clean Plate in Step 2.`
  ].join('\n\n');
}

/**
 * BLUEPRINT WORKFLOW — STEP 2 PROMPT (CLEAN PLATE / TEXT REMOVAL — SINGLE IMAGE):
 * User replies directly to the Step 1 generated image inside Google Flow to erase all AI-rendered
 * text cleanly while keeping the exact scene, lighting, shadows, and mockup object 100% intact!
 */
export function buildBlueprintStep2CleanPlatePrompt(): string {
  return [
    'BLUEPRINT STEP 2 — CLEAN PLATE TEXT REMOVAL (PIXEL-EXACT):',
    'Remove ALL text, letters, numbers, punctuation, symbols, and typography completely from this image.',
    'Seamlessly reconstruct and inpaint the exact underlying surface material, paper/packaging texture, ambient shadows, highlights, and lighting where the text used to sit.',
    'CRITICAL LOCK: Keep the camera framing, aspect ratio, mockup object position, surrounding props, color grading, and lighting 100% IDENTICAL to the previous image. Do not move, crop, zoom, or restyle any object — ONLY erase all text cleanly so original vector font layers can be re-applied pixel-for-pixel.'
  ].join('\n\n');
}

/**
 * BLUEPRINT WORKFLOW — STEP 2 BATCH / ALL CLEAN PLATE PROMPTS:
 * Lets the user attach multiple Step 1 generated images at once (e.g. a batch of 2–4 or ALL slides)
 * and erase all text from every single one sequentially so they can be downloaded straight into Flow-Inbox!
 */
export function buildBlueprintStep2BatchCleanPlatePrompts(
  slides: SlideConfig[],
  globalMeta: DeckGlobalMeta,
  batchSize = 4
): PromptBatchChunk[] {
  const total = slides.length;
  const size = Math.max(1, Math.min(total || 1, Math.round(batchSize)));
  const ratio = ASPECT_RATIO_PRESETS[globalMeta.aspectRatio];
  const chunks: PromptBatchChunk[] = [];

  for (let start = 0; start < total; start += size) {
    const end = Math.min(total, start + size);
    const batchIndex = Math.floor(start / size) + 1;
    const totalBatches = Math.ceil(total / size);
    const slice = slides.slice(start, end);
    const startNum = String(start + 1).padStart(2, '0');
    const endNum = String(end).padStart(2, '0');

    const checklist = slice
      .map((sl, offset) => {
        const idx = start + offset;
        const num = String(idx + 1).padStart(2, '0');
        const tag = getSlideNumberedFileTag(sl, idx);
        return `- [${tag}] Output ${num}/${total}: Erase ALL text/letters/numbers/symbols cleanly from attached image ${offset + 1} (${sl.title}), keep framing, object, shadows, and texture 100% identical.`;
      })
      .join('\n');

    const prompt = [
      `BLUEPRINT STEP 2 — BATCH CLEAN PLATE TEXT REMOVAL (BATCH ${batchIndex}/${totalBatches} · SLIDES ${startNum}–${endNum} OF ${total}):`,
      `I have attached ${slice.length} finished Step-1 styled image(s) in order (${startNum} to ${endNum}). Process EVERY attached image individually in exact order and return ${slice.length} matching text-free Clean Plate images in ${ratio.id} aspect ratio.`,
      'STRICT RULES FOR EVERY IMAGE:\n1. Remove ALL text, letters, numbers, punctuation, symbols, watermarks, and typography completely.\n2. Seamlessly reconstruct and inpaint the exact underlying surface material, paper/packaging texture, ambient shadows, highlights, and lighting where the text used to sit.\n3. PIXEL-EXACT LOCK: Keep each image’s exact camera framing, crop, aspect ratio, mockup object position, surrounding props, color grading, and lighting 100% IDENTICAL to its source image. Do NOT mix, merge, swap, move, zoom, or restyle any image.',
      `BATCH CHECKLIST (OUTPUT IN THIS EXACT ORDER, LABELED IN TEXT/CAPTION OUTSIDE THE IMAGE):\n${checklist}`,
      `Final check: Output exactly ${slice.length} clean, text-free images sequentially (${startNum} -> ${endNum}) ready for immediate download.`
    ].join('\n\n');

    chunks.push({
      batchIndex,
      startSlide: start + 1,
      endSlide: end,
      label:
        size >= total
          ? `Semua (${startNum}–${endNum})`
          : `Batch ${batchIndex} (Slide ${startNum}–${endNum})`,
      prompt
    });
  }

  return chunks;
}

/**
 * BLUEPRINT WORKFLOW — OPTIONAL 1-STEP SHORTCUT:
 * Instructs Google Flow to use the attached B&W Blueprint ONLY as a spatial negative-space guide
 * and immediately output a text-free Clean Plate in 1 turn.
 */
export function buildBlueprint1StepDirectPrompt(
  slide: SlideConfig,
  index: number,
  total: number,
  globalMeta: DeckGlobalMeta,
  fontProfile?: DeckFontProfile
): string {
  const dna = GENRE_VISUAL_DNA[globalMeta.genre];
  const dnaBlock = buildLockedStyleDnaBlock(globalMeta, total, fontProfile);
  const ratio = ASPECT_RATIO_PRESETS[globalMeta.aspectRatio];
  const sc = slide.kind === 'mockup' ? MOCKUP_SCENARIOS[slide.mockup.scenarioId] : null;

  return [
    `BLUEPRINT 1-STEP DIRECT CLEAN PLATE [${getSlideNumberedFileTag(slide, index)} · ${ratio.id}]`,
    dnaBlock,
    `SPATIAL SAFE-ZONE GUIDE: Treat the black text regions in the attached white-and-black blueprint STRICTLY as invisible spatial placeholders showing where vector typography will be overlaid later.`,
    slide.kind === 'mockup' && sc
      ? `Build a photorealistic styled mockup (${sc.label}: ${sc.flowObjectPrompt}) whose blank unprinted surface sits precisely underneath those exact text placeholder zones.`
      : `Build a lively, richly styled studio backdrop (${dna.heroProps}) framing around those exact placeholder zones with balanced lighting and depth.`,
    `DO NOT render, copy, or paint ANY of the black text, letters, or numbers from the blueprint into the output image. Output a 100% clean, text-free background/blank mockup matching the exact ${ratio.id} framing.`
  ].join('\n\n');
}

/**
 * Optional direct image generation via Gemini API (ONLY invoked when user explicitly enables API Key in Settings).
 */
export async function generateSlideImageViaGeminiApi(opts: {
  apiKey: string;
  model: string;
  prompt: string;
}): Promise<string> {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    opts.model
  )}:generateContent?key=${encodeURIComponent(opts.apiKey)}`;

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: opts.prompt }] }],
      generationConfig: {
        responseModalities: ['TEXT', 'IMAGE']
      }
    })
  });

  if (!res.ok) {
    const errTxt = await res.text();
    throw new Error(`Gemini API HTTP ${res.status}: ${errTxt.slice(0, 220)}`);
  }

  const json = (await res.json()) as {
    candidates?: Array<{
      content?: {
        parts?: Array<{
          inlineData?: { mimeType?: string; data?: string };
        }>;
      };
    }>;
  };

  for (const cand of json.candidates || []) {
    for (const part of cand.content?.parts || []) {
      if (part.inlineData?.data) {
        const mime = part.inlineData.mimeType || 'image/png';
        return `data:${mime};base64,${part.inlineData.data}`;
      }
    }
  }
  throw new Error('Respons API tidak memuat data gambar. Pastikan model mendukung output IMAGE.');
}
