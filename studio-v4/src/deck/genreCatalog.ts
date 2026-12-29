import type {
  DeckFontProfile,
  DeckTemplatePreset,
  FontGenreId,
  FreeTextBlock,
  MockupBlendMode,
  PerspectiveQuad,
  SlideBackgroundConfig,
  SlideConfig,
  SlideKind,
  StudioBrandKit,
  TextEffectConfig
} from '../types/deck';

export interface MockupScenarioDef {
  id: string;
  label: string;
  categoryLabel: string;
  genres: FontGenreId[];
  surfaceLayout: 'centered' | 'editorial' | 'badge' | 'minimal';
  defaultBlend: MockupBlendMode;
  defaultQuad: PerspectiveQuad;
  sampleCopies: Array<{ headline: string; subheadline: string; badge: string }>;
  /** Detailed prompt instruction for Google Flow (strictly blank unprinted object!) */
  flowObjectPrompt: string;
}

export interface GenreDefinition {
  id: FontGenreId;
  label: string;
  shortDesc: string;
  defaultPairingFont: string;
  palette: {
    bgBase: string;
    bgSecondary: string;
    bgAccentGlow: string;
    ink: string;
    accent: string;
    secondary: string;
  };
  taglines: string[];
  editorialSamples: Array<{ headline: string; subheadline: string; badge: string }>;
  recommendedScenarios: string[];
  /** Art direction injected across Slides 1..N in Google Flow Master Prompt */
  flowArtDirection: string;
}

export const DEFAULT_CENTER_QUAD: PerspectiveQuad = [
  { x: 0.24, y: 0.20 },
  { x: 0.76, y: 0.20 },
  { x: 0.76, y: 0.80 },
  { x: 0.24, y: 0.80 }
];

export const WIDE_CARD_QUAD: PerspectiveQuad = [
  { x: 0.20, y: 0.25 },
  { x: 0.80, y: 0.25 },
  { x: 0.80, y: 0.75 },
  { x: 0.20, y: 0.75 }
];

export const TALL_POSTER_QUAD: PerspectiveQuad = [
  { x: 0.31, y: 0.13 },
  { x: 0.69, y: 0.13 },
  { x: 0.69, y: 0.87 },
  { x: 0.31, y: 0.87 }
];

