import {
  AdminProfileSettings,
  AlertEventLog,
  AppSettings,
  CardBillingType,
  CardTheme,
  ClientSignInInfo,
  DynamicQR,
  FullQRThemeConfig,
  NotificationSettings,
  PaymentGatewaySettings,
  PublicClaimPayload,
  PublicRenewalSettings,
  QRBatch,
  QRCustomization,
  QRMode,
  QRStatus,
  QRTier,
  RedirectData,
  RenewalNotification,
  RenewalPaymentMethod,
  RenewalPlanKey,
  RenewalPricing,
  SavedClientRecord,
  ScanLog,
  SmartProfileData,
  SmartProfileNicheHighlights,
  SmartProfileThemeConfig,
  TapzoBackupPayload,
  UpiData,
  UpiQrMode,
  WhatsAppApiSettings,
  WhatsAppData,
} from '../types/qr';
import {
  normalizeCardTheme,
  sanitizeNicheHighlights,
  sanitizeSmartProfileThemeConfig,
} from '../utils/smartProfileThemes';
import { dispatchBrowserPushNotification, getTierLabel } from '../utils/notifications';
import {
  generatePinSalt,
  hashFourDigitPin,
  isValidFourDigitPin,
  verifyFourDigitPin,
} from '../utils/pinAuth';
import {
  addDaysIso,
  addMonthsIso,
  DEFAULT_EXPIRY_ALERT_TEMPLATE,
  DEFAULT_RENEWAL_PRICING,
  extendExpiryByPlan,
  formatExpiryDate,
  getQrCardDisplayName,
  getRenewalPlanMeta,
  getSubscriptionDisplayStatus,
  isSubscriptionExpired,
  isSubscriptionExpiringSoon,
  normalizeRenewalPricing,
  normalizeUtrNumber,
  renderExpiryAlertMessage,
} from '../utils/subscription';
import {
  buildUpiUrl,
  buildWhatsAppUrl,
  computeQrScanPayload,
  getUpiPayeeFallback,
  isSafeImageSrc,
  isValidEmail,
  isValidPhone,
  isValidRenewalClientUpiId,
  isValidUpiId,
  normalizePhoneNumber,
  sanitizePhoneDigits,
  validateAnySafeProtocolUrl,
  validateCustomBaseDomain,
  validateRenewalClientEmail,
  validateRenewalClientName,
  validateRenewalTransactionRef,
  validateUrl,
} from '../utils/validation';
import { supabase } from './supabaseClient';

const LOCAL_PREF_KEYS = {
  SETTINGS: 'tapzo_settings_v1',
  ADMIN_SECRETS: 'tapzo_admin_secrets_v1',
  ALERTS: 'tapzo_alerts_v1',
  READ_ALERT_IDS: 'tapzo_read_alert_scan_ids_v1',
} as const;

const SYSTEM_SETTINGS_SLUG = '__tapzo_settings__';
const SYSTEM_CLIENTS_SLUG = '__tapzo_clients__';
const inFlightRenewalSubmissions = new Set<string>();

function isSystemSlug(slug: string | null | undefined): boolean {
  return String(slug || '').trim().toLowerCase().startsWith('__tapzo_');
}

interface AdminSecretStore {
  whatsappApiKey: string;
  paymentGatewaySecretKey: string;
}

interface DbBatchRow {
  id: string;
  batch_name: string;
  prefix: string | null;
  quantity: number;
  created_at: string;
}

interface DbQrCodeRow {
  id: string;
  slug: string;
  title: string;
  client_name: string | null;
  batch_id: string | null;
  mode: QRMode;
  destination_url: string | null;
  fallback_url: string | null;
  status: QRStatus;
  qr_style_json: unknown;
  total_scans: number | null;
  created_at: string;
  updated_at: string;
}

interface DbSmartProfileRow {
  id: string;
  qr_id: string;
  full_name: string | null;
  designation: string | null;
  company_name: string | null;
  bio: string | null;
  avatar_url: string | null;
  phone: string | null;
  whatsapp_number: string | null;
  email: string | null;
  website_url: string | null;
  upi_id: string | null;
  social_links_json: unknown;
  save_contact_vcf_enabled: boolean | null;
  created_at: string;
  updated_at: string;
}

interface DbScanLogRow {
  id: string;
  qr_id: string;
  slug: string;
  scanned_at: string;
  device_type: string | null;
  os_or_browser: string | null;
  referrer: string | null;
  city_or_region: string | null;
}

interface TapzoStyleMeta {
  priorityTier?: QRTier;
  assigned?: boolean;
  isClaimed?: boolean;
  claimedAt?: string;
  cardType?: CardBillingType;
  validityMonths?: number;
  activatedAt?: string;
  expiresAt?: string;
  clientSignIn?: ClientSignInInfo;
  renewalRequests?: RenewalNotification[];
  note?: string;
  whatsapp?: WhatsAppData;
  upi?: UpiData;
  redirect?: RedirectData;
  cardTheme?: CardTheme;
  smartTheme?: SmartProfileThemeConfig;
  nicheHighlights?: SmartProfileNicheHighlights;
}

export const DEFAULT_NOTIFICATION_SETTINGS: NotificationSettings = {
  enabled: true,
  browserPushEnabled: true,
  emailAlertEnabled: false,
  alertEmail: '',
  triggerOnFlagship: true,
  triggerOnHighValue: true,
};

export const DEFAULT_ADMIN_PROFILE: AdminProfileSettings = {
  whatsappNumber: '',
  notificationEmail: '',
  upiId: '',
};

export const DEFAULT_WHATSAPP_API: WhatsAppApiSettings = {
  enabled: false,
  endpointUrl: '',
  apiKey: '',
  senderPhoneId: '',
};

export const DEFAULT_PAYMENT_GATEWAY: PaymentGatewaySettings = {
  autoRenewVerificationEnabled: false,
  webhookUrl: '',
  secretKey: '',
  internationalPaymentGateway: '',
};

export function normalizeNotificationSettings(
  raw?: Partial<NotificationSettings>
): NotificationSettings {
  const email = (raw?.alertEmail || '').trim();
  return {
    enabled: raw?.enabled !== false,
    browserPushEnabled: raw?.browserPushEnabled !== false,
    emailAlertEnabled: Boolean(raw?.emailAlertEnabled),
    alertEmail: email && isValidEmail(email) ? email : '',
    triggerOnFlagship: raw?.triggerOnFlagship !== false,
    triggerOnHighValue: raw?.triggerOnHighValue !== false,
  };
}

export function normalizeAdminProfileSettings(
  raw?: Partial<AdminProfileSettings>
): AdminProfileSettings {
  const rawPhone = (raw?.whatsappNumber || '').trim();
  const normalizedPhone = rawPhone ? normalizePhoneNumber(rawPhone) : '';
  const rawEmail = (raw?.notificationEmail || '').trim();
  const rawUpi = (raw?.upiId || '').trim();
  return {
    whatsappNumber: normalizedPhone && isValidPhone(normalizedPhone) ? normalizedPhone : rawPhone,
    notificationEmail: rawEmail && isValidEmail(rawEmail) ? rawEmail : '',
    upiId: rawUpi,
  };
}

export function normalizeWhatsAppApiSettings(
  raw?: Partial<WhatsAppApiSettings>,
  fallbackKey = ''
): WhatsAppApiSettings {
  const endpointRaw = (raw?.endpointUrl || '').trim();
  const endpointCheck = endpointRaw ? validateUrl(endpointRaw, ['https:', 'http:'], false) : null;
  return {
    enabled: Boolean(raw?.enabled),
    endpointUrl: endpointCheck?.valid ? endpointCheck.normalized : endpointRaw,
    apiKey: typeof raw?.apiKey === 'string' && raw.apiKey.trim() ? raw.apiKey.trim() : fallbackKey,
    senderPhoneId: (raw?.senderPhoneId || '').trim(),
  };
}

export function normalizePaymentGatewaySettings(
  raw?: Partial<PaymentGatewaySettings>,
  fallbackKey = ''
): PaymentGatewaySettings {
  const webhookRaw = (raw?.webhookUrl || '').trim();
  const webhookCheck = webhookRaw ? validateUrl(webhookRaw, ['https:', 'http:'], false) : null;
  const intlRaw = (raw?.internationalPaymentGateway || '').trim().slice(0, 500);
  return {
    autoRenewVerificationEnabled: Boolean(raw?.autoRenewVerificationEnabled),
    webhookUrl: webhookCheck?.valid ? webhookCheck.normalized : webhookRaw,
    secretKey:
      typeof raw?.secretKey === 'string' && raw.secretKey.trim()
        ? raw.secretKey.trim()
        : fallbackKey,
    internationalPaymentGateway: intlRaw,
  };
}

export const DEFAULT_AVATARS = [
  {
    id: 'aarav',
    label: 'Executive Portrait 1',
    url: '/src/assets/images/avatar_aarav_mehta_1795857790208.jpg',
  },
  {
    id: 'ananya',
    label: 'Executive Portrait 2',
    url: '/src/assets/images/avatar_ananya_rao_1795857789905.jpg',
  },
] as const;

const DEFAULT_FULL_THEME: FullQRThemeConfig = {
  themeMode: 'classic',
  gradientType: 'linear',
  secondaryColor: '#2563EB',
  eyeColor: '',
  moduleShape: 'square',
  eyeShape: 'square',
  backdropImageUrl: '',
  backdropOpacity: 26,
  backdropScrim: 'light',
  contrastBoostHalo: true,
  watermarkTag: '',
};

export const DEFAULT_CUSTOMIZATION: QRCustomization = {
  fgColor: '#0B0F17',
  bgColor: '#FFFFFF',
  showTapzoBadge: true,
  errorCorrection: 'H',
  centerMode: 'tapzo',
  customLogoUrl: '',
  centerSizePct: 20,
  centerShape: 'rounded',
  centerRing: 'white',
  showCaption: false,
  captionText: '',
  includePermanentSlug: true,
  ...DEFAULT_FULL_THEME,
  fullTheme: { ...DEFAULT_FULL_THEME },
};

export function normalizeCustomization(raw?: Partial<QRCustomization>): QRCustomization {
  const ft = raw?.fullTheme;
  const centerMode =
    raw?.centerMode || (raw?.showTapzoBadge === false ? 'none' : 'tapzo');
  const themeMode = raw?.themeMode || ft?.themeMode || 'classic';
  const rawGradient = raw?.gradientType || ft?.gradientType;
  const gradientType = rawGradient === 'radial' ? 'radial' : 'linear';
  const rawModule = raw?.moduleShape || ft?.moduleShape;
  const rawModuleShape = rawModule === 'dots' ? 'dot' : rawModule;
  const moduleShape =
    rawModuleShape === 'dot' ||
    rawModuleShape === 'circle' ||
    rawModuleShape === 'rounded' ||
    rawModuleShape === 'square' ||
    rawModuleShape === 'classy'
      ? rawModuleShape
      : 'square';

  const eyeShape = raw?.eyeShape || ft?.eyeShape || 'square';
  const secondaryColor = raw?.secondaryColor || ft?.secondaryColor || '#2563EB';
  const eyeColor = raw?.eyeColor ?? ft?.eyeColor ?? '';
  const backdropImageUrl = raw?.backdropImageUrl ?? ft?.backdropImageUrl ?? '';
  const backdropOpacity = Math.max(
    10,
    Math.min(45, raw?.backdropOpacity ?? ft?.backdropOpacity ?? 26)
  );
  const backdropScrim = raw?.backdropScrim || ft?.backdropScrim || 'light';
  const contrastBoostHalo =
    raw?.contrastBoostHalo !== undefined
      ? raw.contrastBoostHalo !== false
      : ft?.contrastBoostHalo !== false;
  const watermarkTag = raw?.watermarkTag ?? ft?.watermarkTag ?? '';

  const errorCorrection =
    centerMode !== 'none' || themeMode === 'shop_backdrop'
      ? 'H'
      : raw?.errorCorrection || 'H';

  const fullTheme: FullQRThemeConfig = {
    themeMode,
    gradientType,
    secondaryColor,
    eyeColor,
    moduleShape,
    eyeShape,
    backdropImageUrl,
    backdropOpacity,
    backdropScrim,
    contrastBoostHalo,
    watermarkTag,
  };

  return {
    fgColor: raw?.fgColor || '#0B0F17',
    bgColor: raw?.bgColor || '#FFFFFF',
    showTapzoBadge: centerMode === 'tapzo',
    errorCorrection,
    centerMode,
    customLogoUrl: raw?.customLogoUrl || '',
    centerSizePct: Math.max(16, Math.min(24, raw?.centerSizePct ?? 20)),
    centerShape: raw?.centerShape || 'rounded',
    centerRing: raw?.centerRing || 'white',
    showCaption: Boolean(raw?.showCaption),
    captionText: raw?.captionText || '',
    includePermanentSlug: raw?.includePermanentSlug !== false,
    ...fullTheme,
    fullTheme,
  };
}

function parseJsonObject(raw: unknown): Record<string, unknown> | null {
  if (!raw) return null;
  if (typeof raw === 'object' && !Array.isArray(raw)) {
    return raw as Record<string, unknown>;
  }
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      return null;
    }
  }
  return null;
}

export function serializeQrStyleJson(customization: QRCustomization): string {
  const normalized = normalizeCustomization(customization);
  return JSON.stringify(normalized);
}

export function deserializeQrStyleJson(
  rawJson?: unknown,
  fallback?: Partial<QRCustomization>
): QRCustomization {
  const parsed = parseJsonObject(rawJson) as Partial<QRCustomization> | null;
  if (!parsed) {
    return normalizeCustomization(fallback);
  }
  const mergedFullTheme = {
    ...(fallback?.fullTheme || {}),
    ...(parsed?.fullTheme || {}),
  };
  return normalizeCustomization({
    ...(fallback || {}),
    ...(parsed || {}),
    ...(parsed?.fullTheme ? parsed.fullTheme : {}),
    fullTheme: mergedFullTheme as FullQRThemeConfig,
  });
}

export const createEmptyProfile = (): SmartProfileData => ({
  fullName: '',
  designation: '',
  company: 'TAPZO',
  bio: '',
  avatarUrl: '',
  phone: '',
  whatsapp: '',
  email: '',
  website: '',
  upiId: '',
  instagram: '',
  linkedin: '',
  youtube: '',
  googleMaps: '',
  cardTheme: 'obsidian',
  saveContactVcfEnabled: true,
});

export function generateUniqueSlug(existingSlugs: Set<string>): string {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  for (let attempt = 0; attempt < 50; attempt++) {
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += alphabet[Math.floor(Math.random() * alphabet.length)];
    }
    const slug = `tpz-${code}`;
    if (!existingSlugs.has(slug)) {
      return slug;
    }
  }
  return `tpz-${Date.now().toString(36).slice(-6)}`;
}

export function generateId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function readLocalJson<T>(key: string, fallback: T): T {
  try {
    if (typeof localStorage === 'undefined') return fallback;
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeLocalJson<T>(key: string, value: T): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, JSON.stringify(value));
    }
  } catch {
    // Non-critical UI preference storage
  }
}

function formatSupabaseError(err: unknown, context?: string): string {
  if (!err) return context ? `${context}: Unknown database error.` : 'Unknown database error.';
  if (typeof err === 'string') return context ? `${context}: ${err}` : err;
  const obj = err as { message?: string; details?: string; hint?: string; code?: string };
  const parts = [obj.message, obj.details, obj.hint].filter(Boolean);
  const base = parts.length > 0 ? parts.join(' — ') : 'Database request failed.';
  if (obj.code === '42501' || /row-level security|permission denied/i.test(base)) {
    return `${context ? `${context}: ` : ''}Permission blocked by Supabase RLS policy (${base}).`;
  }
  if (obj.code === '23505') {
    return `${context ? `${context}: ` : ''}A record with that unique slug already exists.`;
  }
  return context ? `${context}: ${base}` : base;
}

