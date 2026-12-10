import {
  CardTheme,
  SmartProfileData,
  SmartProfileNicheHighlights,
  SmartProfileThemeConfig,
  SmartThemeButtonRadius,
  SmartThemeButtonStyle,
  SmartThemeLayoutMood,
} from '../types/qr';

export interface SmartProfilePresetMeta {
  id: CardTheme;
  name: string;
  nicheLabel: string;
  description: string;
  isSelectablePreset: boolean;
  defaults: Required<SmartProfileThemeConfig>;
  sampleHighlights: SmartProfileNicheHighlights & {
    sectionHeading: string;
    categoriesPlaceholder: string;
    offerPlaceholder: string;
    timingsPlaceholder: string;
    taglinePlaceholder: string;
  };
}

export interface ResolvedSmartCardPalette {
  presetId: CardTheme;
  presetName: string;
  nicheLabel: string;
  sectionHeading: string;
  pageBackground: string;
  cardSurface: string;
  cardBorder: string;
  headerStart: string;
  headerEnd: string;
  headerText: string;
  headerSubtext: string;
  headerBorder: string;
  primaryAccent: string;
  primaryButtonBg: string;
  primaryButtonText: string;
  primaryButtonBorder: string;
  bodyText: string;
  mutedText: string;
  tileBg: string;
  tileBorder: string;
  tileText: string;
  highlightBg: string;
  highlightBorder: string;
  highlightText: string;
  buttonStyle: SmartThemeButtonStyle;
  buttonRadius: SmartThemeButtonRadius;
  layoutMood: SmartThemeLayoutMood;
  isLightSurface: boolean;
  contrastAdjusted: boolean;
}

const HEX_COLOR_RE = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