export const MOCKUP_SCENARIOS: Record<string, MockupScenarioDef> = {
  'fashion-magazine': {
    id: 'fashion-magazine',
    label: 'Cover Majalah Fashion Editorial',
    categoryLabel: 'Editorial & Print',
    genres: ['luxury-serif', 'clean-sans', 'brutalist-display'],
    surfaceLayout: 'editorial',
    defaultBlend: 'multiply',
    defaultQuad: TALL_POSTER_QUAD,
    sampleCopies: [
      { headline: 'MAISON LUMIÈRE', subheadline: 'Autumn / Winter Haute Couture Issue · Paris & Milan', badge: 'ISSUE NO. 14 · ARCHIVE EDITION' },
      { headline: 'ATELIER VOGUE', subheadline: 'The New Architecture of Modern Silhouette & Form', badge: 'VOLUME IX · PRINT COLLECTOR' },
      { headline: 'VELVET & IVORY', subheadline: 'Curated Timeless Luxury & Botanical Sculpture', badge: 'LIMITED MONOGRAPH' }
    ],
    flowObjectPrompt:
      'Top-down flat-lay studio photograph of a blank unprinted matte cream luxury magazine cover resting on travertine marble stone with soft natural window shadow, completely empty blank cover surface in the center ready for masthead typography'
  },
  'perfume-bottle': {
    id: 'perfume-bottle',
    label: 'Botol Parfum & Skincare Minimalis',
    categoryLabel: 'Luxury Packaging',
    genres: ['luxury-serif', 'script-wedding', 'clean-sans'],
    surfaceLayout: 'minimal',
    defaultBlend: 'multiply',
    defaultQuad: [
      { x: 0.36, y: 0.34 },
      { x: 0.64, y: 0.34 },
      { x: 0.64, y: 0.72 },
      { x: 0.36, y: 0.72 }
    ],
    sampleCopies: [
      { headline: 'ÉCLAT NOIR', subheadline: 'Eau de Parfum · Botanical Bergamot & Ambergris · 100 ml', badge: 'GRASSE · FRANCE' },
      { headline: 'AURA SERUM', subheadline: 'Pure Ceramic Hydration Elixir · Organic Formulation', badge: 'LABORATOIRE BOTANIQUE' },
      { headline: 'SOLEIL BLANC', subheadline: 'Artisanal Essential Fragrance · Cold Pressed', badge: 'N° 05 EXTRAIT' }
    ],
    flowObjectPrompt:
      'Straight front-facing product photography of an amber glass luxury perfume bottle with a large flat blank unprinted textured cotton paper label centered facing the camera, warm sunlit travertine podium, zero text or marks on the label'
  },
  'boutique-hangtag': {
    id: 'boutique-hangtag',
    label: 'Hangtag & Box Butik Fashion',
    categoryLabel: 'Apparel & Branding',
    genres: ['luxury-serif', 'clean-sans', 'script-wedding'],
    surfaceLayout: 'centered',
    defaultBlend: 'multiply',
    defaultQuad: WIDE_CARD_QUAD,
    sampleCopies: [
      { headline: '{{fontName}}', subheadline: 'Handcrafted Italian Cashmere & Tailored Linen', badge: 'ATELIER COLLECTION · EST. {{year}}' },
      { headline: 'VALMONT STUDIO', subheadline: 'Sustainably Woven Garments · Made in Antwerp', badge: 'SIGNATURE LABEL' }
    ],
    flowObjectPrompt:
      'Top-down flat-lay macro photo of a large rectangular blank unprinted charcoal cotton clothing hangtag with silk ribbon resting on folded beige linen fabric, completely empty surface in the center'
  },
  'wedding-invitation': {
    id: 'wedding-invitation',
    label: 'Undangan Pernikahan (Flat-Lay)',
    categoryLabel: 'Stationery & Event',
    genres: ['script-wedding', 'luxury-serif'],
    surfaceLayout: 'centered',
    defaultBlend: 'multiply',
    defaultQuad: TALL_POSTER_QUAD,
    sampleCopies: [
      { headline: 'Clara & Julian', subheadline: 'Together with their families invite you to celebrate their marriage · Villa Como, Italy', badge: 'SATURDAY · OCTOBER 18' },
      { headline: 'Amélie & Laurent', subheadline: 'An Intimate Evening of Dinner & Dancing in Provence', badge: 'CHÂTEAU DE SAINT-RÉMY' },
      { headline: 'Sofia & Matteo', subheadline: 'Save The Date · Sunset Garden Ceremony', badge: 'FLORENCE · TUSCANY' }
    ],
    flowObjectPrompt:
      'Top-down flat-lay bridal stationery photograph of a blank unprinted deckle-edge handmade cotton paper card centered on soft silk cloth, surrounded at the outer edges by dried white olive twigs and soft sunlight shadows, 100% empty blank card surface'
  },
  'fine-dining-menu': {
    id: 'fine-dining-menu',
    label: 'Kartu Menu Fine Dining & Bistro',
    categoryLabel: 'Hospitality',
    genres: ['script-wedding', 'luxury-serif', 'retro-vintage'],
    surfaceLayout: 'editorial',
    defaultBlend: 'multiply',
    defaultQuad: TALL_POSTER_QUAD,
    sampleCopies: [
      { headline: 'Le Jardin Secret', subheadline: 'Tasting Menu · Autumn Truffle, Wild Sea Bass & Artisanal Pastry', badge: 'CHEF TABLE · PARIS' },
      { headline: 'Osteria Antica', subheadline: 'Handmade Pasta, Wood-Fired Sourdough & Cellar Reserve', badge: 'DEGUSTAZIONE' }
    ],
    flowObjectPrompt:
      'Top-down flat-lay photograph of a blank unprinted warm ivory textured paper menu card resting centered on a dark walnut dining table beside subtle crystal glass reflections, completely empty menu paper'
  },
  'coffee-pouch': {
    id: 'coffee-pouch',
    label: 'Kemasan Kopi Artisan (Coffee Bag)',
    categoryLabel: 'F&B Packaging',
    genres: ['retro-vintage', 'clean-sans', 'brutalist-display', 'playful-kids'],
    surfaceLayout: 'badge',
    defaultBlend: 'multiply',
    defaultQuad: [
      { x: 0.33, y: 0.24 },
      { x: 0.67, y: 0.24 },
      { x: 0.67, y: 0.78 },
      { x: 0.33, y: 0.78 }
    ],
    sampleCopies: [
      { headline: 'GOLDEN ROAST', subheadline: 'Single Origin Ethiopian Yirgacheffe · Whole Bean 250g', badge: 'SMALL BATCH ROASTERY · EST. 1974' },
      { headline: 'MORNING RITUAL', subheadline: 'Notes of Dark Cacao, Toasted Hazelnut & Wild Honey', badge: '100% HIGHLAND ARABICA' },
      { headline: 'VELVET ESPRESSO', subheadline: 'Medium-Dark Drum Roasted Specialty Coffee', badge: 'ARTISAN RESERVE' }
    ],
    flowObjectPrompt:
      'Straight front-facing studio product photo of a standing matte kraft cream coffee pouch bag with a completely blank unprinted front surface centered in frame, scattered roasted coffee beans at the base, warm moody studio light, zero text'
  },
  'vinyl-cover': {
    id: 'vinyl-cover',
    label: 'Vinyl Record Album Cover',
    categoryLabel: 'Music & Culture',
    genres: ['retro-vintage', 'street-horror', 'techno-scifi', 'brutalist-display'],
    surfaceLayout: 'editorial',
    defaultBlend: 'screen',
    defaultQuad: [
      { x: 0.25, y: 0.16 },
      { x: 0.71, y: 0.16 },
      { x: 0.71, y: 0.84 },
      { x: 0.25, y: 0.84 }
    ],
    sampleCopies: [
      { headline: 'MIDNIGHT ECHOES', subheadline: 'Analog Synthesizer Sessions & Late Night Grooves', badge: '33 RPM STEREO · LIMITED VINYL LP' },
      { headline: 'CRIMSON HORIZON', subheadline: 'Recorded Live at Underground Soundtracks Studio', badge: 'DELUXE GATEFOLD EDITION' },
      { headline: 'SOLAR DRIFT', subheadline: 'Instrumental Psychedelic Soul & Heavy Drums', badge: 'SIDE A / SIDE B' }
    ],
    flowObjectPrompt:
      'Top-down flat-lay studio photo of a square matte dark textured blank unprinted vinyl record jacket sleeve centered in frame with a black vinyl disc peeking slightly from the right edge, moody dramatic rim light, strictly no text on sleeve'
  },
  'esport-jersey': {
    id: 'esport-jersey',
    label: 'Poster Gaming, Sci-Fi & Esport',
    categoryLabel: 'Gaming & Sci-Fi',
    genres: ['techno-scifi', 'street-horror', 'brutalist-display'],
    surfaceLayout: 'centered',
    defaultBlend: 'screen',
    defaultQuad: DEFAULT_CENTER_QUAD,
    sampleCopies: [
      { headline: 'CYBER OVERDRIVE', subheadline: 'Tactical Mecha Championship · Global Arena Finals 2099', badge: 'PROTOCOL // ZERO-LATENCY' },
      { headline: 'HYPERION PRIME', subheadline: 'Next-Gen Orbital Combat Simulation & Neural Interface', badge: 'SYSTEM ONLINE · BUILD 4.2' },
      { headline: 'PHANTOM SQUAD', subheadline: 'World Invitational Masters · Tokyo Cyber Dome', badge: 'CHAMPIONSHIP SERIES' }
    ],
    flowObjectPrompt:
      'Front-facing futuristic dark brushed titanium metal display frame in a neon-lit cyberpunk tech Hangar with subtle cyan and amber rim lighting, large clean dark empty matte center panel with zero text or symbols'
  },
  'energy-can': {
    id: 'energy-can',
    label: 'Kaleng Minuman Soda / Energy Drink',
    categoryLabel: 'Beverage Packaging',
    genres: ['techno-scifi', 'playful-kids', 'retro-vintage', 'street-horror'],
    surfaceLayout: 'badge',
    defaultBlend: 'multiply',
    defaultQuad: [
      { x: 0.36, y: 0.22 },
      { x: 0.64, y: 0.22 },
      { x: 0.64, y: 0.80 },
      { x: 0.36, y: 0.80 }
    ],
    sampleCopies: [
      { headline: 'VOLT SURGE', subheadline: 'Zero Sugar Sparkling Citrus & Electrolytes · 330 ml', badge: 'HIGH VOLTAGE REFRESHMENT' },
      { headline: 'SUNNY POP!', subheadline: 'Organic Tropical Mango & Passionfruit Craft Soda', badge: 'REAL FRUITSPARK' },
      { headline: 'NITRO COLD', subheadline: 'Sparkling Botanical Tonic & Adaptogen Fuel', badge: 'ICE COLD SERVE' }
    ],
    flowObjectPrompt:
      'Straight front-facing commercial studio shot of a sleek matte aluminum beverage can with tiny water condensation droplets at the edges and a clean blank unprinted center body facing camera, dramatic studio rim light, strictly no text or logo'
  },
  'thriller-poster': {
    id: 'thriller-poster',
    label: 'Poster Film Cinema / Konser Gelap',
    categoryLabel: 'Entertainment & Poster',
    genres: ['street-horror', 'techno-scifi', 'luxury-serif', 'brutalist-display'],
    surfaceLayout: 'centered',
    defaultBlend: 'screen',
    defaultQuad: TALL_POSTER_QUAD,
    sampleCopies: [
      { headline: 'SHADOW OF RAVEN', subheadline: 'A Psychological Cinema Experience · In Select Theaters Autumn', badge: 'DIRECTED BY STUDIO NOIR' },
      { headline: 'IRON SANCTUARY', subheadline: 'World Tour Live · Heavy Sound & Visual Ritual', badge: 'ONE NIGHT ONLY' },
      { headline: 'SILENT ECLIPSE', subheadline: 'Every Secret Leaves an Echo in the Fog', badge: 'OFFICIAL FESTIVAL SELECTION' }
    ],
    flowObjectPrompt:
      'Front-facing urban glass lightbox movie poster frame mounted on a dark wet concrete wall at night with atmospheric mist at the edges, inside the frame is a dark moody distressed texture with large empty center negative space and zero text'
  },
  'streetwear-hoodie': {
    id: 'streetwear-hoodie',
    label: 'Apparel Kaos / Hoodie Streetwear',
    categoryLabel: 'Merchandise & Fashion',
    genres: ['street-horror', 'retro-vintage', 'brutalist-display', 'playful-kids'],
    surfaceLayout: 'centered',
    defaultBlend: 'screen',
    defaultQuad: [
      { x: 0.33, y: 0.28 },
      { x: 0.67, y: 0.28 },
      { x: 0.67, y: 0.72 },
      { x: 0.33, y: 0.72 }
    ],
    sampleCopies: [
      { headline: 'URBAN RIOT', subheadline: 'Heavyweight 480GSM Cotton Garment · Tokyo / London', badge: 'CAPSULE DROP 04' },
      { headline: 'NOCTURNE CLUB', subheadline: 'Independent Underground Collective · Limited Edition', badge: 'AUTHENTIC STREETWEAR' }
    ],
    flowObjectPrompt:
      'Top-down flat-lay studio photograph of a heavyweight washed charcoal black cotton streetwear t-shirt laid flat and smooth, large clean blank unprinted chest print area in the center, natural fabric texture, zero graphics or text'
  },
  'kids-snack-box': {
    id: 'kids-snack-box',
    label: 'Kemasan Sereal / Snack & Cokelat Ceria',
    categoryLabel: 'Playful Packaging',
    genres: ['playful-kids', 'retro-vintage'],
    surfaceLayout: 'badge',
    defaultBlend: 'multiply',
    defaultQuad: [
      { x: 0.31, y: 0.18 },
      { x: 0.69, y: 0.18 },
      { x: 0.69, y: 0.82 },
      { x: 0.31, y: 0.82 }
    ],
    sampleCopies: [
      { headline: 'CRUNCHY BERRY!', subheadline: 'Honey Oat Loops & Real Strawberry Pops · Net Wt 350g', badge: 'YUMMY BREAKFAST CLUB' },
      { headline: 'HAPPY CHOCO', subheadline: 'Creamy Milk Chocolate Wafers with Crispy Hazelnut', badge: '100% FUN SNACK' },
      { headline: 'DOODLE POPS', subheadline: 'Fruity Gummy Stars & Rainbow Marshmallow Bites', badge: 'PARTY PACK' }
    ],
    flowObjectPrompt:
      'Straight front-facing studio product shot of a bright cheerful pastel yellow blank unprinted cardboard cereal snack box standing on a colorful pastel tabletop, completely clean empty front panel with zero text or characters'
  },
  'storybook-cover': {
    id: 'storybook-cover',
    label: 'Cover Buku Cerita / Novel Ilustrasi',
    categoryLabel: 'Publishing',
    genres: ['playful-kids', 'luxury-serif', 'retro-vintage', 'script-wedding'],
    surfaceLayout: 'centered',
    defaultBlend: 'multiply',
    defaultQuad: TALL_POSTER_QUAD,
    sampleCopies: [
      { headline: 'THE LITTLE CLOUD', subheadline: 'Whimsical Bedtime Adventures Across the Starry Sky', badge: 'ILLUSTRATED HARDCOVER' },
      { headline: 'SECRET GARDENIA', subheadline: 'Tales of Wonder, Friendship & Magic Lanterns', badge: 'COLLECTOR BOOK EDITION' }
    ],
    flowObjectPrompt:
      'Top-down flat-lay studio photograph of a hardcover book with a blank unprinted warm cream cloth-bound cover framed by subtle botanical border accents at the outer corners, large clean empty center area, no text'
  },
  'modern-business-card': {
    id: 'modern-business-card',
    label: 'Kartu Nama Studio Modern',
    categoryLabel: 'Corporate & Identity',
    genres: ['clean-sans', 'luxury-serif', 'brutalist-display'],
    surfaceLayout: 'minimal',
    defaultBlend: 'multiply',
    defaultQuad: WIDE_CARD_QUAD,
    sampleCopies: [
      { headline: '{{fontName}}', subheadline: 'Creative Direction & Brand Architecture · {{studioName}}', badge: 'ZÜRICH · TOKYO · NEW YORK' },
      { headline: 'NORDIC FORMA', subheadline: 'Industrial Design & Spatial Typography Practice', badge: 'STUDIO@FORMA.DESIGN' }
    ],
    flowObjectPrompt:
      'Top-down flat-lay macro studio photo of a thick architectural matte off-white cotton business card centered cleanly on a dark slate stone surface with soft directional architectural shadow, 100% blank unprinted card'
  },
  'web-hero-ui': {
    id: 'web-hero-ui',
    label: 'Tampilan Hero Website / Digital App',
    categoryLabel: 'Digital & UI',
    genres: ['clean-sans', 'techno-scifi', 'brutalist-display', 'luxury-serif'],
    surfaceLayout: 'editorial',
    defaultBlend: 'source-over',
    defaultQuad: [
      { x: 0.16, y: 0.18 },
      { x: 0.84, y: 0.18 },
      { x: 0.84, y: 0.82 },
      { x: 0.16, y: 0.82 }
    ],
    sampleCopies: [
      { headline: 'Design Beyond Limits', subheadline: 'Next-generation creative infrastructure crafted for modern visual teams.', badge: 'PRODUCT LAUNCH · V4.0' },
      { headline: 'Future of Digital Craft', subheadline: 'Precision typography & seamless workflow for global brands.', badge: 'CREATIVE STUDIO PLATFORM' }
    ],
    flowObjectPrompt:
      'Front-facing minimal aluminum laptop / studio monitor screen frame in a clean sunlit Scandinavian desk setup, displaying a smooth dark abstract gradient wallpaper on screen with zero UI text or icons'
  },
  'exhibition-poster': {
    id: 'exhibition-poster',
    label: 'Poster Galeri Seni & Pameran',
    categoryLabel: 'Art & Exhibition',
    genres: ['brutalist-display', 'clean-sans', 'luxury-serif', 'retro-vintage'],
    surfaceLayout: 'editorial',
    defaultBlend: 'multiply',
    defaultQuad: TALL_POSTER_QUAD,
    sampleCopies: [
      { headline: 'FORMA BRUTAL', subheadline: 'International Contemporary Sculpture & Kinetic Light Biennale', badge: 'KUNSTHALLE · BERLIN' },
      { headline: 'CHROMATIC SPACE', subheadline: 'Monographs on Modernist Architecture & Typography', badge: 'GALLERY EXHIBITION' }
    ],
    flowObjectPrompt:
      'Straight front-facing museum gallery shot of a large framed blank unprinted textured archival off-white poster hanging centered on a minimalist concrete gallery wall with soft museum track lighting, zero text'
  }
};

