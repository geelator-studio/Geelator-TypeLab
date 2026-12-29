import type {
  AspectRatioId,
  AspectRatioPreset,
  PairingFontOption,
  StudioBrandKit,
  TypeLabSettings
} from '../types/deck';

const BRAND_KIT_KEY = 'geelator_typelab_brand_kit_v1';
const SETTINGS_KEY = 'geelator_typelab_settings_v1';

export const ASPECT_RATIO_PRESETS: Record<AspectRatioId, AspectRatioPreset> = {
  '3:2': {
    id: '3:2',
    label: '3:2 Marketplace',
    marketplace: 'Creative Market · Creative Fabrica (2340×1560)',
    width: 2340,
    height: 1560
  },
  '16:9': {
    id: '16:9',
    label: '16:9 Widescreen',
    marketplace: 'Envato Elements · YouTube / Behance (1920×1080)',
    width: 1920,
    height: 1080
  },
  '4:5': {
    id: '4:5',
    label: '4:5 Portrait',
    marketplace: 'Instagram · Social Carousel (1600×2000)',
    width: 1600,
    height: 2000
  },
  '1:1': {
    id: '1:1',
    label: '1:1 Square',
    marketplace: 'Thumbnail · Social Feed (1800×1800)',
    width: 1800,
    height: 1800
  }
};

export const BUILTIN_PAIRING_FONTS: PairingFontOption[] = [
  // 5 Sans-Serif
  { id: 'inter', family: 'Inter', category: 'sans', label: 'Inter (Clean UI Sans)' },
  { id: 'plus-jakarta-sans', family: 'Plus Jakarta Sans', category: 'sans', label: 'Plus Jakarta Sans (Modern Geometric)' },
  { id: 'montserrat', family: 'Montserrat', category: 'sans', label: 'Montserrat (Bold Display Sans)' },
  { id: 'dm-sans', family: 'DM Sans', category: 'sans', label: 'DM Sans (Minimal Editorial)' },
  { id: 'space-grotesk', family: 'Space Grotesk', category: 'sans', label: 'Space Grotesk (Tech & Brutalist)' },
  // 5 Serif
  { id: 'playfair-display', family: 'Playfair Display', category: 'serif', label: 'Playfair Display (Luxury High-Contrast)' },
  { id: 'cormorant-garamond', family: 'Cormorant Garamond', category: 'serif', label: 'Cormorant Garamond (Fine Fashion Serif)' },
  { id: 'lora', family: 'Lora', category: 'serif', label: 'Lora (Contemporary Editorial Serif)' },
  { id: 'libre-baskerville', family: 'Libre Baskerville', category: 'serif', label: 'Libre Baskerville (Classic Book Serif)' },
  { id: 'fraunces', family: 'Fraunces', category: 'serif', label: 'Fraunces (Warm Artisanal Serif)' }
];

export const DEFAULT_BRAND_KIT: StudioBrandKit = {
  studioName: 'Geelator Foundry',
  studioTagline: 'Independent Type Foundry & Visual Lab',
  studioFooter: 'OTF · TTF · WOFF · Commercial Ready · Thank You for Your Support',
  logoDataUrl: null,
  showLogoOnCover: true,
  showLogoOnThankYou: true
};

export const DEFAULT_TYPELAB_SETTINGS: TypeLabSettings = {
  enableGeminiApi: false,
  geminiApiKey: '',
  geminiImageModel: 'gemini-2.0-flash-preview-image-generation',
  defaultInboxFolderName: 'Downloads\\Flow-Inbox'
};

export function loadBrandKit(): StudioBrandKit {
  try {
    const raw = localStorage.getItem(BRAND_KIT_KEY);
    if (!raw) return { ...DEFAULT_BRAND_KIT };
    const parsed = JSON.parse(raw) as Partial<StudioBrandKit>;
    return {
      studioName: (parsed.studioName ?? DEFAULT_BRAND_KIT.studioName).trim() || DEFAULT_BRAND_KIT.studioName,
      studioTagline: parsed.studioTagline ?? DEFAULT_BRAND_KIT.studioTagline,
      studioFooter: parsed.studioFooter ?? DEFAULT_BRAND_KIT.studioFooter,
      logoDataUrl: typeof parsed.logoDataUrl === 'string' ? parsed.logoDataUrl : null,
      showLogoOnCover: parsed.showLogoOnCover ?? true,
      showLogoOnThankYou: parsed.showLogoOnThankYou ?? true
    };
  } catch {
    return { ...DEFAULT_BRAND_KIT };
  }
}

export function saveBrandKit(kit: StudioBrandKit): void {
  try {
    localStorage.setItem(BRAND_KIT_KEY, JSON.stringify(kit));
  } catch (err) {
    console.warn('Failed to save Brand Kit:', err);
  }
}

export function loadTypeLabSettings(): TypeLabSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_TYPELAB_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<TypeLabSettings>;
    return {
      enableGeminiApi: Boolean(parsed.enableGeminiApi),
      geminiApiKey: typeof parsed.geminiApiKey === 'string' ? parsed.geminiApiKey : '',
      geminiImageModel: parsed.geminiImageModel || DEFAULT_TYPELAB_SETTINGS.geminiImageModel,
      defaultInboxFolderName: parsed.defaultInboxFolderName || DEFAULT_TYPELAB_SETTINGS.defaultInboxFolderName
    };
  } catch {
    return { ...DEFAULT_TYPELAB_SETTINGS };
  }
}

export function saveTypeLabSettings(settings: TypeLabSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch (err) {
    console.warn('Failed to save TypeLab settings:', err);
  }
}

export async function ensurePairingFontsLoaded(): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts) return;
  try {
    await Promise.allSettled(
      BUILTIN_PAIRING_FONTS.flatMap(f => [
        document.fonts.load(`400 16px "${f.family}"`),
        document.fonts.load(`600 16px "${f.family}"`),
        document.fonts.load(`700 16px "${f.family}"`)
      ])
    );
  } catch {
    // Non-fatal in headless test environments
  }
}

export async function registerCustomPairingFont(file: File): Promise<PairingFontOption> {
  const buf = await file.arrayBuffer();
  const baseName = file.name.replace(/\.(otf|ttf|woff2?)$/i, '').replace(/[^A-Za-z0-9 _-]+/g, '').trim() || 'CustomPairing';
  const family = `Pairing_${baseName}_${Date.now().toString(36)}`;
  const face = new FontFace(family, buf);
  await face.load();
  document.fonts.add(face);
  return {
    id: family,
    family,
    category: 'custom',
    label: `${baseName} (Custom)`
  };
}
