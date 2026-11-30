export type QRMode = 'SMART_PROFILE' | 'REDIRECT_URL' | 'WHATSAPP' | 'UPI_PAYMENT';

export type QRStatus = 'ACTIVE' | 'PAUSED' | 'ARCHIVED';

export type QRTier = 'STANDARD' | 'HIGH_VALUE' | 'FLAGSHIP';

export type CardTheme = 'obsidian' | 'indigo' | 'emerald' | 'ivory';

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

export interface UpiData {
  upiId: string;
  payeeName: string;
  amount: string;
  note: string;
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
  batchId?: string;
  batchName?: string;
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

export type PublicClaimPayload =
  | {
      mode: 'SMART_PROFILE';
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
      };
    }
  | {
      mode: 'REDIRECT_URL';
      title: string;
      websiteUrl: string;
    }
  | {
      mode: 'WHATSAPP';
      name: string;
      whatsappNumber: string;
    }
  | {
      mode: 'UPI_PAYMENT';
      name: string;
      upiId: string;
    };

export type AppRoute =
  | { view: 'dashboard' }
  | { view: 'studio'; editId?: string }
  | { view: 'batches' }
  | { view: 'print-studio'; initialQrIds?: string[]; initialBatchId?: string }
  | { view: 'analytics'; filterQrId?: string }
  | { view: 'settings' }
  | { view: 'public-scan'; slug: string };