export const GENRE_CATALOG: Record<FontGenreId, GenreDefinition> = {
  'luxury-serif': {
    id: 'luxury-serif',
    label: 'Luxury & Editorial Serif',
    shortDesc: 'Mewah, kontras elegan, cocok untuk fashion, parfum, majalah, & butik.',
    defaultPairingFont: 'Plus Jakarta Sans',
    palette: {
      bgBase: '#161311',
      bgSecondary: '#2a231d',
      bgAccentGlow: '#c9a46a',
      ink: '#f7f1e5',
      accent: '#d4af72',
      secondary: '#cbbba3'
    },
    taglines: [
      'Modern High-Contrast Editorial Serif',
      'Timeless Luxury & Haute Couture Typeface',
      'Refined Contemporary Display Serif',
      'Bespoke Fashion & Monograph Serif'
    ],
    editorialSamples: [
      {
        headline: 'Elegance in Every Curve',
        subheadline: 'Crafted with delicate hairline serifs and sculptural proportions for luxury branding, editorial mastheads, and timeless packaging.',
        badge: 'EDITORIAL SPECIMEN · HIGH CONTRAST'
      },
      {
        headline: 'La Maison de Couture',
        subheadline: 'Where classical Roman proportions meet modern Parisian minimalism in effortless harmony.',
        badge: 'ARCHIVE COLLECTION'
      }
    ],
    recommendedScenarios: ['fashion-magazine', 'perfume-bottle', 'boutique-hangtag', 'exhibition-poster'],
    flowArtDirection:
      'Luxury Parisian editorial aesthetic, warm espresso charcoal and champagne ivory travertine stone textures, subtle golden-hour architectural window shadows, refined minimalist high-fashion mood'
  },
  'clean-sans': {
    id: 'clean-sans',
    label: 'Modern Minimal & Clean Sans',
    shortDesc: 'Bersih, arsitektural, cocok untuk branding korporat, UI web, & desain Swiss.',
    defaultPairingFont: 'Lora',
    palette: {
      bgBase: '#0f172a',
      bgSecondary: '#1e293b',
      bgAccentGlow: '#38bdf8',
      ink: '#f8fafc',
      accent: '#38bdf8',
      secondary: '#94a3b8'
    },
    taglines: [
      'Architectural Geometric Sans-Serif',
      'Precision Grotesque for Modern Brands',
      'Clean Versatile Identity Typeface',
      'Contemporary Neo-Grotesque Display & Text'
    ],
    editorialSamples: [
      {
        headline: 'Clarity Meets Precision',
        subheadline: 'Engineered with balanced apertures and optical kerning for digital products, corporate identities, and architectural signage.',
        badge: 'SWISS GRID PRECISION'
      },
      {
        headline: 'Form Follows Function',
        subheadline: 'Uncluttered geometry designed to communicate effortlessly from micro UI labels to monumental billboards.',
        badge: 'DESIGN SYSTEM READY'
      }
    ],
    recommendedScenarios: ['modern-business-card', 'web-hero-ui', 'exhibition-poster', 'coffee-pouch'],
    flowArtDirection:
      'Minimalist Scandinavian & Swiss architectural studio aesthetic, brushed aluminum, matte slate concrete and soft diffused daylight, ultra-clean modern design mood'
  },
  'techno-scifi': {
    id: 'techno-scifi',
    label: 'Techno, Gaming & Cyberpunk',
    shortDesc: 'Futuristik, tajam, bertenaga, cocok untuk esport, game sci-fi, & hardware.',
    defaultPairingFont: 'Space Grotesk',
    palette: {
      bgBase: '#070b14',
      bgSecondary: '#111c33',
      bgAccentGlow: '#22d3ee',
      ink: '#f0fdfa',
      accent: '#22d3ee',
      secondary: '#7dd3fc'
    },
    taglines: [
      'Futuristic Sci-Fi & Mecha Display Font',
      'Cyberpunk Tactical Gaming Typeface',
      'High-Velocity Esport & HUD Display',
      'Next-Gen Industrial Tech Lettering'
    ],
    editorialSamples: [
      {
        headline: 'NEURAL VELOCITY',
        subheadline: 'Razor-sharp chamfers and aerodynamic geometry built for AAA game titles, motorsport liveries, and sci-fi cinema.',
        badge: 'SYSTEM CORE // CYBERNETIC'
      },
      {
        headline: 'ORBITAL COMMAND',
        subheadline: 'Engineered for maximum impact across futuristic interfaces, esport tournaments, and hardware packaging.',
        badge: 'SECTOR 09 · ONLINE'
      }
    ],
    recommendedScenarios: ['esport-jersey', 'energy-can', 'vinyl-cover', 'web-hero-ui'],
    flowArtDirection:
      'Futuristic sci-fi dark anodized titanium and matte carbon surfaces with subtle cyan and electric amber rim lighting, sleek high-tech studio atmosphere'
  },
  'retro-vintage': {
    id: 'retro-vintage',
    label: 'Retro, Vintage & Artisan',
    shortDesc: 'Hangat, berkarakter klasik 70s/heritage, cocok untuk kopi, vinyl, & apparel.',
    defaultPairingFont: 'DM Sans',
    palette: {
      bgBase: '#231914',
      bgSecondary: '#3b281e',
      bgAccentGlow: '#f59e0b',
      ink: '#fbf3e4',
      accent: '#f59e0b',
      secondary: '#d6bfa3'
    },
    taglines: [
      'Heritage Artisan & Vintage Display Font',
      '70s Groovy Nostalgic Typeface',
      'Handcrafted Classic Label & Poster Font',
      'Warm Retro Sign-Painting Display'
    ],
    editorialSamples: [
      {
        headline: 'Golden Hour Heritage',
        subheadline: 'Inspired by classic vinyl sleeves, craft roasteries, and timeless mid-century sign painting with rich organic warmth.',
        badge: 'AUTHENTIC HERITAGE · EST. 1974'
      },
      {
        headline: 'Soulful Analog Craft',
        subheadline: 'Bold nostalgic curves that bring instant character to packaging, badges, posters, and apparel.',
        badge: 'ANALOG ARCHIVE'
      }
    ],
    recommendedScenarios: ['coffee-pouch', 'vinyl-cover', 'streetwear-hoodie', 'fine-dining-menu'],
    flowArtDirection:
      'Warm nostalgic 1970s analog studio aesthetic, rich espresso brown, burnt ochre and warm cream archival paper textures with subtle film grain and golden sunlight'
  },
  'script-wedding': {
    id: 'script-wedding',
    label: 'Script, Calligraphy & Wedding',
    shortDesc: 'Romantis, mengalir organik, cocok untuk undangan, tanda tangan, & kosmetik.',
    defaultPairingFont: 'Cormorant Garamond',
    palette: {
      bgBase: '#f6f1eb',
      bgSecondary: '#ebe1d5',
      bgAccentGlow: '#c29979',
      ink: '#2b221e',
      accent: '#9f6f4e',
      secondary: '#6b5a50'
    },
    taglines: [
      'Romantic Hand-Lettered Calligraphy Script',
      'Bespoke Bridal & Signature Typeface',
      'Fluid Modern Botanical Script Font',
      'Expressive Artisanal Brush & Ink Script'
    ],
    editorialSamples: [
      {
        headline: 'Poetry in Motion',
        subheadline: 'Graceful flowing strokes and natural ligatures crafted for wedding stationery, boutique logos, and heartfelt editorial stories.',
        badge: 'HANDCRAFTED CALLIGRAPHY'
      },
      {
        headline: 'Forever & Always',
        subheadline: 'Every letter dances with authentic pen-and-ink warmth for unforgettable invitations and luxury packaging.',
        badge: 'BRIDAL SUITE EDITION'
      }
    ],
    recommendedScenarios: ['wedding-invitation', 'perfume-bottle', 'fine-dining-menu', 'boutique-hangtag'],
    flowArtDirection:
      'Soft romantic bridal & botanical atelier aesthetic, warm handmade cotton linen paper, travertine cream tones, delicate dappled olive-leaf sunlight shadows, airy elegant mood'
  },
  'street-horror': {
    id: 'street-horror',
    label: 'Streetwear, Dark, Metal & Thriller',
    shortDesc: 'Gelap, ekspresif, edgy, cocok untuk poster film, album musik, & streetwear.',
    defaultPairingFont: 'Montserrat',
    palette: {
      bgBase: '#0b0a0d',
      bgSecondary: '#1c1720',
      bgAccentGlow: '#e11d48',
      ink: '#f5f5f4',
      accent: '#f43f5e',
      secondary: '#a8a29e'
    },
    taglines: [
      'Dark Underground & Street Display Font',
      'Cinematic Thriller & Heavy Music Typeface',
      'Raw Urban Grunge & Apparel Lettering',
      'Edgy Gothic & Subculture Poster Font'
    ],
    editorialSamples: [
      {
        headline: 'UNLEASH THE NIGHT',
        subheadline: 'Raw unapologetic energy forged for cinema posters, underground vinyl releases, and heavyweight streetwear capsules.',
        badge: 'UNDERGROUND ARCHIVE'
      },
      {
        headline: 'ECHOES IN THE DARK',
        subheadline: 'Commanding presence and fierce silhouettes that cut straight through the noise.',
        badge: 'MIDNIGHT EDITION'
      }
    ],
    recommendedScenarios: ['thriller-poster', 'streetwear-hoodie', 'vinyl-cover', 'energy-can'],
    flowArtDirection:
      'Dark cinematic moody underground aesthetic, charcoal concrete, subtle crimson and silver rim lighting, dramatic mist and distressed matte textures'
  },
  'playful-kids': {
    id: 'playful-kids',
    label: 'Playful, Chubby, Kids & Comic',
    shortDesc: 'Ceria, membulat ramah, cocok untuk kemasan snack, buku anak, & merchandise.',
    defaultPairingFont: 'Plus Jakarta Sans',
    palette: {
      bgBase: '#fff8eb',
      bgSecondary: '#fde8c8',
      bgAccentGlow: '#fb7185',
      ink: '#291d36',
      accent: '#f43f5e',
      secondary: '#6b537d'
    },
    taglines: [
      'Cheerful Chubby & Playful Display Font',
      'Whimsical Kids, Snack & Cartoon Typeface',
      'Bouncy Joyful Packaging & Sticker Font',
      'Friendly Handcrafted Bubble Display'
    ],
    editorialSamples: [
      {
        headline: 'BIG SMILES & MAGIC!',
        subheadline: 'Bouncy, lovable letterforms bursting with joy for snack packaging, children’s storybooks, stickers, and playful branding.',
        badge: '100% FUN & BOUNCY'
      },
      {
        headline: 'SWEET DAYDREAMS',
        subheadline: 'Soft rounded corners and upbeat rhythm that make every headline pop off the shelf.',
        badge: 'PLAYFUL CREATIVE KIT'
      }
    ],
    recommendedScenarios: ['kids-snack-box', 'storybook-cover', 'energy-can', 'streetwear-hoodie'],
    flowArtDirection:
      'Bright cheerful pastel studio aesthetic, warm cream, soft butter yellow, coral peach and sky blue smooth matte surfaces with soft joyful studio lighting'
  },
  'brutalist-display': {
    id: 'brutalist-display',
    label: 'Neo-Brutalist & Poster Display',
    shortDesc: 'Eksperimental, kontemporer berani, cocok untuk galeri seni, poster, & brand kreatif.',
    defaultPairingFont: 'Space Grotesk',
    palette: {
      bgBase: '#121316',
      bgSecondary: '#22242a',
      bgAccentGlow: '#a3e635',
      ink: '#f4f4f5',
      accent: '#bef264',
      secondary: '#a1a1aa'
    },
    taglines: [
      'Avant-Garde Neo-Brutalist Display Font',
      'Contemporary Art & Poster Typeface',
      'Bold Experimental Graphic Identity Font',
      'Kinetic Editorial & Cultural Display'
    ],
    editorialSamples: [
      {
        headline: 'RADICAL TYPOGRAPHY',
        subheadline: 'Unconventional proportions and fearless geometry tailored for cultural institutions, festival posters, and avant-garde brands.',
        badge: 'CONTEMPORARY GRAPHIC LAB'
      },
      {
        headline: 'NEW VISUAL ORDER',
        subheadline: 'Designed to turn every headline into an unmistakable visual landmark.',
        badge: 'EXHIBITION SERIES'
      }
    ],
    recommendedScenarios: ['exhibition-poster', 'vinyl-cover', 'fashion-magazine', 'web-hero-ui'],
    flowArtDirection:
      'Contemporary neo-brutalist design gallery aesthetic, raw architectural concrete, matte obsidian, subtle acid-lime or chrome studio accents, bold high-contrast gallery lighting'
  }
};

