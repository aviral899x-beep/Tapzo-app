export type QRMode = 'SMART_PROFILE' | 'REDIRECT_URL' | 'WHATSAPP' | 'UPI_PAYMENT';

export type QRStatus = 'ACTIVE' | 'PAUSED' | 'ARCHIVED';

export type QRTier = 'STANDARD' | 'HIGH_VALUE' | 'FLAGSHIP';

export type CardTheme =
  | 'obsidian'
  | 'royal-blue'
  | 'boys-clothing'
  | 'restaurant'
  | 'medical'
  | 'salon'
  | 'real-estate'
  | 'retail'
  | 'minimal-light'
  | 'minimal-dark'
  | 'custom'
  | 'indigo'
  | 'emerald'
  | 'ivory';

export type SmartThemeButtonStyle = 'solid' | 'outline' | 'soft';

export type SmartThemeButtonRadius = 'rounded' | 'sharp' | 'pill';

export type SmartThemeLayoutMood = 'sleek' | 'bold' | 'minimal';

export interface SmartProfileThemeConfig {
  presetId: CardTheme;
  customMode?: boolean;
  primaryAccent?: string;
  pageBackground?: string;
  cardSurface?: string;
  headerStart?: string;
  headerEnd?: string;
  textColor?: string;
  buttonStyle?: SmartThemeButtonStyle;
  buttonRadius?: SmartThemeButtonRadius;
  layoutMood?: SmartThemeLayoutMood;
}

export interface SmartProfileNicheHighlights {
  tagline?: string;
  categories?: string;
  offerOrHighlight?: string;
  timings?: string;
  ctaLabel?: string;
}

export type ErrorCorrectionLevel = 'L' | 'M' | 'Q' | 'H';

export type CenterBadgeMode = 'none' | 'tapzo' | 'custom';

export type CenterMaskShape = 'rounded' | 'circle';

export type CenterRingStyle = 'white' | 'dark' | 'match';

export type FullQRThemeMode = 'classic' | 'brand_gradient' | 'shop_backdrop';

export type QRGradientType = 'linear' | 'radial';

export type QRModuleShape = 'dot' | 'circle' | 'rounded' | 'square' | 'dots' | 'classy';

export type QREyeShape = 'square' | 'rounded' | 'circle' | 'classy';

export type BackdropScrimMode = 'light' | 'dark';

export interface SmartProfileData {
  fullName: string;
  designation: string;
  company: string;
  bio: string;
  avatarUrl: string;
  phone: string;
  whatsapp: string;
  email: string;
  website: string;
  upiId: string;
  instagram: string;
  linkedin: string;
  youtube: string;
  googleMaps: string;
  cardTheme: CardTheme;
  smartTheme?: SmartProfileThemeConfig;
  nicheHighlights?: SmartProfileNicheHighlights;
  saveContactVcfEnabled?: boolean;
}

export interface RedirectData {
  targetUrl: string;
  fallbackUrl: string;
}

export interface WhatsAppData {
  phone: string;
  message: string;
}

export type UpiQrMode = 'direct_upi' | 'tapzo_page_redirect';

export interface UpiData {
  upiId: string;
  payeeName: string;
  amount: string;
  note: string;
  upiMode?: UpiQrMode;
}

export interface FullQRThemeConfig {
  themeMode: FullQRThemeMode;
  gradientType: QRGradientType;
  secondaryColor: string;
  eyeColor: string;
  moduleShape: QRModuleShape;
  eyeShape: QREyeShape;
  backdropImageUrl?: string;
  backdropOpacity?: number;
  backdropScrim?: BackdropScrimMode;
  contrastBoostHalo?: boolean;
  watermarkTag?: string;
}

export interface QRCustomization {
  fgColor: string;
  bgColor: string;
  showTapzoBadge: boolean;
  errorCorrection: ErrorCorrectionLevel;
  centerMode?: CenterBadgeMode;
  customLogoUrl?: string;
  centerSizePct?: number;
  centerShape?: CenterMaskShape;
  centerRing?: CenterRingStyle;
  showCaption?: boolean;
  captionText?: string;
  includePermanentSlug?: boolean;
  // Full-QR Theme fields (synced with fullTheme & qr_style_json)
  themeMode?: FullQRThemeMode;
  gradientType?: QRGradientType;
  secondaryColor?: string;
  eyeColor?: string;
  moduleShape?: QRModuleShape;
  eyeShape?: QREyeShape;
  backdropImageUrl?: string;
  backdropOpacity?: number;
  backdropScrim?: BackdropScrimMode;
  contrastBoostHalo?: boolean;
  watermarkTag?: string;
  fullTheme?: FullQRThemeConfig;
}