function parseDestinationFallback(
  mode: QRMode,
  destinationUrl: string,
  fallbackUrl: string
): { redirect: RedirectData; whatsapp: WhatsAppData; upi: UpiData } {
  const redirect: RedirectData = {
    targetUrl: destinationUrl || '',
    fallbackUrl: fallbackUrl || '',
  };
  let whatsapp: WhatsAppData = { phone: '', message: '' };
  let upi: UpiData = { upiId: '', payeeName: '', amount: '', note: '' };

  if (mode === 'WHATSAPP' && destinationUrl) {
    try {
      const parsed = new URL(destinationUrl);
      if (/wa\.me$/i.test(parsed.hostname)) {
        const digits = parsed.pathname.replace(/\//g, '').trim();
        whatsapp = {
          phone: digits ? `+${digits}` : '',
          message: parsed.searchParams.get('text') || '',
        };
      }
    } catch {
      // Ignore parse failure
    }
  }

  if (mode === 'UPI_PAYMENT' && destinationUrl.toLowerCase().startsWith('upi://pay')) {
    try {
      const qs = destinationUrl.split('?')[1] || '';
      const params = new URLSearchParams(qs);
      upi = {
        upiId: params.get('pa') || '',
        payeeName: params.get('pn') || '',
        amount: params.get('am') || '',
        note: params.get('tn') || '',
        upiMode: 'tapzo_page_redirect',
      };
    } catch {
      // Ignore parse failure
    }
  }

  return { redirect, whatsapp, upi };
}

function normalizeUpiQrMode(raw?: unknown): UpiQrMode {
  return raw === 'direct_upi' ? 'direct_upi' : 'tapzo_page_redirect';
}

function sanitizeUpiData(raw?: Partial<UpiData>): UpiData {
  return {
    upiId: String(raw?.upiId || '').trim().slice(0, 120),
    payeeName: String(raw?.payeeName || '').trim().slice(0, 120),
    amount: String(raw?.amount || '').trim().slice(0, 32),
    note: String(raw?.note || '').trim().slice(0, 120),
    upiMode: normalizeUpiQrMode(raw?.upiMode),
  };
}

function buildDestinationUrlForDb(qr: {
  mode: QRMode;
  redirect: RedirectData;
  whatsapp: WhatsAppData;
  upi: UpiData;
  profile: SmartProfileData;
  clientName?: string;
  title?: string;
}): string {
  switch (qr.mode) {
    case 'REDIRECT_URL':
      return qr.redirect.targetUrl || '';
    case 'WHATSAPP':
      return buildWhatsAppUrl(qr.whatsapp.phone, qr.whatsapp.message) || '';
    case 'UPI_PAYMENT':
      return (
        buildUpiUrl(
          qr.upi.upiId,
          qr.upi.payeeName,
          qr.upi.amount,
          qr.upi.note,
          qr.clientName || qr.title
        ) || ''
      );
    case 'SMART_PROFILE':
      return qr.profile.website || '';
  }
}

function extractSanitizedThemeMeta(input?: {
  cardTheme?: CardTheme;
  smartTheme?: Partial<SmartProfileThemeConfig>;
  nicheHighlights?: Partial<SmartProfileNicheHighlights>;
}): {
  cardTheme?: CardTheme;
  smartTheme?: SmartProfileThemeConfig;
  nicheHighlights?: SmartProfileNicheHighlights;
} {
  if (!input) return {};
  const cardTheme = input.smartTheme?.presetId || input.cardTheme
    ? normalizeCardTheme(input.smartTheme?.presetId || input.cardTheme || 'obsidian')
    : undefined;
  const smartTheme = sanitizeSmartProfileThemeConfig(input.smartTheme, cardTheme || 'obsidian');
  const nicheHighlights = sanitizeNicheHighlights(input.nicheHighlights);
  return {
    ...(cardTheme ? { cardTheme } : {}),
    ...(smartTheme ? { smartTheme } : {}),
    ...(nicheHighlights ? { nicheHighlights } : {}),
  };
}

function buildDbStylePayload(
  customization: QRCustomization,
  meta: TapzoStyleMeta
): Record<string, unknown> {
  const normalized = normalizeCustomization(customization);
  return {
    ...normalized,
    ...(meta.upi?.upiMode ? { upi_mode: normalizeUpiQrMode(meta.upi.upiMode) } : {}),
    _tapzo: meta,
  };
}

function hydrateSmartProfileRow(row?: DbSmartProfileRow | null): SmartProfileData {
  if (!row) return createEmptyProfile();
  const social = parseJsonObject(row.social_links_json) || {};
  const cardTheme = normalizeCardTheme(String(social.cardTheme || 'obsidian'));
  const rawSmartTheme =
    social.smartTheme && typeof social.smartTheme === 'object'
      ? (social.smartTheme as Partial<SmartProfileThemeConfig>)
      : undefined;
  const smartTheme = sanitizeSmartProfileThemeConfig(rawSmartTheme, cardTheme);
  const rawHighlights =
    social.nicheHighlights && typeof social.nicheHighlights === 'object'
      ? (social.nicheHighlights as Partial<SmartProfileNicheHighlights>)
      : undefined;
  const nicheHighlights = sanitizeNicheHighlights(rawHighlights);

  return {
    fullName: row.full_name || '',
    designation: row.designation || '',
    company: row.company_name || 'TAPZO',
    bio: row.bio || '',
    avatarUrl: row.avatar_url || '',
    phone: row.phone || '',
    whatsapp: row.whatsapp_number || '',
    email: row.email || '',
    website: row.website_url || '',
    upiId: row.upi_id || '',
    instagram: String(social.instagram || ''),
    linkedin: String(social.linkedin || ''),
    youtube: String(social.youtube || ''),
    googleMaps: String(social.googleMaps || ''),
    cardTheme,
    ...(smartTheme ? { smartTheme } : {}),
    ...(nicheHighlights ? { nicheHighlights } : {}),
    saveContactVcfEnabled: row.save_contact_vcf_enabled !== false,
  };
}

function buildSmartProfileDbRow(qrId: string, profile: SmartProfileData) {
  const now = new Date().toISOString();
  const cardTheme = normalizeCardTheme(profile.smartTheme?.presetId || profile.cardTheme || 'obsidian');
  const smartTheme = sanitizeSmartProfileThemeConfig(profile.smartTheme, cardTheme);
  const nicheHighlights = sanitizeNicheHighlights(profile.nicheHighlights);

  return {
    qr_id: qrId,
    full_name: profile.fullName || '',
    designation: profile.designation || '',
    company_name: profile.company || '',
    bio: profile.bio || '',
    avatar_url: profile.avatarUrl || '',
    phone: profile.phone || '',
    whatsapp_number: profile.whatsapp || '',
    email: profile.email || '',
    website_url: profile.website || '',
    upi_id: profile.upiId || '',
    social_links_json: {
      instagram: profile.instagram || '',
      linkedin: profile.linkedin || '',
      youtube: profile.youtube || '',
      googleMaps: profile.googleMaps || '',
      cardTheme,
      ...(smartTheme ? { smartTheme } : {}),
      ...(nicheHighlights ? { nicheHighlights } : {}),
    },
    save_contact_vcf_enabled: profile.saveContactVcfEnabled !== false,
    updated_at: now,
  };
}

function hydrateQrRow(
  row: DbQrCodeRow,
  profileRow?: DbSmartProfileRow | null,
  batchName?: string
): DynamicQR {
  const styleObj = parseJsonObject(row.qr_style_json);
  const meta = (styleObj?._tapzo as TapzoStyleMeta | undefined) || undefined;
  const customization = deserializeQrStyleJson(row.qr_style_json);
  const qr_style_json = serializeQrStyleJson(customization);

  const parsedFallback = parseDestinationFallback(
    row.mode,
    row.destination_url || '',
    row.fallback_url || ''
  );

  const rawProfile = hydrateSmartProfileRow(profileRow);
  const metaTheme = extractSanitizedThemeMeta(meta);
  const hasExplicitSmartProfileTheme = Boolean(
    profileRow &&
      (rawProfile.smartTheme ||
        (rawProfile.cardTheme && rawProfile.cardTheme !== 'obsidian') ||
        rawProfile.nicheHighlights)
  );
  const resolvedThemeCardTheme = hasExplicitSmartProfileTheme
    ? rawProfile.cardTheme
    : metaTheme.cardTheme || rawProfile.cardTheme || 'obsidian';
  const resolvedThemeConfig = hasExplicitSmartProfileTheme
    ? rawProfile.smartTheme
    : metaTheme.smartTheme || rawProfile.smartTheme;
  const resolvedHighlights = hasExplicitSmartProfileTheme
    ? rawProfile.nicheHighlights || metaTheme.nicheHighlights
    : metaTheme.nicheHighlights || rawProfile.nicheHighlights;

  const profile: SmartProfileData = {
    ...rawProfile,
    cardTheme: resolvedThemeCardTheme,
    ...(resolvedThemeConfig ? { smartTheme: resolvedThemeConfig } : {}),
    ...(resolvedHighlights ? { nicheHighlights: resolvedHighlights } : {}),
  };
  const rawRedirectTarget =
    row.mode === 'REDIRECT_URL'
      ? row.destination_url || meta?.redirect?.targetUrl || ''
      : meta?.redirect?.targetUrl || parsedFallback.redirect.targetUrl || '';

  const priorityTier: QRTier =
    meta?.priorityTier === 'FLAGSHIP' || meta?.priorityTier === 'HIGH_VALUE'
      ? meta.priorityTier
      : 'STANDARD';

  const clientNameTrimmed = (row.client_name || '').trim();
  const titleTrimmed = (row.title || '').trim();
  const profileNameTrimmed = profile.fullName.trim();

  const isUnassignedLabel =
    /^unassigned(\s+card)?$/i.test(clientNameTrimmed) ||
    /^unassigned(\s+card)?$/i.test(titleTrimmed) ||
    /^unassigned(\s+card)?$/i.test(profileNameTrimmed);

  const assigned =
    meta?.assigned !== undefined
      ? Boolean(meta.assigned) && !isUnassignedLabel
      : Boolean(clientNameTrimmed && !isUnassignedLabel);

  const explicitClaimed =
    meta?.isClaimed !== undefined
      ? Boolean(meta.isClaimed)
      : styleObj?.is_claimed !== undefined
        ? Boolean(styleObj.is_claimed)
        : undefined;

  const rawRowStatus = String(row.status || '').trim().toLowerCase();
  const rawMetaStatus = String(
    ((meta as Record<string, unknown> | undefined)?.status ?? styleObj?.status ?? '')
  )
    .trim()
    .toLowerCase();
  const isExplicitUnclaimedStatus =
    rawRowStatus === 'unclaimed' ||
    rawRowStatus === 'unassigned' ||
    rawMetaStatus === 'unclaimed' ||
    rawMetaStatus === 'unassigned';

  const isLegacyDefaultTapzoUrl = /^https?:\/\/(www\.)?tapzo\.in\/?$/i.test(
    rawRedirectTarget.trim()
  );
  const isUnassignedOrUnclaimedByFlag =
    isExplicitUnclaimedStatus || !assigned || isUnassignedLabel || explicitClaimed === false;

  const cleanRedirectTarget =
    isUnassignedOrUnclaimedByFlag && isLegacyDefaultTapzoUrl ? '' : rawRedirectTarget;

  const redirect: RedirectData = {
    targetUrl: cleanRedirectTarget,
    fallbackUrl:
      isUnassignedOrUnclaimedByFlag &&
      /^https?:\/\/(www\.)?tapzo\.in\/?$/i.test((row.fallback_url || '').trim())
        ? ''
        : row.fallback_url ?? meta?.redirect?.fallbackUrl ?? '',
  };

  const whatsapp: WhatsAppData =
    meta?.whatsapp ||
    (parsedFallback.whatsapp.phone
      ? parsedFallback.whatsapp
      : { phone: profile.whatsapp || profile.phone || '', message: '' });
  const persistedUpiMode =
    meta?.upi?.upiMode ??
    (styleObj?.upi_mode !== undefined ? normalizeUpiQrMode(styleObj.upi_mode) : undefined);

  const upi: UpiData = meta?.upi
    ? sanitizeUpiData({
        ...meta.upi,
        upiMode: persistedUpiMode ?? meta.upi.upiMode,
      })
    : parsedFallback.upi.upiId
      ? sanitizeUpiData({
          ...parsedFallback.upi,
          upiMode: persistedUpiMode ?? parsedFallback.upi.upiMode,
        })
      : sanitizeUpiData({
          upiId: profile.upiId || '',
          payeeName: profile.fullName || '',
          amount: '',
          note: '',
          upiMode: persistedUpiMode ?? 'tapzo_page_redirect',
        });

  const hasAnyDestination = (() => {
    switch (row.mode) {
      case 'REDIRECT_URL':
        return Boolean(redirect.targetUrl.trim());
      case 'SMART_PROFILE': {
        const cleanWebsite =
          isUnassignedOrUnclaimedByFlag &&
          /^https?:\/\/(www\.)?tapzo\.in\/?$/i.test(profile.website.trim())
            ? ''
            : profile.website.trim();
        const cleanDest =
          isUnassignedOrUnclaimedByFlag &&
          /^https?:\/\/(www\.)?tapzo\.in\/?$/i.test((row.destination_url || '').trim())
            ? ''
            : (row.destination_url || '').trim();
        const hasValidName =
          Boolean(profileNameTrimmed) && !/^unassigned(\s+card)?$/i.test(profileNameTrimmed);
        return Boolean(
          hasValidName ||
            profile.phone.trim() ||
            profile.email.trim() ||
            profile.upiId.trim() ||
            cleanWebsite ||
            cleanDest
        );
      }
      case 'WHATSAPP':
        return Boolean(whatsapp.phone.trim());
      case 'UPI_PAYMENT':
        return Boolean(upi.upiId.trim());
      default:
        return Boolean((row.destination_url || '').trim());
    }
  })();

  const isClaimed =
    isUnassignedOrUnclaimedByFlag ? false : hasAnyDestination;

  const status: QRStatus =
    row.status === 'PAUSED' || row.status === 'ARCHIVED' ? row.status : 'ACTIVE';

  const cardType: CardBillingType =
    meta?.cardType === 'SUBSCRIPTION' ? 'SUBSCRIPTION' : 'NON_SUBSCRIPTION';
  const validityMonths =
    cardType === 'SUBSCRIPTION'
      ? typeof meta?.validityMonths === 'number' && meta.validityMonths > 0
        ? meta.validityMonths
        : 6
      : undefined;

  const clientSignIn: ClientSignInInfo | undefined =
    meta?.clientSignIn &&
    typeof meta.clientSignIn === 'object' &&
    (meta.clientSignIn.whatsapp || meta.clientSignIn.email)
      ? {
          clientId: String(meta.clientSignIn.clientId || ''),
          mode: meta.clientSignIn.mode === 'existing' ? 'existing' : 'new',
          whatsapp: String(meta.clientSignIn.whatsapp || ''),
          email: String(meta.clientSignIn.email || ''),
          ...(meta.clientSignIn.pinHash ? { pinHash: String(meta.clientSignIn.pinHash) } : {}),
          ...(meta.clientSignIn.pinSalt ? { pinSalt: String(meta.clientSignIn.pinSalt) } : {}),
          ...(meta.clientSignIn.pinSetAt ? { pinSetAt: String(meta.clientSignIn.pinSetAt) } : {}),
          signedInAt: String(meta.clientSignIn.signedInAt || row.updated_at || ''),
          status:
            meta.clientSignIn.status === 'ACTIVATED' || isClaimed
              ? 'ACTIVATED'
              : 'PENDING_ACTIVATION',
        }
      : undefined;

  const renewalRequests: RenewalNotification[] = Array.isArray(meta?.renewalRequests)
    ? meta.renewalRequests.filter(
        (r): r is RenewalNotification =>
          Boolean(r && typeof r === 'object' && r.id && r.utrNumber)
      )
    : [];

  return {
    id: row.id,
    slug: row.slug,
    title: row.title || `TAPZO ${row.slug}`,
    clientName: row.client_name || '',
    mode: row.mode || 'SMART_PROFILE',
    status,
    priorityTier,
    assigned: isClaimed ? assigned : false,
    isClaimed,
    claimedAt: meta?.claimedAt,
    cardType,
    validityMonths,
    activatedAt: typeof meta?.activatedAt === 'string' ? meta.activatedAt : undefined,
    expiresAt: typeof meta?.expiresAt === 'string' ? meta.expiresAt : undefined,
    clientSignIn,
    renewalRequests,
    batchId: row.batch_id || undefined,
    batchName,
    note: typeof meta?.note === 'string' ? meta.note : '',
    profile,
    redirect,
    whatsapp,
    upi,
    customization,
    qr_style_json,
    scanCount: Number(row.total_scans ?? 0),
    createdAt: row.created_at || new Date().toISOString(),
    updatedAt: row.updated_at || row.created_at || new Date().toISOString(),
  };
}

export function isQrUnclaimedOrUnassigned(qr: DynamicQR | null | undefined): boolean {
  if (!qr || qr.status === 'PAUSED' || qr.status === 'ARCHIVED') return false;
  if (String(qr.status || '').trim().toLowerCase() === 'unclaimed') return true;
  if (qr.isClaimed === false || qr.assigned === false) return true;

  const clientTrimmed = (qr.clientName || '').trim();
  const titleTrimmed = (qr.title || '').trim();
  if (
    /^unassigned(\s+card)?$/i.test(clientTrimmed) ||
    /^unassigned(\s+card)?$/i.test(titleTrimmed)
  ) {
    return true;
  }

  switch (qr.mode) {
    case 'REDIRECT_URL':
      return !qr.redirect.targetUrl.trim();
    case 'SMART_PROFILE': {
      const p = qr.profile;
      const nameTrimmed = p.fullName.trim();
      const hasValidName =
        Boolean(nameTrimmed) && !/^unassigned(\s+card)?$/i.test(nameTrimmed);
      const hasNonDefaultWebsite =
        Boolean(p.website.trim()) &&
        !/^https?:\/\/(www\.)?tapzo\.in\/?$/i.test(p.website.trim());
      return !Boolean(
        hasValidName ||
          p.phone.trim() ||
          p.email.trim() ||
          p.upiId.trim() ||
          hasNonDefaultWebsite
      );
    }
    case 'WHATSAPP':
      return !qr.whatsapp.phone.trim();
    case 'UPI_PAYMENT':
      return !qr.upi.upiId.trim();
    default:
      return false;
  }
}

function hydrateScanLogRow(
  row: DbScanLogRow,
  qrById: Map<string, DynamicQR>
): ScanLog {
  const owner = qrById.get(row.qr_id);
  const rawDevice = (row.device_type || '').toLowerCase();
  const deviceType: 'Mobile' | 'Desktop' | 'Tablet' =
    rawDevice === 'tablet'
      ? 'Tablet'
      : rawDevice === 'desktop'
        ? 'Desktop'
        : 'Mobile';

  const osBrowser = (row.os_or_browser || '').trim();
  let os = 'Unknown OS';
  let browser = 'Browser';
  if (osBrowser.includes(' · ')) {
    const [p1, p2] = osBrowser.split(' · ');
    os = p1?.trim() || os;
    browser = p2?.trim() || browser;
  } else if (osBrowser.includes(' / ')) {
    const [p1, p2] = osBrowser.split(' / ');
    os = p1?.trim() || os;
    browser = p2?.trim() || browser;
  } else if (osBrowser) {
    os = osBrowser;
  }

  const referrer = row.referrer || '';
  const source: 'Public Link' | 'Simulator' = /simulator/i.test(referrer)
    ? 'Simulator'
    : 'Public Link';

  return {
    id: row.id,
    qrId: row.qr_id,
    slug: row.slug || owner?.slug || '',
    qrTitle: owner?.title || row.slug || 'TAPZO QR',
    mode: owner?.mode || 'SMART_PROFILE',
    timestamp: row.scanned_at || new Date().toISOString(),
    deviceType,
    browser,
    os,
    source,
    referrer: referrer || undefined,
    cityOrRegion: row.city_or_region || undefined,
  };
}

function detectClientEnvironment(): {
  deviceType: 'Mobile' | 'Desktop' | 'Tablet';
  browser: string;
  os: string;
} {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const isTablet = /iPad|Tablet|PlayBook|Silk/i.test(ua);
  const isMobile = !isTablet && /Mobi|Android|iPhone|iPod/i.test(ua);
  const deviceType: 'Mobile' | 'Desktop' | 'Tablet' = isTablet
    ? 'Tablet'
    : isMobile
      ? 'Mobile'
      : 'Desktop';

  let browser = 'Chrome';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/OPR\//i.test(ua)) browser = 'Opera';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';

  let os = 'Desktop OS';
  if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/Mac OS X/i.test(ua)) os = 'macOS';
  else if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Linux/i.test(ua)) os = 'Linux';

  return { deviceType, browser, os };
}

function getClientRegionHint(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Direct';
  } catch {
    return 'Direct';
  }
}

function readAdminSecrets(): AdminSecretStore {
  return readLocalJson<AdminSecretStore>(LOCAL_PREF_KEYS.ADMIN_SECRETS, {
    whatsappApiKey: '',
    paymentGatewaySecretKey: '',
  });
}

function writeAdminSecrets(secrets: AdminSecretStore): void {
  writeLocalJson(LOCAL_PREF_KEYS.ADMIN_SECRETS, secrets);
}

function stripSecretsForLocalSettings(settings: AppSettings): AppSettings {
  return {
    ...settings,
    whatsappApi: settings.whatsappApi
      ? { ...settings.whatsappApi, apiKey: '' }
      : { ...DEFAULT_WHATSAPP_API },
    paymentGateway: settings.paymentGateway
      ? { ...settings.paymentGateway, secretKey: '' }
      : { ...DEFAULT_PAYMENT_GATEWAY },
  };
}

type LooseAppSettingsInput = {
  customBaseDomain?: string;
  organizationName?: string;
  expiryAlertTemplate?: string;
  notifications?: Partial<NotificationSettings>;
  adminProfile?: Partial<AdminProfileSettings>;
  renewalPricing?: Partial<RenewalPricing>;
  whatsappApi?: Partial<WhatsAppApiSettings>;
  paymentGateway?: Partial<PaymentGatewaySettings>;
};

function normalizeSettingsWithSecrets(raw?: LooseAppSettingsInput | null): AppSettings {
  const secrets = readAdminSecrets();
  const domainCheck = validateCustomBaseDomain(raw?.customBaseDomain || '');
  return {
    customBaseDomain: domainCheck.valid ? domainCheck.normalized : '',
    organizationName: (raw?.organizationName || '').trim() || 'TAPZO',
    notifications: normalizeNotificationSettings(raw?.notifications),
    adminProfile: normalizeAdminProfileSettings(raw?.adminProfile),
    renewalPricing: normalizeRenewalPricing(raw?.renewalPricing),
    expiryAlertTemplate:
      typeof raw?.expiryAlertTemplate === 'string' && raw.expiryAlertTemplate.trim()
        ? raw.expiryAlertTemplate.trim()
        : DEFAULT_EXPIRY_ALERT_TEMPLATE,
    whatsappApi: normalizeWhatsAppApiSettings(raw?.whatsappApi, secrets.whatsappApiKey),
    paymentGateway: normalizePaymentGatewaySettings(
      raw?.paymentGateway,
      secrets.paymentGatewaySecretKey
    ),
  };
}

function buildPublicSharedSettingsPayload(settings: AppSettings): Record<string, unknown> {
  return {
    customBaseDomain: settings.customBaseDomain || '',
    organizationName: settings.organizationName || 'TAPZO',
    adminProfile: {
      whatsappNumber: settings.adminProfile?.whatsappNumber || '',
      notificationEmail: settings.adminProfile?.notificationEmail || '',
      upiId: settings.adminProfile?.upiId || '',
    },
    renewalPricing: normalizeRenewalPricing(settings.renewalPricing),
    expiryAlertTemplate: settings.expiryAlertTemplate || DEFAULT_EXPIRY_ALERT_TEMPLATE,
    whatsappApi: {
      enabled: Boolean(settings.whatsappApi?.enabled),
      endpointUrl: settings.whatsappApi?.endpointUrl || '',
      senderPhoneId: settings.whatsappApi?.senderPhoneId || '',
    },
    paymentGateway: {
      autoRenewVerificationEnabled: Boolean(
        settings.paymentGateway?.autoRenewVerificationEnabled
      ),
      webhookUrl: settings.paymentGateway?.webhookUrl || '',
      internationalPaymentGateway: (
        settings.paymentGateway?.internationalPaymentGateway || ''
      ).trim(),
    },
    notifications: normalizeNotificationSettings(settings.notifications),
  };
}