export function createDefaultTextEffects(genre: FontGenreId, kind: SlideKind): TextEffectConfig {
  const isCover = kind === 'cover';
  const isRetro = genre === 'retro-vintage' || genre === 'playful-kids';
  const isTech = genre === 'techno-scifi';
  const isLuxury = genre === 'luxury-serif';

  return {
    fillMode: isCover && isLuxury ? 'foil-gold' : 'solid',
    gradientEndColor: GENRE_CATALOG[genre].palette.accent,
    gradientAngleDeg: 135,
    outlineWidth: 0,
    outlineColor: '#000000',
    outlineOnly: false,
    softShadow: isCover || kind === 'thankyou',
    softShadowBlur: isTech ? 22 : 16,
    softShadowOffsetX: 0,
    softShadowOffsetY: 8,
    softShadowColor: isTech ? GENRE_CATALOG[genre].palette.accent : '#000000',
    softShadowOpacity: isTech ? 0.42 : 0.32,
    retroShadow: isCover && isRetro,
    retroDepth: isRetro ? 8 : 6,
    retroAngleDeg: 45,
    retroColor: genre === 'playful-kids' ? '#fb7185' : '#92400e',
    skewXDeg: 0,
    skewYDeg: 0,
    waveAmp: 0,
    waveFreq: 1.5,
    wavePhaseDeg: 0,
    arcBend: 0,
    trackingUnits: isLuxury ? 20 : 0,
    scaleMultiplier: 1
  };
}