export type CardBillingType = 'SUBSCRIPTION' | 'NON_SUBSCRIPTION';

export type RenewalPlanKey = '1_MONTH' | '3_MONTHS' | '6_MONTHS' | '1_YEAR';

export type RenewalPaymentMethod = 'national_upi' | 'international';

export interface RenewalPricing {
  '1_MONTH': number;
  '3_MONTHS': number;
  '6_MONTHS': number;
  '1_YEAR': number;
}

export interface AdminProfileSettings {
  whatsappNumber: string;
  notificationEmail: string;
  upiId: string;
}

export interface WhatsAppApiSettings {
  enabled: boolean;
  endpointUrl: string;
  apiKey: string;
  senderPhoneId: string;
}

export interface PaymentGatewaySettings {
  autoRenewVerificationEnabled: boolean;
  webhookUrl: string;
  secretKey: string;
  internationalPaymentGateway?: string;
}

export interface ClientSignInInfo {
  clientId: string;
  mode: 'new' | 'existing';
  whatsapp: string;
  email: string;
  pinHash?: string;
  pinSalt?: string;
  pinSetAt?: string;
  signedInAt: string;
  status: 'PENDING_ACTIVATION' | 'ACTIVATED';
}

export interface SavedClientRecord {
  clientId: string;
  whatsapp: string;
  email: string;
  pinHash?: string;
  pinSalt?: string;
  pinUpdatedAt?: string;
  name?: string;
  createdAt: string;
  updatedAt: string;
}

export interface RenewalNotification {
  id: string;
  qrId: string;
  slug: string;
  cardName: string;
  paymentMethod?: RenewalPaymentMethod;
  clientName?: string;
  clientEmail?: string;
  clientNameOrEmail: string;
  clientUpiId?: string;
  utrNumber: string;
  planKey: RenewalPlanKey;
  planLabel: string;
  price: number;
  status: 'PENDING' | 'APPROVED';
  createdAt: string;
  approvedAt?: string;
}

export interface PublicRenewalSettings {
  organizationName: string;
  adminWhatsapp: string;
  adminUpiId: string;
  internationalPaymentGateway?: string;
  renewalPricing: RenewalPricing;
}