export function normalizeHexColor(value: string | undefined, fallback: string): string {
  const raw = (value || '').trim();
  if (!HEX_COLOR_RE.test(raw)) return fallback.toUpperCase();
  if (raw.length === 4) {
    const r = raw[1];
    const g = raw[2];
    const b = raw[3];
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  return raw.toUpperCase();
}

function hexToRgb(hex: string): [number, number, number] {
  const norm = normalizeHexColor(hex, '#000000');
  const num = parseInt(norm.slice(1), 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

export function hexLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((channel) => {
    const srgb = channel / 255;
    return srgb <= 0.03928 ? srgb / 12.92 : Math.pow((srgb + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function getContrastRatio(hexA: string, hexB: string): number {
  const lumA = hexLuminance(hexA);
  const lumB = hexLuminance(hexB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

export function pickReadableTextColor(
  backgroundHex: string,
  preferredHex?: string,
  minRatio = 4.5
): { color: string; adjusted: boolean } {
  const bg = normalizeHexColor(backgroundHex, '#111827');
  if (preferredHex && HEX_COLOR_RE.test(preferredHex.trim())) {
    const pref = normalizeHexColor(preferredHex, '#FFFFFF');
    if (getContrastRatio(bg, pref) >= minRatio) {
      return { color: pref, adjusted: false };
    }
  }
  const whiteContrast = getContrastRatio(bg, '#FFFFFF');
  const darkContrast = getContrastRatio(bg, '#0F172A');
  const best = whiteContrast >= darkContrast ? '#FFFFFF' : '#0F172A';
  return {
    color: best,
    adjusted: Boolean(preferredHex && HEX_COLOR_RE.test(preferredHex.trim())),
  };
}

export function mixHexColors(hexA: string, hexB: string, weightB: number): string {
  const [r1, g1, b1] = hexToRgb(hexA);
  const [r2, g2, b2] = hexToRgb(hexB);
  const w = Math.max(0, Math.min(1, weightB));
  const r = Math.round(r1 * (1 - w) + r2 * w);
  const g = Math.round(g1 * (1 - w) + g2 * w);
  const b = Math.round(b1 * (1 - w) + b2 * w);
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`.toUpperCase();
}

export function hexWithAlpha(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  const a = Math.max(0, Math.min(1, alpha));
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

export const SMART_PROFILE_THEME_PRESETS: SmartProfilePresetMeta[] = [
  {
    id: 'obsidian',
    name: 'Default Royal Blue',
    nicheLabel: 'Classic TAPZO',
    description: 'Signature deep obsidian with royal blue gradient & crisp action controls.',
    isSelectablePreset: true,
    defaults: {
      presetId: 'obsidian',
      customMode: false,
      primaryAccent: '#2563EB',
      pageBackground: '#060911',
      cardSurface: '#111827',
      headerStart: '#060911',
      headerEnd: '#1D4ED8',
      textColor: '#F8FAFC',
      buttonStyle: 'solid',
      buttonRadius: 'rounded',
      layoutMood: 'sleek',
    },
    sampleHighlights: {
      sectionHeading: 'Featured Offerings',
      tagline: 'Smart Digital Business Card',
      categories: 'Consulting, Design, Strategy, Support',
      offerOrHighlight: 'Save contact & connect in one tap',
      timings: 'Mon–Sat · 9:30 AM – 7:00 PM',
      taglinePlaceholder: 'e.g., Architecture & Product Studio',
      categoriesPlaceholder: 'e.g., Strategy, Design, Advisory',
      offerPlaceholder: 'e.g., Book a consultation directly on WhatsApp',
      timingsPlaceholder: 'e.g., Mon–Sat · 10:00 AM – 7:00 PM',
    },
  },
  {
    id: 'boys-clothing',
    name: 'Boys Clothing / Menswear',
    nicheLabel: 'Streetwear & Menswear',
    description: 'High-contrast charcoal streetwear look built for apparel drops & menswear shops.',
    isSelectablePreset: true,
    defaults: {
      presetId: 'boys-clothing',
      customMode: false,
      primaryAccent: '#F59E0B',
      pageBackground: '#09090B',
      cardSurface: '#13141A',
      headerStart: '#18181B',
      headerEnd: '#27272A',
      textColor: '#FAFAFA',
      buttonStyle: 'solid',
      buttonRadius: 'sharp',
      layoutMood: 'bold',
    },
    sampleHighlights: {
      sectionHeading: 'Collections & Fits',
      tagline: 'Streetwear · Smart-Casual Menswear',
      categories: 'Oversized Tees, Shirts, Hoodies, Denims',
      offerOrHighlight: 'Fresh Drop In Store · Flat 20% Off Combos',
      timings: '10:30 AM – 9:30 PM · Open All Days',
      taglinePlaceholder: 'e.g., Streetwear & Smart-Casual Menswear',
      categoriesPlaceholder: 'Oversized Tees, Shirts, Hoodies, Denims',
      offerPlaceholder: 'e.g., New Arrivals · Flat 20% Off Select Fits',
      timingsPlaceholder: 'e.g., 10:30 AM – 9:30 PM · Open Daily',
    },
  },
  {
    id: 'restaurant',
    name: 'Restaurant / Cafe',
    nicheLabel: 'Dining & Coffee',
    description: 'Warm espresso & saffron hospitality card for menus, specials & table bookings.',
    isSelectablePreset: true,
    defaults: {
      presetId: 'restaurant',
      customMode: false,
      primaryAccent: '#D97706',
      pageBackground: '#120D0A',
      cardSurface: '#1C1410',
      headerStart: '#1A100B',
      headerEnd: '#7C2D12',
      textColor: '#FFFBEB',
      buttonStyle: 'solid',
      buttonRadius: 'rounded',
      layoutMood: 'bold',
    },
    sampleHighlights: {
      sectionHeading: 'Kitchen & Menu Highlights',
      tagline: 'Artisanal Kitchen · Specialty Coffee',
      categories: 'Specialty Coffee, Wood-Fired Pizza, Pastas, Desserts',
      offerOrHighlight: "Chef's Weekend Tasting · Order Fresh via WhatsApp",
      timings: '8:00 AM – 11:00 PM · Dine-In & Takeaway',
      taglinePlaceholder: 'e.g., Fresh Brews & Comfort Kitchen',
      categoriesPlaceholder: 'Espresso, Wood-Fired Pizza, Burgers, Desserts',
      offerPlaceholder: 'e.g., Happy Hours 4 PM – 7 PM · 15% Off',
      timingsPlaceholder: 'e.g., 8:00 AM – 11:00 PM · Open Daily',
    },
  },
  {
    id: 'medical',
    name: 'Medical / Clinic',
    nicheLabel: 'Healthcare & Clinic',
    description: 'Clean teal & sky clinical theme with clear timings & appointment readiness.',
    isSelectablePreset: true,
    defaults: {
      presetId: 'medical',
      customMode: false,
      primaryAccent: '#0284C7',
      pageBackground: '#EFF6FF',
      cardSurface: '#FFFFFF',
      headerStart: '#0F766E',
      headerEnd: '#0284C7',
      textColor: '#0F172A',
      buttonStyle: 'solid',
      buttonRadius: 'rounded',
      layoutMood: 'sleek',
    },
    sampleHighlights: {
      sectionHeading: 'Specializations & Care',
      tagline: 'Consultations · Diagnostics · Family Care',
      categories: 'General Medicine, Pediatrics, Dental Care, Lab Tests',
      offerOrHighlight: 'Walk-In & Priority WhatsApp Appointment Slots',
      timings: 'Mon–Sat · 9:00 AM – 8:00 PM',
      taglinePlaceholder: 'e.g., Multispecialty Clinic & Diagnostics',
      categoriesPlaceholder: 'General Medicine, Dental, Physiotherapy, Lab',
      offerPlaceholder: 'e.g., Book Priority Slot on WhatsApp',
      timingsPlaceholder: 'e.g., Mon–Sat · 9:00 AM – 1:30 PM, 5:00 – 8:30 PM',
    },
  },
  {
    id: 'salon',
    name: 'Salon / Beauty Parlour',
    nicheLabel: 'Hair, Skin & Bridal',
    description: 'Refined plum-noir & rose accent look crafted for salons, spas & studios.',
    isSelectablePreset: true,
    defaults: {
      presetId: 'salon',
      customMode: false,
      primaryAccent: '#EC4899',
      pageBackground: '#120B12',
      cardSurface: '#1C111B',
      headerStart: '#2E1025',
      headerEnd: '#831843',
      textColor: '#FDF2F8',
      buttonStyle: 'solid',
      buttonRadius: 'pill',
      layoutMood: 'sleek',
    },
    sampleHighlights: {
      sectionHeading: 'Signature Services',
      tagline: 'Hair Studio · Skin Care · Bridal Makeup',
      categories: 'Haircut & Styling, Keratin & Spa, Facials, Bridal Packages',
      offerOrHighlight: 'Festive Glow Package · Pre-Book Your Chair',
      timings: '10:00 AM – 8:30 PM · Tue–Sun',
      taglinePlaceholder: 'e.g., Hair, Skin & Bridal Studio',
      categoriesPlaceholder: 'Hair Styling, Keratin Spa, Facials, Bridal',
      offerPlaceholder: 'e.g., 20% Off First Hair Spa Appointment',
      timingsPlaceholder: 'e.g., Tue–Sun · 10:00 AM – 8:30 PM',
    },
  },
  {
    id: 'real-estate',
    name: 'Real Estate',
    nicheLabel: 'Property & Advisory',
    description: 'Executive deep emerald-slate & gold theme for brokers, builders & listings.',
    isSelectablePreset: true,
    defaults: {
      presetId: 'real-estate',
      customMode: false,
      primaryAccent: '#CA8A04',
      pageBackground: '#07110E',
      cardSurface: '#0F1D19',
      headerStart: '#062019',
      headerEnd: '#115E59',
      textColor: '#F8FAFC',
      buttonStyle: 'solid',
      buttonRadius: 'sharp',
      layoutMood: 'bold',
    },
    sampleHighlights: {
      sectionHeading: 'Property Portfolio',
      tagline: 'Verified Properties · Site Visits · Advisory',
      categories: 'Luxury 2/3 BHK, Commercial Offices, Plots & Villas, Rentals',
      offerOrHighlight: 'Request Floor Plans & Zero-Brokerage New Launches',
      timings: 'Mon–Sun · 9:30 AM – 7:30 PM',
      taglinePlaceholder: 'e.g., Residential & Commercial Advisory',
      categoriesPlaceholder: '2 & 3 BHK Homes, Commercial, Villas, Plots',
      offerPlaceholder: 'e.g., Schedule Private Site Visit Today',
      timingsPlaceholder: 'e.g., Open All Days · 9:30 AM – 7:30 PM',
    },
  },
  {
    id: 'retail',
    name: 'Retail / Local Shop',
    nicheLabel: 'Storefront & Mart',
    description: 'Bright high-clarity storefront theme built for local shops, showrooms & orders.',
    isSelectablePreset: true,
    defaults: {
      presetId: 'retail',
      customMode: false,
      primaryAccent: '#2563EB',
      pageBackground: '#F1F5F9',
      cardSurface: '#FFFFFF',
      headerStart: '#0F172A',
      headerEnd: '#2563EB',
      textColor: '#0F172A',
      buttonStyle: 'solid',
      buttonRadius: 'rounded',
      layoutMood: 'bold',
    },
    sampleHighlights: {
      sectionHeading: 'In-Store Categories',
      tagline: 'Quality Essentials · Direct Showroom',
      categories: 'New Stock, Daily Essentials, Festive Combos, Bulk Orders',
      offerOrHighlight: 'Same-Day Local Delivery · Pay via UPI or Store',
      timings: '9:30 AM – 9:30 PM · Mon–Sun',
      taglinePlaceholder: 'e.g., Electronics, Accessories & Home Mart',
      categoriesPlaceholder: 'New Arrivals, Bestsellers, Combos, Wholesale',
      offerPlaceholder: 'e.g., Instant Catalog & Delivery via WhatsApp',
      timingsPlaceholder: 'e.g., 9:30 AM – 9:30 PM · Open Daily',
    },
  },
  {
    id: 'minimal-light',
    name: 'Minimal Light',
    nicheLabel: 'Clean Daylight',
    description: 'Minimalist white paper canvas with crisp ink outlines & effortless readability.',
    isSelectablePreset: true,
    defaults: {
      presetId: 'minimal-light',
      customMode: false,
      primaryAccent: '#0F172A',
      pageBackground: '#F1F5F9',
      cardSurface: '#FFFFFF',
      headerStart: '#FFFFFF',
      headerEnd: '#F8FAFC',
      textColor: '#0F172A',
      buttonStyle: 'outline',
      buttonRadius: 'sharp',
      layoutMood: 'minimal',
    },
    sampleHighlights: {
      sectionHeading: 'Focus Areas',
      tagline: 'Minimal · Clear · Direct',
      categories: 'Consulting, Portfolio, Direct Contact',
      offerOrHighlight: 'Available for selected projects & collaborations',
      timings: 'Mon–Fri · 10:00 AM – 6:00 PM',
      taglinePlaceholder: 'e.g., Independent Consultant',
      categoriesPlaceholder: 'e.g., Product Design, Advisory, Workshops',
      offerPlaceholder: 'e.g., Direct inquiries via email or WhatsApp',
      timingsPlaceholder: 'e.g., Mon–Fri · 10:00 AM – 6:00 PM',
    },
  },
  {
    id: 'minimal-dark',
    name: 'Minimal Dark',
    nicheLabel: 'Monochrome Slate',
    description: 'Matte monochrome graphite card with understated contrast & refined spacing.',
    isSelectablePreset: true,
    defaults: {
      presetId: 'minimal-dark',
      customMode: false,
      primaryAccent: '#E4E4E7',
      pageBackground: '#09090B',
      cardSurface: '#18181B',
      headerStart: '#18181B',
      headerEnd: '#27272A',
      textColor: '#FAFAFA',
      buttonStyle: 'soft',
      buttonRadius: 'rounded',
      layoutMood: 'minimal',
    },
    sampleHighlights: {
      sectionHeading: 'Highlights',
      tagline: 'Studio · Advisory · Craft',
      categories: 'Brand Systems, Digital Products, Architecture',
      offerOrHighlight: 'Open for Q2 collaborations & direct bookings',
      timings: 'By Appointment · Mon–Sat',
      taglinePlaceholder: 'e.g., Creative Director',
      categoriesPlaceholder: 'e.g., Branding, Direction, Web Architecture',
      offerPlaceholder: 'e.g., View portfolio & save contact below',
      timingsPlaceholder: 'e.g., By Appointment · Mon–Sat',
    },
  },
  {
    id: 'custom',
    name: 'Custom Theme',
    nicheLabel: 'Custom Builder',
    description: 'Build your own colors, button style, and layout mood with contrast protection.',
    isSelectablePreset: true,
    defaults: {
      presetId: 'custom',
      customMode: true,
      primaryAccent: '#2563EB',
      pageBackground: '#060911',
      cardSurface: '#111827',
      headerStart: '#060911',
      headerEnd: '#1D4ED8',
      textColor: '#F8FAFC',
      buttonStyle: 'solid',
      buttonRadius: 'rounded',
      layoutMood: 'sleek',
    },
    sampleHighlights: {
      sectionHeading: 'Highlights & Specialties',
      tagline: 'Custom Brand Card',
      categories: 'Signature Service 1, Service 2, Service 3',
      offerOrHighlight: 'Highlight your latest offer or store update',
      timings: '10:00 AM – 8:00 PM',
      taglinePlaceholder: 'Short brand tagline or store specialty',
      categoriesPlaceholder: 'Comma-separated items (e.g. Item 1, Item 2, Item 3)',
      offerPlaceholder: 'Optional announcement, new arrivals, or offer',
      timingsPlaceholder: 'Optional shop / clinic / office hours',
    },
  },
  // Legacy preset aliases kept for 100% backward compatibility with older saved cards
  {
    id: 'royal-blue',
    name: 'Royal Blue',
    nicheLabel: 'Classic Default',
    description: 'Default Royal Blue theme.',
    isSelectablePreset: false,
    defaults: {
      presetId: 'royal-blue',
      customMode: false,
      primaryAccent: '#2563EB',
      pageBackground: '#060911',
      cardSurface: '#111827',
      headerStart: '#060911',
      headerEnd: '#1D4ED8',
      textColor: '#F8FAFC',
      buttonStyle: 'solid',
      buttonRadius: 'rounded',
      layoutMood: 'sleek',
    },
    sampleHighlights: {
      sectionHeading: 'Featured Offerings',
      taglinePlaceholder: 'e.g., Business Tagline',
      categoriesPlaceholder: 'e.g., Services or Categories',
      offerPlaceholder: 'e.g., Current Offer or Update',
      timingsPlaceholder: 'e.g., Mon–Sat · 10 AM – 7 PM',
    },
  },
  {
    id: 'indigo',
    name: 'Deep Sapphire',
    nicheLabel: 'Executive',
    description: 'Legacy Sapphire theme.',
    isSelectablePreset: false,
    defaults: {
      presetId: 'indigo',
      customMode: false,
      primaryAccent: '#1D4ED8',
      pageBackground: '#060911',
      cardSurface: '#111827',
      headerStart: '#0F172A',
      headerEnd: '#2563EB',
      textColor: '#F8FAFC',
      buttonStyle: 'solid',
      buttonRadius: 'rounded',
      layoutMood: 'sleek',
    },
    sampleHighlights: {
      sectionHeading: 'Featured Offerings',
      taglinePlaceholder: 'e.g., Business Tagline',
      categoriesPlaceholder: 'e.g., Services or Categories',
      offerPlaceholder: 'e.g., Current Offer or Update',
      timingsPlaceholder: 'e.g., Mon–Sat · 10 AM – 7 PM',
    },
  },
  {
    id: 'emerald',
    name: 'Emerald Executive',
    nicheLabel: 'Executive',
    description: 'Legacy Emerald theme.',
    isSelectablePreset: false,
    defaults: {
      presetId: 'emerald',
      customMode: false,
      primaryAccent: '#059669',
      pageBackground: '#060911',
      cardSurface: '#111827',
      headerStart: '#060911',
      headerEnd: '#047857',
      textColor: '#F8FAFC',
      buttonStyle: 'solid',
      buttonRadius: 'rounded',
      layoutMood: 'sleek',
    },
    sampleHighlights: {
      sectionHeading: 'Featured Offerings',
      taglinePlaceholder: 'e.g., Business Tagline',
      categoriesPlaceholder: 'e.g., Services or Categories',
      offerPlaceholder: 'e.g., Current Offer or Update',
      timingsPlaceholder: 'e.g., Mon–Sat · 10 AM – 7 PM',
    },
  },
  {
    id: 'ivory',
    name: 'Carbon Slate',
    nicheLabel: 'Executive',
    description: 'Legacy Carbon Slate theme.',
    isSelectablePreset: false,
    defaults: {
      presetId: 'ivory',
      customMode: false,
      primaryAccent: '#2563EB',
      pageBackground: '#060911',
      cardSurface: '#111827',
      headerStart: '#0B0F19',
      headerEnd: '#1E293B',
      textColor: '#F8FAFC',
      buttonStyle: 'solid',
      buttonRadius: 'rounded',
      layoutMood: 'sleek',
    },
    sampleHighlights: {
      sectionHeading: 'Featured Offerings',
      taglinePlaceholder: 'e.g., Business Tagline',
      categoriesPlaceholder: 'e.g., Services or Categories',
      offerPlaceholder: 'e.g., Current Offer or Update',
      timingsPlaceholder: 'e.g., Mon–Sat · 10 AM – 7 PM',
    },
  },
];

const PRESET_MAP: Record<CardTheme, SmartProfilePresetMeta> = SMART_PROFILE_THEME_PRESETS.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<CardTheme, SmartProfilePresetMeta>
);

export const VALID_CARD_THEMES = new Set<CardTheme>(
  SMART_PROFILE_THEME_PRESETS.map((preset) => preset.id)
);

export function normalizeCardTheme(raw?: string | null): CardTheme {
  const clean = (raw || '').trim() as CardTheme;
  if (VALID_CARD_THEMES.has(clean)) return clean;
  return 'obsidian';
}

export function getSmartProfilePresetMeta(presetId?: CardTheme | null): SmartProfilePresetMeta {
  const norm = normalizeCardTheme(presetId);
  return PRESET_MAP[norm] || PRESET_MAP.obsidian;
}

export function createThemeConfigFromPreset(
  presetId: CardTheme,
  keepCustomColors?: Partial<SmartProfileThemeConfig>
): SmartProfileThemeConfig {
  const meta = getSmartProfilePresetMeta(presetId);
  if (presetId === 'custom' && keepCustomColors) {
    return {
      ...meta.defaults,
      ...keepCustomColors,
      presetId: 'custom',
      customMode: true,
    };
  }
  return { ...meta.defaults };
}

export function sanitizeSmartProfileThemeConfig(
  input: Partial<SmartProfileThemeConfig> | undefined | null,
  fallbackCardTheme?: CardTheme
): SmartProfileThemeConfig | undefined {
  const baseId = normalizeCardTheme(input?.presetId || fallbackCardTheme || 'obsidian');
  if (!input && baseId === 'obsidian') return undefined;
  const meta = getSmartProfilePresetMeta(baseId);
  const d = meta.defaults;
  const buttonStyle: SmartThemeButtonStyle =
    input?.buttonStyle === 'outline' || input?.buttonStyle === 'soft' || input?.buttonStyle === 'solid'
      ? input.buttonStyle
      : d.buttonStyle;
  const buttonRadius: SmartThemeButtonRadius =
    input?.buttonRadius === 'sharp' || input?.buttonRadius === 'pill' || input?.buttonRadius === 'rounded'
      ? input.buttonRadius
      : d.buttonRadius;
  const layoutMood: SmartThemeLayoutMood =
    input?.layoutMood === 'bold' || input?.layoutMood === 'minimal' || input?.layoutMood === 'sleek'
      ? input.layoutMood
      : d.layoutMood;

  return {
    presetId: baseId,
    customMode: Boolean(input?.customMode || baseId === 'custom'),
    primaryAccent: normalizeHexColor(input?.primaryAccent, d.primaryAccent),
    pageBackground: normalizeHexColor(input?.pageBackground, d.pageBackground),
    cardSurface: normalizeHexColor(input?.cardSurface, d.cardSurface),
    headerStart: normalizeHexColor(input?.headerStart, d.headerStart),
    headerEnd: normalizeHexColor(input?.headerEnd, d.headerEnd),
    textColor: normalizeHexColor(input?.textColor, d.textColor),
    buttonStyle,
    buttonRadius,
    layoutMood,
  };
}

export function sanitizeNicheHighlights(
  input: Partial<SmartProfileNicheHighlights> | undefined | null
): SmartProfileNicheHighlights | undefined {
  if (!input || typeof input !== 'object') return undefined;
  const tagline = typeof input.tagline === 'string' ? input.tagline.trim().slice(0, 120) : '';
  const categories =
    typeof input.categories === 'string' ? input.categories.trim().slice(0, 220) : '';
  const offerOrHighlight =
    typeof input.offerOrHighlight === 'string'
      ? input.offerOrHighlight.trim().slice(0, 160)
      : '';
  const timings = typeof input.timings === 'string' ? input.timings.trim().slice(0, 120) : '';
  const ctaLabel = typeof input.ctaLabel === 'string' ? input.ctaLabel.trim().slice(0, 48) : '';

  if (!tagline && !categories && !offerOrHighlight && !timings && !ctaLabel) {
    return undefined;
  }
  return {
    ...(tagline ? { tagline } : {}),
    ...(categories ? { categories } : {}),
    ...(offerOrHighlight ? { offerOrHighlight } : {}),
    ...(timings ? { timings } : {}),
    ...(ctaLabel ? { ctaLabel } : {}),
  };
}

export function resolveSafeCardPalette(profile: SmartProfileData): ResolvedSmartCardPalette {
  const presetId = normalizeCardTheme(profile.smartTheme?.presetId || profile.cardTheme || 'obsidian');
  const preset = getSmartProfilePresetMeta(presetId);
  const d = preset.defaults;
  const cfg = profile.smartTheme;

  const pageBackground = normalizeHexColor(cfg?.pageBackground, d.pageBackground);
  const cardSurface = normalizeHexColor(cfg?.cardSurface, d.cardSurface);
  const primaryAccent = normalizeHexColor(cfg?.primaryAccent, d.primaryAccent);
  const headerStart = normalizeHexColor(cfg?.headerStart, d.headerStart);
  const headerEnd = normalizeHexColor(cfg?.headerEnd, d.headerEnd);
  const preferredText = normalizeHexColor(cfg?.textColor, d.textColor);
  const buttonStyle = cfg?.buttonStyle || d.buttonStyle;
  const buttonRadius = cfg?.buttonRadius || d.buttonRadius;
  const layoutMood = cfg?.layoutMood || d.layoutMood;

  const isLightSurface = hexLuminance(cardSurface) > 0.42;

  const bodyPick = pickReadableTextColor(cardSurface, preferredText, 4.5);
  const bodyText = bodyPick.color;
  const mutedText = mixHexColors(bodyText, cardSurface, 0.38);

  // Header text checks contrast against both ends (average luminance midpoint)
  const headerMid = mixHexColors(headerStart, headerEnd, 0.5);
  const isLightHeader = hexLuminance(headerMid) > 0.48;
  const headerText = isLightHeader ? '#0F172A' : '#FFFFFF';
  const headerSubtext = isLightHeader ? '#334155' : 'rgba(241, 245, 249, 0.86)';
  const headerBorder = isLightHeader
    ? mixHexColors(cardSurface, '#0F172A', 0.12)
    : hexWithAlpha(primaryAccent, 0.28);

  let primaryButtonBg = primaryAccent;
  let primaryButtonText = pickReadableTextColor(primaryAccent, '#FFFFFF', 4.5).color;
  let primaryButtonBorder = primaryAccent;

  if (buttonStyle === 'outline') {
    primaryButtonBg = 'transparent';
    const outlineContrastOk = getContrastRatio(cardSurface, primaryAccent) >= 4.2;
    primaryButtonText = outlineContrastOk ? primaryAccent : bodyText;
    primaryButtonBorder = outlineContrastOk ? primaryAccent : mixHexColors(bodyText, cardSurface, 0.35);
  } else if (buttonStyle === 'soft') {
    primaryButtonBg = mixHexColors(cardSurface, primaryAccent, isLightSurface ? 0.14 : 0.22);
    primaryButtonText = pickReadableTextColor(primaryButtonBg, primaryAccent, 4.5).color;
    primaryButtonBorder = hexWithAlpha(primaryAccent, 0.38);
  }

  const cardBorder = isLightSurface
    ? mixHexColors(cardSurface, '#0F172A', 0.14)
    : hexWithAlpha(primaryAccent, 0.32);
  const tileBg = isLightSurface
    ? mixHexColors(cardSurface, '#0F172A', 0.04)
    : mixHexColors(cardSurface, '#000000', 0.32);
  const tileBorder = isLightSurface
    ? mixHexColors(cardSurface, '#0F172A', 0.12)
    : mixHexColors(cardSurface, '#FFFFFF', 0.12);
  const tileText = pickReadableTextColor(tileBg, bodyText, 4.5).color;

  const highlightBg = isLightSurface
    ? mixHexColors(cardSurface, primaryAccent, 0.09)
    : mixHexColors(cardSurface, primaryAccent, 0.16);
  const highlightBorder = hexWithAlpha(primaryAccent, 0.36);
  const highlightText = pickReadableTextColor(highlightBg, bodyText, 4.5).color;

  return {
    presetId,
    presetName: preset.name,
    nicheLabel: preset.nicheLabel,
    sectionHeading: preset.sampleHighlights.sectionHeading,
    pageBackground,
    cardSurface,
    cardBorder,
    headerStart,
    headerEnd,
    headerText,
    headerSubtext,
    headerBorder,
    primaryAccent,
    primaryButtonBg,
    primaryButtonText,
    primaryButtonBorder,
    bodyText,
    mutedText,
    tileBg,
    tileBorder,
    tileText,
    highlightBg,
    highlightBorder,
    highlightText,
    buttonStyle,
    buttonRadius,
    layoutMood,
    isLightSurface,
    contrastAdjusted: bodyPick.adjusted,
  };
}

export function getButtonRadiusClass(radius: SmartThemeButtonRadius): string {
  switch (radius) {
    case 'sharp':
      return 'rounded-md';
    case 'pill':
      return 'rounded-full';
    default:
      return 'rounded-xl';
  }
}

export function parseNicheCategoryList(categories?: string): string[] {
  if (!categories) return [];
  return categories
    .split(/[,|\n•]+/)
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 12);
}