export const qrService = {
  getSettings(): AppSettings {
    const stored = readLocalJson<Partial<AppSettings>>(LOCAL_PREF_KEYS.SETTINGS, {});
    return normalizeSettingsWithSecrets(stored);
  },

  saveSettings(next: AppSettings): AppSettings {
    const cleaned = normalizeSettingsWithSecrets(next);
    writeAdminSecrets({
      whatsappApiKey: cleaned.whatsappApi?.apiKey || '',
      paymentGatewaySecretKey: cleaned.paymentGateway?.secretKey || '',
    });
    writeLocalJson(LOCAL_PREF_KEYS.SETTINGS, stripSecretsForLocalSettings(cleaned));
    return cleaned;
  },

  async loadSharedSettings(): Promise<AppSettings> {
    const local = this.getSettings();
    try {
      const { data, error } = await supabase
        .from('qr_codes')
        .select('qr_style_json')
        .eq('slug', SYSTEM_SETTINGS_SLUG)
        .maybeSingle();

      if (error || !data) return local;
      const remoteObj = parseJsonObject((data as { qr_style_json: unknown }).qr_style_json);
      if (!remoteObj) return local;

      const remoteSettings = remoteObj as LooseAppSettingsInput;
      const merged = normalizeSettingsWithSecrets({
        ...local,
        ...remoteSettings,
        adminProfile: {
          ...local.adminProfile,
          ...remoteSettings.adminProfile,
        },
        renewalPricing: {
          ...local.renewalPricing,
          ...remoteSettings.renewalPricing,
        },
        whatsappApi: {
          ...local.whatsappApi,
          ...remoteSettings.whatsappApi,
          apiKey: local.whatsappApi?.apiKey || '',
        },
        paymentGateway: {
          ...local.paymentGateway,
          ...remoteSettings.paymentGateway,
          secretKey: local.paymentGateway?.secretKey || '',
        },
        notifications: {
          ...local.notifications,
          ...remoteSettings.notifications,
        },
      });
      writeLocalJson(LOCAL_PREF_KEYS.SETTINGS, stripSecretsForLocalSettings(merged));
      return merged;
    } catch {
      return local;
    }
  },

  async saveSettingsAsync(next: AppSettings): Promise<AppSettings> {
    const savedLocal = this.saveSettings(next);
    const sharedPayload = buildPublicSharedSettingsPayload(savedLocal);
    const now = new Date().toISOString();

    const { data: existingRow } = await supabase
      .from('qr_codes')
      .select('id')
      .eq('slug', SYSTEM_SETTINGS_SLUG)
      .maybeSingle();

    if (existingRow && (existingRow as { id?: string }).id) {
      const { error } = await supabase
        .from('qr_codes')
        .update({
          qr_style_json: sharedPayload,
          status: 'ARCHIVED',
          updated_at: now,
        })
        .eq('id', (existingRow as { id: string }).id);
      if (error) {
        throw new Error(formatSupabaseError(error, 'Failed to sync settings to Supabase'));
      }
    } else {
      const { error } = await supabase.from('qr_codes').insert({
        slug: SYSTEM_SETTINGS_SLUG,
        title: 'TAPZO System Settings',
        client_name: 'System',
        mode: 'REDIRECT_URL',
        destination_url: '',
        fallback_url: '',
        status: 'ARCHIVED',
        qr_style_json: sharedPayload,
        total_scans: 0,
        created_at: now,
        updated_at: now,
      });
      if (error) {
        throw new Error(formatSupabaseError(error, 'Failed to save settings in Supabase'));
      }
    }

    return savedLocal;
  },

  async getPublicRenewalSettings(): Promise<PublicRenewalSettings> {
    const local = this.getSettings();
    let source = local;
    try {
      const { data } = await supabase
        .from('qr_codes')
        .select('qr_style_json')
        .eq('slug', SYSTEM_SETTINGS_SLUG)
        .maybeSingle();
      const remoteObj = data
        ? (parseJsonObject((data as { qr_style_json: unknown }).qr_style_json) as LooseAppSettingsInput | null)
        : null;
      if (remoteObj) {
        source = normalizeSettingsWithSecrets({
          ...local,
          ...remoteObj,
          adminProfile: { ...local.adminProfile, ...remoteObj.adminProfile },
          renewalPricing: { ...local.renewalPricing, ...remoteObj.renewalPricing },
          paymentGateway: {
            ...local.paymentGateway,
            ...remoteObj.paymentGateway,
          },
        });
      }
    } catch {
      // Fallback to local defaults if remote read fails
    }

    return {
      organizationName: source.organizationName || 'TAPZO',
      adminWhatsapp: source.adminProfile?.whatsappNumber || '',
      adminUpiId: source.adminProfile?.upiId || '',
      internationalPaymentGateway: (
        source.paymentGateway?.internationalPaymentGateway || ''
      ).trim(),
      renewalPricing: normalizeRenewalPricing(source.renewalPricing),
    };
  },

  getResolverBaseUrl(settings?: AppSettings): string {
    const activeSettings = settings || this.getSettings();
    const custom = activeSettings.customBaseDomain.trim().replace(/\/+$/, '');
    if (custom) return custom;
    if (typeof window !== 'undefined' && window.location?.origin) {
      return window.location.origin;
    }
    return 'https://qr.tapzo.in';
  },

  getResolverUrl(slug: string, settings?: AppSettings): string {
    const base = this.getResolverBaseUrl(settings);
    return `${base}/q/${slug}`;
  },

  getQrPayload(
    qr: Pick<DynamicQR, 'slug' | 'mode' | 'upi' | 'title' | 'clientName' | 'isClaimed'>,
    settings?: AppSettings
  ): string {
    const resolverUrl = this.getResolverUrl(qr.slug, settings);
    return computeQrScanPayload(qr, resolverUrl);
  },

  getAlerts(): AlertEventLog[] {
    const alerts = readLocalJson<AlertEventLog[]>(LOCAL_PREF_KEYS.ALERTS, []);
    return [...alerts].sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );
  },

  markAllAlertsRead(): AlertEventLog[] {
    const alerts = this.getAlerts().map((a) => ({ ...a, read: true }));
    writeLocalJson(LOCAL_PREF_KEYS.ALERTS, alerts);
    return alerts;
  },

  clearAlerts(): void {
    writeLocalJson(LOCAL_PREF_KEYS.ALERTS, []);
  },

  async loadWorkspaceData(): Promise<{
    qrs: DynamicQR[];
    batches: QRBatch[];
    scans: ScanLog[];
    alerts: AlertEventLog[];
    settings: AppSettings;
  }> {
    const [qrsRes, profilesRes, batchesRes, scansRes] = await Promise.all([
      supabase.from('qr_codes').select('*').order('updated_at', { ascending: false }),
      supabase.from('smart_profiles').select('*'),
      supabase.from('qr_batches').select('*').order('created_at', { ascending: false }),
      supabase.from('scan_logs').select('*').order('scanned_at', { ascending: false }).limit(1500),
    ]);

    if (qrsRes.error) throw new Error(formatSupabaseError(qrsRes.error, 'Failed to load qr_codes'));
    if (profilesRes.error) {
      throw new Error(formatSupabaseError(profilesRes.error, 'Failed to load smart_profiles'));
    }
    if (batchesRes.error) {
      throw new Error(formatSupabaseError(batchesRes.error, 'Failed to load qr_batches'));
    }
    if (scansRes.error) {
      throw new Error(formatSupabaseError(scansRes.error, 'Failed to load scan_logs'));
    }

    const dbQrs = ((qrsRes.data || []) as DbQrCodeRow[]).filter(
      (row) => !isSystemSlug(row.slug)
    );
    const dbProfiles = (profilesRes.data || []) as DbSmartProfileRow[];
    const dbBatches = (batchesRes.data || []) as DbBatchRow[];
    const dbScans = ((scansRes.data || []) as DbScanLogRow[]).filter(
      (row) => !isSystemSlug(row.slug)
    );

    const profileByQrId = new Map<string, DbSmartProfileRow>(
      dbProfiles.map((p) => [p.qr_id, p])
    );
    const batchNameById = new Map<string, string>(
      dbBatches.map((b) => [b.id, b.batch_name])
    );

    const qrs: DynamicQR[] = dbQrs.map((row) =>
      hydrateQrRow(
        row,
        profileByQrId.get(row.id) || null,
        row.batch_id ? batchNameById.get(row.batch_id) : undefined
      )
    );

    const qrById = new Map(qrs.map((q) => [q.id, q]));

    const batches: QRBatch[] = dbBatches.map((b) => {
      const ownedQrs = qrs.filter((q) => q.batchId === b.id);
      return {
        id: b.id,
        name: b.batch_name,
        prefix: b.prefix || 'tpz',
        count: ownedQrs.length > 0 ? ownedQrs.length : Number(b.quantity || 0),
        defaultMode: ownedQrs[0]?.mode || 'SMART_PROFILE',
        createdAt: b.created_at,
        qrIds: ownedQrs.map((q) => q.id),
      };
    });

    const scans: ScanLog[] = dbScans.map((s) => hydrateScanLogRow(s, qrById));
    const alerts = this.syncAlertsFromScanLogs(scans, qrs);

    return {
      qrs,
      batches,
      scans,
      alerts,
      settings: await this.loadSharedSettings(),
    };
  },

  async fetchLiveScanSummary(): Promise<{
    totalQrs: number;
    activeQrs: number;
    pausedQrs: number;
    totalScans: number;
    syncedAt: string;
  }> {
    const { data, error } = await supabase
      .from('qr_codes')
      .select('id, slug, status, total_scans');

    if (error) {
      throw new Error(formatSupabaseError(error, 'Failed to aggregate live scan counts'));
    }

    const rows = ((data || []) as Array<{
      id: string;
      slug: string;
      status: QRStatus;
      total_scans: number | null;
    }>).filter((row) => !isSystemSlug(row.slug));

    let activeQrs = 0;
    let pausedQrs = 0;
    let totalScans = 0;

    for (const row of rows) {
      if (row.status === 'ACTIVE') activeQrs++;
      else if (row.status === 'PAUSED') pausedQrs++;
      totalScans += Number(row.total_scans ?? 0);
    }

    return {
      totalQrs: rows.length,
      activeQrs,
      pausedQrs,
      totalScans,
      syncedAt: new Date().toISOString(),
    };
  },

  subscribeToRealtimeDashboard(
    onChange: (payload: {
      table: 'qr_codes' | 'scan_logs';
      eventType: string;
      newRecord?: Record<string, unknown>;
    }) => void,
    onStatusChange?: (subscribed: boolean) => void
  ): () => void {
    const channel = supabase
      .channel('tapzo-dashboard-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'qr_codes' },
        (payload) => {
          onChange({
            table: 'qr_codes',
            eventType: payload.eventType,
            newRecord:
              payload.new && typeof payload.new === 'object'
                ? (payload.new as Record<string, unknown>)
                : undefined,
          });
        }
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'scan_logs' },
        (payload) => {
          onChange({
            table: 'scan_logs',
            eventType: payload.eventType,
            newRecord:
              payload.new && typeof payload.new === 'object'
                ? (payload.new as Record<string, unknown>)
                : undefined,
          });
        }
      )
      .subscribe((status) => {
        if (onStatusChange) {
          onStatusChange(status === 'SUBSCRIBED');
        }
      });

    return () => {
      supabase.removeChannel(channel);
    };
  },

  async getQRBySlug(slug: string): Promise<DynamicQR | null> {
    const cleanSlug = slug.trim().toLowerCase();
    if (!cleanSlug || isSystemSlug(cleanSlug)) return null;
    const { data: qrRow, error } = await supabase
      .from('qr_codes')
      .select('*')
      .eq('slug', cleanSlug)
      .maybeSingle();

    if (error) {
      throw new Error(formatSupabaseError(error, 'Failed to resolve QR slug'));
    }
    if (!qrRow) return null;

    const typedRow = qrRow as DbQrCodeRow;
    let profileRow: DbSmartProfileRow | null = null;
    if (typedRow.mode === 'SMART_PROFILE') {
      const { data: profData } = await supabase
        .from('smart_profiles')
        .select('*')
        .eq('qr_id', typedRow.id)
        .maybeSingle();
      profileRow = (profData as DbSmartProfileRow | null) || null;
    }

    let batchName: string | undefined;
    if (typedRow.batch_id) {
      const { data: batchData } = await supabase
        .from('qr_batches')
        .select('batch_name')
        .eq('id', typedRow.batch_id)
        .maybeSingle();
      batchName = (batchData as { batch_name?: string } | null)?.batch_name;
    }

    return hydrateQrRow(typedRow, profileRow, batchName);
  },

  async createQR(
    input: Omit<DynamicQR, 'id' | 'slug' | 'scanCount' | 'createdAt' | 'updatedAt'> & {
      slug?: string;
    }
  ): Promise<DynamicQR> {
    const { data: slugRows, error: slugErr } = await supabase.from('qr_codes').select('slug');
    if (slugErr) throw new Error(formatSupabaseError(slugErr, 'Failed to verify unique slug'));

    const existingSlugs = new Set(
      ((slugRows || []) as Array<{ slug: string }>).map((r) => r.slug.toLowerCase())
    );
    const slug =
      input.slug && !existingSlugs.has(input.slug.toLowerCase())
        ? input.slug.toLowerCase()
        : generateUniqueSlug(existingSlugs);

    const now = new Date().toISOString();
    const rawDestinationUrl = buildDestinationUrlForDb(input);
    const hasDestination = (() => {
      switch (input.mode) {
        case 'REDIRECT_URL':
          return Boolean(input.redirect.targetUrl.trim());
        case 'SMART_PROFILE':
          return Boolean(
            (input.profile.fullName.trim() &&
              !/^unassigned(\s+card)?$/i.test(input.profile.fullName.trim())) ||
              input.profile.phone.trim() ||
              input.profile.email.trim() ||
              input.profile.upiId.trim() ||
              input.profile.website.trim()
          );
        case 'WHATSAPP':
          return Boolean(input.whatsapp.phone.trim());
        case 'UPI_PAYMENT':
          return Boolean(input.upi.upiId.trim());
        default:
          return Boolean(rawDestinationUrl.trim());
      }
    })();

    const isClaimed =
      input.isClaimed === false || input.assigned === false ? false : hasDestination;
    const assigned = isClaimed;
    const destinationUrl = isClaimed ? rawDestinationUrl : '';
    const effectiveRedirect: RedirectData = isClaimed
      ? input.redirect
      : { targetUrl: '', fallbackUrl: '' };
    const effectiveWhatsapp: WhatsAppData = isClaimed
      ? input.whatsapp
      : { phone: '', message: '' };
    const effectiveUpi: UpiData = isClaimed
      ? sanitizeUpiData(input.upi)
      : { upiId: '', payeeName: '', amount: '', note: '', upiMode: normalizeUpiQrMode(input.upi?.upiMode) };
    const effectiveProfile: SmartProfileData = isClaimed
      ? input.profile
      : {
          ...createEmptyProfile(),
          company: '',
          cardTheme: normalizeCardTheme(input.profile.cardTheme || 'obsidian'),
          ...(input.profile.smartTheme ? { smartTheme: input.profile.smartTheme } : {}),
          ...(input.profile.nicheHighlights ? { nicheHighlights: input.profile.nicheHighlights } : {}),
          saveContactVcfEnabled: input.profile.saveContactVcfEnabled !== false,
        };

    const normalizedCustom = normalizeCustomization(input.customization);
    const cleanNote = (input.note || '').trim().slice(0, 240);
    const cardType: CardBillingType =
      input.cardType === 'SUBSCRIPTION' ? 'SUBSCRIPTION' : 'NON_SUBSCRIPTION';
    const validityMonths =
      cardType === 'SUBSCRIPTION' ? Math.max(1, Number(input.validityMonths || 6)) : undefined;
    const activatedAt =
      cardType === 'SUBSCRIPTION' && isClaimed ? input.activatedAt || now : undefined;
    const expiresAt =
      cardType === 'SUBSCRIPTION' && isClaimed
        ? input.expiresAt || addMonthsIso(activatedAt || now, validityMonths || 6)
        : undefined;

    const effectiveThemeMeta = extractSanitizedThemeMeta(input.profile);
    const stylePayload = buildDbStylePayload(normalizedCustom, {
      priorityTier: input.priorityTier || 'STANDARD',
      assigned,
      isClaimed,
      claimedAt: isClaimed ? input.claimedAt || now : undefined,
      cardType,
      validityMonths,
      activatedAt,
      expiresAt,
      clientSignIn: input.clientSignIn,
      renewalRequests: input.renewalRequests,
      note: cleanNote || undefined,
      whatsapp: effectiveWhatsapp,
      upi: effectiveUpi,
      redirect: effectiveRedirect,
      ...effectiveThemeMeta,
    });

    const { data: insertedRow, error: insertErr } = await supabase
      .from('qr_codes')
      .insert({
        slug,
        title: input.title,
        client_name: isClaimed ? input.clientName : input.clientName.trim() || 'Unassigned Card',
        batch_id: input.batchId || null,
        mode: input.mode,
        destination_url: destinationUrl,
        fallback_url: isClaimed ? input.redirect.fallbackUrl || '' : '',
        status: input.status,
        qr_style_json: stylePayload,
        total_scans: 0,
        created_at: now,
        updated_at: now,
      })
      .select('*')
      .single();

    if (insertErr || !insertedRow) {
      throw new Error(formatSupabaseError(insertErr, 'Failed to create QR code'));
    }

    const createdRow = insertedRow as DbQrCodeRow;
    let profileRow: DbSmartProfileRow | null = null;

    if (input.mode === 'SMART_PROFILE' || (isClaimed && effectiveProfile.fullName.trim())) {
      const profPayload = buildSmartProfileDbRow(createdRow.id, effectiveProfile);
      const { data: profData, error: profErr } = await supabase
        .from('smart_profiles')
        .upsert(profPayload, { onConflict: 'qr_id' })
        .select('*')
        .single();
      if (profErr) {
        throw new Error(formatSupabaseError(profErr, 'QR saved, but Smart Profile failed'));
      }
      profileRow = (profData as DbSmartProfileRow) || null;
    }

    let batchName = input.batchName;
    if (!batchName && createdRow.batch_id) {
      const { data: batchData } = await supabase
        .from('qr_batches')
        .select('batch_name')
        .eq('id', createdRow.batch_id)
        .maybeSingle();
      batchName = (batchData as { batch_name?: string } | null)?.batch_name;
    }

    return hydrateQrRow(createdRow, profileRow, batchName);
  },

  async updateQR(
    id: string,
    patch: Partial<Omit<DynamicQR, 'id' | 'slug' | 'createdAt'>>
  ): Promise<DynamicQR | null> {
    const { data: existingData, error: fetchErr } = await supabase
      .from('qr_codes')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (fetchErr) throw new Error(formatSupabaseError(fetchErr, 'Failed to load QR for update'));
    if (!existingData) return null;

    const existingRow = existingData as DbQrCodeRow;
    const { data: existingProfData } = await supabase
      .from('smart_profiles')
      .select('*')
      .eq('qr_id', id)
      .maybeSingle();

    const currentHydrated = hydrateQrRow(
      existingRow,
      (existingProfData as DbSmartProfileRow | null) || null
    );

    const nextMode = patch.mode ?? currentHydrated.mode;
    const nextProfile = patch.profile ?? currentHydrated.profile;
    const nextRedirect = patch.redirect ?? currentHydrated.redirect;
    const nextWhatsapp = patch.whatsapp ?? currentHydrated.whatsapp;
    const nextUpi = patch.upi ?? currentHydrated.upi;
    const nextStatus = patch.status ?? currentHydrated.status;
    const nextTitle = patch.title ?? currentHydrated.title;
    const nextClientName = patch.clientName ?? currentHydrated.clientName;
    const nextAssigned = patch.assigned ?? currentHydrated.assigned;
    const nextPriorityTier = patch.priorityTier ?? currentHydrated.priorityTier ?? 'STANDARD';

    const nextDestinationUrl = buildDestinationUrlForDb({
      mode: nextMode,
      redirect: nextRedirect,
      whatsapp: nextWhatsapp,
      upi: sanitizeUpiData(nextUpi),
      profile: nextProfile,
      clientName: nextClientName,
      title: nextTitle,
    });

    const hasDestination =
      Boolean(nextDestinationUrl.trim()) ||
      (nextMode === 'SMART_PROFILE' &&
        Boolean(
          (nextProfile.fullName.trim() &&
            !/^unassigned(\s+card)?$/i.test(nextProfile.fullName.trim())) ||
            nextProfile.phone.trim() ||
            nextProfile.email.trim() ||
            nextProfile.upiId.trim() ||
            nextProfile.website.trim()
        ));

    const nextIsClaimed =
      patch.isClaimed === false
        ? false
        : patch.isClaimed === true
          ? hasDestination
          : Boolean(currentHydrated.isClaimed) && hasDestination;

    const effectiveAssigned = nextIsClaimed ? Boolean(nextAssigned) : false;
    const effectiveDestinationUrl = nextIsClaimed ? nextDestinationUrl : '';
    const effectiveFallbackUrl = nextIsClaimed ? nextRedirect.fallbackUrl || '' : '';
    const effectiveClientName = nextIsClaimed
      ? nextClientName
      : nextClientName.trim() || 'Unassigned Card';

    const nextCustomization = patch.customization
      ? normalizeCustomization(patch.customization)
      : patch.qr_style_json
        ? deserializeQrStyleJson(patch.qr_style_json, currentHydrated.customization)
        : normalizeCustomization(currentHydrated.customization);

    const nextNote =
      patch.note !== undefined
        ? patch.note.trim().slice(0, 240)
        : (currentHydrated.note || '').trim().slice(0, 240);

    const now = new Date().toISOString();
    const nextCardType: CardBillingType =
      patch.cardType ?? currentHydrated.cardType ?? 'NON_SUBSCRIPTION';
    const nextValidityMonths =
      nextCardType === 'SUBSCRIPTION'
        ? patch.validityMonths ?? currentHydrated.validityMonths ?? 6
        : undefined;
    const nextActivatedAt =
      nextCardType === 'SUBSCRIPTION' && nextIsClaimed
        ? patch.activatedAt || currentHydrated.activatedAt || now
        : patch.activatedAt ?? currentHydrated.activatedAt;
    const nextExpiresAt =
      nextCardType === 'SUBSCRIPTION'
        ? patch.expiresAt ??
          currentHydrated.expiresAt ??
          (nextIsClaimed ? addMonthsIso(nextActivatedAt || now, nextValidityMonths || 6) : undefined)
        : undefined;
    const nextClientSignIn = patch.clientSignIn ?? currentHydrated.clientSignIn;
    const nextRenewalRequests = patch.renewalRequests ?? currentHydrated.renewalRequests;

    const nextThemeMeta = extractSanitizedThemeMeta(nextProfile);
    const stylePayload = buildDbStylePayload(nextCustomization, {
      priorityTier: nextPriorityTier,
      assigned: effectiveAssigned,
      isClaimed: nextIsClaimed,
      claimedAt: nextIsClaimed ? patch.claimedAt || currentHydrated.claimedAt || now : undefined,
      cardType: nextCardType,
      validityMonths: nextValidityMonths,
      activatedAt: nextActivatedAt,
      expiresAt: nextExpiresAt,
      clientSignIn: nextClientSignIn,
      renewalRequests: nextRenewalRequests,
      note: nextNote || undefined,
      whatsapp: nextIsClaimed ? nextWhatsapp : { phone: '', message: '' },
      upi: nextIsClaimed
        ? sanitizeUpiData(nextUpi)
        : {
            upiId: '',
            payeeName: '',
            amount: '',
            note: '',
            upiMode: normalizeUpiQrMode(nextUpi?.upiMode),
          },
      redirect: nextIsClaimed ? nextRedirect : { targetUrl: '', fallbackUrl: '' },
      ...nextThemeMeta,
    });

    const { data: updatedRow, error: updateErr } = await supabase
      .from('qr_codes')
      .update({
        title: nextTitle,
        client_name: effectiveClientName,
        mode: nextMode,
        destination_url: effectiveDestinationUrl,
        fallback_url: effectiveFallbackUrl,
        status: nextStatus,
        qr_style_json: stylePayload,
        updated_at: now,
      })
      .eq('id', id)
      .select('*')
      .single();

    if (updateErr || !updatedRow) {
      throw new Error(formatSupabaseError(updateErr, 'Failed to update QR code'));
    }

    let updatedProfile: DbSmartProfileRow | null =
      (existingProfData as DbSmartProfileRow | null) || null;

    const shouldUpsertProfile =
      patch.profile !== undefined ||
      patch.isClaimed === false ||
      (nextMode === 'SMART_PROFILE' && !existingProfData);

    if (shouldUpsertProfile) {
      const profPayload = buildSmartProfileDbRow(id, nextProfile);
      const { data: profData, error: profErr } = await supabase
        .from('smart_profiles')
        .upsert(profPayload, { onConflict: 'qr_id' })
        .select('*')
        .single();
      if (profErr) {
        throw new Error(formatSupabaseError(profErr, 'Failed to update Smart Profile'));
      }
      updatedProfile = (profData as DbSmartProfileRow) || null;
    }

    let batchName = currentHydrated.batchName;
    if (!batchName && existingRow.batch_id) {
      const { data: batchData } = await supabase
        .from('qr_batches')
        .select('batch_name')
        .eq('id', existingRow.batch_id)
        .maybeSingle();
      batchName = (batchData as { batch_name?: string } | null)?.batch_name;
    }

    return hydrateQrRow(updatedRow as DbQrCodeRow, updatedProfile, batchName);
  },

  async duplicateQR(id: string): Promise<DynamicQR | null> {
    const { data: origRow, error } = await supabase
      .from('qr_codes')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (error) throw new Error(formatSupabaseError(error, 'Failed to duplicate QR'));
    if (!origRow) return null;

    const { data: profData } = await supabase
      .from('smart_profiles')
      .select('*')
      .eq('qr_id', id)
      .maybeSingle();

    const original = hydrateQrRow(
      origRow as DbQrCodeRow,
      (profData as DbSmartProfileRow | null) || null
    );

    return this.createQR({
      title: `${original.title} (Copy)`,
      clientName: original.clientName,
      mode: original.mode,
      status: original.status,
      priorityTier: original.priorityTier,
      assigned: true,
      note: original.note,
      profile: { ...original.profile },
      redirect: { ...original.redirect },
      whatsapp: { ...original.whatsapp },
      upi: { ...original.upi },
      customization: normalizeCustomization(original.customization),
    });
  },

  async quickAssignQR(
    id: string,
    payload: {
      title: string;
      clientName: string;
      mode: QRMode;
      targetUrl?: string;
      fullName?: string;
      designation?: string;
      company?: string;
      phone?: string;
      upiId?: string;
      payeeName?: string;
      upiMode?: UpiQrMode;
      amount?: string;
      note?: string;
    }
  ): Promise<DynamicQR | null> {
    const { data: existingRow, error } = await supabase
      .from('qr_codes')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (error) throw new Error(formatSupabaseError(error, 'Failed to fetch card for assignment'));
    if (!existingRow) return null;

    const { data: profData } = await supabase
      .from('smart_profiles')
      .select('*')
      .eq('qr_id', id)
      .maybeSingle();

    const existing = hydrateQrRow(
      existingRow as DbQrCodeRow,
      (profData as DbSmartProfileRow | null) || null
    );

    const nextProfile = { ...existing.profile };
    if (payload.mode === 'SMART_PROFILE') {
      nextProfile.fullName = payload.fullName?.trim() || payload.clientName.trim();
      nextProfile.designation = payload.designation?.trim() || nextProfile.designation;
      nextProfile.company = payload.company?.trim() || nextProfile.company || 'TAPZO';
      nextProfile.phone = payload.phone?.trim() || nextProfile.phone;
    }

    const nextRedirect = { ...existing.redirect };
    if (payload.mode === 'REDIRECT_URL' && payload.targetUrl) {
      const check = validateUrl(payload.targetUrl, ['https:', 'http:'], true);
      if (check.valid && check.normalized) {
        nextRedirect.targetUrl = check.normalized;
      }
    }

    const nextWa = { ...existing.whatsapp };
    if (payload.mode === 'WHATSAPP' && payload.phone) {
      nextWa.phone = payload.phone.trim();
    }

    const nextUpi = { ...existing.upi };
    if (payload.mode === 'UPI_PAYMENT') {
      const cleanUpiId = (payload.upiId ?? nextUpi.upiId ?? '').trim();
      if (payload.upiId !== undefined) nextUpi.upiId = cleanUpiId;
      nextUpi.upiMode = normalizeUpiQrMode(payload.upiMode ?? nextUpi.upiMode);
      nextUpi.payeeName =
        payload.payeeName !== undefined
          ? payload.payeeName.trim()
          : payload.clientName.trim() || nextUpi.payeeName;
      if (payload.amount !== undefined) nextUpi.amount = payload.amount.trim();
      if (payload.note !== undefined) nextUpi.note = payload.note.trim();
    }

    const fallbackClientName =
      payload.clientName.trim() ||
      (payload.mode === 'UPI_PAYMENT'
        ? getUpiPayeeFallback(nextUpi.upiId, nextUpi.payeeName)
        : 'Client');

    return this.updateQR(id, {
      title: payload.title.trim() || `${fallbackClientName} — Card`,
      clientName: fallbackClientName,
      mode: payload.mode,
      assigned: true,
      isClaimed: true,
      claimedAt: new Date().toISOString(),
      status: 'ACTIVE',
      profile: nextProfile,
      redirect: nextRedirect,
      whatsapp: nextWa,
      upi: nextUpi,
    });
  },

  async claimPublicQR(
    slug: string,
    payload: PublicClaimPayload
  ): Promise<{ qr: DynamicQR; alreadyClaimed: boolean }> {
    const cleanSlug = slug.trim().toLowerCase();
    if (!cleanSlug) {
      throw new Error('Missing QR slug.');
    }

    const { data: existingData, error: fetchErr } = await supabase
      .from('qr_codes')
      .select('*')
      .eq('slug', cleanSlug)
      .maybeSingle();

    if (fetchErr) {
      throw new Error(formatSupabaseError(fetchErr, 'Failed to verify QR activation status'));
    }
    if (!existingData) {
      throw new Error(`No dynamic TAPZO card is registered for slug ${cleanSlug}.`);
    }

    const existingRow = existingData as DbQrCodeRow;
    if (existingRow.status === 'PAUSED' || existingRow.status === 'ARCHIVED') {
      throw new Error('This QR card is currently paused or archived and cannot be activated.');
    }

    let profileRow: DbSmartProfileRow | null = null;
    if (existingRow.mode === 'SMART_PROFILE') {
      const { data: profData } = await supabase
        .from('smart_profiles')
        .select('*')
        .eq('qr_id', existingRow.id)
        .maybeSingle();
      profileRow = (profData as DbSmartProfileRow | null) || null;
    }

    let batchName: string | undefined;
    if (existingRow.batch_id) {
      const { data: batchData } = await supabase
        .from('qr_batches')
        .select('batch_name')
        .eq('id', existingRow.batch_id)
        .maybeSingle();
      batchName = (batchData as { batch_name?: string } | null)?.batch_name;
    }

    const hydrated = hydrateQrRow(existingRow, profileRow, batchName);
    if (hydrated.cardType === 'SUBSCRIPTION' && isSubscriptionExpired(hydrated)) {
      throw new Error('This subscription card has expired. Please renew to reactivate it.');
    }
    if (!isQrUnclaimedOrUnassigned(hydrated)) {
      return { qr: hydrated, alreadyClaimed: true };
    }

    if (payload.mode !== hydrated.mode) {
      throw new Error('Activation mode does not match this QR card configuration.');
    }

    const now = new Date().toISOString();
    const styleObj = parseJsonObject(existingRow.qr_style_json);
    const meta = (styleObj?._tapzo as TapzoStyleMeta | undefined) || {};

    let cleanTitle = '';
    let nextClientName = '';
    let destinationUrl = '';
    let nextRedirect: RedirectData = {
      targetUrl: '',
      fallbackUrl: hydrated.redirect.fallbackUrl || '',
    };
    let nextWhatsapp: WhatsAppData = { phone: '', message: '' };
    let nextUpi: UpiData = {
      upiId: '',
      payeeName: '',
      amount: '',
      note: '',
      upiMode: normalizeUpiQrMode(hydrated.upi?.upiMode),
    };
    let nextProfile: SmartProfileData | null = null;

    if (payload.mode === 'SMART_PROFILE') {
      const p = payload.profile;
      const fullName = p.fullName.trim().slice(0, 120);
      if (!fullName || /^unassigned(\s+card)?$/i.test(fullName)) {
        throw new Error('Full Name is required to activate your Smart Profile.');
      }

      const phone = p.phone.trim() ? normalizePhoneNumber(p.phone).slice(0, 32) : '';
      const whatsapp = p.whatsapp.trim() ? normalizePhoneNumber(p.whatsapp).slice(0, 32) : '';
      const email = p.email.trim().slice(0, 160);
      const upiId = p.upiId.trim().slice(0, 120);
      const avatarUrl = p.avatarUrl.trim();

      if (p.phone.trim() && !isValidPhone(phone)) {
        throw new Error('Enter a valid Phone Number (7–15 digits).');
      }
      if (p.whatsapp.trim() && !isValidPhone(whatsapp)) {
        throw new Error('Enter a valid WhatsApp Number (7–15 digits).');
      }
      if (email && !isValidEmail(email)) {
        throw new Error('Enter a valid Email address.');
      }
      if (upiId && !isValidUpiId(upiId)) {
        throw new Error('Enter a valid UPI ID containing "@" (e.g., name@okaxis).');
      }
      if (avatarUrl) {
        if (avatarUrl.length > 700_000) {
          throw new Error('Profile photo data is too large. Please use a smaller image or URL.');
        }
        if (!isSafeImageSrc(avatarUrl)) {
          throw new Error('Profile Photo must be a valid https:// URL or uploaded PNG/JPEG/WebP.');
        }
      }

      const validateOptionalWeb = (raw: string, label: string): string => {
        const trimmed = raw.trim();
        if (!trimmed) return '';
        const check = validateUrl(trimmed, ['https:', 'http:'], true);
        if (!check.valid || !check.normalized) {
          throw new Error(`${label}: ${check.error || 'Enter a valid http:// or https:// URL.'}`);
        }
        return check.normalized;
      };

      const website = validateOptionalWeb(p.website, 'Website URL');
      const instagram = validateOptionalWeb(p.instagram, 'Instagram URL');
      const linkedin = validateOptionalWeb(p.linkedin, 'LinkedIn URL');
      const youtube = validateOptionalWeb(p.youtube, 'YouTube URL');
      const googleMaps = validateOptionalWeb(p.googleMaps, 'Google Maps Location URL');

      const designation = p.designation.trim().slice(0, 120);
      const company = p.company.trim().slice(0, 120);
      const bio = p.bio.trim().slice(0, 500);

      const nextCardTheme = normalizeCardTheme(
        p.smartTheme?.presetId || p.cardTheme || hydrated.profile.cardTheme || 'obsidian'
      );
      const nextSmartTheme = sanitizeSmartProfileThemeConfig(
        p.smartTheme ?? hydrated.profile.smartTheme,
        nextCardTheme
      );
      const nextNicheHighlights = sanitizeNicheHighlights(p.nicheHighlights);

      nextProfile = {
        fullName,
        designation,
        company,
        bio,
        avatarUrl,
        phone,
        whatsapp,
        email,
        website,
        upiId,
        instagram,
        linkedin,
        youtube,
        googleMaps,
        cardTheme: nextCardTheme,
        ...(nextSmartTheme ? { smartTheme: nextSmartTheme } : {}),
        ...(nextNicheHighlights ? { nicheHighlights: nextNicheHighlights } : {}),
        saveContactVcfEnabled: hydrated.profile.saveContactVcfEnabled !== false,
      };

      cleanTitle = company ? `${fullName} — ${company}` : `${fullName} — Smart Card`;
      nextClientName = fullName;
      destinationUrl = website || '';
    } else if (payload.mode === 'REDIRECT_URL') {
      const nameOrTitle = payload.title.trim().slice(0, 120);
      if (!nameOrTitle || /^unassigned(\s+card)?$/i.test(nameOrTitle)) {
        throw new Error('Please enter a Name / Title.');
      }

      const urlCheck = validateUrl(payload.websiteUrl, ['https:', 'http:'], true);
      if (!payload.websiteUrl.trim() || !urlCheck.valid || !urlCheck.normalized) {
        throw new Error(urlCheck.error || 'Enter a valid Website URL (https://...).');
      }

      cleanTitle = nameOrTitle;
      nextClientName = nameOrTitle;
      destinationUrl = urlCheck.normalized;
      nextRedirect = {
        targetUrl: urlCheck.normalized,
        fallbackUrl: hydrated.redirect.fallbackUrl || '',
      };
    } else if (payload.mode === 'WHATSAPP') {
      const cleanName = payload.name.trim().slice(0, 120);
      if (!cleanName || /^unassigned(\s+card)?$/i.test(cleanName)) {
        throw new Error('Please enter your Name.');
      }

      const cleanPhone = normalizePhoneNumber(payload.whatsappNumber).slice(0, 32);
      if (!cleanPhone || !isValidPhone(cleanPhone)) {
        throw new Error('Enter a valid WhatsApp Number with country code (7–15 digits).');
      }

      const waUrl = buildWhatsAppUrl(cleanPhone, '');
      if (!waUrl) {
        throw new Error('Unable to build WhatsApp link from this number.');
      }

      cleanTitle = cleanName;
      nextClientName = cleanName;
      destinationUrl = waUrl;
      nextWhatsapp = {
        phone: cleanPhone,
        message: '',
      };
    } else if (payload.mode === 'UPI_PAYMENT') {
      const upiMode: UpiQrMode = normalizeUpiQrMode(payload.upiMode);
      const rawName = (payload.payeeName ?? payload.name ?? '').trim().slice(0, 120);
      if (upiMode !== 'direct_upi' && (!rawName || /^unassigned(\s+card)?$/i.test(rawName))) {
        throw new Error('Please enter your Name.');
      }

      const cleanUpiId = payload.upiId.trim().slice(0, 120);
      if (!cleanUpiId || !isValidUpiId(cleanUpiId)) {
        throw new Error('Enter a valid UPI ID containing "@" (e.g., business@icici).');
      }

      const cleanAmount = (payload.amount ?? '').trim().slice(0, 32);
      if (cleanAmount && (Number.isNaN(Number(cleanAmount)) || Number(cleanAmount) <= 0)) {
        throw new Error('Amount must be a positive number or left blank.');
      }
      const cleanNote = (payload.note ?? '').trim().slice(0, 120);

      const cleanPayee =
        rawName && !/^unassigned(\s+card)?$/i.test(rawName) ? rawName : '';
      const fallbackDisplay = cleanPayee || getUpiPayeeFallback(cleanUpiId);
      const upiUrl = buildUpiUrl(
        cleanUpiId,
        cleanPayee,
        cleanAmount,
        cleanNote,
        fallbackDisplay
      );
      if (!upiUrl) {
        throw new Error('Unable to build UPI payment link from this UPI ID.');
      }

      cleanTitle = cleanPayee || fallbackDisplay;
      nextClientName = cleanPayee || fallbackDisplay;
      destinationUrl = upiUrl;
      nextUpi = {
        upiId: cleanUpiId,
        payeeName: cleanPayee,
        amount: cleanAmount,
        note: cleanNote,
        upiMode,
      };
    }

    const nextCardType: CardBillingType = hydrated.cardType || 'NON_SUBSCRIPTION';
    const nextValidityMonths =
      nextCardType === 'SUBSCRIPTION' ? hydrated.validityMonths || 6 : undefined;
    const nextActivatedAt =
      nextCardType === 'SUBSCRIPTION' ? hydrated.activatedAt || now : hydrated.activatedAt;
    const nextExpiresAt =
      nextCardType === 'SUBSCRIPTION'
        ? hydrated.expiresAt || addMonthsIso(nextActivatedAt || now, nextValidityMonths || 6)
        : undefined;

    const mergedSignIn: ClientSignInInfo | undefined = meta.clientSignIn
      ? {
          ...meta.clientSignIn,
          status: 'ACTIVATED',
        }
      : payload.clientSignIn?.whatsapp
        ? {
            clientId: payload.clientSignIn.clientId || generateId('cli'),
            mode: payload.clientSignIn.mode === 'existing' ? 'existing' : 'new',
            whatsapp: normalizePhoneNumber(payload.clientSignIn.whatsapp),
            email: payload.clientSignIn.email.trim(),
            ...(payload.clientSignIn.pinHash ? { pinHash: payload.clientSignIn.pinHash } : {}),
            ...(payload.clientSignIn.pinSalt ? { pinSalt: payload.clientSignIn.pinSalt } : {}),
            signedInAt: now,
            status: 'ACTIVATED',
          }
        : undefined;

    const claimThemeSource =
      payload.mode === 'SMART_PROFILE' && nextProfile
        ? {
            cardTheme: nextProfile.cardTheme,
            smartTheme: nextProfile.smartTheme,
            nicheHighlights: nextProfile.nicheHighlights,
          }
        : payload.mode !== 'SMART_PROFILE'
          ? {
              cardTheme:
                payload.smartTheme?.presetId ||
                payload.cardTheme ||
                hydrated.profile.cardTheme ||
                'obsidian',
              smartTheme: payload.smartTheme ?? hydrated.profile.smartTheme,
              nicheHighlights:
                payload.nicheHighlights !== undefined
                  ? payload.nicheHighlights
                  : hydrated.profile.nicheHighlights,
            }
          : undefined;
    const claimThemeMeta = extractSanitizedThemeMeta(claimThemeSource);

    const stylePayload = buildDbStylePayload(hydrated.customization, {
      ...meta,
      priorityTier: hydrated.priorityTier || 'STANDARD',
      assigned: true,
      isClaimed: true,
      claimedAt: now,
      cardType: nextCardType,
      validityMonths: nextValidityMonths,
      activatedAt: nextActivatedAt,
      expiresAt: nextExpiresAt,
      clientSignIn: mergedSignIn,
      note: meta.note || hydrated.note || undefined,
      redirect: nextRedirect,
      whatsapp: nextWhatsapp,
      upi: nextUpi,
      ...claimThemeMeta,
    });

    const updatePayload = {
      title: cleanTitle,
      client_name: nextClientName,
      mode: existingRow.mode,
      destination_url: destinationUrl,
      status: 'ACTIVE' as QRStatus,
      qr_style_json: stylePayload,
      updated_at: now,
    };

    const baseUpdateQuery = supabase
      .from('qr_codes')
      .update(updatePayload)
      .eq('id', existingRow.id);

    const { data: initialUpdatedRows, error: updateErr } = await (
      existingRow.updated_at
        ? baseUpdateQuery.eq('updated_at', existingRow.updated_at)
        : baseUpdateQuery.is('updated_at', null)
    ).select('*');

    if (updateErr) {
      throw new Error(formatSupabaseError(updateErr, 'Failed to activate QR code'));
    }

    let updatedRows = initialUpdatedRows;
    if (!updatedRows || updatedRows.length === 0) {
      const refetched = await this.getQRBySlug(cleanSlug);
      if (!refetched) {
        throw new Error(`No dynamic TAPZO card is registered for slug ${cleanSlug}.`);
      }
      if (!isQrUnclaimedOrUnassigned(refetched)) {
        return { qr: refetched, alreadyClaimed: true };
      }
      // Concurrent scan bumped updated_at while the card remained unclaimed; finalize claim now.
      const { data: retryRows, error: retryErr } = await supabase
        .from('qr_codes')
        .update(updatePayload)
        .eq('id', refetched.id)
        .select('*');
      if (retryErr) {
        throw new Error(formatSupabaseError(retryErr, 'Failed to activate QR code'));
      }
      updatedRows = retryRows;
    }

    if (!updatedRows || updatedRows.length === 0) {
      throw new Error('Unable to persist QR activation in Supabase. Please try again.');
    }

    let savedProfileRow = profileRow;
    if (existingRow.mode === 'SMART_PROFILE' && nextProfile) {
      const profPayload = buildSmartProfileDbRow(existingRow.id, nextProfile);
      const { data: profData, error: profErr } = await supabase
        .from('smart_profiles')
        .upsert(profPayload, { onConflict: 'qr_id' })
        .select('*')
        .single();
      if (profErr) {
        throw new Error(formatSupabaseError(profErr, 'QR claimed, but failed saving Smart Profile'));
      }
      savedProfileRow = (profData as DbSmartProfileRow) || null;
    }

    return {
      qr: hydrateQrRow(updatedRows[0] as DbQrCodeRow, savedProfileRow, hydrated.batchName),
      alreadyClaimed: false,
    };
  },

  async updateQRNote(id: string, note: string): Promise<DynamicQR | null> {
    const { data: existingData, error: fetchErr } = await supabase
      .from('qr_codes')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (fetchErr) throw new Error(formatSupabaseError(fetchErr, 'Failed to load QR note'));
    if (!existingData) return null;

    const existingRow = existingData as DbQrCodeRow;
    const styleObj = parseJsonObject(existingRow.qr_style_json) || {};
    const existingMeta = (styleObj._tapzo as TapzoStyleMeta | undefined) || {};
    const customization = deserializeQrStyleJson(existingRow.qr_style_json);
    const cleanNote = note.trim().slice(0, 240);

    const nextMeta: TapzoStyleMeta = { ...existingMeta };
    if (cleanNote) {
      nextMeta.note = cleanNote;
    } else {
      delete nextMeta.note;
    }

    const nextStylePayload = buildDbStylePayload(customization, nextMeta);

    const now = new Date().toISOString();
    const { data: updatedRow, error: updateErr } = await supabase
      .from('qr_codes')
      .update({
        qr_style_json: nextStylePayload,
        updated_at: now,
      })
      .eq('id', id)
      .select('*')
      .single();

    if (updateErr || !updatedRow) {
      throw new Error(formatSupabaseError(updateErr, 'Failed to save QR note'));
    }

    let profileRow: DbSmartProfileRow | null = null;
    if (existingRow.mode === 'SMART_PROFILE') {
      const { data: profData } = await supabase
        .from('smart_profiles')
        .select('*')
        .eq('qr_id', id)
        .maybeSingle();
      profileRow = (profData as DbSmartProfileRow | null) || null;
    }

    let batchName: string | undefined;
    if (existingRow.batch_id) {
      const { data: batchData } = await supabase
        .from('qr_batches')
        .select('batch_name')
        .eq('id', existingRow.batch_id)
        .maybeSingle();
      batchName = (batchData as { batch_name?: string } | null)?.batch_name;
    }

    return hydrateQrRow(updatedRow as DbQrCodeRow, profileRow, batchName);
  },

  async toggleStatus(id: string): Promise<DynamicQR | null> {
    const { data: row, error } = await supabase
      .from('qr_codes')
      .select('status')
      .eq('id', id)
      .maybeSingle();
    if (error) throw new Error(formatSupabaseError(error, 'Failed to check QR status'));
    if (!row) return null;
    const nextStatus: QRStatus = row.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE';
    return this.updateQR(id, { status: nextStatus });
  },

  async deleteQR(id: string): Promise<void> {
    const { error: scanErr } = await supabase.from('scan_logs').delete().eq('qr_id', id);
    if (scanErr) throw new Error(formatSupabaseError(scanErr, 'Failed to clean scan logs'));

    const { error: profErr } = await supabase.from('smart_profiles').delete().eq('qr_id', id);
    if (profErr) throw new Error(formatSupabaseError(profErr, 'Failed to delete smart profile'));

    const { error: qrErr } = await supabase.from('qr_codes').delete().eq('id', id);
    if (qrErr) throw new Error(formatSupabaseError(qrErr, 'Failed to delete QR code'));

    const existingAlerts = this.getAlerts();
    writeLocalJson(
      LOCAL_PREF_KEYS.ALERTS,
      existingAlerts.filter((a) => a.qrId !== id)
    );
  },

  async deleteBatch(batchId: string, deleteQRs = true): Promise<void> {
    const { data: batchQrs, error: listErr } = await supabase
      .from('qr_codes')
      .select('id')
      .eq('batch_id', batchId);
    if (listErr) throw new Error(formatSupabaseError(listErr, 'Failed to locate batch QRs'));

    const qrIds = ((batchQrs || []) as Array<{ id: string }>).map((q) => q.id);

    if (deleteQRs && qrIds.length > 0) {
      const { error: scanErr } = await supabase.from('scan_logs').delete().in('qr_id', qrIds);
      if (scanErr) throw new Error(formatSupabaseError(scanErr, 'Failed to delete batch scan logs'));

      const { error: profErr } = await supabase.from('smart_profiles').delete().in('qr_id', qrIds);
      if (profErr) throw new Error(formatSupabaseError(profErr, 'Failed to delete batch profiles'));

      const { error: qrErr } = await supabase.from('qr_codes').delete().in('id', qrIds);
      if (qrErr) throw new Error(formatSupabaseError(qrErr, 'Failed to delete batch QRs'));

      const qrIdSet = new Set(qrIds);
      writeLocalJson(
        LOCAL_PREF_KEYS.ALERTS,
        this.getAlerts().filter((a) => !qrIdSet.has(a.qrId))
      );
    } else if (qrIds.length > 0) {
      const { error: unlinkErr } = await supabase
        .from('qr_codes')
        .update({ batch_id: null })
        .in('id', qrIds);
      if (unlinkErr) throw new Error(formatSupabaseError(unlinkErr, 'Failed to unlink batch QRs'));
    }

    const { error: batchErr } = await supabase.from('qr_batches').delete().eq('id', batchId);
    if (batchErr) throw new Error(formatSupabaseError(batchErr, 'Failed to delete batch'));
  },

  async createBulkBatch(params: {
    batchName: string;
    count: number;
    defaultMode: QRMode;
    customization: QRCustomization;
    cardType?: CardBillingType;
    note?: string;
  }): Promise<{ batch: QRBatch; createdQrs: DynamicQR[] }> {
    const count = Math.max(1, Math.min(100, Math.round(params.count)));
    const safeBatchName = params.batchName.trim() || `Batch — ${new Date().toLocaleDateString()}`;
    const cleanNote = (params.note || '').trim().slice(0, 240);
    const cardType: CardBillingType =
      params.cardType === 'SUBSCRIPTION' ? 'SUBSCRIPTION' : 'NON_SUBSCRIPTION';

    const { data: slugRows, error: slugErr } = await supabase.from('qr_codes').select('slug');
    if (slugErr) throw new Error(formatSupabaseError(slugErr, 'Failed to check existing slugs'));

    const existingSlugs = new Set(
      ((slugRows || []) as Array<{ slug: string }>).map((r) => r.slug.toLowerCase())
    );

    const { data: batchRowData, error: batchErr } = await supabase
      .from('qr_batches')
      .insert({
        batch_name: safeBatchName,
        prefix: 'tpz',
        quantity: count,
      })
      .select('*')
      .single();

    if (batchErr || !batchRowData) {
      throw new Error(formatSupabaseError(batchErr, 'Failed to create batch record'));
    }

    const batchRow = batchRowData as DbBatchRow;
    const now = new Date().toISOString();
    const normalizedCustom = normalizeCustomization(params.customization);
    const stylePayload = buildDbStylePayload(normalizedCustom, {
      priorityTier: 'STANDARD',
      assigned: false,
      isClaimed: false,
      cardType,
      ...(cardType === 'SUBSCRIPTION' ? { validityMonths: 6 } : {}),
      ...(cleanNote ? { note: cleanNote } : {}),
      redirect: { targetUrl: '', fallbackUrl: '' },
      whatsapp: { phone: '', message: '' },
      upi: { upiId: '', payeeName: '', amount: '', note: '' },
    });

    const rowsToInsert = [];
    for (let i = 1; i <= count; i++) {
      const slug = generateUniqueSlug(existingSlugs);
      existingSlugs.add(slug);
      rowsToInsert.push({
        slug,
        title: `${safeBatchName} — Card #${String(i).padStart(2, '0')}`,
        client_name: 'Unassigned Card',
        batch_id: batchRow.id,
        mode: params.defaultMode,
        destination_url: '',
        fallback_url: '',
        status: 'ACTIVE' as QRStatus,
        qr_style_json: stylePayload,
        total_scans: 0,
        created_at: now,
        updated_at: now,
      });
    }

    const { data: insertedQrRows, error: bulkErr } = await supabase
      .from('qr_codes')
      .insert(rowsToInsert)
      .select('*');

    if (bulkErr || !insertedQrRows) {
      // Clean up orphan batch header if bulk QR insert fails
      await supabase.from('qr_batches').delete().eq('id', batchRow.id);
      throw new Error(formatSupabaseError(bulkErr, 'Failed to bulk-insert batch QR cards'));
    }

    const createdQrs = (insertedQrRows as DbQrCodeRow[]).map((row) =>
      hydrateQrRow(row, null, batchRow.batch_name)
    );

    const batch: QRBatch = {
      id: batchRow.id,
      name: batchRow.batch_name,
      prefix: batchRow.prefix || 'tpz',
      count: createdQrs.length,
      defaultMode: params.defaultMode,
      createdAt: batchRow.created_at,
      qrIds: createdQrs.map((q) => q.id),
    };

    return { batch, createdQrs };
  },

  async recordScan(
    slug: string,
    source: 'Public Link' | 'Simulator' = 'Public Link'
  ): Promise<DynamicQR | null> {
    const cleanSlug = slug.trim().toLowerCase();
    if (!cleanSlug) return null;

    const env = detectClientEnvironment();
    const osOrBrowser = `${env.os} · ${env.browser}`;
    const referrer =
      source === 'Simulator'
        ? 'TAPZO Simulator'
        : typeof document !== 'undefined' && document.referrer
          ? document.referrer
          : 'Direct Scan';
    const cityOrRegion = getClientRegionHint();

    const { data: rpcData, error: rpcErr } = await supabase.rpc('record_qr_scan', {
      p_slug: cleanSlug,
      p_device_type: env.deviceType,
      p_os_or_browser: osOrBrowser,
      p_referrer: referrer,
      p_city_or_region: cityOrRegion,
    });

    if (rpcErr) {
      // Check if QR exists (e.g. paused or unclaimed without destination) before throwing
      const fallbackQr = await this.getQRBySlug(cleanSlug).catch(() => null);
      if (
        fallbackQr &&
        (fallbackQr.status !== 'ACTIVE' || isQrUnclaimedOrUnassigned(fallbackQr))
      ) {
        return fallbackQr;
      }
      throw new Error(formatSupabaseError(rpcErr, 'Scan resolver RPC failed'));
    }

    const rawRow = Array.isArray(rpcData) ? rpcData[0] : rpcData;
    const rpcRecord =
      rawRow && typeof rawRow === 'object' ? (rawRow as Record<string, unknown>) : null;
    const rpcQrId =
      typeof rpcRecord?.id === 'string'
        ? rpcRecord.id
        : typeof rpcRecord?.r_qr_id === 'string'
          ? rpcRecord.r_qr_id
          : '';

    if (!rpcRecord || !rpcQrId) {
      // Fallback lookup if RPC returned empty (e.g. paused or missing slug)
      return await this.getQRBySlug(cleanSlug);
    }

    let hydrated = await this.getQRBySlug(cleanSlug);

    if (!hydrated) {
      const rpcMode = ((rpcRecord.mode || rpcRecord.r_mode || 'SMART_PROFILE') as QRMode);
      let profileRow: DbSmartProfileRow | null = null;
      if (rpcMode === 'SMART_PROFILE') {
        const { data: profData, error: profErr } = await supabase
          .from('smart_profiles')
          .select('*')
          .eq('qr_id', rpcQrId)
          .maybeSingle();
        if (profErr) {
          throw new Error(formatSupabaseError(profErr, 'Failed to load Smart Profile'));
        }
        profileRow = (profData as DbSmartProfileRow | null) || null;
      }

      hydrated = hydrateQrRow(
        {
          id: rpcQrId,
          slug: String(rpcRecord.slug || rpcRecord.r_slug || cleanSlug),
          title: String(rpcRecord.title || `TAPZO ${cleanSlug}`),
          client_name: (rpcRecord.client_name as string | null) ?? null,
          batch_id: (rpcRecord.batch_id as string | null) ?? null,
          mode: rpcMode,
          destination_url: (rpcRecord.destination_url ?? rpcRecord.r_destination_url ?? '') as string,
          fallback_url: (rpcRecord.fallback_url ?? rpcRecord.r_fallback_url ?? '') as string,
          status: ((rpcRecord.status || rpcRecord.r_status || 'ACTIVE') as QRStatus),
          qr_style_json: rpcRecord.qr_style_json ?? null,
          total_scans: Number(rpcRecord.total_scans ?? rpcRecord.r_total_scans ?? 0),
          created_at: String(rpcRecord.created_at || new Date().toISOString()),
          updated_at: String(rpcRecord.updated_at || new Date().toISOString()),
        },
        profileRow
      );
    }

    if (hydrated.status === 'ACTIVE') {
      const syntheticScan: ScanLog = {
        id: `rpc_${hydrated.id}_${hydrated.scanCount}_${Date.now()}`,
        qrId: hydrated.id,
        slug: hydrated.slug,
        qrTitle: hydrated.title,
        mode: hydrated.mode,
        timestamp: new Date().toISOString(),
        deviceType: env.deviceType,
        browser: env.browser,
        os: env.os,
        source,
        referrer,
        cityOrRegion,
      };
      this.evaluateAlertForScan(syntheticScan, hydrated);
    }

    return hydrated;
  },

  evaluateAlertForScan(
    scan: ScanLog,
    qr: DynamicQR,
    options?: { allowPush?: boolean }
  ): AlertEventLog | null {
    const notif = normalizeNotificationSettings(this.getSettings().notifications);
    if (!notif.enabled) return null;

    const tier: QRTier =
      qr.priorityTier === 'FLAGSHIP' || qr.priorityTier === 'HIGH_VALUE'
        ? qr.priorityTier
        : 'STANDARD';

    const matchesTier =
      (tier === 'FLAGSHIP' && notif.triggerOnFlagship) ||
      (tier === 'HIGH_VALUE' && notif.triggerOnHighValue);

    if (!matchesTier) return null;

    const existingAlerts = readLocalJson<AlertEventLog[]>(LOCAL_PREF_KEYS.ALERTS, []);
    if (existingAlerts.some((a) => a.scanId === scan.id)) {
      return null;
    }

    const deviceSummary = `${scan.deviceType} · ${scan.os} (${scan.browser})`;
    const channel: AlertEventLog['channel'] = notif.browserPushEnabled
      ? 'browser_push'
      : notif.emailAlertEnabled
        ? 'email_draft'
        : 'in_app';

    const alert: AlertEventLog = {
      id: generateId('alert'),
      scanId: scan.id,
      qrId: qr.id,
      slug: qr.slug,
      qrTitle: qr.title,
      tier,
      deviceSummary,
      channel,
      recipientEmail: notif.emailAlertEnabled && notif.alertEmail ? notif.alertEmail : undefined,
      timestamp: scan.timestamp,
      read: false,
    };

    writeLocalJson(LOCAL_PREF_KEYS.ALERTS, [alert, ...existingAlerts].slice(0, 200));

    if (options?.allowPush !== false && notif.browserPushEnabled) {
      dispatchBrowserPushNotification(
        `TAPZO ${getTierLabel(tier)} QR Scanned`,
        `${qr.title} (${qr.slug}) was scanned on ${deviceSummary}`,
        `tapzo-scan-${scan.id}`
      );
    }

    return alert;
  },

  syncAlertsFromScanLogs(scansInput?: ScanLog[], qrsInput?: DynamicQR[]): AlertEventLog[] {
    const notif = normalizeNotificationSettings(this.getSettings().notifications);
    if (!notif.enabled || !scansInput || !qrsInput) return this.getAlerts();

    const qrMap = new Map(qrsInput.map((q) => [q.id, q]));
    const existingAlerts = readLocalJson<AlertEventLog[]>(LOCAL_PREF_KEYS.ALERTS, []);
    const seenScanIds = new Set(existingAlerts.map((a) => a.scanId));

    const newAlerts: AlertEventLog[] = [];
    for (const scan of scansInput.slice(0, 50)) {
      if (seenScanIds.has(scan.id)) continue;
      const qr = qrMap.get(scan.qrId);
      if (!qr) continue;
      const tier: QRTier =
        qr.priorityTier === 'FLAGSHIP' || qr.priorityTier === 'HIGH_VALUE'
          ? qr.priorityTier
          : 'STANDARD';
      const matchesTier =
        (tier === 'FLAGSHIP' && notif.triggerOnFlagship) ||
        (tier === 'HIGH_VALUE' && notif.triggerOnHighValue);
      if (!matchesTier) continue;

      seenScanIds.add(scan.id);
      newAlerts.push({
        id: generateId('alert'),
        scanId: scan.id,
        qrId: qr.id,
        slug: qr.slug,
        qrTitle: qr.title,
        tier,
        deviceSummary: `${scan.deviceType} · ${scan.os} (${scan.browser})`,
        channel: notif.browserPushEnabled
          ? 'browser_push'
          : notif.emailAlertEnabled
            ? 'email_draft'
            : 'in_app',
        recipientEmail:
          notif.emailAlertEnabled && notif.alertEmail ? notif.alertEmail : undefined,
        timestamp: scan.timestamp,
        read: false,
      });
    }

    if (newAlerts.length > 0) {
      const merged = [...newAlerts, ...existingAlerts]
        .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
        .slice(0, 200);
      writeLocalJson(LOCAL_PREF_KEYS.ALERTS, merged);
      return merged;
    }

    return this.getAlerts();
  },

  triggerTestAlertFromLatestScan(scansInput: ScanLog[], qrsInput: DynamicQR[]): AlertEventLog | null {
    const qrMap = new Map(qrsInput.map((q) => [q.id, q]));
    const notif = normalizeNotificationSettings(this.getSettings().notifications);

    const matchingScan = scansInput.find((s) => {
      const qr = qrMap.get(s.qrId);
      if (!qr) return false;
      return qr.priorityTier === 'FLAGSHIP' || qr.priorityTier === 'HIGH_VALUE';
    });

    const targetQr = matchingScan
      ? qrMap.get(matchingScan.qrId)
      : qrsInput.find((q) => q.priorityTier === 'FLAGSHIP' || q.priorityTier === 'HIGH_VALUE') ||
        qrsInput[0];

    if (!targetQr) return null;

    const tier: QRTier =
      targetQr.priorityTier === 'FLAGSHIP' || targetQr.priorityTier === 'HIGH_VALUE'
        ? targetQr.priorityTier
        : 'FLAGSHIP';

    const deviceSummary = matchingScan
      ? `${matchingScan.deviceType} · ${matchingScan.os} (${matchingScan.browser})`
      : 'Mobile · iOS (Safari)';

    const alert: AlertEventLog = {
      id: generateId('alert'),
      scanId: matchingScan ? `${matchingScan.id}_test_${Date.now()}` : `test_${Date.now()}`,
      qrId: targetQr.id,
      slug: targetQr.slug,
      qrTitle: targetQr.title,
      tier,
      deviceSummary,
      channel: notif.browserPushEnabled
        ? 'browser_push'
        : notif.emailAlertEnabled
          ? 'email_draft'
          : 'in_app',
      recipientEmail:
        notif.emailAlertEnabled && notif.alertEmail ? notif.alertEmail : undefined,
      timestamp: matchingScan?.timestamp || new Date().toISOString(),
      read: false,
    };

    const existingAlerts = readLocalJson<AlertEventLog[]>(LOCAL_PREF_KEYS.ALERTS, []);
    writeLocalJson(LOCAL_PREF_KEYS.ALERTS, [alert, ...existingAlerts].slice(0, 200));

    if (notif.browserPushEnabled) {
      dispatchBrowserPushNotification(
        `TAPZO ${getTierLabel(tier)} QR Scanned`,
        `${targetQr.title} (${targetQr.slug}) was scanned on ${deviceSummary}`,
        alert.id
      );
    }

    return alert;
  },

  async exportFullBackup(): Promise<TapzoBackupPayload> {
    const data = await this.loadWorkspaceData();
    return {
      version: 1,
      exportedAt: new Date().toISOString(),
      qrs: data.qrs,
      scans: data.scans,
      batches: data.batches,
      alerts: data.alerts,
      settings: data.settings,
    };
  },

  exportQRsCsv(qrs: DynamicQR[], settings?: AppSettings): string {
    const activeSettings = settings || this.getSettings();
    const header = [
      'Slug',
      'Resolver URL',
      'Card Title',
      'Client Name',
      'Client WhatsApp',
      'Client Email',
      'Mode',
      'Card Type',
      'Status',
      'Subscription Status',
      'Expiring Soon (7d)',
      'Expiry Date',
      'Claimed',
      'Batch',
      'Note',
      'Scan Count',
      'Created At',
    ];
    const escapeCsv = (val: string | number | boolean) => {
      let str = String(val ?? '');
      if (/^[=+\-@\t\r]/.test(str)) {
        str = `'${str}`;
      }
      if (/[",\r\n]/.test(str)) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };
    const rows = qrs.map((q) => {
      const subStatus = getSubscriptionDisplayStatus(q);
      const expiringSoon = isSubscriptionExpiringSoon(q);
      return [
        q.slug,
        this.getResolverUrl(q.slug, activeSettings),
        q.title,
        q.clientName || 'Unassigned Card',
        q.clientSignIn?.whatsapp || q.profile.whatsapp || q.whatsapp.phone || '',
        q.clientSignIn?.email || q.profile.email || '',
        q.mode,
        q.cardType === 'SUBSCRIPTION' ? 'Subscription' : 'Non-Subscription',
        q.status,
        q.cardType === 'SUBSCRIPTION' ? subStatus : 'Lifetime',
        expiringSoon ? 'Yes' : 'No',
        q.cardType === 'SUBSCRIPTION'
          ? q.expiresAt
            ? formatExpiryDate(q.expiresAt)
            : '6m on claim'
          : 'No Expiry',
        q.isClaimed ? 'Yes' : 'No',
        q.batchName || '',
        q.note || '',
        q.scanCount,
        q.createdAt,
      ]
        .map(escapeCsv)
        .join(',');
    });
    return [header.join(','), ...rows].join('\n');
  },

  exportScanLogsCsv(
    scans: ScanLog[],
    qrs: DynamicQR[],
    settings?: AppSettings
  ): string {
    const activeSettings = settings || this.getSettings();
    const qrById = new Map(qrs.map((q) => [q.id, q]));
    const header = [
      'Scan ID',
      'Timestamp (ISO)',
      'Local Date & Time',
      'QR Title',
      'Client Name',
      'Slug',
      'Resolver URL',
      'Mode',
      'Priority Tier',
      'QR Status',
      'Batch',
      'Device Type',
      'OS',
      'Browser',
      'Source',
      'Referrer',
      'Region / Timezone',
    ];

    const escapeCsv = (val: string | number | boolean) => {
      let str = String(val ?? '');
      if (/^[=+\-@\t\r]/.test(str)) {
        str = `'${str}`;
      }
      if (/[",\r\n]/.test(str)) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };

    const rows = scans.map((log) => {
      const owner = qrById.get(log.qrId);
      const localTime = Number.isNaN(new Date(log.timestamp).getTime())
        ? log.timestamp
        : new Date(log.timestamp).toLocaleString();
      return [
        log.id,
        log.timestamp,
        localTime,
        owner?.title || log.qrTitle,
        owner?.clientName || 'Unassigned',
        log.slug,
        this.getResolverUrl(log.slug, activeSettings),
        log.mode,
        owner?.priorityTier || 'STANDARD',
        owner?.status || 'ACTIVE',
        owner?.batchName || '',
        log.deviceType,
        log.os,
        log.browser,
        log.source,
        log.referrer || '',
        log.cityOrRegion || '',
      ]
        .map(escapeCsv)
        .join(',');
    });

    return [header.join(','), ...rows].join('\n');
  },

  async importBackup(
    rawJson: string,
    mode: 'replace' | 'merge' = 'merge'
  ): Promise<{ ok: boolean; importedQRs: number; importedScans: number; error?: string }> {
    try {
      const parsed = JSON.parse(rawJson) as Partial<TapzoBackupPayload>;
      if (!parsed || !Array.isArray(parsed.qrs)) {
        return {
          ok: false,
          importedQRs: 0,
          importedScans: 0,
          error: 'Invalid TAPZO backup file format.',
        };
      }

      const safeUrl = (val: string) => {
        const check = validateAnySafeProtocolUrl(val || '');
        return check.valid ? check.normalized : '';
      };

      const sanitizedQrs: DynamicQR[] = [];
      for (const item of parsed.qrs) {
        if (!item || typeof item.slug !== 'string' || !item.slug.trim()) continue;
        if (isSystemSlug(item.slug)) continue;
        const customization = item.qr_style_json
          ? deserializeQrStyleJson(item.qr_style_json, item.customization)
          : normalizeCustomization(item.customization);
        sanitizedQrs.push({
          ...item,
          id: item.id || generateId('qr'),
          slug: item.slug.trim().toLowerCase(),
          title: String(item.title || 'Untitled QR'),
          clientName: String(item.clientName || ''),
          mode: item.mode || 'SMART_PROFILE',
          status:
            item.status === 'PAUSED' || item.status === 'ARCHIVED' ? item.status : 'ACTIVE',
          assigned: item.assigned !== false,
          isClaimed: item.isClaimed !== undefined ? item.isClaimed : item.assigned !== false,
          cardType: item.cardType === 'SUBSCRIPTION' ? 'SUBSCRIPTION' : 'NON_SUBSCRIPTION',
          validityMonths: item.validityMonths,
          activatedAt: item.activatedAt,
          expiresAt: item.expiresAt,
          profile: (() => {
            const importedCardTheme = normalizeCardTheme(item.profile?.cardTheme);
            const importedSmartTheme = sanitizeSmartProfileThemeConfig(
              item.profile?.smartTheme,
              importedCardTheme
            );
            const importedHighlights = sanitizeNicheHighlights(item.profile?.nicheHighlights);
            return {
              ...createEmptyProfile(),
              ...(item.profile || {}),
              cardTheme: importedCardTheme,
              ...(importedSmartTheme ? { smartTheme: importedSmartTheme } : {}),
              ...(importedHighlights ? { nicheHighlights: importedHighlights } : {}),
              website: safeUrl(item.profile?.website || ''),
              instagram: safeUrl(item.profile?.instagram || ''),
              linkedin: safeUrl(item.profile?.linkedin || ''),
              youtube: safeUrl(item.profile?.youtube || ''),
              googleMaps: safeUrl(item.profile?.googleMaps || ''),
            };
          })(),
          redirect: {
            targetUrl: safeUrl(item.redirect?.targetUrl || ''),
            fallbackUrl: safeUrl(item.redirect?.fallbackUrl || ''),
          },
          whatsapp: {
            phone: String(item.whatsapp?.phone || ''),
            message: String(item.whatsapp?.message || ''),
          },
          upi: {
            upiId: String(item.upi?.upiId || ''),
            payeeName: String(item.upi?.payeeName || ''),
            amount: String(item.upi?.amount || ''),
            note: String(item.upi?.note || ''),
          },
          customization,
          qr_style_json: serializeQrStyleJson(customization),
          scanCount: Number(item.scanCount) || 0,
          createdAt: item.createdAt || new Date().toISOString(),
          updatedAt: item.updatedAt || new Date().toISOString(),
        });
      }

      if (mode === 'replace') {
        const { error: delScans } = await supabase
          .from('scan_logs')
          .delete()
          .neq('id', '00000000-0000-0000-0000-000000000000');
        if (delScans) throw new Error(formatSupabaseError(delScans, 'Replace failed on scan_logs'));

        const { error: delProf } = await supabase
          .from('smart_profiles')
          .delete()
          .neq('id', '00000000-0000-0000-0000-000000000000');
        if (delProf) {
          throw new Error(formatSupabaseError(delProf, 'Replace failed on smart_profiles'));
        }

        const { error: delQrs } = await supabase
          .from('qr_codes')
          .delete()
          .not('slug', 'like', '__tapzo_%');
        if (delQrs) throw new Error(formatSupabaseError(delQrs, 'Replace failed on qr_codes'));

        const { error: delBatches } = await supabase
          .from('qr_batches')
          .delete()
          .neq('id', '00000000-0000-0000-0000-000000000000');
        if (delBatches) {
          throw new Error(formatSupabaseError(delBatches, 'Replace failed on qr_batches'));
        }
      }

      const { data: existingSlugRows, error: slugErr } = await supabase
        .from('qr_codes')
        .select('slug');
      if (slugErr) throw new Error(formatSupabaseError(slugErr, 'Failed checking existing slugs'));

      const existingSlugs = new Set(
        ((existingSlugRows || []) as Array<{ slug: string }>).map((r) => r.slug.toLowerCase())
      );

      let importedCount = 0;
      for (const qr of sanitizedQrs) {
        if (mode === 'merge' && existingSlugs.has(qr.slug.toLowerCase())) {
          continue;
        }
        await this.createQR({
          slug: qr.slug,
          title: qr.title,
          clientName: qr.clientName,
          mode: qr.mode,
          status: qr.status,
          priorityTier: qr.priorityTier,
          assigned: qr.assigned,
          note: qr.note,
          profile: qr.profile,
          redirect: qr.redirect,
          whatsapp: qr.whatsapp,
          upi: qr.upi,
          customization: qr.customization,
        });
        existingSlugs.add(qr.slug.toLowerCase());
        importedCount++;
      }

      if (mode === 'replace' && parsed.settings) {
        const check = validateCustomBaseDomain(parsed.settings.customBaseDomain || '');
        await this.saveSettingsAsync({
          ...parsed.settings,
          customBaseDomain: check.valid ? check.normalized : '',
          organizationName: parsed.settings.organizationName || 'TAPZO',
          notifications: normalizeNotificationSettings(parsed.settings.notifications),
        });
      }

      return {
        ok: true,
        importedQRs: importedCount,
        importedScans: 0,
      };
    } catch (err) {
      return {
        ok: false,
        importedQRs: 0,
        importedScans: 0,
        error: formatSupabaseError(err, 'Backup restore failed'),
      };
    }
  },

  async signInPublicClient(
    slug: string,
    mode: 'new' | 'existing',
    input: { whatsapp: string; email: string; pin: string }
  ): Promise<{
    qr: DynamicQR;
    matchedExisting: boolean;
    clientRecord: SavedClientRecord;
  }> {
    const cleanSlug = slug.trim().toLowerCase();
    if (!cleanSlug || isSystemSlug(cleanSlug)) {
      throw new Error('Invalid QR card code.');
    }

    const rawWhatsapp = input.whatsapp.trim();
    const normalizedWhatsapp = rawWhatsapp ? normalizePhoneNumber(rawWhatsapp) : '';
    const digits = sanitizePhoneDigits(normalizedWhatsapp);
    const cleanEmail = input.email.trim().toLowerCase();
    const cleanPin = (input.pin || '').trim();

    if (!isValidFourDigitPin(cleanPin)) {
      throw new Error('Please enter a valid 4-digit PIN (numbers 0000–9999).');
    }

    if (mode === 'new') {
      if (!rawWhatsapp || !isValidPhone(normalizedWhatsapp)) {
        throw new Error('WhatsApp Number is required (7–15 digits with country code).');
      }
      if (!cleanEmail || !isValidEmail(cleanEmail)) {
        throw new Error('Please enter a valid Email address.');
      }
    } else {
      if (!rawWhatsapp && !cleanEmail) {
        throw new Error('Enter your registered WhatsApp Number or Email to continue.');
      }
      if (rawWhatsapp && !isValidPhone(normalizedWhatsapp)) {
        throw new Error('Enter a valid WhatsApp Number (7–15 digits).');
      }
      if (cleanEmail && !isValidEmail(cleanEmail)) {
        throw new Error('Enter a valid Email address.');
      }
    }

    const { data: existingData, error: fetchErr } = await supabase
      .from('qr_codes')
      .select('*')
      .eq('slug', cleanSlug)
      .maybeSingle();

    if (fetchErr) {
      throw new Error(formatSupabaseError(fetchErr, 'Unable to verify QR card'));
    }
    if (!existingData) {
      throw new Error('This QR card could not be found.');
    }

    const existingRow = existingData as DbQrCodeRow;
    const styleObj = parseJsonObject(existingRow.qr_style_json) || {};
    const existingMeta = (styleObj._tapzo as TapzoStyleMeta | undefined) || {};
    const customization = deserializeQrStyleJson(existingRow.qr_style_json);

    // Load canonical client registry from system row
    const { data: clientsRow } = await supabase
      .from('qr_codes')
      .select('id, qr_style_json')
      .eq('slug', SYSTEM_CLIENTS_SLUG)
      .maybeSingle();

    const clientsStyle = clientsRow
      ? parseJsonObject((clientsRow as { qr_style_json: unknown }).qr_style_json)
      : null;
    const registryList: SavedClientRecord[] = Array.isArray(clientsStyle?.clients)
      ? (clientsStyle.clients as SavedClientRecord[]).filter(
          (c) => Boolean(c && typeof c === 'object' && c.clientId)
        )
      : [];

    const phonesMatch = (aDigits: string, bDigits: string): boolean =>
      Boolean(
        aDigits &&
          bDigits &&
          (aDigits === bDigits || aDigits.endsWith(bDigits) || bDigits.endsWith(aDigits))
      );

    const matchClientRecord = (list: SavedClientRecord[]): SavedClientRecord | undefined =>
      list.find((c) => {
        const cDigits = sanitizePhoneDigits(c.whatsapp || '');
        const cEmail = (c.email || '').trim().toLowerCase();
        const phoneMatched = phonesMatch(digits, cDigits);
        const emailMatched = Boolean(cleanEmail && cEmail && cEmail === cleanEmail);
        return phoneMatched || emailMatched;
      });

    let matchedRecord = matchClientRecord(registryList);

    // Fallback search across existing QR cards & smart_profiles if not yet in registry
    if (!matchedRecord) {
      const [{ data: qrScanRows }, { data: profScanRows }] = await Promise.all([
        supabase.from('qr_codes').select('slug, client_name, qr_style_json, created_at'),
        supabase.from('smart_profiles').select('full_name, whatsapp_number, phone, email, created_at'),
      ]);

      for (const qRow of (qrScanRows || []) as Array<{
        slug: string;
        client_name: string | null;
        qr_style_json: unknown;
        created_at: string;
      }>) {
        if (isSystemSlug(qRow.slug)) continue;
        const sObj = parseJsonObject(qRow.qr_style_json);
        const sMeta = (sObj?._tapzo as TapzoStyleMeta | undefined) || {};
        const si = sMeta.clientSignIn;
        if (!si) continue;
        const siDigits = sanitizePhoneDigits(si.whatsapp || '');
        const siEmail = (si.email || '').trim().toLowerCase();
        const phoneMatched = phonesMatch(digits, siDigits);
        const emailMatched = Boolean(cleanEmail && siEmail && siEmail === cleanEmail);
        if (phoneMatched || emailMatched) {
          matchedRecord = {
            clientId: si.clientId || generateId('cli'),
            whatsapp: si.whatsapp || normalizedWhatsapp,
            email: si.email || cleanEmail,
            pinHash: si.pinHash,
            pinSalt: si.pinSalt,
            name:
              qRow.client_name && !/^unassigned(\s+card)?$/i.test(qRow.client_name)
                ? qRow.client_name
                : undefined,
            createdAt: si.signedInAt || qRow.created_at || new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          };
          break;
        }
      }

      if (!matchedRecord) {
        for (const pRow of (profScanRows || []) as Array<{
          full_name: string | null;
          whatsapp_number: string | null;
          phone: string | null;
          email: string | null;
          created_at: string;
        }>) {
          const pDigits = sanitizePhoneDigits(pRow.whatsapp_number || pRow.phone || '');
          const pEmail = (pRow.email || '').trim().toLowerCase();
          const phoneMatched = phonesMatch(digits, pDigits);
          const emailMatched = Boolean(cleanEmail && pEmail && pEmail === cleanEmail);
          if (phoneMatched || emailMatched) {
            matchedRecord = {
              clientId: generateId('cli'),
              whatsapp: normalizePhoneNumber(pRow.whatsapp_number || pRow.phone || '') || normalizedWhatsapp,
              email: pEmail || cleanEmail,
              name: pRow.full_name || undefined,
              createdAt: pRow.created_at || new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            };
            break;
          }
        }
      }
    }

    if (mode === 'existing') {
      if (!matchedRecord) {
        throw new Error(
          'No existing client record matched that WhatsApp number or email. Check your details or select New Client.'
        );
      }
      if (!matchedRecord.pinHash || !matchedRecord.pinSalt) {
        throw new Error(
          'This client account does not have a 4-digit PIN set yet. Tap "Forgot PIN?" to request an admin PIN setup.'
        );
      }
      const pinMatches = await verifyFourDigitPin(
        cleanPin,
        matchedRecord.pinHash,
        matchedRecord.pinSalt
      );
      if (!pinMatches) {
        throw new Error(
          'Incorrect 4-digit PIN for this existing client account. Please try again or use "Forgot PIN?".'
        );
      }
    } else if (matchedRecord && matchedRecord.pinHash && matchedRecord.pinSalt) {
      // If client already has a PIN-protected account, require matching PIN or instruct Existing Client
      const pinMatches = await verifyFourDigitPin(
        cleanPin,
        matchedRecord.pinHash,
        matchedRecord.pinSalt
      );
      if (!pinMatches) {
        throw new Error(
          'A TAPZO account already exists for this WhatsApp number or email. Switch to "Existing Client" and enter your saved 4-digit PIN.'
        );
      }
    }

    const now = new Date().toISOString();
    let finalClientRecord: SavedClientRecord;
    let nextRegistry: SavedClientRecord[];

    if (matchedRecord) {
      let nextPinHash = matchedRecord.pinHash;
      let nextPinSalt = matchedRecord.pinSalt;
      let nextPinUpdatedAt = matchedRecord.pinUpdatedAt;
      if (!nextPinHash || !nextPinSalt) {
        nextPinSalt = generatePinSalt();
        nextPinHash = await hashFourDigitPin(cleanPin, nextPinSalt);
        nextPinUpdatedAt = now;
      }
      finalClientRecord = {
        ...matchedRecord,
        whatsapp: normalizedWhatsapp || matchedRecord.whatsapp,
        email: cleanEmail || matchedRecord.email,
        pinHash: nextPinHash,
        pinSalt: nextPinSalt,
        pinUpdatedAt: nextPinUpdatedAt,
        updatedAt: now,
      };
      const existsInRegistry = registryList.some((c) => c.clientId === finalClientRecord.clientId);
      nextRegistry = existsInRegistry
        ? registryList.map((c) => (c.clientId === finalClientRecord.clientId ? finalClientRecord : c))
        : [finalClientRecord, ...registryList];
    } else {
      const salt = generatePinSalt();
      const pinHash = await hashFourDigitPin(cleanPin, salt);
      finalClientRecord = {
        clientId: generateId('cli'),
        whatsapp: normalizedWhatsapp,
        email: cleanEmail,
        pinHash,
        pinSalt: salt,
        pinUpdatedAt: now,
        createdAt: now,
        updatedAt: now,
      };
      nextRegistry = [finalClientRecord, ...registryList];
    }

    // Persist canonical client registry in Supabase
    if (clientsRow && (clientsRow as { id?: string }).id) {
      await supabase
        .from('qr_codes')
        .update({
          qr_style_json: { clients: nextRegistry },
          status: 'ARCHIVED',
          updated_at: now,
        })
        .eq('id', (clientsRow as { id: string }).id);
    } else {
      await supabase.from('qr_codes').insert({
        slug: SYSTEM_CLIENTS_SLUG,
        title: 'TAPZO Client Registry',
        client_name: 'System',
        mode: 'REDIRECT_URL',
        destination_url: '',
        fallback_url: '',
        status: 'ARCHIVED',
        qr_style_json: { clients: nextRegistry },
        total_scans: 0,
        created_at: now,
        updated_at: now,
      });
    }

    // Link client sign-in to the QR while strictly preserving Unclaimed state
    const nextClientSignIn: ClientSignInInfo = {
      clientId: finalClientRecord.clientId,
      mode,
      whatsapp: finalClientRecord.whatsapp,
      email: finalClientRecord.email,
      pinHash: finalClientRecord.pinHash,
      pinSalt: finalClientRecord.pinSalt,
      pinSetAt: finalClientRecord.pinUpdatedAt || now,
      signedInAt: now,
      status: 'PENDING_ACTIVATION',
    };

    const nextStylePayload = buildDbStylePayload(customization, {
      ...existingMeta,
      assigned: false,
      isClaimed: false,
      clientSignIn: nextClientSignIn,
    });

    const { data: updatedRow, error: updateErr } = await supabase
      .from('qr_codes')
      .update({
        qr_style_json: nextStylePayload,
        updated_at: now,
      })
      .eq('id', existingRow.id)
      .select('*')
      .single();

    if (updateErr || !updatedRow) {
      throw new Error(formatSupabaseError(updateErr, 'Failed to save client sign-in details'));
    }

    let existingProfileRow: DbSmartProfileRow | null = null;
    if (existingRow.mode === 'SMART_PROFILE') {
      const { data: profData } = await supabase
        .from('smart_profiles')
        .select('*')
        .eq('qr_id', existingRow.id)
        .maybeSingle();
      existingProfileRow = (profData as DbSmartProfileRow | null) || null;
    }

    const hydrated = hydrateQrRow(updatedRow as DbQrCodeRow, existingProfileRow);
    return {
      qr: hydrated,
      matchedExisting: Boolean(matchedRecord),
      clientRecord: finalClientRecord,
    };
  },

  async resetClientPinByAdmin(qrId: string, newPin: string): Promise<DynamicQR | null> {
    const cleanPin = newPin.trim();
    if (!isValidFourDigitPin(cleanPin)) {
      throw new Error('4-digit PIN must be exactly 4 numeric digits.');
    }

    const { data: existingData, error: fetchErr } = await supabase
      .from('qr_codes')
      .select('*')
      .eq('id', qrId)
      .maybeSingle();

    if (fetchErr) throw new Error(formatSupabaseError(fetchErr, 'Failed to load QR for PIN update'));
    if (!existingData) return null;

    const existingRow = existingData as DbQrCodeRow;
    const { data: profData } = await supabase
      .from('smart_profiles')
      .select('*')
      .eq('qr_id', qrId)
      .maybeSingle();

    const current = hydrateQrRow(existingRow, (profData as DbSmartProfileRow | null) || null);
    const fallbackPhone =
      current.clientSignIn?.whatsapp ||
      current.profile.whatsapp ||
      current.profile.phone ||
      current.whatsapp.phone ||
      '';
    const fallbackEmail = (current.clientSignIn?.email || current.profile.email || '').trim().toLowerCase();

    const now = new Date().toISOString();
    const pinSalt = generatePinSalt();
    const pinHash = await hashFourDigitPin(cleanPin, pinSalt);
    const targetClientId = current.clientSignIn?.clientId || generateId('cli');

    // Update canonical client registry in Supabase
    const { data: clientsRow } = await supabase
      .from('qr_codes')
      .select('id, qr_style_json')
      .eq('slug', SYSTEM_CLIENTS_SLUG)
      .maybeSingle();

    const clientsStyle = clientsRow
      ? parseJsonObject((clientsRow as { qr_style_json: unknown }).qr_style_json)
      : null;
    const registryList: SavedClientRecord[] = Array.isArray(clientsStyle?.clients)
      ? (clientsStyle.clients as SavedClientRecord[]).filter(
          (c) => Boolean(c && typeof c === 'object' && c.clientId)
        )
      : [];

    const targetDigits = sanitizePhoneDigits(fallbackPhone);
    const matchIndex = registryList.findIndex((c) => {
      if (targetClientId && c.clientId === targetClientId) return true;
      const cDigits = sanitizePhoneDigits(c.whatsapp || '');
      const cEmail = (c.email || '').trim().toLowerCase();
      return (
        (targetDigits && cDigits && (cDigits === targetDigits || cDigits.endsWith(targetDigits) || targetDigits.endsWith(cDigits))) ||
        (fallbackEmail && cEmail && cEmail === fallbackEmail)
      );
    });

    const canonicalClientId =
      matchIndex >= 0 ? registryList[matchIndex].clientId : targetClientId;

    const updatedClientRecord: SavedClientRecord = {
      ...(matchIndex >= 0
        ? registryList[matchIndex]
        : {
            clientId: canonicalClientId,
            whatsapp: fallbackPhone,
            email: fallbackEmail,
            name: current.clientName && !/^unassigned/i.test(current.clientName) ? current.clientName : undefined,
            createdAt: now,
          }),
      whatsapp: fallbackPhone || (matchIndex >= 0 ? registryList[matchIndex].whatsapp : ''),
      email: fallbackEmail || (matchIndex >= 0 ? registryList[matchIndex].email : ''),
      pinHash,
      pinSalt,
      pinUpdatedAt: now,
      updatedAt: now,
    };

    const nextRegistry =
      matchIndex >= 0
        ? registryList.map((c, idx) => (idx === matchIndex ? updatedClientRecord : c))
        : [updatedClientRecord, ...registryList];

    if (clientsRow && (clientsRow as { id?: string }).id) {
      await supabase
        .from('qr_codes')
        .update({
          qr_style_json: { clients: nextRegistry },
          status: 'ARCHIVED',
          updated_at: now,
        })
        .eq('id', (clientsRow as { id: string }).id);
    } else {
      await supabase.from('qr_codes').insert({
        slug: SYSTEM_CLIENTS_SLUG,
        title: 'TAPZO Client Registry',
        client_name: 'System',
        mode: 'REDIRECT_URL',
        destination_url: '',
        fallback_url: '',
        status: 'ARCHIVED',
        qr_style_json: { clients: nextRegistry },
        total_scans: 0,
        created_at: now,
        updated_at: now,
      });
    }

    // Sync new PIN hash/salt onto this QR and any sibling QRs owned by the same clientId
    const { data: allQrRows } = await supabase.from('qr_codes').select('*');
    for (const rowItem of (allQrRows || []) as DbQrCodeRow[]) {
      if (isSystemSlug(rowItem.slug)) continue;
      const rStyle = parseJsonObject(rowItem.qr_style_json) || {};
      const rMeta = (rStyle._tapzo as TapzoStyleMeta | undefined) || {};
      const rClientId = rMeta.clientSignIn?.clientId;
      const isTarget = rowItem.id === qrId;
      const isSameClient = Boolean(canonicalClientId && rClientId === canonicalClientId);
      if (!isTarget && !isSameClient) continue;

      const rCustom = deserializeQrStyleJson(rowItem.qr_style_json);
      const nextSignIn: ClientSignInInfo = {
        clientId: canonicalClientId,
        mode: rMeta.clientSignIn?.mode || 'new',
        whatsapp: rMeta.clientSignIn?.whatsapp || updatedClientRecord.whatsapp,
        email: rMeta.clientSignIn?.email || updatedClientRecord.email,
        pinHash,
        pinSalt,
        pinSetAt: now,
        signedInAt: rMeta.clientSignIn?.signedInAt || now,
        status:
          rMeta.clientSignIn?.status || (rMeta.isClaimed ? 'ACTIVATED' : 'PENDING_ACTIVATION'),
      };

      const payload = buildDbStylePayload(rCustom, {
        ...rMeta,
        clientSignIn: nextSignIn,
      });

      await supabase
        .from('qr_codes')
        .update({
          qr_style_json: payload,
          updated_at: now,
        })
        .eq('id', rowItem.id);
    }

    return this.getQRBySlug(existingRow.slug);
  },

  async verifyOwnerPinForCard(
    slug: string,
    auth: { pin: string; contact?: string }
  ): Promise<{ qr: DynamicQR; client?: SavedClientRecord }> {
    const cleanSlug = slug.trim().toLowerCase();
    const cleanPin = (auth.pin || '').trim();
    if (!cleanSlug || !isValidFourDigitPin(cleanPin)) {
      throw new Error('Please enter your valid 4-digit PIN.');
    }

    const qr = await this.getQRBySlug(cleanSlug);
    if (!qr) {
      throw new Error('QR card could not be found.');
    }

    const { data: clientsRow } = await supabase
      .from('qr_codes')
      .select('qr_style_json')
      .eq('slug', SYSTEM_CLIENTS_SLUG)
      .maybeSingle();

    const clientsStyle = clientsRow
      ? parseJsonObject((clientsRow as { qr_style_json: unknown }).qr_style_json)
      : null;
    const registryList: SavedClientRecord[] = Array.isArray(clientsStyle?.clients)
      ? (clientsStyle.clients as SavedClientRecord[]).filter(
          (c) => Boolean(c && typeof c === 'object' && c.clientId)
        )
      : [];

    const qrClientId = qr.clientSignIn?.clientId;
    const qrDigits = sanitizePhoneDigits(
      qr.clientSignIn?.whatsapp || qr.profile.whatsapp || qr.whatsapp.phone || ''
    );
    const qrEmail = (qr.clientSignIn?.email || qr.profile.email || '').trim().toLowerCase();

    const matchedClient = registryList.find((c) => {
      if (qrClientId && c.clientId === qrClientId) return true;
      const cDigits = sanitizePhoneDigits(c.whatsapp || '');
      const cEmail = (c.email || '').trim().toLowerCase();
      return (
        Boolean(qrDigits && cDigits && (cDigits === qrDigits || cDigits.endsWith(qrDigits) || qrDigits.endsWith(cDigits))) ||
        Boolean(qrEmail && cEmail && cEmail === qrEmail)
      );
    });

    if (auth.contact && auth.contact.trim()) {
      const contactRaw = auth.contact.trim();
      const contactLower = contactRaw.toLowerCase();
      const contactDigits = sanitizePhoneDigits(normalizePhoneNumber(contactRaw));
      const allowedDigits = [
        qrDigits,
        sanitizePhoneDigits(matchedClient?.whatsapp || ''),
      ].filter(Boolean);
      const allowedEmails = [qrEmail, (matchedClient?.email || '').trim().toLowerCase()].filter(
        Boolean
      );

      const matchesContact =
        (contactDigits &&
          allowedDigits.some(
            (d) => d === contactDigits || d.endsWith(contactDigits) || contactDigits.endsWith(d)
          )) ||
        (contactLower.includes('@') && allowedEmails.includes(contactLower));

      if (!matchesContact) {
        throw new Error('WhatsApp Number or Email does not match the registered owner of this card.');
      }
    }

    const pinHash = matchedClient?.pinHash || qr.clientSignIn?.pinHash;
    const pinSalt = matchedClient?.pinSalt || qr.clientSignIn?.pinSalt;

    if (!pinHash || !pinSalt) {
      throw new Error(
        'No 4-digit PIN is configured on this card yet. Tap "Forgot PIN?" or ask the TAPZO admin to set one.'
      );
    }

    const ok = await verifyFourDigitPin(cleanPin, pinHash, pinSalt);
    if (!ok) {
      throw new Error('Incorrect 4-digit PIN. Please try again or use "Forgot PIN?".');
    }

    return { qr, client: matchedClient };
  },

  async updatePublicOwnedQR(
    slug: string,
    auth: { pin: string; contact?: string },
    payload: PublicClaimPayload
  ): Promise<DynamicQR> {
    const verified = await this.verifyOwnerPinForCard(slug, auth);
    const hydrated = verified.qr;

    if (hydrated.cardType === 'SUBSCRIPTION' && isSubscriptionExpired(hydrated)) {
      throw new Error('This subscription card is expired. Please renew it before editing.');
    }
    if (hydrated.status !== 'ACTIVE') {
      throw new Error('Paused or archived cards cannot be edited until reactivated.');
    }
    if (payload.mode !== hydrated.mode) {
      throw new Error('Card type does not match this QR configuration.');
    }

    let cleanTitle = '';
    let nextClientName = '';
    let destinationUrl = '';
    let nextRedirect: RedirectData = { ...hydrated.redirect };
    let nextWhatsapp: WhatsAppData = { ...hydrated.whatsapp };
    let nextUpi: UpiData = { ...hydrated.upi };
    let nextProfile: SmartProfileData | null = null;

    if (payload.mode === 'SMART_PROFILE') {
      const p = payload.profile;
      const fullName = p.fullName.trim().slice(0, 120);
      if (!fullName || /^unassigned(\s+card)?$/i.test(fullName)) {
        throw new Error('Full Name is required.');
      }

      const phone = p.phone.trim() ? normalizePhoneNumber(p.phone).slice(0, 32) : '';
      const whatsapp = p.whatsapp.trim() ? normalizePhoneNumber(p.whatsapp).slice(0, 32) : '';
      const email = p.email.trim().slice(0, 160);
      const upiId = p.upiId.trim().slice(0, 120);
      const avatarUrl = p.avatarUrl.trim();

      if (p.phone.trim() && !isValidPhone(phone)) {
        throw new Error('Enter a valid Phone Number (7–15 digits).');
      }
      if (p.whatsapp.trim() && !isValidPhone(whatsapp)) {
        throw new Error('Enter a valid WhatsApp Number (7–15 digits).');
      }
      if (email && !isValidEmail(email)) {
        throw new Error('Enter a valid Email address.');
      }
      if (upiId && !isValidUpiId(upiId)) {
        throw new Error('Enter a valid UPI ID containing "@" (e.g., name@okaxis).');
      }
      if (avatarUrl) {
        if (avatarUrl.length > 700_000) {
          throw new Error('Profile photo data is too large. Please use a smaller image or URL.');
        }
        if (!isSafeImageSrc(avatarUrl)) {
          throw new Error('Profile Photo must be a valid https:// URL or uploaded PNG/JPEG/WebP.');
        }
      }

      const validateOptionalWeb = (raw: string, label: string): string => {
        const trimmed = raw.trim();
        if (!trimmed) return '';
        const check = validateUrl(trimmed, ['https:', 'http:'], true);
        if (!check.valid || !check.normalized) {
          throw new Error(`${label}: ${check.error || 'Enter a valid http:// or https:// URL.'}`);
        }
        return check.normalized;
      };

      const website = validateOptionalWeb(p.website, 'Website URL');
      const instagram = validateOptionalWeb(p.instagram, 'Instagram URL');
      const linkedin = validateOptionalWeb(p.linkedin, 'LinkedIn URL');
      const youtube = validateOptionalWeb(p.youtube, 'YouTube URL');
      const googleMaps = validateOptionalWeb(p.googleMaps, 'Google Maps Location URL');

      const designation = p.designation.trim().slice(0, 120);
      const company = p.company.trim().slice(0, 120);
      const bio = p.bio.trim().slice(0, 500);

      const nextCardTheme = normalizeCardTheme(
        p.smartTheme?.presetId || p.cardTheme || hydrated.profile.cardTheme || 'obsidian'
      );
      const nextSmartTheme = sanitizeSmartProfileThemeConfig(
        p.smartTheme ?? hydrated.profile.smartTheme,
        nextCardTheme
      );
      const nextNicheHighlights = sanitizeNicheHighlights(p.nicheHighlights);

      nextProfile = {
        fullName,
        designation,
        company,
        bio,
        avatarUrl,
        phone,
        whatsapp,
        email,
        website,
        upiId,
        instagram,
        linkedin,
        youtube,
        googleMaps,
        cardTheme: nextCardTheme,
        ...(nextSmartTheme ? { smartTheme: nextSmartTheme } : {}),
        ...(nextNicheHighlights ? { nicheHighlights: nextNicheHighlights } : {}),
        saveContactVcfEnabled: hydrated.profile.saveContactVcfEnabled !== false,
      };

      cleanTitle = company ? `${fullName} — ${company}` : `${fullName} — Smart Card`;
      nextClientName = fullName;
      destinationUrl = website || '';
    } else if (payload.mode === 'REDIRECT_URL') {
      const nameOrTitle = payload.title.trim().slice(0, 120);
      if (!nameOrTitle || /^unassigned(\s+card)?$/i.test(nameOrTitle)) {
        throw new Error('Please enter a Name / Title.');
      }

      const urlCheck = validateUrl(payload.websiteUrl, ['https:', 'http:'], true);
      if (!payload.websiteUrl.trim() || !urlCheck.valid || !urlCheck.normalized) {
        throw new Error(urlCheck.error || 'Enter a valid Website URL (https://...).');
      }

      cleanTitle = nameOrTitle;
      nextClientName = nameOrTitle;
      destinationUrl = urlCheck.normalized;
      nextRedirect = {
        targetUrl: urlCheck.normalized,
        fallbackUrl: hydrated.redirect.fallbackUrl || '',
      };
    } else if (payload.mode === 'WHATSAPP') {
      const cleanName = payload.name.trim().slice(0, 120);
      if (!cleanName || /^unassigned(\s+card)?$/i.test(cleanName)) {
        throw new Error('Please enter your Name.');
      }

      const cleanPhone = normalizePhoneNumber(payload.whatsappNumber).slice(0, 32);
      if (!cleanPhone || !isValidPhone(cleanPhone)) {
        throw new Error('Enter a valid WhatsApp Number with country code (7–15 digits).');
      }

      const waUrl = buildWhatsAppUrl(cleanPhone, hydrated.whatsapp.message || '');
      if (!waUrl) {
        throw new Error('Unable to build WhatsApp link from this number.');
      }

      cleanTitle = cleanName;
      nextClientName = cleanName;
      destinationUrl = waUrl;
      nextWhatsapp = {
        phone: cleanPhone,
        message: hydrated.whatsapp.message || '',
      };
    } else {
      const upiMode: UpiQrMode =
        payload.upiMode !== undefined
          ? normalizeUpiQrMode(payload.upiMode)
          : normalizeUpiQrMode(hydrated.upi.upiMode);
      const rawName = (payload.payeeName ?? payload.name ?? '').trim().slice(0, 120);
      if (upiMode !== 'direct_upi' && (!rawName || /^unassigned(\s+card)?$/i.test(rawName))) {
        throw new Error('Please enter your Name.');
      }

      const cleanUpiId = payload.upiId.trim().slice(0, 120);
      if (!cleanUpiId || !isValidUpiId(cleanUpiId)) {
        throw new Error('Enter a valid UPI ID containing "@" (e.g., business@icici).');
      }

      const cleanAmount = (
        payload.amount !== undefined ? payload.amount : hydrated.upi.amount || ''
      )
        .trim()
        .slice(0, 32);
      if (cleanAmount && (Number.isNaN(Number(cleanAmount)) || Number(cleanAmount) <= 0)) {
        throw new Error('Amount must be a positive number or left blank.');
      }
      const cleanNote = (
        payload.note !== undefined ? payload.note : hydrated.upi.note || ''
      )
        .trim()
        .slice(0, 120);

      const cleanPayee =
        rawName && !/^unassigned(\s+card)?$/i.test(rawName) ? rawName : '';
      const fallbackDisplay = cleanPayee || getUpiPayeeFallback(cleanUpiId);

      const upiUrl = buildUpiUrl(
        cleanUpiId,
        cleanPayee,
        cleanAmount,
        cleanNote,
        fallbackDisplay
      );
      if (!upiUrl) {
        throw new Error('Unable to build UPI payment link from this UPI ID.');
      }

      cleanTitle = cleanPayee || fallbackDisplay;
      nextClientName = cleanPayee || fallbackDisplay;
      destinationUrl = upiUrl;
      nextUpi = {
        upiId: cleanUpiId,
        payeeName: cleanPayee,
        amount: cleanAmount,
        note: cleanNote,
        upiMode,
      };
    }

    const { data: existingRowData } = await supabase
      .from('qr_codes')
      .select('qr_style_json')
      .eq('id', hydrated.id)
      .maybeSingle();

    const styleObj = existingRowData
      ? parseJsonObject((existingRowData as { qr_style_json: unknown }).qr_style_json) || {}
      : {};
    const existingMeta = (styleObj._tapzo as TapzoStyleMeta | undefined) || {};
    const now = new Date().toISOString();

    const editThemeSource =
      payload.mode === 'SMART_PROFILE' && nextProfile
        ? {
            cardTheme: nextProfile.cardTheme,
            smartTheme: nextProfile.smartTheme,
            nicheHighlights: nextProfile.nicheHighlights,
          }
        : payload.mode !== 'SMART_PROFILE'
          ? {
              cardTheme:
                payload.smartTheme?.presetId ||
                payload.cardTheme ||
                hydrated.profile.cardTheme ||
                'obsidian',
              smartTheme: payload.smartTheme ?? hydrated.profile.smartTheme,
              nicheHighlights:
                payload.nicheHighlights !== undefined
                  ? payload.nicheHighlights
                  : hydrated.profile.nicheHighlights,
            }
          : undefined;
    const editThemeMeta = extractSanitizedThemeMeta(editThemeSource);
    const cleanedBaseMeta: TapzoStyleMeta = { ...existingMeta };
    delete cleanedBaseMeta.cardTheme;
    delete cleanedBaseMeta.smartTheme;
    delete cleanedBaseMeta.nicheHighlights;

    const stylePayload = buildDbStylePayload(hydrated.customization, {
      ...cleanedBaseMeta,
      assigned: true,
      isClaimed: true,
      redirect: nextRedirect,
      whatsapp: nextWhatsapp,
      upi: nextUpi,
      ...editThemeMeta,
    });

    const { error: updateErr } = await supabase
      .from('qr_codes')
      .update({
        title: cleanTitle,
        client_name: nextClientName,
        destination_url: destinationUrl,
        qr_style_json: stylePayload,
        updated_at: now,
      })
      .eq('id', hydrated.id);

    if (updateErr) {
      throw new Error(formatSupabaseError(updateErr, 'Failed to save updated card details'));
    }

    if (hydrated.mode === 'SMART_PROFILE' && nextProfile) {
      const profPayload = buildSmartProfileDbRow(hydrated.id, nextProfile);
      const { error: profErr } = await supabase
        .from('smart_profiles')
        .upsert(profPayload, { onConflict: 'qr_id' });
      if (profErr) {
        throw new Error(formatSupabaseError(profErr, 'Failed saving updated Smart Profile'));
      }
    }

    const refreshed = await this.getQRBySlug(hydrated.slug);
    if (!refreshed) {
      throw new Error('Saved changes, but failed to reload updated card.');
    }
    return refreshed;
  },

  async authenticateClientPortal(input: {
    whatsapp?: string;
    email?: string;
    pin: string;
  }): Promise<{ client: SavedClientRecord; cards: DynamicQR[] }> {
    const rawWa = (input.whatsapp || '').trim();
    const normWa = rawWa ? normalizePhoneNumber(rawWa) : '';
    const digits = sanitizePhoneDigits(normWa);
    const cleanEmail = (input.email || '').trim().toLowerCase();
    const cleanPin = (input.pin || '').trim();

    if (!rawWa && !cleanEmail) {
      throw new Error('Enter your registered WhatsApp Number or Email.');
    }
    if (rawWa && !isValidPhone(normWa)) {
      throw new Error('Enter a valid WhatsApp Number (7–15 digits).');
    }
    if (cleanEmail && !isValidEmail(cleanEmail)) {
      throw new Error('Enter a valid Email address.');
    }
    if (!isValidFourDigitPin(cleanPin)) {
      throw new Error('Enter your 4-digit PIN.');
    }

    const [{ data: clientsRow }, workspace] = await Promise.all([
      supabase
        .from('qr_codes')
        .select('qr_style_json')
        .eq('slug', SYSTEM_CLIENTS_SLUG)
        .maybeSingle(),
      this.loadWorkspaceData(),
    ]);

    const clientsStyle = clientsRow
      ? parseJsonObject((clientsRow as { qr_style_json: unknown }).qr_style_json)
      : null;
    const registryList: SavedClientRecord[] = Array.isArray(clientsStyle?.clients)
      ? (clientsStyle.clients as SavedClientRecord[]).filter(
          (c) => Boolean(c && typeof c === 'object' && c.clientId)
        )
      : [];

    const phonesMatch = (a: string, b: string) =>
      Boolean(a && b && (a === b || a.endsWith(b) || b.endsWith(a)));

    let matchedClient = registryList.find((c) => {
      const cDigits = sanitizePhoneDigits(c.whatsapp || '');
      const cEmail = (c.email || '').trim().toLowerCase();
      return phonesMatch(digits, cDigits) || Boolean(cleanEmail && cEmail && cEmail === cleanEmail);
    });

    if (!matchedClient) {
      // Fallback check on QR clientSignIn records
      for (const q of workspace.qrs) {
        const si = q.clientSignIn;
        if (!si) continue;
        const siDigits = sanitizePhoneDigits(si.whatsapp || '');
        const siEmail = (si.email || '').trim().toLowerCase();
        if (
          phonesMatch(digits, siDigits) ||
          Boolean(cleanEmail && siEmail && siEmail === cleanEmail)
        ) {
          matchedClient = {
            clientId: si.clientId,
            whatsapp: si.whatsapp,
            email: si.email,
            pinHash: si.pinHash,
            pinSalt: si.pinSalt,
            name: q.clientName,
            createdAt: si.signedInAt || q.createdAt,
            updatedAt: q.updatedAt,
          };
          break;
        }
      }
    }

    if (!matchedClient) {
      throw new Error('No TAPZO client account found for those details.');
    }

    if (!matchedClient.pinHash || !matchedClient.pinSalt) {
      throw new Error(
        'This account does not have a 4-digit PIN set yet. Tap "Forgot PIN?" to request an admin PIN setup.'
      );
    }

    const ok = await verifyFourDigitPin(cleanPin, matchedClient.pinHash, matchedClient.pinSalt);
    if (!ok) {
      throw new Error('Incorrect 4-digit PIN. Please try again or tap "Forgot PIN?".');
    }

    const clientDigits = sanitizePhoneDigits(matchedClient.whatsapp || '');
    const clientEmail = (matchedClient.email || '').trim().toLowerCase();

    const ownedCards = workspace.qrs.filter((q) => {
      const si = q.clientSignIn;
      if (!si) return false;
      if (matchedClient?.clientId && si.clientId === matchedClient.clientId) return true;
      const siDigits = sanitizePhoneDigits(si.whatsapp || '');
      const siEmail = (si.email || '').trim().toLowerCase();
      return (
        phonesMatch(clientDigits, siDigits) ||
        Boolean(clientEmail && siEmail && clientEmail === siEmail)
      );
    });

    return {
      client: matchedClient,
      cards: ownedCards,
    };
  },

  async bulkPauseQRs(ids: string[]): Promise<number> {
    const cleanIds = Array.from(new Set(ids.filter(Boolean)));
    if (cleanIds.length === 0) return 0;
    const now = new Date().toISOString();
    const { error } = await supabase
      .from('qr_codes')
      .update({ status: 'PAUSED', updated_at: now })
      .in('id', cleanIds);
    if (error) {
      throw new Error(formatSupabaseError(error, 'Failed to pause selected QR cards'));
    }
    return cleanIds.length;
  },

  async bulkExtendQRs(ids: string[], months = 1): Promise<number> {
    const cleanIds = Array.from(new Set(ids.filter(Boolean)));
    if (cleanIds.length === 0) return 0;
    let updatedCount = 0;
    for (const id of cleanIds) {
      const updated = await this.extendQrValidity(id, { months });
      if (updated) updatedCount++;
    }
    return updatedCount;
  },

  async bulkDeleteQRs(ids: string[]): Promise<number> {
    const cleanIds = Array.from(new Set(ids.filter(Boolean)));
    if (cleanIds.length === 0) return 0;

    const { error: scanErr } = await supabase.from('scan_logs').delete().in('qr_id', cleanIds);
    if (scanErr) throw new Error(formatSupabaseError(scanErr, 'Failed to clean scan logs'));

    const { error: profErr } = await supabase.from('smart_profiles').delete().in('qr_id', cleanIds);
    if (profErr) throw new Error(formatSupabaseError(profErr, 'Failed to delete smart profiles'));

    const { error: qrErr } = await supabase.from('qr_codes').delete().in('id', cleanIds);
    if (qrErr) throw new Error(formatSupabaseError(qrErr, 'Failed to delete selected QR codes'));

    const idSet = new Set(cleanIds);
    writeLocalJson(
      LOCAL_PREF_KEYS.ALERTS,
      this.getAlerts().filter((a) => !idSet.has(a.qrId))
    );
    return cleanIds.length;
  },

  async extendQrValidity(
    qrId: string,
    spec: {
      planKey?: RenewalPlanKey;
      months?: number;
      days?: number;
      customDateIso?: string;
    }
  ): Promise<DynamicQR | null> {
    const { data: existingData, error: fetchErr } = await supabase
      .from('qr_codes')
      .select('*')
      .eq('id', qrId)
      .maybeSingle();

    if (fetchErr) throw new Error(formatSupabaseError(fetchErr, 'Failed to load QR for validity update'));
    if (!existingData) return null;

    const existingRow = existingData as DbQrCodeRow;
    const { data: profData } = await supabase
      .from('smart_profiles')
      .select('*')
      .eq('qr_id', qrId)
      .maybeSingle();

    const current = hydrateQrRow(existingRow, (profData as DbSmartProfileRow | null) || null);
    const now = new Date().toISOString();

    let nextExpiresAt = current.expiresAt;
    if (spec.planKey) {
      nextExpiresAt = extendExpiryByPlan(current.expiresAt, spec.planKey);
    } else if (typeof spec.months === 'number' && spec.months > 0) {
      nextExpiresAt = addMonthsIso(current.expiresAt, spec.months);
    } else if (typeof spec.days === 'number' && spec.days > 0) {
      nextExpiresAt = addDaysIso(current.expiresAt, spec.days);
    } else if (spec.customDateIso) {
      const parsedDate = new Date(spec.customDateIso);
      if (Number.isNaN(parsedDate.getTime())) {
        throw new Error('Please choose a valid expiry date.');
      }
      parsedDate.setHours(23, 59, 59, 999);
      nextExpiresAt = parsedDate.toISOString();
    }

    return this.updateQR(qrId, {
      cardType: 'SUBSCRIPTION',
      validityMonths: current.validityMonths || 6,
      activatedAt: current.activatedAt || now,
      expiresAt: nextExpiresAt,
      status: 'ACTIVE',
    });
  },

  async submitRenewalNotification(
    slug: string,
    input: {
      paymentMethod?: RenewalPaymentMethod;
      planKey: RenewalPlanKey;
      utrNumber: string;
      clientName?: string;
      clientEmail?: string;
      clientNameOrEmail?: string;
      clientUpiId?: string;
    }
  ): Promise<{ qr: DynamicQR; notification: RenewalNotification }> {
    const cleanSlug = slug.trim().toLowerCase();
    if (!cleanSlug || isSystemSlug(cleanSlug)) {
      throw new Error('Invalid QR card.');
    }

    const paymentMethod: RenewalPaymentMethod =
      input.paymentMethod === 'international' ? 'international' : 'national_upi';

    const nameCheck = validateRenewalClientName(
      input.clientName ?? input.clientNameOrEmail ?? ''
    );
    if (!nameCheck.valid) {
      throw new Error(nameCheck.error || 'Please enter your full name.');
    }
    const cleanName = nameCheck.normalized;

    const emailCheck = validateRenewalClientEmail(input.clientEmail || '');
    if (!emailCheck.valid) {
      throw new Error(emailCheck.error || 'Enter a valid email address.');
    }
    const cleanEmail = emailCheck.normalized;

    const refCheck = validateRenewalTransactionRef(input.utrNumber || '', paymentMethod);
    if (!refCheck.valid) {
      throw new Error(
        refCheck.error || 'Enter a valid Transaction Reference ID (at least 6 characters).'
      );
    }
    const cleanRef = refCheck.normalized;

    let cleanUpi = '';
    if (paymentMethod === 'national_upi') {
      cleanUpi = (input.clientUpiId || '').trim().slice(0, 120);
      if (!cleanUpi) {
        throw new Error('Please enter your UPI ID used for payment.');
      }
      if (!isValidRenewalClientUpiId(cleanUpi)) {
        throw new Error('Enter a valid UPI ID (e.g., yourname@okaxis).');
      }
    }

    if (inFlightRenewalSubmissions.has(cleanSlug)) {
      throw new Error('Payment submission is already in progress. Please wait.');
    }
    inFlightRenewalSubmissions.add(cleanSlug);

    try {
      const { data: existingData, error: fetchErr } = await supabase
        .from('qr_codes')
        .select('*')
        .eq('slug', cleanSlug)
        .maybeSingle();

      if (fetchErr) throw new Error(formatSupabaseError(fetchErr, 'Failed to load card for renewal'));
      if (!existingData) throw new Error('QR card not found.');

      const existingRow = existingData as DbQrCodeRow;
      const { data: profData } = await supabase
        .from('smart_profiles')
        .select('*')
        .eq('qr_id', existingRow.id)
        .maybeSingle();

      const current = hydrateQrRow(existingRow, (profData as DbSmartProfileRow | null) || null);
      const styleObj = parseJsonObject(existingRow.qr_style_json) || {};
      const existingMeta = (styleObj._tapzo as TapzoStyleMeta | undefined) || {};
      const existingRequests: RenewalNotification[] = Array.isArray(existingMeta.renewalRequests)
        ? existingMeta.renewalRequests
        : [];

      const normalizedRef = normalizeUtrNumber(cleanRef);

      // Check global duplicate transaction reference across ALL cards in Supabase
      const { data: allQrRows, error: allFetchErr } = await supabase
        .from('qr_codes')
        .select('id, slug, qr_style_json');

      if (allFetchErr) {
        throw new Error(
          formatSupabaseError(allFetchErr, 'Failed to verify transaction reference uniqueness')
        );
      }

      const duplicateFoundGlobally = (allQrRows || []).some((row) => {
        const rowTyped = row as { slug?: string; qr_style_json?: unknown };
        if (isSystemSlug(rowTyped.slug)) return false;
        const parsedStyle = parseJsonObject(rowTyped.qr_style_json);
        const meta = (parsedStyle?._tapzo as TapzoStyleMeta | undefined) || {};
        const reqs = Array.isArray(meta.renewalRequests) ? meta.renewalRequests : [];
        return reqs.some(
          (req) => normalizeUtrNumber(req.utrNumber || '') === normalizedRef
        );
      });

      const duplicateOnCurrent = existingRequests.some(
        (req) => normalizeUtrNumber(req.utrNumber || '') === normalizedRef
      );

      if (duplicateFoundGlobally || duplicateOnCurrent) {
        throw new Error('This transaction reference has already been submitted');
      }

      const pubSettings = await this.getPublicRenewalSettings();
      const planMeta = getRenewalPlanMeta(input.planKey);
      const planPrice = pubSettings.renewalPricing[input.planKey] ?? 0;
      const now = new Date().toISOString();

      const clientNameOrEmail = cleanEmail ? `${cleanName} (${cleanEmail})` : cleanName;

      const notification: RenewalNotification = {
        id: generateId('ren'),
        qrId: existingRow.id,
        slug: existingRow.slug,
        cardName: getQrCardDisplayName(current),
        paymentMethod,
        clientName: cleanName,
        ...(cleanEmail ? { clientEmail: cleanEmail } : {}),
        clientNameOrEmail,
        clientUpiId: cleanUpi,
        utrNumber: cleanRef,
        planKey: input.planKey,
        planLabel: planMeta.label,
        price: planPrice,
        status: 'PENDING',
        createdAt: now,
      };

      const nextStylePayload = buildDbStylePayload(current.customization, {
        ...existingMeta,
        renewalRequests: [notification, ...existingRequests].slice(0, 50),
      });

      const { data: updatedRow, error: updateErr } = await supabase
        .from('qr_codes')
        .update({
          qr_style_json: nextStylePayload,
          updated_at: now,
        })
        .eq('id', existingRow.id)
        .select('*')
        .single();

      if (updateErr || !updatedRow) {
        throw new Error(formatSupabaseError(updateErr, 'Failed to submit renewal confirmation'));
      }

      return {
        qr: hydrateQrRow(updatedRow as DbQrCodeRow, (profData as DbSmartProfileRow | null) || null),
        notification,
      };
    } finally {
      inFlightRenewalSubmissions.delete(cleanSlug);
    }
  },

  async approveRenewalNotification(
    qrId: string,
    notificationId: string
  ): Promise<{ qr: DynamicQR; notification: RenewalNotification }> {
    const { data: existingData, error: fetchErr } = await supabase
      .from('qr_codes')
      .select('*')
      .eq('id', qrId)
      .maybeSingle();

    if (fetchErr) throw new Error(formatSupabaseError(fetchErr, 'Failed to load renewal request'));
    if (!existingData) throw new Error('QR card was not found.');

    const existingRow = existingData as DbQrCodeRow;
    const { data: profData } = await supabase
      .from('smart_profiles')
      .select('*')
      .eq('qr_id', qrId)
      .maybeSingle();

    const current = hydrateQrRow(existingRow, (profData as DbSmartProfileRow | null) || null);
    const styleObj = parseJsonObject(existingRow.qr_style_json) || {};
    const existingMeta = (styleObj._tapzo as TapzoStyleMeta | undefined) || {};
    const existingRequests: RenewalNotification[] = Array.isArray(existingMeta.renewalRequests)
      ? existingMeta.renewalRequests
      : [];

    const targetNotif = existingRequests.find((r) => r.id === notificationId);
    if (!targetNotif) {
      throw new Error('Renewal notification was not found.');
    }

    const now = new Date().toISOString();
    const nextExpiresAt = extendExpiryByPlan(current.expiresAt, targetNotif.planKey);
    const approvedNotification: RenewalNotification = {
      ...targetNotif,
      status: 'APPROVED',
      approvedAt: now,
    };

    const nextRequests = existingRequests.map((r) =>
      r.id === notificationId ? approvedNotification : r
    );

    const updated = await this.updateQR(qrId, {
      cardType: 'SUBSCRIPTION',
      validityMonths: current.validityMonths || 6,
      activatedAt: current.activatedAt || now,
      expiresAt: nextExpiresAt,
      status: 'ACTIVE',
      renewalRequests: nextRequests,
    });

    if (!updated) {
      throw new Error('Unable to finalize renewal approval.');
    }

    return {
      qr: updated,
      notification: approvedNotification,
    };
  },

  async sendExpiryAlertViaApi(
    qr: DynamicQR,
    settings: AppSettings
  ): Promise<{
    channel: 'whatsapp_api' | 'whatsapp_link' | 'mailto';
    targetUrl?: string;
    message: string;
    apiError?: string;
  }> {
    const message = renderExpiryAlertMessage(settings.expiryAlertTemplate, qr);
    const clientWhatsapp =
      qr.clientSignIn?.whatsapp ||
      qr.whatsapp.phone ||
      qr.profile.whatsapp ||
      qr.profile.phone ||
      '';
    const clientEmail = qr.clientSignIn?.email || qr.profile.email || '';

    const apiConfig = settings.whatsappApi;
    const apiCheck = apiConfig?.endpointUrl
      ? validateUrl(apiConfig.endpointUrl, ['https:', 'http:'], false)
      : { valid: false, normalized: '' };

    if (apiConfig?.enabled && apiCheck.valid && apiCheck.normalized && apiConfig.apiKey) {
      try {
        const res = await fetch(apiCheck.normalized, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiConfig.apiKey}`,
          },
          body: JSON.stringify({
            to: normalizePhoneNumber(clientWhatsapp),
            phoneNumberId: apiConfig.senderPhoneId,
            message,
            slug: qr.slug,
            cardName: getQrCardDisplayName(qr),
          }),
        });
        if (res.ok) {
          return { channel: 'whatsapp_api', message };
        }
        const fallbackWa = clientWhatsapp ? buildWhatsAppUrl(clientWhatsapp, message) : '';
        return {
          channel: 'whatsapp_link',
          targetUrl: fallbackWa || undefined,
          message,
          apiError: `WhatsApp API responded with status ${res.status}; prepared fallback WhatsApp link.`,
        };
      } catch (err) {
        const fallbackWa = clientWhatsapp ? buildWhatsAppUrl(clientWhatsapp, message) : '';
        return {
          channel: 'whatsapp_link',
          targetUrl: fallbackWa || undefined,
          message,
          apiError:
            err instanceof Error
              ? `WhatsApp API unreachable (${err.message}); prepared fallback link.`
              : 'WhatsApp API request failed; prepared fallback link.',
        };
      }
    }

    const waLink = clientWhatsapp ? buildWhatsAppUrl(clientWhatsapp, message) : '';
    if (waLink) {
      return {
        channel: 'whatsapp_link',
        targetUrl: waLink,
        message,
      };
    }

    if (clientEmail && isValidEmail(clientEmail)) {
      const subject = `TAPZO Card Renewal Notice — ${getQrCardDisplayName(qr)} (${qr.slug})`;
      return {
        channel: 'mailto',
        targetUrl: `mailto:${encodeURIComponent(clientEmail)}?subject=${encodeURIComponent(
          subject
        )}&body=${encodeURIComponent(message)}`,
        message,
      };
    }

    return {
      channel: 'whatsapp_link',
      message,
    };
  },

  async seedSampleCards(): Promise<number> {
    const { data: slugRows, error: slugErr } = await supabase.from('qr_codes').select('slug');
    if (slugErr) throw new Error(formatSupabaseError(slugErr, 'Failed checking existing QRs'));

    const existingSlugs = new Set(
      ((slugRows || []) as Array<{ slug: string }>).map((r) => r.slug.toLowerCase())
    );

    const samples: Array<
      Omit<DynamicQR, 'id' | 'slug' | 'scanCount' | 'createdAt' | 'updatedAt'> & { slug: string }
    > = [
      {
        slug: 'tpz-8k4m2x',
        title: 'Aarav Mehta — Founder Metal NFC Card',
        clientName: 'Aarav Mehta',
        mode: 'SMART_PROFILE',
        status: 'ACTIVE',
        priorityTier: 'FLAGSHIP',
        assigned: true,
        profile: {
          fullName: 'Aarav Mehta',
          designation: 'Founder & Chief Architect',
          company: 'TAPZO',
          bio: 'Building enterprise smart NFC & dynamic QR identity infrastructure for modern teams.',
          avatarUrl: '/src/assets/images/avatar_aarav_mehta_1795857790208.jpg',
          phone: '+91 98201 44510',
          whatsapp: '+91 98201 44510',
          email: 'aarav@tapzo.in',
          website: 'https://tapzo.in',
          upiId: 'aarav.tapzo@okaxis',
          instagram: 'https://instagram.com/tapzo.hq',
          linkedin: 'https://linkedin.com/company/tapzo',
          youtube: 'https://youtube.com/@tapzo',
          googleMaps: 'https://maps.google.com/?q=Bandra+Kurla+Complex+Mumbai',
          cardTheme: 'obsidian',
          saveContactVcfEnabled: true,
        },
        redirect: { targetUrl: 'https://tapzo.in', fallbackUrl: '' },
        whatsapp: { phone: '+91 98201 44510', message: 'Hi Aarav, connecting via your TAPZO card!' },
        upi: { upiId: 'aarav.tapzo@okaxis', payeeName: 'Aarav Mehta', amount: '', note: 'TAPZO' },
        customization: normalizeCustomization({
          ...DEFAULT_CUSTOMIZATION,
          themeMode: 'brand_gradient',
          gradientType: 'linear',
          fgColor: '#0B0F17',
          secondaryColor: '#1D4ED8',
          eyeColor: '#0B0F17',
          moduleShape: 'rounded',
          eyeShape: 'rounded',
        }),
      },
      {
        slug: 'tpz-4r9v1p',
        title: 'Ananya Rao — Enterprise Partnerships Card',
        clientName: 'Ananya Rao',
        mode: 'SMART_PROFILE',
        status: 'ACTIVE',
        priorityTier: 'HIGH_VALUE',
        assigned: true,
        profile: {
          fullName: 'Ananya Rao',
          designation: 'Head of Enterprise Partnerships',
          company: 'TAPZO',
          bio: 'Helping B2B sales teams deploy centrally managed smart business cards at scale.',
          avatarUrl: '/src/assets/images/avatar_ananya_rao_1795857789905.jpg',
          phone: '+91 98450 88219',
          whatsapp: '+91 98450 88219',
          email: 'ananya@tapzo.in',
          website: 'https://tapzo.in/enterprise',
          upiId: 'ananya.tapzo@icici',
          instagram: '',
          linkedin: 'https://linkedin.com/in/ananyarao',
          youtube: '',
          googleMaps: 'https://maps.google.com/?q=Indiranagar+Bengaluru',
          cardTheme: 'indigo',
          saveContactVcfEnabled: true,
        },
        redirect: { targetUrl: 'https://tapzo.in/enterprise', fallbackUrl: '' },
        whatsapp: { phone: '+91 98450 88219', message: 'Hi Ananya, interested in TAPZO Enterprise.' },
        upi: { upiId: 'ananya.tapzo@icici', payeeName: 'Ananya Rao', amount: '', note: '' },
        customization: normalizeCustomization({
          ...DEFAULT_CUSTOMIZATION,
          fgColor: '#1E3A8A',
        }),
      },
      {
        slug: 'tpz-7n2q5w',
        title: 'TAPZO Instant WhatsApp Concierge',
        clientName: 'TAPZO Sales Desk',
        mode: 'WHATSAPP',
        status: 'ACTIVE',
        priorityTier: 'STANDARD',
        assigned: true,
        profile: createEmptyProfile(),
        redirect: { targetUrl: 'https://tapzo.in/order', fallbackUrl: '' },
        whatsapp: {
          phone: '+91 98200 11223',
          message: 'Hi TAPZO team, I would like to order custom NFC & Dynamic QR business cards.',
        },
        upi: { upiId: 'orders@tapzo', payeeName: 'TAPZO Technologies', amount: '', note: '' },
        customization: normalizeCustomization({
          ...DEFAULT_CUSTOMIZATION,
          fgColor: '#065F46',
        }),
      },
    ];

    let created = 0;
    for (const sample of samples) {
      if (existingSlugs.has(sample.slug.toLowerCase())) continue;
      await this.createQR(sample);
      created++;
    }
    return created;
  },
};