export interface DynamicQR {
  id: string;
  slug: string;
  title: string;
  clientName: string;
  mode: QRMode;
  status: QRStatus;
  priorityTier?: QRTier;
  assigned: boolean;
  isClaimed?: boolean;
  claimedAt?: string;
  cardType?: CardBillingType;
  validityMonths?: number;
  activatedAt?: string;
  expiresAt?: string;
  clientSignIn?: ClientSignInInfo;
  renewalRequests?: RenewalNotification[];
  batchId?: string;
  batchName?: string;
  note?: string;
  profile: SmartProfileData;
  redirect: RedirectData;
  whatsapp: WhatsAppData;
  upi: UpiData;
  customization: QRCustomization;
  qr_style_json?: string;
  scanCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ScanLog {
  id: string;
  qrId: string;
  slug: string;
  qrTitle: string;
  mode: QRMode;
  timestamp: string;
  deviceType: 'Mobile' | 'Desktop' | 'Tablet';
  browser: string;
  os: string;
  source: 'Public Link' | 'Simulator';
  referrer?: string;
  cityOrRegion?: string;
}

export interface QRBatch {
  id: string;
  name: string;
  prefix?: string;
  count: number;
  defaultMode: QRMode;
  createdAt: string;
  qrIds: string[];
}

export interface NotificationSettings {
  enabled: boolean;
  browserPushEnabled: boolean;
  emailAlertEnabled: boolean;
  alertEmail: string;
  triggerOnFlagship: boolean;
  triggerOnHighValue: boolean;
}

export interface AlertEventLog {
  id: string;
  scanId: string;
  qrId: string;
  slug: string;
  qrTitle: string;
  tier: QRTier;
  deviceSummary: string;
  channel: 'browser_push' | 'email_draft' | 'in_app';
  recipientEmail?: string;
  timestamp: string;
  read: boolean;
}

export interface AppSettings {
  customBaseDomain: string;
  organizationName: string;
  notifications?: NotificationSettings;
  adminProfile?: AdminProfileSettings;
  renewalPricing?: RenewalPricing;
  expiryAlertTemplate?: string;
  whatsappApi?: WhatsAppApiSettings;
  paymentGateway?: PaymentGatewaySettings;
}

export interface TapzoBackupPayload {
  version: 1;
  exportedAt: string;
  qrs: DynamicQR[];
  scans: ScanLog[];
  batches: QRBatch[];
  alerts?: AlertEventLog[];
  settings: AppSettings;
}

export interface PublicClaimClientSignInInput {
  clientId?: string;
  mode?: 'new' | 'existing';
  whatsapp: string;
  email: string;
  pinHash?: string;
  pinSalt?: string;
}

export type PublicClaimPayload =
  | {
      mode: 'SMART_PROFILE';
      clientSignIn?: PublicClaimClientSignInInput;
      profile: {
        fullName: string;
        designation: string;
        company: string;
        bio: string;
        avatarUrl: string;
        phone: string;
        whatsapp: string;
        email: string;
        website: string;
        upiId: string;
        instagram: string;
        linkedin: string;
        youtube: string;
        googleMaps: string;
        cardTheme?: CardTheme;
        smartTheme?: SmartProfileThemeConfig;
        nicheHighlights?: SmartProfileNicheHighlights;
      };
    }
  | {
      mode: 'REDIRECT_URL';
      clientSignIn?: PublicClaimClientSignInInput;
      title: string;
      websiteUrl: string;
      cardTheme?: CardTheme;
      smartTheme?: SmartProfileThemeConfig;
      nicheHighlights?: SmartProfileNicheHighlights;
    }
  | {
      mode: 'WHATSAPP';
      clientSignIn?: PublicClaimClientSignInInput;
      name: string;
      whatsappNumber: string;
      cardTheme?: CardTheme;
      smartTheme?: SmartProfileThemeConfig;
      nicheHighlights?: SmartProfileNicheHighlights;
    }
  | {
      mode: 'UPI_PAYMENT';
      clientSignIn?: PublicClaimClientSignInInput;
      name?: string;
      payeeName?: string;
      upiId: string;
      upiMode?: UpiQrMode;
      amount?: string;
      note?: string;
      cardTheme?: CardTheme;
      smartTheme?: SmartProfileThemeConfig;
      nicheHighlights?: SmartProfileNicheHighlights;
    };

export interface CardTemplatePlacement {
  xPct: number;
  yPct: number;
  scalePct: number;
  includeSlugLabel: boolean;
  includeQuietPad: boolean;
  slugLabelColor: 'dark' | 'light';
}

export interface SavedCardTemplate {
  id: string;
  name: string;
  imageDataUrl: string;
  fileName: string;
  width: number;
  height: number;
  placement: CardTemplatePlacement;
  defaultMode?: QRMode;
  createdAt: string;
  updatedAt: string;
}

export type BusinessCardShape = 'standard' | 'square';

export type BusinessCardSide = 'front' | 'back';

export type BuiltInBusinessCardTemplateId =
  | 'minimal-white'
  | 'dark-luxury'
  | 'doctor-clinic'
  | 'salon-beauty'
  | 'real-estate'
  | 'retail-shop'
  | 'modern-gradient'
  | 'square-pvc';

export interface BuiltInBusinessCardTemplate {
  id: BuiltInBusinessCardTemplateId;
  name: string;
  niche: string;
  description: string;
  defaultShape: BusinessCardShape;
  defaultAccentColor: string;
  previewBg: string;
  previewSecondary: string;
  previewText: string;
  qrFgColor: string;
  qrBgColor: string;
}

export interface CustomBusinessCardTemplate {
  id: string;
  name: string;
  shape: BusinessCardShape;
  frontImageDataUrl: string;
  backImageDataUrl?: string;
  qrSide: BusinessCardSide;
  qrXPct: number;
  qrYPct: number;
  qrSizePct: number;
  qrFgColor: string;
  qrBgColor: string;
  includeQuietPad: boolean;
  includeSlugLabel: boolean;
  slugLabelColor: 'dark' | 'light';
  showTextOverlay: boolean;
  textXPct: number;
  textYPct: number;
  textColor: string;
  textAlign: 'left' | 'center' | 'right';
  createdAt: string;
  updatedAt: string;
}

export interface BusinessCardFormData {
  fullName: string;
  designation: string;
  company: string;
  phone: string;
  email: string;
  website: string;
  address: string;
  accentColor: string;
  logoDataUrl: string;
}

export type AppRoute =
  | { view: 'dashboard' }
  | { view: 'studio'; editId?: string }
  | { view: 'batches' }
  | { view: 'print-studio'; initialQrIds?: string[]; initialBatchId?: string }
  | { view: 'card-studio' }
  | { view: 'business-cards' }
  | { view: 'analytics'; filterQrId?: string }
  | { view: 'settings' }
  | { view: 'public-scan'; slug: string }
  | { view: 'my-cards' };