export function createDefaultBackground(genre: FontGenreId, variant: number, calmCenter = false): SlideBackgroundConfig {
  const pal = GENRE_CATALOG[genre].palette;
  return {
    source: 'procedural',
    proceduralVariant: variant,
    bgBaseColor: pal.bgBase,
    bgSecondaryColor: pal.bgSecondary,
    bgAccentGlow: pal.bgAccentGlow,
    imageDataUrl: null,
    imageName: null,
    panX: 0,
    panY: 0,
    zoom: 1,
    dimAmount: 0,
    blurPx: 0,
    lightingOverlay: calmCenter
      ? 'paper-grain'
      : genre === 'script-wedding' || genre === 'luxury-serif'
        ? 'palm-leaf'
        : 'vignette',
    lightingIntensity: calmCenter ? 0.18 : 0.28
  };
}

let slideUidCounter = 1;
function makeSlideId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${slideUidCounter++}`;
}

export function createSingleSlide(
  kind: SlideKind,
  genre: FontGenreId,
  variantIdx: number,
  options?: { scenarioId?: string; fontProfile?: DeckFontProfile; brandKit?: StudioBrandKit }
): SlideConfig {
  const gDef = GENRE_CATALOG[genre];
  const pal = gDef.palette;
  const scenarioId = options?.scenarioId || gDef.recommendedScenarios[0] || 'fashion-magazine';
  const scenario = MOCKUP_SCENARIOS[scenarioId] || MOCKUP_SCENARIOS['fashion-magazine'];
  const copy0 = scenario.sampleCopies[0];
  const edSample = gDef.editorialSamples[variantIdx % gDef.editorialSamples.length];
  const calmCenter =
    kind === 'charset' ||
    kind === 'numsym' ||
    kind === 'numsym-liga' ||
    kind === 'ligatures' ||
    kind === 'multilingual';

  let title = 'Slide';
  let headline = '{{fontName}}';
  let subheadline = '{{tagline}}';
  let badgeText = 'BY {{studioName}}';

  switch (kind) {
    case 'blank':
      title = 'Slide Kosong (Bebas)';
      headline = '';
      subheadline = '';
      badgeText = '';
      break;
    case 'cover':
      title = 'Hero Cover';
      headline = '{{fontName}}';
      subheadline = '{{tagline}}';
      badgeText = 'BY {{studioName}} · {{year}}';
      break;
    case 'editorial':
      title = variantIdx === 1 ? 'Editorial Display' : 'Typography Quote';
      headline = edSample.headline;
      subheadline = edSample.subheadline;
      badgeText = edSample.badge;
      break;
    case 'mockup':
      title = `Mockup: ${scenario.label}`;
      headline = copy0.headline;
      subheadline = copy0.subheadline;
      badgeText = copy0.badge;
      break;
    case 'charset':
      title = 'Uppercase & Lowercase (A–Z, a–z)';
      headline = 'CHARACTER SET';
      subheadline = 'Complete Uppercase A–Z & Lowercase a–z Glyphs';
      badgeText = '{{fontName}} · GLYPH OVERVIEW';
      break;
    case 'numsym':
      title = 'Numerals & Symbols';
      headline = 'NUMERALS & SYMBOLS';
      subheadline = 'Proportional Figures 0–9 & Essential Punctuation';
      badgeText = '{{fontName}} · FIGURES & PUNCTUATION';
      break;
    case 'numsym-liga':
      title = 'Numbers, Symbols, Currency & Ligatures';
      headline = 'NUMBERS, CURRENCY & LIGATURES';
      subheadline = '0–9 Figures · Punctuation · Global Currencies · OpenType Ligatures';
      badgeText = '{{fontName}} · COMPLETE GLYPH SUITE';
      break;
    case 'ligatures':
      title = 'OpenType Ligatures';
      headline = 'OPENTYPE LIGATURES';
      subheadline = 'Seamless Custom Letter Combinations (GSUB liga)';
      badgeText = '{{fontName}} · SMART LIGATURES';
      break;
    case 'multilingual':
      title = 'Multilingual Support';
      headline = 'MULTILINGUAL SUPPORT';
      subheadline = options?.fontProfile?.supportedLanguages?.length
        ? `Supports ${options.fontProfile.supportedLanguages.length}+ International Latin Languages`
        : 'International Accented Characters & Global Latin Coverage';
      badgeText = '{{fontName}} · GLOBAL READY';
      break;
    case 'thankyou':
      title = 'Thank You Card';
      headline = 'Thank You';
      subheadline = '{{fontName}} · Crafted by {{studioName}}';
      badgeText = options?.brandKit?.studioFooter || 'OTF · TTF · WOFF · COMMERCIAL READY';
      break;
  }

  return {
    id: makeSlideId(kind),
    kind,
    title,
    showHeaderBar: false,
    headline,
    subheadline,
    badgeText,
    inkColor: pal.ink,
    accentColor: pal.accent,
    secondaryColor: pal.secondary,
    highlightLigatures: true,
    ligatureHighlightColor: pal.accent,
    textEffects: createDefaultTextEffects(genre, kind),
    background: createDefaultBackground(genre, variantIdx, calmCenter),
    mockup: {
      scenarioId,
      usePerspective: false,
      quad: scenario.defaultQuad.map(p => ({ ...p })) as PerspectiveQuad,
      blendMode: scenario.defaultBlend,
      surfaceOpacity: 0.96,
      surfaceLayout: scenario.surfaceLayout,
      showBorderFrame: scenario.surfaceLayout === 'badge' || scenario.surfaceLayout === 'editorial'
    }
  };
}

export function createFreeTextBlock(
  preset: 'slogan' | 'kicker' | 'quote' | 'display' | 'credit',
  index = 1
): FreeTextBlock {
  const id = `blk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  switch (preset) {
    case 'display':
      return {
        id,
        label: `Judul Tambahan #${index}`,
        text: 'TIMELESS FORM',
        fontRole: 'primary',
        x: 0.5,
        y: 0.28,
        fontSizePct: 8.5,
        align: 'center',
        colorRole: 'ink',
        customColor: '#ffffff',
        rotationDeg: 0,
        useEffects: true,
        uppercase: false,
        lineHeight: 1.15
      };
    case 'kicker':
      return {
        id,
        label: `Label / Kicker #${index}`,
        text: 'EDITION {{year}} · {{studioName}}',
        fontRole: 'pairing',
        x: 0.5,
        y: 0.20,
        fontSizePct: 1.9,
        align: 'center',
        colorRole: 'accent',
        customColor: '#fbbf24',
        rotationDeg: 0,
        useEffects: false,
        uppercase: true,
        lineHeight: 1.35
      };
    case 'quote':
      return {
        id,
        label: `Quote / Deskripsi #${index}`,
        text: 'Crafted with balanced proportions and expressive character\nfor editorial headlines, packaging & brand identity.',
        fontRole: 'pairing',
        x: 0.5,
        y: 0.78,
        fontSizePct: 2.1,
        align: 'center',
        colorRole: 'secondary',
        customColor: '#cbd5e1',
        rotationDeg: 0,
        useEffects: false,
        uppercase: false,
        lineHeight: 1.45
      };
    case 'credit':
      return {
        id,
        label: `Credit / Lokasi #${index}`,
        text: 'PARIS · TOKYO · JAKARTA',
        fontRole: 'pairing',
        x: 0.5,
        y: 0.90,
        fontSizePct: 1.65,
        align: 'center',
        colorRole: 'secondary',
        customColor: '#94a3b8',
        rotationDeg: 0,
        useEffects: false,
        uppercase: true,
        lineHeight: 1.3
      };
    default:
      return {
        id,
        label: `Slogan Tambahan #${index}`,
        text: 'Designed to stand out at every scale.',
        fontRole: 'pairing',
        x: 0.5,
        y: 0.76,
        fontSizePct: 2.4,
        align: 'center',
        colorRole: 'accent',
        customColor: '#38bdf8',
        rotationDeg: 0,
        useEffects: false,
        uppercase: false,
        lineHeight: 1.4
      };
  }
}

export function createCompact7DeckSlides(
  genre: FontGenreId,
  fontProfile?: DeckFontProfile,
  brandKit?: StudioBrandKit
): SlideConfig[] {
  const rec = GENRE_CATALOG[genre].recommendedScenarios;
  return [
    createSingleSlide('cover', genre, 0, { fontProfile, brandKit }),
    createSingleSlide('mockup', genre, 1, { scenarioId: rec[0], fontProfile, brandKit }),
    createSingleSlide('mockup', genre, 2, { scenarioId: rec[1], fontProfile, brandKit }),
    createSingleSlide('editorial', genre, 3, { fontProfile, brandKit }),
    createSingleSlide('charset', genre, 4, { fontProfile, brandKit }),
    createSingleSlide('numsym-liga', genre, 5, { fontProfile, brandKit }),
    createSingleSlide('multilingual', genre, 6, { fontProfile, brandKit })
  ];
}

export function createDeckSlidesByPreset(
  preset: DeckTemplatePreset,
  genre: FontGenreId,
  fontProfile?: DeckFontProfile,
  brandKit?: StudioBrandKit
): SlideConfig[] {
  return preset === 'compact-7'
    ? createCompact7DeckSlides(genre, fontProfile, brandKit)
    : createDefaultDeckSlides(genre, fontProfile, brandKit);
}

export function createDefaultDeckSlides(
  genre: FontGenreId,
  fontProfile?: DeckFontProfile,
  brandKit?: StudioBrandKit
): SlideConfig[] {
  const rec = GENRE_CATALOG[genre].recommendedScenarios;
  const slides: SlideConfig[] = [
    createSingleSlide('cover', genre, 0, { fontProfile, brandKit }),
    createSingleSlide('editorial', genre, 1, { fontProfile, brandKit }),
    createSingleSlide('editorial', genre, 2, { fontProfile, brandKit }),
    ...rec.slice(0, 4).map((scId, idx) =>
      createSingleSlide('mockup', genre, 3 + idx, { scenarioId: scId, fontProfile, brandKit })
    ),
    createSingleSlide('charset', genre, 7, { fontProfile, brandKit }),
    createSingleSlide('numsym', genre, 8, { fontProfile, brandKit }),
    createSingleSlide('ligatures', genre, 9, { fontProfile, brandKit }),
    createSingleSlide('multilingual', genre, 10, { fontProfile, brandKit }),
    createSingleSlide('thankyou', genre, 0, { fontProfile, brandKit })
  ];
  return slides;
}

/** Picks a random aesthetic sample text tailored to the slide kind, genre, and mockup scenario */
export function pickRandomSampleForSlide(
  slide: SlideConfig,
  genre: FontGenreId
): Pick<SlideConfig, 'headline' | 'subheadline' | 'badgeText'> {
  const gDef = GENRE_CATALOG[genre];
  if (slide.kind === 'cover') {
    const tag = gDef.taglines[Math.floor(Math.random() * gDef.taglines.length)];
    return {
      headline: '{{fontName}}',
      subheadline: tag,
      badgeText: 'BY {{studioName}} · {{year}}'
    };
  }
  if (slide.kind === 'editorial') {
    const pool = gDef.editorialSamples;
    const currentIdx = pool.findIndex(s => s.headline === slide.headline);
    const next = pool[(currentIdx + 1) % pool.length] || pool[0];
    return {
      headline: next.headline,
      subheadline: next.subheadline,
      badgeText: next.badge
    };
  }
  if (slide.kind === 'mockup') {
    const sc = MOCKUP_SCENARIOS[slide.mockup.scenarioId] || MOCKUP_SCENARIOS['fashion-magazine'];
    const pool = sc.sampleCopies;
    const currentIdx = pool.findIndex(s => s.headline === slide.headline);
    const next = pool[(currentIdx + 1) % pool.length] || pool[0];
    return {
      headline: next.headline,
      subheadline: next.subheadline,
      badgeText: next.badge
    };
  }
  if (slide.kind === 'thankyou') {
    const closings = [
      { headline: 'Thank You', subheadline: '{{fontName}} · Crafted with passion by {{studioName}}' },
      { headline: 'Merci & Thank You', subheadline: 'We appreciate your support · {{fontName}} by {{studioName}}' },
      { headline: 'Happy Creating!', subheadline: 'Tag {{studioName}} to showcase your work with {{fontName}}' }
    ];
    const currentIdx = closings.findIndex(c => c.headline === slide.headline);
    const next = closings[(currentIdx + 1) % closings.length];
    return {
      headline: next.headline,
      subheadline: next.subheadline,
      badgeText: slide.badgeText
    };
  }
  return {
    headline: slide.headline,
    subheadline: slide.subheadline,
    badgeText: slide.badgeText
  };
}
