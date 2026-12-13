import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  Briefcase,
  Building2,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Globe,
  Instagram,
  KeyRound,
  Layers,
  Linkedin,
  Loader2,
  Lock,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Tag,
  Upload,
  User,
  UserCheck,
  UserPlus,
  Wallet,
  WifiOff,
  X,
  Youtube,
} from 'lucide-react';
import { ForgotPinPanel } from '../components/ForgotPinPanel';
import { PublicCardEditForm } from '../components/PublicCardEditForm';
import { QRCodeGraphic } from '../components/QRCodeGraphic';
import { SmartCardRenderer } from '../components/SmartCardRenderer';
import { SmartThemeCustomizer } from '../components/SmartThemeCustomizer';
import { UpiQrModeToggle } from '../components/UpiQrModeToggle';
import { isQrUnclaimedOrUnassigned, qrService } from '../services/qrService';
import {
  CardTheme,
  DynamicQR,
  PublicClaimPayload,
  PublicRenewalSettings,
  RenewalNotification,
  RenewalPaymentMethod,
  RenewalPlanKey,
  SmartProfileNicheHighlights,
  SmartProfileThemeConfig,
  UpiQrMode,
} from '../types/qr';
import { isValidFourDigitPin } from '../utils/pinAuth';
import { downloadQRPng, downloadQRSvg } from '../utils/qrExport';
import {
  DEFAULT_RENEWAL_PRICING,
  formatExpiryDate,
  formatInrPrice,
  getQrCardDisplayName,
  getQrShopDisplayName,
  INTERNATIONAL_PAYMENT_INSTRUCTION,
  isSubscriptionExpired,
  normalizeUtrNumber,
  RENEWAL_PLANS,
  UTR_PAYMENT_INSTRUCTION,
} from '../utils/subscription';
import {
  buildUpiUrl,
  buildWhatsAppUrl,
  classifyInternationalPaymentGateway,
  copyTextToClipboard,
  formatWebUrlInput,
  getUpiPayeeFallback,
  isSafeImageSrc,
  isValidEmail,
  isValidPhone,
  isValidRenewalClientUpiId,
  isValidUpiId,
  normalizePhoneNumber,
  validateRenewalClientEmail,
  validateRenewalClientName,
  validateRenewalTransactionRef,
  validateUrl,
} from '../utils/validation';

interface PublicScanViewProps {
  slug: string;
  onScanRecorded: () => void;
  onOpenMyCards?: () => void;
}

interface SmartProfileFormState {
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
}

const EMPTY_SMART_PROFILE_FORM: SmartProfileFormState = {
  fullName: '',
  designation: '',
  company: '',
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
};

function isPlaceholderTitle(title: string, slug: string): boolean {
  const t = title.trim();
  if (!t) return true;
  if (/^Batch\s*#/i.test(t) || /Card #\d+$/i.test(t)) return true;
  if (/^Pre-Printed Card/i.test(t)) return true;
  if (/^Untitled/i.test(t)) return true;
  if (/^Unassigned(\s+Card)?$/i.test(t)) return true;
  if (t.toLowerCase() === `tapzo ${slug.toLowerCase()}`) return true;
  return false;
}

function detectMobileBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
    navigator.userAgent || ''
  );
}

export const PublicScanView: React.FC<PublicScanViewProps> = ({
  slug,
  onScanRecorded,
  onOpenMyCards,
}) => {
  const [qr, setQr] = useState<DynamicQR | null>(null);
  const [loading, setLoading] = useState(true);
  const [fetchFailed, setFetchFailed] = useState(false);
  const [autoRedirectCancelled, setAutoRedirectCancelled] = useState(false);
  const [redirectAttempted, setRedirectAttempted] = useState(false);
  const loggedRef = useRef<string | null>(null);

  // Mode-specific Client Activation state (used only when QR is unclaimed/unassigned)
  const [profileForm, setProfileForm] = useState<SmartProfileFormState>(
    EMPTY_SMART_PROFILE_FORM
  );
  const [redirectTitle, setRedirectTitle] = useState('');
  const [redirectUrl, setRedirectUrl] = useState('');
  const [waName, setWaName] = useState('');
  const [waNumber, setWaNumber] = useState('');
  const [upiMode, setUpiMode] = useState<UpiQrMode>('tapzo_page_redirect');
  const [upiName, setUpiName] = useState('');
  const [upiIdInput, setUpiIdInput] = useState('');
  const [upiAmount, setUpiAmount] = useState('');
  const [upiNote, setUpiNote] = useState('');

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [claimError, setClaimError] = useState<string | null>(null);
  const [isActivating, setIsActivating] = useState(false);
  const [justActivatedNotice, setJustActivatedNotice] = useState<string | null>(null);
  const [showActivationCardPreview, setShowActivationCardPreview] = useState(false);
  const [copiedActivationPayload, setCopiedActivationPayload] = useState(false);

  const liveActivationDirectUpiUri = useMemo(() => {
    if (!isValidUpiId(upiIdInput)) return '';
    return buildUpiUrl(
      upiIdInput,
      upiName,
      upiAmount,
      upiNote,
      qr?.clientName || qr?.title
    );
  }, [upiIdInput, upiName, upiAmount, upiNote, qr?.clientName, qr?.title]);

  const liveActivationQrPayload = useMemo(() => {
    if (!qr) return '';
    if (qr.mode === 'UPI_PAYMENT' && upiMode === 'direct_upi') {
      return liveActivationDirectUpiUri;
    }
    return qrService.getResolverUrl(qr.slug);
  }, [qr, upiMode, liveActivationDirectUpiUri]);

  const activationPreviewQr = useMemo<DynamicQR | null>(() => {
    if (!qr) return null;
    const resolvedTitle =
      qr.mode === 'REDIRECT_URL'
        ? redirectTitle.trim() || qr.title || 'Your Link'
        : qr.mode === 'WHATSAPP'
          ? waName.trim() || qr.title || 'WhatsApp Chat'
          : qr.mode === 'UPI_PAYMENT'
            ? upiName.trim() ||
              (upiIdInput.trim()
                ? getUpiPayeeFallback(upiIdInput, '', qr.title)
                : qr.title || 'UPI Merchant')
            : profileForm.fullName.trim() || qr.clientName || 'Your Name';

    return {
      ...qr,
      isClaimed: true,
      assigned: true,
      title: resolvedTitle,
      clientName: resolvedTitle,
      profile: {
        ...qr.profile,
        ...profileForm,
      },
      redirect: {
        ...qr.redirect,
        targetUrl: redirectUrl.trim() || 'https://yourwebsite.com',
      },
      whatsapp: {
        ...qr.whatsapp,
        phone: waNumber.trim() || '+91 98201 44510',
      },
      upi: {
        ...qr.upi,
        upiMode,
        payeeName: upiName.trim(),
        upiId: upiIdInput.trim() || 'merchant@icici',
        amount: upiAmount.trim(),
        note: upiNote.trim(),
      },
    };
  }, [
    qr,
    profileForm,
    redirectTitle,
    redirectUrl,
    waName,
    waNumber,
    upiMode,
    upiName,
    upiIdInput,
    upiAmount,
    upiNote,
  ]);

  // Client Sign-In before activation (strictly stored in Supabase & hidden publicly)
  const [signInMode, setSignInMode] = useState<'new' | 'existing'>('new');
  const [signInWhatsapp, setSignInWhatsapp] = useState('');
  const [signInEmail, setSignInEmail] = useState('');
  const [signInPin, setSignInPin] = useState('');
  const [showSignInPin, setShowSignInPin] = useState(false);
  const [showSignInForgotPin, setShowSignInForgotPin] = useState(false);
  const [signInError, setSignInError] = useState<string | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [forceSignInStep, setForceSignInStep] = useState(false);

  // Owner self-editing on active public card ("Owner? Edit Card")
  const [ownerAuthOpen, setOwnerAuthOpen] = useState(false);
  const [ownerPin, setOwnerPin] = useState('');
  const [showOwnerPin, setShowOwnerPin] = useState(false);
  const [ownerContact, setOwnerContact] = useState('');
  const [ownerShowForgotPin, setOwnerShowForgotPin] = useState(false);
  const [ownerVerifying, setOwnerVerifying] = useState(false);
  const [ownerError, setOwnerError] = useState<string | null>(null);
  const [verifiedOwnerAuth, setVerifiedOwnerAuth] = useState<{
    pin: string;
    contact?: string;
  } | null>(null);
  const [isEditingOwnedCard, setIsEditingOwnedCard] = useState(false);

  // TAPZO Renewal Screen state for Expired / Paused Subscription Cards
  const [renewalSettings, setRenewalSettings] = useState<PublicRenewalSettings>({
    organizationName: 'TAPZO',
    adminWhatsapp: '',
    adminUpiId: '',
    internationalPaymentGateway: '',
    renewalPricing: DEFAULT_RENEWAL_PRICING,
  });
  const [selectedPlanKey, setSelectedPlanKey] = useState<RenewalPlanKey>('6_MONTHS');
  const [renewalPaymentMethod, setRenewalPaymentMethod] =
    useState<RenewalPaymentMethod>('national_upi');
  const [utrNumber, setUtrNumber] = useState('');
  const [renewalClientName, setRenewalClientName] = useState('');
  const [renewalClientEmail, setRenewalClientEmail] = useState('');
  const [renewalClientUpi, setRenewalClientUpi] = useState('');
  const [renewalUpiError, setRenewalUpiError] = useState<string | null>(null);
  const [renewalFieldErrors, setRenewalFieldErrors] = useState<Record<string, string>>({});
  const [renewalError, setRenewalError] = useState<string | null>(null);
  const [isSubmittingRenewal, setIsSubmittingRenewal] = useState(false);
  const [submittedRenewal, setSubmittedRenewal] = useState<RenewalNotification | null>(null);
  const [copiedAdminUpi, setCopiedAdminUpi] = useState(false);
  const [copiedIntlGateway, setCopiedIntlGateway] = useState(false);
  const renewalSubmitLockRef = useRef(false);

  const isMobileDevice = useMemo(() => detectMobileBrowser(), []);

  const hydrateActivationDefaults = useCallback(
    (resolved: DynamicQR | null) => {
      if (!resolved) return;
      const cleanTitle = !isPlaceholderTitle(resolved.title, slug) ? resolved.title.trim() : '';
      const cleanClient =
        resolved.clientName && !/^unassigned(\s+card)?$/i.test(resolved.clientName.trim())
          ? resolved.clientName.trim()
          : '';

      setRedirectTitle(cleanTitle || cleanClient);
      setWaName(cleanClient || cleanTitle);
      setUpiMode(resolved.upi?.upiMode || 'tapzo_page_redirect');
      setUpiName(resolved.upi?.payeeName || cleanClient || cleanTitle);
      setUpiAmount(resolved.upi?.amount || '');
      setUpiNote(resolved.upi?.note || '');
      setProfileForm({
        ...EMPTY_SMART_PROFILE_FORM,
        fullName: cleanClient,
        cardTheme: resolved.profile?.cardTheme || 'obsidian',
        smartTheme: resolved.profile?.smartTheme,
        nicheHighlights: resolved.profile?.nicheHighlights,
      });
    },
    [slug]
  );

  const resolveSlugScan = useCallback(async () => {
    setLoading(true);
    setFetchFailed(false);
    setAutoRedirectCancelled(false);
    setRedirectAttempted(false);
    setClaimError(null);
    setFieldErrors({});
    setJustActivatedNotice(null);
    setForceSignInStep(false);
    setSignInMode('new');
    setSignInWhatsapp('');
    setSignInEmail('');
    setSignInPin('');
    setSignInError(null);
    setShowSignInForgotPin(false);
    setRenewalPaymentMethod('national_upi');
    setRenewalUpiError(null);
    setRenewalFieldErrors({});
    setRenewalError(null);
    setSubmittedRenewal(null);
    setCopiedIntlGateway(false);
    renewalSubmitLockRef.current = false;
    setOwnerAuthOpen(false);
    setOwnerPin('');
    setOwnerContact('');
    setOwnerError(null);
    setOwnerShowForgotPin(false);
    setVerifiedOwnerAuth(null);
    setIsEditingOwnedCard(false);

    try {
      const [resolved, pubSettings] = await Promise.all([
        qrService.recordScan(slug, 'Public Link'),
        qrService.getPublicRenewalSettings().catch(() => null),
      ]);
      if (pubSettings) setRenewalSettings(pubSettings);
      setQr(resolved);
      hydrateActivationDefaults(resolved);
      if (resolved) {
        onScanRecorded();
      }
    } catch {
      try {
        const [fallback, pubSettings] = await Promise.all([
          qrService.getQRBySlug(slug),
          qrService.getPublicRenewalSettings().catch(() => null),
        ]);
        if (pubSettings) setRenewalSettings(pubSettings);
        setQr(fallback);
        hydrateActivationDefaults(fallback);
        setFetchFailed(false);
      } catch {
        setQr(null);
        setFetchFailed(true);
      }
    } finally {
      setLoading(false);
    }
  }, [slug, hydrateActivationDefaults, onScanRecorded]);

  useEffect(() => {
    if (loggedRef.current === slug) return;
    loggedRef.current = slug;
    void resolveSlugScan();
  }, [slug, resolveSlugScan]);

  const isSubscriptionSuspended = useMemo(() => {
    if (!qr || qr.cardType !== 'SUBSCRIPTION') return false;
    return qr.status === 'PAUSED' || isSubscriptionExpired(qr);
  }, [qr]);

  const isUnclaimedOrUnassigned = useMemo(
    () => isQrUnclaimedOrUnassigned(qr),
    [qr]
  );

  const hasCompletedPinSignIn = useMemo(() => {
    if (!qr?.clientSignIn) return false;
    return Boolean(
      qr.clientSignIn.clientId &&
        (qr.clientSignIn.whatsapp || qr.clientSignIn.email) &&
        qr.clientSignIn.pinHash &&
        qr.clientSignIn.pinSalt &&
        qr.clientSignIn.status === 'PENDING_ACTIVATION'
    );
  }, [qr]);

  const needsClientSignIn = useMemo(() => {
    if (!qr || isSubscriptionSuspended || !isUnclaimedOrUnassigned) return false;
    if (forceSignInStep) return true;
    return !hasCompletedPinSignIn;
  }, [qr, isSubscriptionSuspended, isUnclaimedOrUnassigned, forceSignInStep, hasCompletedPinSignIn]);

  const safeRedirectDestination = useMemo(() => {
    if (!qr || qr.status !== 'ACTIVE' || isUnclaimedOrUnassigned || isSubscriptionSuspended) {
      return '';
    }
    if (qr.mode === 'REDIRECT_URL') {
      const check = validateUrl(qr.redirect.targetUrl, ['https:', 'http:'], true);
      if (check.valid && check.normalized) return check.normalized;
      const fbCheck = validateUrl(qr.redirect.fallbackUrl, ['https:', 'http:'], true);
      if (fbCheck.valid && fbCheck.normalized) return fbCheck.normalized;
    } else if (qr.mode === 'WHATSAPP') {
      return buildWhatsAppUrl(qr.whatsapp.phone, qr.whatsapp.message);
    } else if (qr.mode === 'UPI_PAYMENT' && isMobileDevice) {
      return buildUpiUrl(
        qr.upi.upiId,
        qr.upi.payeeName,
        qr.upi.amount,
        qr.upi.note,
        qr.clientName || qr.title
      );
    }
    return '';
  }, [qr, isUnclaimedOrUnassigned, isSubscriptionSuspended, isMobileDevice]);

  useEffect(() => {
    if (
      !qr ||
      qr.status !== 'ACTIVE' ||
      isUnclaimedOrUnassigned ||
      isSubscriptionSuspended ||
      autoRedirectCancelled ||
      ownerAuthOpen ||
      isEditingOwnedCard ||
      !safeRedirectDestination
    ) {
      return;
    }

    const delayMs = justActivatedNotice ? 900 : 650;
    const timer = window.setTimeout(() => {
      setRedirectAttempted(true);
      try {
        if (window.self === window.top) {
          window.location.assign(safeRedirectDestination);
        }
      } catch {
        // Fallback button remains visible on the card
      }
    }, delayMs);

    return () => window.clearTimeout(timer);
  }, [
    qr,
    isUnclaimedOrUnassigned,
    isSubscriptionSuspended,
    autoRedirectCancelled,
    ownerAuthOpen,
    isEditingOwnedCard,
    safeRedirectDestination,
    justActivatedNotice,
  ]);

  const clearFieldError = (key: string) => {
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const copy = { ...prev };
      delete copy[key];
      return copy;
    });
    if (claimError) setClaimError(null);
  };

  const handleProfileUrlBlur = (
    key: 'website' | 'instagram' | 'linkedin' | 'youtube' | 'googleMaps'
  ) => {
    const raw = profileForm[key];
    if (!raw.trim()) return;
    const formatted = formatWebUrlInput(raw);
    const check = validateUrl(formatted, ['https:', 'http:'], true);
    setProfileForm((prev) => ({
      ...prev,
      [key]: check.valid && check.normalized ? check.normalized : formatted,
    }));
    if (!check.valid) {
      setFieldErrors((prev) => ({
        ...prev,
        [key]: check.error || 'Enter a valid URL (e.g., https://example.com).',
      }));
    } else {
      clearFieldError(key);
    }
  };

  const handleProfilePhoneBlur = (key: 'phone' | 'whatsapp') => {
    const raw = profileForm[key];
    if (!raw.trim()) return;
    const normalized = normalizePhoneNumber(raw);
    setProfileForm((prev) => ({ ...prev, [key]: normalized || raw.trim() }));
    if (!isValidPhone(normalized)) {
      setFieldErrors((prev) => ({
        ...prev,
        [key]: 'Enter a valid number with country code (7–15 digits).',
      }));
    } else {
      clearFieldError(key);
    }
  };

  const handleProfilePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setFieldErrors((prev) => ({
        ...prev,
        avatarUrl: 'Profile Photo supports PNG, JPEG, or WebP images only.',
      }));
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const maxDim = 320;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
        setProfileForm((prev) => ({ ...prev, avatarUrl: dataUrl }));
        clearFieldError('avatarUrl');
      };
      img.onerror = () => {
        setFieldErrors((prev) => ({
          ...prev,
          avatarUrl: 'Unable to process the selected image file.',
        }));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleActivateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isActivating || !qr || !isUnclaimedOrUnassigned) return;

    const nextFieldErrors: Record<string, string> = {};
    let payload: PublicClaimPayload | null = null;

    if (qr.mode === 'SMART_PROFILE') {
      const fullName = profileForm.fullName.trim();
      if (!fullName || /^unassigned(\s+card)?$/i.test(fullName)) {
        nextFieldErrors.fullName = 'Please enter your Full Name.';
      }

      const formattedPhone = profileForm.phone.trim()
        ? normalizePhoneNumber(profileForm.phone)
        : '';
      if (profileForm.phone.trim() && !isValidPhone(formattedPhone)) {
        nextFieldErrors.phone = 'Enter a valid Phone Number (7–15 digits).';
      }

      const formattedWhatsapp = profileForm.whatsapp.trim()
        ? normalizePhoneNumber(profileForm.whatsapp)
        : '';
      if (profileForm.whatsapp.trim() && !isValidPhone(formattedWhatsapp)) {
        nextFieldErrors.whatsapp = 'Enter a valid WhatsApp Number (7–15 digits).';
      }

      const cleanEmail = profileForm.email.trim();
      if (cleanEmail && !isValidEmail(cleanEmail)) {
        nextFieldErrors.email = 'Enter a valid Email address (e.g., name@company.com).';
      }

      const cleanUpi = profileForm.upiId.trim();
      if (cleanUpi && !isValidUpiId(cleanUpi)) {
        nextFieldErrors.upiId = 'Enter a valid UPI ID containing "@" (e.g., name@okaxis).';
      }

      const cleanAvatar = profileForm.avatarUrl.trim();
      if (cleanAvatar && !isSafeImageSrc(cleanAvatar)) {
        nextFieldErrors.avatarUrl =
          'Profile Photo must be a valid https:// image URL or uploaded image.';
      }

      const normalizeWebField = (
        raw: string,
        key: 'website' | 'instagram' | 'linkedin' | 'youtube' | 'googleMaps',
        label: string
      ): string => {
        const trimmed = raw.trim();
        if (!trimmed) return '';
        const check = validateUrl(trimmed, ['https:', 'http:'], true);
        if (!check.valid || !check.normalized) {
          nextFieldErrors[key] = check.error || `Enter a valid ${label}.`;
          return formatWebUrlInput(trimmed);
        }
        return check.normalized;
      };

      const normalizedWebsite = normalizeWebField(profileForm.website, 'website', 'Website URL');
      const normalizedInstagram = normalizeWebField(
        profileForm.instagram,
        'instagram',
        'Instagram URL'
      );
      const normalizedLinkedin = normalizeWebField(
        profileForm.linkedin,
        'linkedin',
        'LinkedIn URL'
      );
      const normalizedYoutube = normalizeWebField(profileForm.youtube, 'youtube', 'YouTube URL');
      const normalizedMaps = normalizeWebField(
        profileForm.googleMaps,
        'googleMaps',
        'Google Maps URL'
      );

      // Reflect auto-formatted values directly in inputs
      setProfileForm((prev) => ({
        ...prev,
        phone: formattedPhone || prev.phone,
        whatsapp: formattedWhatsapp || prev.whatsapp,
        email: cleanEmail,
        upiId: cleanUpi,
        website: normalizedWebsite,
        instagram: normalizedInstagram,
        linkedin: normalizedLinkedin,
        youtube: normalizedYoutube,
        googleMaps: normalizedMaps,
      }));

      if (Object.keys(nextFieldErrors).length === 0) {
        payload = {
          mode: 'SMART_PROFILE',
          profile: {
            fullName,
            designation: profileForm.designation.trim(),
            company: profileForm.company.trim(),
            bio: profileForm.bio.trim(),
            avatarUrl: cleanAvatar,
            phone: formattedPhone,
            whatsapp: formattedWhatsapp,
            email: cleanEmail,
            website: normalizedWebsite,
            upiId: cleanUpi,
            instagram: normalizedInstagram,
            linkedin: normalizedLinkedin,
            youtube: normalizedYoutube,
            googleMaps: normalizedMaps,
            cardTheme: profileForm.cardTheme,
            smartTheme: profileForm.smartTheme,
            nicheHighlights: profileForm.nicheHighlights,
          },
        };
      }
    } else if (qr.mode === 'REDIRECT_URL') {
      const cleanTitle = redirectTitle.trim();
      if (!cleanTitle || /^unassigned(\s+card)?$/i.test(cleanTitle)) {
        nextFieldErrors.redirectTitle = 'Please enter a Name / Title.';
      }

      const trimmedUrl = redirectUrl.trim();
      const urlCheck = validateUrl(trimmedUrl, ['https:', 'http:'], true);
      if (!trimmedUrl) {
        nextFieldErrors.redirectUrl = 'Please enter your Website URL (e.g., https://yourbusiness.com).';
      } else if (!urlCheck.valid || !urlCheck.normalized) {
        nextFieldErrors.redirectUrl =
          urlCheck.error || 'Enter a valid Website URL (e.g., https://yourbusiness.com).';
        setRedirectUrl(formatWebUrlInput(trimmedUrl));
      } else {
        setRedirectUrl(urlCheck.normalized);
      }

      if (Object.keys(nextFieldErrors).length === 0 && urlCheck.normalized) {
        payload = {
          mode: 'REDIRECT_URL',
          title: cleanTitle,
          websiteUrl: urlCheck.normalized,
          cardTheme: profileForm.cardTheme,
          smartTheme: profileForm.smartTheme,
          nicheHighlights: profileForm.nicheHighlights,
        };
      }
    } else if (qr.mode === 'WHATSAPP') {
      const cleanName = waName.trim();
      if (!cleanName || /^unassigned(\s+card)?$/i.test(cleanName)) {
        nextFieldErrors.waName = 'Please enter your Name.';
      }

      const normalizedWa = normalizePhoneNumber(waNumber);
      if (normalizedWa) {
        setWaNumber(normalizedWa);
      }
      if (!waNumber.trim() || !isValidPhone(normalizedWa)) {
        nextFieldErrors.waNumber =
          'Enter a valid WhatsApp Number with country code (7–15 digits, e.g., +919820144510).';
      }

      if (Object.keys(nextFieldErrors).length === 0) {
        payload = {
          mode: 'WHATSAPP',
          name: cleanName,
          whatsappNumber: normalizedWa,
          cardTheme: profileForm.cardTheme,
          smartTheme: profileForm.smartTheme,
          nicheHighlights: profileForm.nicheHighlights,
        };
      }
    } else {
      const cleanName = upiName.trim();
      if (upiMode !== 'direct_upi' && (!cleanName || /^unassigned(\s+card)?$/i.test(cleanName))) {
        nextFieldErrors.upiName = 'Please enter your Name.';
      }

      const cleanUpi = upiIdInput.trim();
      setUpiIdInput(cleanUpi);
      if (!cleanUpi || !isValidUpiId(cleanUpi)) {
        nextFieldErrors.upiIdInput =
          'Enter a valid UPI ID containing "@" (e.g., business@icici or name@okaxis).';
      }

      const cleanAmt = upiAmount.trim();
      if (cleanAmt && (Number.isNaN(Number(cleanAmt)) || Number(cleanAmt) <= 0)) {
        nextFieldErrors.upiAmount = 'Enter a valid positive amount or leave blank.';
      }

      if (Object.keys(nextFieldErrors).length === 0) {
        const fallbackDisplay =
          cleanName && !/^unassigned(\s+card)?$/i.test(cleanName)
            ? cleanName
            : getUpiPayeeFallback(cleanUpi);
        payload = {
          mode: 'UPI_PAYMENT',
          name: cleanName || fallbackDisplay,
          payeeName: cleanName,
          upiId: cleanUpi,
          upiMode,
          amount: cleanAmt,
          note: upiNote.trim(),
          cardTheme: profileForm.cardTheme,
          smartTheme: profileForm.smartTheme,
          nicheHighlights: profileForm.nicheHighlights,
        };
      }
    }

    if (!payload || Object.keys(nextFieldErrors).length > 0) {
      setFieldErrors(nextFieldErrors);
      setClaimError('Please review the highlighted fields below and try again.');
      return;
    }

    setFieldErrors({});
    setClaimError(null);
    setIsActivating(true);

    try {
      const result = await qrService.claimPublicQR(slug, {
        ...payload,
        ...(qr.clientSignIn
          ? {
              clientSignIn: {
                clientId: qr.clientSignIn.clientId,
                mode: qr.clientSignIn.mode,
                whatsapp: qr.clientSignIn.whatsapp,
                email: qr.clientSignIn.email,
                pinHash: qr.clientSignIn.pinHash,
                pinSalt: qr.clientSignIn.pinSalt,
              },
            }
          : {}),
      });
      const isDirectUpiActivated =
        result.qr.mode === 'UPI_PAYMENT' && result.qr.upi?.upiMode === 'direct_upi';
      setQr(result.qr);
      setAutoRedirectCancelled(isDirectUpiActivated);
      setRedirectAttempted(false);

      const willLaunchApp =
        result.qr.mode === 'REDIRECT_URL' ||
        result.qr.mode === 'WHATSAPP' ||
        (result.qr.mode === 'UPI_PAYMENT' && !isDirectUpiActivated && isMobileDevice);

      if (result.alreadyClaimed) {
        setJustActivatedNotice(
          willLaunchApp
            ? 'This QR card was already activated and locked. Opening destination...'
            : 'This QR card was already activated and locked.'
        );
      } else {
        setJustActivatedNotice(
          isDirectUpiActivated
            ? 'Direct UPI QR activated and locked! Your regenerated upi://pay QR code is ready below.'
            : willLaunchApp
              ? 'QR activated and locked! Opening your live destination now...'
              : 'QR activated and locked! Your live TAPZO card is now active below.'
        );
        onScanRecorded();
      }
    } catch (err) {
      setClaimError(
        err instanceof Error
          ? err.message
          : 'Unable to activate this QR card right now. Please try again.'
      );
    } finally {
      setIsActivating(false);
    }
  };

  const handleClientSignInSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSigningIn || !qr) return;

    setSignInError(null);
    const rawWa = signInWhatsapp.trim();
    const normalizedWa = rawWa ? normalizePhoneNumber(rawWa) : '';
    const cleanEmail = signInEmail.trim().toLowerCase();
    const cleanPin = signInPin.trim();

    if (signInMode === 'new') {
      if (!rawWa || !isValidPhone(normalizedWa)) {
        setSignInError('WhatsApp Number is required (7–15 digits with country code).');
        return;
      }
      if (!cleanEmail || !isValidEmail(cleanEmail)) {
        setSignInError('Please enter a valid Email address.');
        return;
      }
      if (!isValidFourDigitPin(cleanPin)) {
        setSignInError('Please create a 4-digit numeric PIN (0000–9999).');
        return;
      }
    } else {
      if (!rawWa && !cleanEmail) {
        setSignInError('Enter your registered WhatsApp Number or Email to sign in.');
        return;
      }
      if (rawWa && !isValidPhone(normalizedWa)) {
        setSignInError('Enter a valid WhatsApp Number (7–15 digits).');
        return;
      }
      if (cleanEmail && !isValidEmail(cleanEmail)) {
        setSignInError('Enter a valid Email address.');
        return;
      }
      if (!isValidFourDigitPin(cleanPin)) {
        setSignInError('Enter your saved 4-digit PIN.');
        return;
      }
    }

    setIsSigningIn(true);
    try {
      const res = await qrService.signInPublicClient(slug, signInMode, {
        whatsapp: normalizedWa || rawWa,
        email: cleanEmail,
        pin: cleanPin,
      });
      setQr(res.qr);
      setForceSignInStep(false);
      setSignInWhatsapp('');
      setSignInEmail('');
      setSignInPin('');
      setShowSignInForgotPin(false);
      onScanRecorded();
    } catch (err) {
      setSignInError(
        err instanceof Error
          ? err.message
          : 'Unable to complete sign-in right now. Please try again.'
      );
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleVerifyOwnerPinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (ownerVerifying || !qr) return;

    setOwnerError(null);
    const cleanPin = ownerPin.trim();
    const cleanContact = ownerContact.trim();
    if (!isValidFourDigitPin(cleanPin)) {
      setOwnerError('Enter your 4-digit numeric PIN.');
      return;
    }

    setOwnerVerifying(true);
    try {
      const res = await qrService.verifyOwnerPinForCard(slug, {
        pin: cleanPin,
        contact: cleanContact || undefined,
      });
      setQr(res.qr);
      setVerifiedOwnerAuth({
        pin: cleanPin,
        contact: cleanContact || undefined,
      });
      setOwnerAuthOpen(false);
      setIsEditingOwnedCard(true);
      setAutoRedirectCancelled(true);
    } catch (err) {
      setOwnerError(
        err instanceof Error
          ? err.message
          : 'Unable to verify your 4-digit PIN right now.'
      );
    } finally {
      setOwnerVerifying(false);
    }
  };

  const handleSaveOwnedCard = async (payload: PublicClaimPayload) => {
    if (!verifiedOwnerAuth || !qr) return;
    const updated = await qrService.updatePublicOwnedQR(slug, verifiedOwnerAuth, payload);
    setQr(updated);
    setIsEditingOwnedCard(false);
    setVerifiedOwnerAuth(null);
    setOwnerPin('');
    setOwnerContact('');
    setJustActivatedNotice('Your card changes have been saved to Supabase and are now live.');
    onScanRecorded();
  };

  const handleRenewalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (renewalSubmitLockRef.current || isSubmittingRenewal || submittedRenewal || !qr) return;

    setRenewalError(null);
    setRenewalUpiError(null);
    setRenewalFieldErrors({});

    const intlGatewayInfo = classifyInternationalPaymentGateway(
      renewalSettings.internationalPaymentGateway
    );
    if (renewalPaymentMethod === 'international' && !intlGatewayInfo.configured) {
      setRenewalError(
        'International payment gateway is not configured yet. Please use National Payment (UPI) or contact Admin.'
      );
      return;
    }

    const nextErrors: Record<string, string> = {};

    const nameCheck = validateRenewalClientName(renewalClientName);
    if (!nameCheck.valid) {
      nextErrors.clientName = nameCheck.error || 'Please enter your full name.';
    } else if (nameCheck.normalized !== renewalClientName) {
      setRenewalClientName(nameCheck.normalized);
    }

    const emailCheck = validateRenewalClientEmail(renewalClientEmail);
    if (!emailCheck.valid) {
      nextErrors.clientEmail = emailCheck.error || 'Enter a valid email address.';
    } else if (emailCheck.normalized !== renewalClientEmail.trim().toLowerCase()) {
      setRenewalClientEmail(emailCheck.normalized);
    }

    let cleanUpi = '';
    if (renewalPaymentMethod === 'national_upi') {
      cleanUpi = renewalClientUpi.trim();
      if (cleanUpi !== renewalClientUpi) {
        setRenewalClientUpi(cleanUpi);
      }
      if (!cleanUpi) {
        const msg = 'Please enter your UPI ID used for payment.';
        nextErrors.clientUpiId = msg;
        setRenewalUpiError(msg);
      } else if (!isValidRenewalClientUpiId(cleanUpi)) {
        const msg = 'Enter a valid UPI ID (e.g., yourname@okaxis).';
        nextErrors.clientUpiId = msg;
        setRenewalUpiError(msg);
      }
    }

    const refCheck = validateRenewalTransactionRef(utrNumber, renewalPaymentMethod);
    if (!refCheck.valid) {
      nextErrors.utrNumber =
        refCheck.error || 'Enter a valid Transaction Reference ID (at least 6 characters).';
    } else if (refCheck.normalized !== utrNumber) {
      setUtrNumber(refCheck.normalized);
    }

    if (Object.keys(nextErrors).length > 0) {
      setRenewalFieldErrors(nextErrors);
      const firstError =
        nextErrors.clientName ||
        nextErrors.clientEmail ||
        nextErrors.clientUpiId ||
        nextErrors.utrNumber;
      setRenewalError(firstError);
      return;
    }

    const normalizedRef = normalizeUtrNumber(refCheck.normalized);
    const alreadySubmittedRef = (qr.renewalRequests || []).some(
      (req) => normalizeUtrNumber(req.utrNumber || '') === normalizedRef
    );
    if (alreadySubmittedRef) {
      const dupMsg = 'This transaction reference has already been submitted';
      setRenewalFieldErrors({ utrNumber: dupMsg });
      setRenewalError(dupMsg);
      return;
    }

    renewalSubmitLockRef.current = true;
    setIsSubmittingRenewal(true);
    try {
      const res = await qrService.submitRenewalNotification(slug, {
        paymentMethod: renewalPaymentMethod,
        planKey: selectedPlanKey,
        utrNumber: refCheck.normalized,
        clientName: nameCheck.normalized,
        clientEmail: emailCheck.normalized,
        clientUpiId: cleanUpi,
      });
      setQr(res.qr);
      setSubmittedRenewal(res.notification);
      setUtrNumber('');
      setRenewalClientName('');
      setRenewalClientEmail('');
      setRenewalClientUpi('');
      setRenewalUpiError(null);
      setRenewalFieldErrors({});
      onScanRecorded();
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Unable to submit payment confirmation. Please try again.';
      if (/transaction reference has already been submitted/i.test(message)) {
        setRenewalFieldErrors({ utrNumber: message });
      }
      setRenewalError(message);
    } finally {
      renewalSubmitLockRef.current = false;
      setIsSubmittingRenewal(false);
    }
  };

  const showRedirectBanner =
    qr &&
    qr.status === 'ACTIVE' &&
    !isUnclaimedOrUnassigned &&
    !isSubscriptionSuspended &&
    Boolean(safeRedirectDestination);

  const redirectBannerLabel = useMemo(() => {
    if (!qr) return 'Redirecting to live destination...';
    if (redirectAttempted) {
      return 'If your browser did not open automatically, tap the action button below.';
    }
    if (qr.mode === 'WHATSAPP') return 'Opening WhatsApp chat...';
    if (qr.mode === 'UPI_PAYMENT') return 'Opening UPI payment app...';
    return 'Redirecting to live destination...';
  }, [qr, redirectAttempted]);

  const activationHeading = useMemo(() => {
    if (!qr) return { title: 'Activate Your TAPZO QR', subtitle: '' };
    switch (qr.mode) {
      case 'SMART_PROFILE':
        return {
          title: 'Set Up Your Smart Profile',
          subtitle:
            'Complete your digital card details below. Once activated, this QR locks permanently and displays your live card.',
        };
      case 'REDIRECT_URL':
        return {
          title: 'Activate Direct Website QR',
          subtitle:
            'Enter your Name/Title and Website URL below. Once activated, future scans redirect directly to your link.',
        };
      case 'WHATSAPP':
        return {
          title: 'Activate WhatsApp Direct QR',
          subtitle:
            'Enter your Name and WhatsApp Number below. Once activated, future scans open your WhatsApp chat directly.',
        };
      case 'UPI_PAYMENT':
        return {
          title: 'Activate UPI Payment QR',
          subtitle:
            'Enter your Name and UPI ID below. Once activated, future scans open your live UPI payment card.',
        };
    }
  }, [qr]);

  const inputClass = (errKey?: string, extra = '') =>
    `w-full px-3.5 py-2.5 text-sm bg-[#060911] border rounded-xl text-white placeholder:text-slate-500 focus:outline-none ${
      errKey && fieldErrors[errKey]
        ? 'border-rose-500/80 focus:border-rose-400'
        : 'border-slate-800 focus:border-[#3B82F6]'
    } ${extra}`;

  return (
    <div className="min-h-screen bg-[#060911] flex flex-col">
      {justActivatedNotice && (
        <div className="bg-emerald-500/15 border-b border-emerald-500/35 text-emerald-200 px-4 py-2.5 text-xs flex items-center justify-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{justActivatedNotice}</span>
        </div>
      )}

      {showRedirectBanner && !autoRedirectCancelled && (
        <div className="bg-[#1D4ED8] text-white px-4 py-2.5 text-xs flex items-center justify-center gap-4">
          <span>{redirectBannerLabel}</span>
          <button
            type="button"
            onClick={() => setAutoRedirectCancelled(true)}
            className="underline text-blue-100 hover:text-white cursor-pointer"
          >
            Stay on card
          </button>
        </div>
      )}

      <div className="flex-1 flex flex-col">
        {loading ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 gap-3">
            <Loader2 className="w-8 h-8 text-[#60A5FA] animate-spin" />
            <p className="text-xs text-slate-400 font-mono">Loading card...</p>
          </div>
        ) : fetchFailed || !qr ? (
          /* Clean, User-Friendly Fallback Screen (No technical errors, no admin links) */
          <div className="min-h-full bg-[#060911] flex items-center justify-center p-5">
            <div className="w-full max-w-md bg-[#111827] border border-blue-500/25 rounded-3xl overflow-hidden shadow-2xl shadow-blue-950/50">
              <div className="bg-gradient-to-br from-[#060911] via-[#0B1530] to-[#1D4ED8] px-6 py-5 border-b border-blue-400/20 flex items-center justify-between">
                <div className="inline-flex items-center gap-2 font-display font-bold text-white text-sm">
                  <span className="w-7 h-7 rounded-lg bg-gradient-to-br from-[#2563EB] to-[#1D4ED8] border border-blue-400/40 text-white flex items-center justify-center text-xs font-extrabold shadow-md">
                    T
                  </span>
                  TAPZO
                </div>
                <span className="font-mono text-[11px] text-blue-100/80">Smart Card</span>
              </div>

              <div className="p-7 text-center">
                <div className="w-12 h-12 rounded-2xl bg-[#060911] border border-slate-800 text-[#60A5FA] flex items-center justify-center mx-auto mb-4">
                  {fetchFailed ? <WifiOff className="w-6 h-6" /> : <QrCode className="w-6 h-6" />}
                </div>
                <h1 className="text-lg font-bold text-white font-display">
                  {fetchFailed ? 'Unable to Load Card Right Now' : 'QR Card Not Available'}
                </h1>
                <p className="text-sm text-slate-400 mt-2 leading-relaxed">
                  {fetchFailed
                    ? "We couldn't connect right now to load this QR card. Please check your connection and try again."
                    : "This QR link isn't registered or is no longer available. Please double-check the code or contact the card issuer."}
                </p>

                {fetchFailed && (
                  <button
                    type="button"
                    onClick={() => void resolveSlugScan()}
                    className="mt-6 w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-semibold transition-colors cursor-pointer"
                  >
                    <RefreshCw className="w-4 h-4" />
                    Try Again
                  </button>
                )}
              </div>
            </div>
          </div>
        ) : isSubscriptionSuspended ? (
          /* Branded TAPZO Renewal Screen for Expired / Paused Subscription Cards */
          (() => {
            const cardDisplayName = getQrCardDisplayName(qr);
            const shopDisplayName = getQrShopDisplayName(qr);
            const selectedPlanMeta =
              RENEWAL_PLANS.find((p) => p.key === selectedPlanKey) || RENEWAL_PLANS[2];
            const selectedPlanPrice = renewalSettings.renewalPricing[selectedPlanKey] ?? 0;
            const adminWaHref = renewalSettings.adminWhatsapp
              ? buildWhatsAppUrl(
                  renewalSettings.adminWhatsapp,
                  `Hello, I want to renew my TAPZO card "${cardDisplayName}" (${qr.slug}) for ${selectedPlanMeta.label} (${formatInrPrice(selectedPlanPrice)}).`
                )
              : '';
            const adminUpiHref = renewalSettings.adminUpiId
              ? buildUpiUrl(
                  renewalSettings.adminUpiId,
                  renewalSettings.organizationName || 'TAPZO',
                  selectedPlanPrice > 0 ? String(selectedPlanPrice) : undefined,
                  `TAPZO Renewal ${qr.slug}`
                )
              : '';
            const intlGatewayInfo = classifyInternationalPaymentGateway(
              renewalSettings.internationalPaymentGateway
            );
            const isInternational = renewalPaymentMethod === 'international';
            const internationalBlocked = isInternational && !intlGatewayInfo.configured;

            return (
              <div className="min-h-full bg-[#060911] flex items-center justify-center p-4 sm:p-6">
                <div className="w-full max-w-lg bg-[#111827] border border-blue-500/30 rounded-3xl overflow-hidden shadow-2xl shadow-blue-950/50">
                  <div className="bg-gradient-to-br from-[#060911] via-[#0B1530] to-[#1D4ED8] px-6 pt-6 pb-6 border-b border-blue-400/20">
                    <div className="flex items-center justify-between mb-4">
                      <div className="inline-flex items-center gap-2 font-display font-bold text-white text-sm">
                        <span className="w-7 h-7 rounded-lg bg-gradient-to-br from-[#2563EB] to-[#1D4ED8] border border-blue-400/40 text-white flex items-center justify-center text-xs font-extrabold shadow-md">
                          T
                        </span>
                        TAPZO Renewal
                      </div>
                      <span className="px-2.5 py-1 rounded-md bg-white/10 border border-white/20 font-mono text-[11px] text-blue-100">
                        /q/{qr.slug}
                      </span>
                    </div>

                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-amber-500/20 border border-amber-400/35 text-[11px] font-semibold text-amber-200 mb-3">
                      <Calendar className="w-3.5 h-3.5 text-amber-300" />
                      {qr.status === 'PAUSED' ? 'Subscription Paused' : 'Subscription Expired'}
                    </div>

                    <h1 className="text-xl font-bold text-white font-display leading-snug">
                      Renew Your TAPZO Smart Card
                    </h1>
                    <p className="text-xs text-blue-100/80 mt-1.5 leading-relaxed">
                      Choose National (UPI) or International payment below and submit your transaction
                      reference to restore live card scans.
                    </p>
                  </div>

                  {submittedRenewal ? (
                    <div className="p-6 space-y-5 text-center">
                      <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-400 flex items-center justify-center mx-auto">
                        <CheckCircle2 className="w-6 h-6" />
                      </div>
                      <div>
                        <h2 className="text-lg font-bold text-white font-display">
                          Renewal Payment Submitted
                        </h2>
                        <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">
                          Payment details submitted as <span className="text-amber-300 font-semibold">Pending Verification</span>.
                          Your card will be activated shortly after admin approval.
                        </p>
                      </div>

                      <div className="rounded-xl bg-[#060911] border border-slate-800 p-4 text-left text-xs space-y-2">
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-500">Payment Mode</span>
                          <span className="text-white font-semibold">
                            {submittedRenewal.paymentMethod === 'international'
                              ? 'International Payment'
                              : 'National Payment (UPI)'}
                          </span>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-500">Card Name</span>
                          <span className="text-white font-semibold">{submittedRenewal.cardName}</span>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-500">Client Name</span>
                          <span className="text-white font-semibold">
                            {submittedRenewal.clientName || submittedRenewal.clientNameOrEmail}
                          </span>
                        </div>
                        {submittedRenewal.clientEmail && (
                          <div className="flex justify-between gap-2">
                            <span className="text-slate-500">Email</span>
                            <span className="text-slate-200 font-mono">
                              {submittedRenewal.clientEmail}
                            </span>
                          </div>
                        )}
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-500">Plan</span>
                          <span className="text-white font-semibold tabular-nums">
                            {submittedRenewal.planLabel} ({formatInrPrice(submittedRenewal.price)})
                          </span>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-500">Transaction Reference</span>
                          <span className="font-mono text-[#60A5FA] font-semibold">
                            {submittedRenewal.utrNumber}
                          </span>
                        </div>
                        {submittedRenewal.clientUpiId && (
                          <div className="flex justify-between gap-2">
                            <span className="text-slate-500">Client UPI ID</span>
                            <span className="font-mono text-white font-semibold">
                              {submittedRenewal.clientUpiId}
                            </span>
                          </div>
                        )}
                      </div>

                      <div className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-[11px] text-slate-400">
                        <Lock className="w-3 h-3 text-[#60A5FA]" />
                        Submission locked to prevent duplicate requests
                      </div>
                    </div>
                  ) : (
                    <form onSubmit={handleRenewalSubmit} noValidate className="p-6 space-y-5">
                      {/* Card & Admin Contact Summary */}
                      <div className="rounded-2xl bg-[#060911] border border-slate-800 p-4 space-y-2.5 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-slate-400">Card Name</span>
                          <span className="font-semibold text-white text-right">
                            {cardDisplayName}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-slate-400">Client / Shop Name</span>
                          <span className="font-medium text-slate-200 text-right">
                            {shopDisplayName}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-slate-400 inline-flex items-center gap-1.5">
                            <Activity className="w-3.5 h-3.5 text-[#60A5FA]" />
                            Total Scans Recorded
                          </span>
                          <span className="font-mono font-semibold text-white tabular-nums">
                            {qr.scanCount.toLocaleString()} scans
                          </span>
                        </div>
                        {qr.expiresAt && (
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-slate-400">Validity Ended</span>
                            <span className="font-mono text-amber-300">
                              {formatExpiryDate(qr.expiresAt)}
                            </span>
                          </div>
                        )}

                        {renewalSettings.adminWhatsapp && (
                          <div className="pt-2.5 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <div className="text-[11px] text-slate-400">
                                Admin WhatsApp Number
                              </div>
                              <div className="font-mono text-white font-semibold">
                                {renewalSettings.adminWhatsapp}
                              </div>
                            </div>
                            {adminWaHref && (
                              <a
                                href={adminWaHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold"
                              >
                                <MessageCircle className="w-3.5 h-3.5" />
                                WhatsApp Admin
                              </a>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Validity Plan Selector */}
                      <div>
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-xs font-semibold text-slate-200">
                            Select Renewal Validity Plan
                          </span>
                          <span className="text-xs font-bold text-[#60A5FA] tabular-nums">
                            {formatInrPrice(selectedPlanPrice)}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-2.5">
                          {RENEWAL_PLANS.map((plan) => {
                            const active = selectedPlanKey === plan.key;
                            const price = renewalSettings.renewalPricing[plan.key] ?? 0;
                            return (
                              <button
                                key={plan.key}
                                type="button"
                                onClick={() => setSelectedPlanKey(plan.key)}
                                className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                                  active
                                    ? 'bg-[#2563EB]/20 border-[#3B82F6] text-white'
                                    : 'bg-[#060911] border-slate-800 text-slate-300 hover:border-slate-700'
                                }`}
                              >
                                <div className="text-xs font-semibold">{plan.label}</div>
                                <div className="text-sm font-bold text-[#60A5FA] mt-0.5 tabular-nums">
                                  {formatInrPrice(price)}
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Payment Mode Switcher: National (UPI) vs International */}
                      <div className="space-y-3 pt-2 border-t border-slate-800">
                        <div className="text-xs font-semibold text-slate-200">
                          Choose Payment Method
                        </div>
                        <div
                          className="grid grid-cols-2 gap-2"
                          role="group"
                          aria-label="Renewal payment mode"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setRenewalPaymentMethod('national_upi');
                              setRenewalError(null);
                              setRenewalFieldErrors({});
                              setRenewalUpiError(null);
                            }}
                            className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                              !isInternational
                                ? 'bg-[#2563EB]/20 border-[#3B82F6] text-white'
                                : 'bg-[#060911] border-slate-800 text-slate-300 hover:border-slate-700'
                            }`}
                          >
                            <div className="flex items-center gap-1.5 text-xs font-semibold">
                              <Wallet className="w-3.5 h-3.5 text-[#60A5FA] shrink-0" />
                              National Payment
                            </div>
                            <div className="text-[11px] text-slate-400 mt-0.5">
                              India · Google Pay / UPI
                            </div>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setRenewalPaymentMethod('international');
                              setRenewalError(null);
                              setRenewalFieldErrors({});
                              setRenewalUpiError(null);
                            }}
                            className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                              isInternational
                                ? 'bg-[#2563EB]/20 border-[#3B82F6] text-white'
                                : 'bg-[#060911] border-slate-800 text-slate-300 hover:border-slate-700'
                            }`}
                          >
                            <div className="flex items-center gap-1.5 text-xs font-semibold">
                              <Globe className="w-3.5 h-3.5 text-[#60A5FA] shrink-0" />
                              International Payment
                            </div>
                            <div className="text-[11px] text-slate-400 mt-0.5">
                              Global · Payment Link / ID
                            </div>
                          </button>
                        </div>

                        {!isInternational ? (
                          <div className="space-y-3">
                            {renewalSettings.adminUpiId && (
                              <div className="rounded-xl bg-[#060911] border border-slate-800 p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                                <div>
                                  <div className="text-[11px] text-slate-400">Admin UPI ID</div>
                                  <div className="font-mono text-[#60A5FA] font-semibold">
                                    {renewalSettings.adminUpiId}
                                  </div>
                                </div>
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      void copyTextToClipboard(renewalSettings.adminUpiId);
                                      setCopiedAdminUpi(true);
                                      window.setTimeout(() => setCopiedAdminUpi(false), 1800);
                                    }}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-700 hover:border-blue-500/50 text-slate-200 text-[11px] font-medium cursor-pointer"
                                  >
                                    {copiedAdminUpi ? (
                                      <Check className="w-3 h-3 text-emerald-400" />
                                    ) : (
                                      <Copy className="w-3 h-3" />
                                    )}
                                    {copiedAdminUpi ? 'Copied' : 'Copy UPI'}
                                  </button>
                                  {adminUpiHref && (
                                    <a
                                      href={adminUpiHref}
                                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-[11px] font-semibold"
                                    >
                                      <Wallet className="w-3 h-3" />
                                      Pay via UPI
                                    </a>
                                  )}
                                </div>
                              </div>
                            )}

                            <p className="text-xs text-blue-100/90 bg-blue-500/10 border border-blue-500/30 rounded-xl p-3 leading-relaxed">
                              {UTR_PAYMENT_INSTRUCTION}
                            </p>
                          </div>
                        ) : intlGatewayInfo.configured ? (
                          <div className="space-y-3">
                            <div className="rounded-xl bg-[#060911] border border-slate-800 p-3.5 space-y-2.5 text-xs">
                              <div className="text-[11px] text-slate-400">
                                {intlGatewayInfo.isUrl
                                  ? 'International Payment Gateway Link'
                                  : 'International Payment Gateway ID / Details'}
                              </div>
                              <div className="font-mono text-[#60A5FA] font-semibold break-all">
                                {intlGatewayInfo.isUrl ? intlGatewayInfo.safeUrl : intlGatewayInfo.value}
                              </div>
                              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                                {intlGatewayInfo.isUrl && intlGatewayInfo.safeUrl && (
                                  <a
                                    href={intlGatewayInfo.safeUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-[11px] font-semibold"
                                  >
                                    <ExternalLink className="w-3.5 h-3.5" />
                                    Open Payment Link
                                  </a>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    void copyTextToClipboard(
                                      intlGatewayInfo.isUrl
                                        ? intlGatewayInfo.safeUrl
                                        : intlGatewayInfo.value
                                    );
                                    setCopiedIntlGateway(true);
                                    window.setTimeout(() => setCopiedIntlGateway(false), 1800);
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-700 hover:border-blue-500/50 text-slate-200 text-[11px] font-medium cursor-pointer"
                                >
                                  {copiedIntlGateway ? (
                                    <Check className="w-3 h-3 text-emerald-400" />
                                  ) : (
                                    <Copy className="w-3 h-3" />
                                  )}
                                  {copiedIntlGateway
                                    ? 'Copied'
                                    : intlGatewayInfo.isUrl
                                      ? 'Copy Link'
                                      : 'Copy Gateway ID'}
                                </button>
                              </div>
                            </div>

                            <p className="text-xs text-blue-100/90 bg-blue-500/10 border border-blue-500/30 rounded-xl p-3 leading-relaxed">
                              {INTERNATIONAL_PAYMENT_INSTRUCTION}
                            </p>
                          </div>
                        ) : (
                          <div className="rounded-xl bg-amber-500/10 border border-amber-500/35 p-3.5 space-y-2.5 text-xs text-amber-100">
                            <div className="flex items-start gap-2">
                              <AlertCircle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                              <div>
                                <div className="font-semibold text-amber-200">
                                  International Payment Gateway Not Configured
                                </div>
                                <p className="text-amber-100/80 mt-0.5 leading-relaxed">
                                  The card administrator has not added an international payment link
                                  or gateway ID yet. You can pay via National Payment (UPI) or reach
                                  out on WhatsApp.
                                </p>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setRenewalPaymentMethod('national_upi');
                                setRenewalError(null);
                              }}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-[11px] font-semibold cursor-pointer"
                            >
                              <Wallet className="w-3 h-3" />
                              Switch to National Payment (UPI)
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Payment Confirmation Inputs */}
                      {!internationalBlocked && (
                        <div className="space-y-3.5 pt-2 border-t border-slate-800">
                          <div>
                            <label
                              htmlFor="ren-client-name"
                              className="flex items-center gap-1.5 text-xs font-medium text-slate-200 mb-1.5"
                            >
                              <User className="w-3.5 h-3.5 text-[#60A5FA]" />
                              Client Name *
                            </label>
                            <input
                              id="ren-client-name"
                              type="text"
                              value={renewalClientName}
                              disabled={isSubmittingRenewal}
                              onChange={(e) => {
                                setRenewalClientName(e.target.value);
                                if (renewalFieldErrors.clientName) {
                                  setRenewalFieldErrors((prev) => {
                                    const copy = { ...prev };
                                    delete copy.clientName;
                                    return copy;
                                  });
                                }
                                if (renewalError) setRenewalError(null);
                              }}
                              placeholder="Enter your full name"
                              maxLength={80}
                              required
                              className={`w-full px-3.5 py-2.5 text-sm bg-[#060911] border rounded-xl text-white placeholder:text-slate-500 focus:outline-none disabled:opacity-60 ${
                                renewalFieldErrors.clientName
                                  ? 'border-rose-500/80 focus:border-rose-400'
                                  : 'border-slate-800 focus:border-[#3B82F6]'
                              }`}
                            />
                            {renewalFieldErrors.clientName && (
                              <p className="mt-1 text-xs text-rose-400">
                                {renewalFieldErrors.clientName}
                              </p>
                            )}
                          </div>

                          <div>
                            <label
                              htmlFor="ren-client-email"
                              className="flex items-center gap-1.5 text-xs font-medium text-slate-200 mb-1.5"
                            >
                              <Mail className="w-3.5 h-3.5 text-[#60A5FA]" />
                              Email{' '}
                              <span className="text-slate-500 font-normal">(Optional)</span>
                            </label>
                            <input
                              id="ren-client-email"
                              type="email"
                              value={renewalClientEmail}
                              disabled={isSubmittingRenewal}
                              onChange={(e) => {
                                setRenewalClientEmail(e.target.value);
                                if (renewalFieldErrors.clientEmail) {
                                  setRenewalFieldErrors((prev) => {
                                    const copy = { ...prev };
                                    delete copy.clientEmail;
                                    return copy;
                                  });
                                }
                                if (renewalError) setRenewalError(null);
                              }}
                              placeholder="you@domain.com"
                              maxLength={160}
                              className={`w-full px-3.5 py-2.5 text-sm bg-[#060911] border rounded-xl text-white placeholder:text-slate-500 focus:outline-none disabled:opacity-60 ${
                                renewalFieldErrors.clientEmail
                                  ? 'border-rose-500/80 focus:border-rose-400'
                                  : 'border-slate-800 focus:border-[#3B82F6]'
                              }`}
                            />
                            {renewalFieldErrors.clientEmail && (
                              <p className="mt-1 text-xs text-rose-400">
                                {renewalFieldErrors.clientEmail}
                              </p>
                            )}
                          </div>

                          {!isInternational && (
                            <div>
                              <label
                                htmlFor="ren-upi"
                                className="flex items-center gap-1.5 text-xs font-medium text-slate-200 mb-1.5"
                              >
                                <Wallet className="w-3.5 h-3.5 text-[#60A5FA]" />
                                Client UPI ID *
                              </label>
                              <input
                                id="ren-upi"
                                type="text"
                                value={renewalClientUpi}
                                disabled={isSubmittingRenewal}
                                onChange={(e) => {
                                  setRenewalClientUpi(e.target.value);
                                  if (renewalUpiError) setRenewalUpiError(null);
                                  if (renewalFieldErrors.clientUpiId) {
                                    setRenewalFieldErrors((prev) => {
                                      const copy = { ...prev };
                                      delete copy.clientUpiId;
                                      return copy;
                                    });
                                  }
                                  if (renewalError) setRenewalError(null);
                                }}
                                onBlur={() => {
                                  const trimmed = renewalClientUpi.trim();
                                  if (trimmed !== renewalClientUpi) {
                                    setRenewalClientUpi(trimmed);
                                  }
                                  if (trimmed && !isValidRenewalClientUpiId(trimmed)) {
                                    setRenewalUpiError(
                                      'Enter a valid UPI ID (e.g., yourname@okaxis).'
                                    );
                                  }
                                }}
                                placeholder="yourname@okaxis"
                                maxLength={120}
                                required
                                className={`w-full px-3.5 py-2.5 text-sm bg-[#060911] border rounded-xl text-white placeholder:text-slate-500 focus:outline-none font-mono disabled:opacity-60 ${
                                  renewalUpiError || renewalFieldErrors.clientUpiId
                                    ? 'border-rose-500/80 focus:border-rose-400'
                                    : 'border-slate-800 focus:border-[#3B82F6]'
                                }`}
                              />
                              {renewalUpiError || renewalFieldErrors.clientUpiId ? (
                                <p className="mt-1 text-xs text-rose-400">
                                  {renewalUpiError || renewalFieldErrors.clientUpiId}
                                </p>
                              ) : (
                                <p className="mt-1 text-[11px] text-slate-500">
                                  Required for UPI payment matching (e.g., yourname@okaxis).
                                </p>
                              )}
                            </div>
                          )}

                          <div>
                            <label
                              htmlFor="ren-utr"
                              className="flex items-center gap-1.5 text-xs font-medium text-slate-200 mb-1.5"
                            >
                              <CreditCard className="w-3.5 h-3.5 text-[#60A5FA]" />
                              {isInternational
                                ? 'Transaction Reference ID *'
                                : 'UTR / Transaction Reference ID *'}
                            </label>
                            <input
                              id="ren-utr"
                              type="text"
                              value={utrNumber}
                              disabled={isSubmittingRenewal}
                              onChange={(e) => {
                                setUtrNumber(e.target.value);
                                if (renewalFieldErrors.utrNumber) {
                                  setRenewalFieldErrors((prev) => {
                                    const copy = { ...prev };
                                    delete copy.utrNumber;
                                    return copy;
                                  });
                                }
                                if (renewalError) setRenewalError(null);
                              }}
                              placeholder={
                                isInternational
                                  ? 'e.g., pi_3Q9x2L or PAY-8492017'
                                  : 'e.g., 419283746512'
                              }
                              maxLength={48}
                              required
                              className={`w-full px-3.5 py-2.5 text-sm bg-[#060911] border rounded-xl text-white placeholder:text-slate-500 focus:outline-none font-mono disabled:opacity-60 ${
                                renewalFieldErrors.utrNumber
                                  ? 'border-rose-500/80 focus:border-rose-400'
                                  : 'border-slate-800 focus:border-[#3B82F6]'
                              }`}
                            />
                            {renewalFieldErrors.utrNumber && (
                              <p className="mt-1 text-xs text-rose-400">
                                {renewalFieldErrors.utrNumber}
                              </p>
                            )}
                          </div>
                        </div>
                      )}

                      {renewalError && (
                        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/35 text-rose-300 text-xs flex items-start gap-2">
                          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                          <span>{renewalError}</span>
                        </div>
                      )}

                      <button
                        type="submit"
                        disabled={isSubmittingRenewal || internationalBlocked}
                        aria-disabled={isSubmittingRenewal || internationalBlocked}
                        className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-semibold shadow-lg shadow-blue-600/25 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        {isSubmittingRenewal ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            Submitting...
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="w-4 h-4" />
                            Confirm Payment Submitted
                          </>
                        )}
                      </button>
                    </form>
                  )}
                </div>
              </div>
            );
          })()
        ) : isUnclaimedOrUnassigned ? (
          needsClientSignIn ? (
            /* Mandatory Client Sign-In Step before Card Setup */
            <div className="min-h-full bg-[#060911] flex items-center justify-center p-4 sm:p-6">
              <div className="w-full max-w-md bg-[#111827] border border-blue-500/30 rounded-3xl overflow-hidden shadow-2xl shadow-blue-950/50">
                <div className="bg-gradient-to-br from-[#060911] via-[#0B1530] to-[#1D4ED8] px-6 pt-6 pb-6 border-b border-blue-400/20">
                  <div className="flex items-center justify-between mb-4">
                    <div className="inline-flex items-center gap-2 font-display font-bold text-white text-sm">
                      <span className="w-7 h-7 rounded-lg bg-gradient-to-br from-[#2563EB] to-[#1D4ED8] border border-blue-400/40 text-white flex items-center justify-center text-xs font-extrabold shadow-md">
                        T
                      </span>
                      TAPZO
                    </div>
                    <span className="px-2.5 py-1 rounded-md bg-white/10 border border-white/20 font-mono text-[11px] text-blue-100">
                      /q/{qr.slug}
                    </span>
                  </div>

                  <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-blue-500/20 border border-blue-400/30 text-[11px] font-medium text-blue-100 mb-3">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#60A5FA]" />
                    Step 1 of 2 · Client Sign-In
                  </div>

                  <h1 className="text-xl font-bold text-white font-display leading-snug">
                    Sign In to Activate Your Card
                  </h1>
                  <p className="text-xs text-blue-100/80 mt-1.5 leading-relaxed">
                    Verify your contact details first to link this card and unlock setup. Your
                    sign-in details remain private.
                  </p>
                </div>

                <div className="p-6 space-y-4">
                  <form onSubmit={handleClientSignInSubmit} noValidate className="space-y-4">
                    <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#060911] border border-slate-800 rounded-xl">
                      <button
                        type="button"
                        onClick={() => {
                          setSignInMode('new');
                          setSignInError(null);
                          setShowSignInForgotPin(false);
                        }}
                        className={`inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                          signInMode === 'new'
                            ? 'bg-[#2563EB] text-white'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        New Client
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSignInMode('existing');
                          setSignInError(null);
                        }}
                        className={`inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                          signInMode === 'existing'
                            ? 'bg-[#2563EB] text-white'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        <UserCheck className="w-3.5 h-3.5" />
                        Existing Client
                      </button>
                    </div>

                    {signInMode === 'existing' && (
                      <p className="text-[11px] text-slate-400 leading-relaxed">
                        Enter your previously registered WhatsApp Number or Email along with your
                        4-digit PIN to link this card to your existing TAPZO client profile.
                      </p>
                    )}

                    <div>
                      <label
                        htmlFor="signin-whatsapp"
                        className="flex items-center gap-1.5 text-xs font-medium text-slate-200 mb-1.5"
                      >
                        <MessageCircle className="w-3.5 h-3.5 text-emerald-400" />
                        WhatsApp Number {signInMode === 'new' ? '*' : '(or Email below)'}
                      </label>
                      <input
                        id="signin-whatsapp"
                        type="tel"
                        value={signInWhatsapp}
                        onChange={(e) => {
                          setSignInWhatsapp(e.target.value);
                          if (signInError) setSignInError(null);
                        }}
                        onBlur={() => {
                          if (!signInWhatsapp.trim()) return;
                          const norm = normalizePhoneNumber(signInWhatsapp);
                          if (norm) setSignInWhatsapp(norm);
                        }}
                        placeholder="+91 98201 44510"
                        required={signInMode === 'new'}
                        className={inputClass(undefined, 'font-mono')}
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="signin-email"
                        className="flex items-center gap-1.5 text-xs font-medium text-slate-200 mb-1.5"
                      >
                        <Mail className="w-3.5 h-3.5 text-[#60A5FA]" />
                        Email {signInMode === 'new' ? '*' : '(Optional if WhatsApp entered)'}
                      </label>
                      <input
                        id="signin-email"
                        type="email"
                        value={signInEmail}
                        onChange={(e) => {
                          setSignInEmail(e.target.value);
                          if (signInError) setSignInError(null);
                        }}
                        placeholder="name@company.com"
                        required={signInMode === 'new'}
                        className={inputClass()}
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label
                          htmlFor="signin-pin"
                          className="flex items-center gap-1.5 text-xs font-medium text-slate-200"
                        >
                          <KeyRound className="w-3.5 h-3.5 text-[#60A5FA]" />
                          {signInMode === 'new' ? 'Create 4-Digit PIN *' : 'Your 4-Digit PIN *'}
                        </label>
                        {signInMode === 'existing' && (
                          <button
                            type="button"
                            onClick={() => setShowSignInForgotPin((prev) => !prev)}
                            className="text-[11px] font-medium text-[#60A5FA] hover:text-white cursor-pointer"
                          >
                            {showSignInForgotPin ? 'Hide Forgot PIN' : 'Forgot PIN?'}
                          </button>
                        )}
                      </div>
                      <div className="relative">
                        <input
                          id="signin-pin"
                          type={showSignInPin ? 'text' : 'password'}
                          inputMode="numeric"
                          maxLength={4}
                          value={signInPin}
                          onChange={(e) => {
                            const digits = e.target.value.replace(/\D/g, '').slice(0, 4);
                            setSignInPin(digits);
                            if (signInError) setSignInError(null);
                          }}
                          placeholder="4-digit PIN (e.g. 4829)"
                          required
                          className={inputClass(
                            undefined,
                            'pr-10 font-mono tracking-[0.25em] placeholder:tracking-normal'
                          )}
                        />
                        <button
                          type="button"
                          onClick={() => setShowSignInPin((prev) => !prev)}
                          aria-label={showSignInPin ? 'Hide PIN' : 'Show PIN'}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                        >
                          {showSignInPin ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-1">
                        {signInMode === 'new'
                          ? 'Used later to edit your card or sign in to My Cards.'
                          : 'Required to link and protect your account.'}
                      </p>
                    </div>

                    {signInError && (
                      <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/35 text-rose-300 text-xs flex items-start gap-2">
                        <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                        <span>{signInError}</span>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={isSigningIn}
                      className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-semibold shadow-lg shadow-blue-600/25 transition-colors cursor-pointer disabled:opacity-60"
                    >
                      {isSigningIn ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          Verifying Sign-In...
                        </>
                      ) : (
                        <>
                          <UserCheck className="w-4 h-4" />
                          Continue to Card Setup
                        </>
                      )}
                    </button>
                  </form>

                  {signInMode === 'existing' && showSignInForgotPin && (
                    <ForgotPinPanel
                      slug={qr.slug}
                      initialWhatsapp={signInWhatsapp}
                      initialEmail={signInEmail}
                      onClose={() => setShowSignInForgotPin(false)}
                    />
                  )}
                </div>
              </div>
            </div>
          ) : (
          <div className="min-h-full bg-[#060911] flex items-center justify-center p-4 sm:p-6">
            <div
              className={`w-full ${
                qr.mode === 'SMART_PROFILE' ? 'max-w-xl' : 'max-w-md'
              } bg-[#111827] border border-blue-500/30 rounded-3xl overflow-hidden shadow-2xl shadow-blue-950/50`}
            >
              {/* Black + Royal Blue Standalone Header */}
              <div className="bg-gradient-to-br from-[#060911] via-[#0B1530] to-[#1D4ED8] px-6 pt-6 pb-6 border-b border-blue-400/20">
                <div className="flex items-center justify-between mb-4">
                  <div className="inline-flex items-center gap-2 font-display font-bold text-white text-sm">
                    <span className="w-7 h-7 rounded-lg bg-gradient-to-br from-[#2563EB] to-[#1D4ED8] border border-blue-400/40 text-white flex items-center justify-center text-xs font-extrabold shadow-md">
                      T
                    </span>
                    TAPZO
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSignInError(null);
                        setSignInPin('');
                        setShowSignInForgotPin(false);
                        setForceSignInStep(true);
                      }}
                      className="text-[11px] text-blue-200/80 hover:text-white underline cursor-pointer"
                    >
                      Switch client
                    </button>
                    <span className="px-2.5 py-1 rounded-md bg-white/10 border border-white/20 font-mono text-[11px] text-blue-100">
                      /q/{qr.slug}
                    </span>
                  </div>
                </div>

                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-blue-500/20 border border-blue-400/30 text-[11px] font-medium text-blue-100 mb-3">
                  <Sparkles className="w-3.5 h-3.5 text-[#60A5FA]" />
                  Step 2 of 2 · Ready to Activate
                </div>

                <h1 className="text-xl font-bold text-white font-display leading-snug">
                  {activationHeading.title}
                </h1>
                <p className="text-xs text-blue-100/80 mt-1.5 leading-relaxed">
                  {activationHeading.subtitle}
                </p>
              </div>

              {/* Standalone Mode-Specific Activation Form */}
              <form onSubmit={handleActivateSubmit} noValidate className="p-6 space-y-4">
                {qr.mode === 'SMART_PROFILE' && (
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label
                          htmlFor="sp-full-name"
                          className="flex items-center gap-1.5 text-xs font-medium text-slate-200 mb-1.5"
                        >
                          <User className="w-3.5 h-3.5 text-[#60A5FA]" />
                          Full Name *
                        </label>
                        <input
                          id="sp-full-name"
                          type="text"
                          value={profileForm.fullName}
                          onChange={(e) => {
                            setProfileForm({ ...profileForm, fullName: e.target.value });
                            clearFieldError('fullName');
                          }}
                          placeholder="Aarav Mehta"
                          maxLength={120}
                          required
                          className={inputClass('fullName')}
                        />
                        {fieldErrors.fullName && (
                          <p className="mt-1 text-xs text-rose-400">{fieldErrors.fullName}</p>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor="sp-designation"
                          className="flex items-center gap-1.5 text-xs font-medium text-slate-200 mb-1.5"
                        >
                          <Briefcase className="w-3.5 h-3.5 text-[#60A5FA]" />
                          Designation / Role
                        </label>
                        <input
                          id="sp-designation"
                          type="text"
                          value={profileForm.designation}
                          onChange={(e) =>
                            setProfileForm({ ...profileForm, designation: e.target.value })
                          }
                          placeholder="Founder & Director"
                          maxLength={120}
                          className={inputClass()}
                        />
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="sp-company"
                        className="flex items-center gap-1.5 text-xs font-medium text-slate-200 mb-1.5"
                      >
                        <Building2 className="w-3.5 h-3.5 text-[#60A5FA]" />
                        Company / Shop Name
                      </label>
                      <input
                        id="sp-company"
                        type="text"
                        value={profileForm.company}
                        onChange={(e) =>
                          setProfileForm({ ...profileForm, company: e.target.value })
                        }
                        placeholder="Studio / Business Name"
                        maxLength={120}
                        className={inputClass()}
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="sp-bio"
                        className="flex items-center gap-1.5 text-xs font-medium text-slate-200 mb-1.5"
                      >
                        <FileText className="w-3.5 h-3.5 text-[#60A5FA]" />
                        Bio
                      </label>
                      <textarea
                        id="sp-bio"
                        rows={2}
                        value={profileForm.bio}
                        onChange={(e) => setProfileForm({ ...profileForm, bio: e.target.value })}
                        placeholder="Short intro displayed on your digital card..."
                        maxLength={500}
                        className={inputClass()}
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="sp-avatar-url"
                        className="flex items-center gap-1.5 text-xs font-medium text-slate-200 mb-1.5"
                      >
                        <Camera className="w-3.5 h-3.5 text-[#60A5FA]" />
                        Profile Photo (URL or Upload)
                      </label>
                      <div className="flex flex-wrap items-center gap-2.5">
                        {profileForm.avatarUrl && isSafeImageSrc(profileForm.avatarUrl) && (
                          <div className="relative w-10 h-10 rounded-xl overflow-hidden border border-blue-500/40 shrink-0 bg-[#060911]">
                            <img
                              src={profileForm.avatarUrl}
                              alt="Profile preview"
                              className="w-full h-full object-cover"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                setProfileForm({ ...profileForm, avatarUrl: '' });
                                clearFieldError('avatarUrl');
                              }}
                              title="Remove photo"
                              className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-slate-900 border border-slate-700 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer"
                            >
                              <X className="w-2.5 h-2.5" />
                            </button>
                          </div>
                        )}
                        <input
                          id="sp-avatar-url"
                          type="text"
                          value={
                            profileForm.avatarUrl.startsWith('data:image/')
                              ? ''
                              : profileForm.avatarUrl
                          }
                          onChange={(e) => {
                            setProfileForm({ ...profileForm, avatarUrl: e.target.value });
                            clearFieldError('avatarUrl');
                          }}
                          onBlur={() => {
                            const raw = profileForm.avatarUrl.trim();
                            if (raw && !raw.startsWith('data:image/')) {
                              setProfileForm((prev) => ({
                                ...prev,
                                avatarUrl: formatWebUrlInput(raw),
                              }));
                            }
                          }}
                          placeholder={
                            profileForm.avatarUrl.startsWith('data:image/')
                              ? 'Uploaded photo ready (or paste image URL)'
                              : 'https://... or upload photo'
                          }
                          className={`flex-1 min-w-[180px] ${inputClass('avatarUrl')}`}
                        />
                        <label className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-medium rounded-xl border border-slate-700 bg-[#060911] hover:border-[#3B82F6] text-slate-200 cursor-pointer shrink-0">
                          <Upload className="w-3.5 h-3.5 text-[#60A5FA]" />
                          Upload
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            onChange={handleProfilePhotoUpload}
                            className="hidden"
                          />
                        </label>
                      </div>
                      {fieldErrors.avatarUrl && (
                        <p className="mt-1 text-xs text-rose-400">{fieldErrors.avatarUrl}</p>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label
                          htmlFor="sp-phone"
                          className="flex items-center gap-1.5 text-xs font-medium text-slate-200 mb-1.5"
                        >
                          <Phone className="w-3.5 h-3.5 text-[#60A5FA]" />
                          Phone Number
                        </label>
                        <input
                          id="sp-phone"
                          type="tel"
                          value={profileForm.phone}
                          onChange={(e) => {
                            setProfileForm({ ...profileForm, phone: e.target.value });
                            clearFieldError('phone');
                          }}
                          onBlur={() => handleProfilePhoneBlur('phone')}
                          placeholder="+91 98201 44510"
                          className={inputClass('phone')}
                        />
                        {fieldErrors.phone && (
                          <p className="mt-1 text-xs text-rose-400">{fieldErrors.phone}</p>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor="sp-whatsapp"
                          className="flex items-center gap-1.5 text-xs font-medium text-slate-200 mb-1.5"
                        >
                          <MessageCircle className="w-3.5 h-3.5 text-emerald-400" />
                          WhatsApp Number
                        </label>
                        <input
                          id="sp-whatsapp"
                          type="tel"
                          value={profileForm.whatsapp}
                          onChange={(e) => {
                            setProfileForm({ ...profileForm, whatsapp: e.target.value });
                            clearFieldError('whatsapp');
                          }}
                          onBlur={() => handleProfilePhoneBlur('whatsapp')}
                          placeholder="+91 98201 44510"
                          className={inputClass('whatsapp')}
                        />
                        {fieldErrors.whatsapp && (
                          <p className="mt-1 text-xs text-rose-400">{fieldErrors.whatsapp}</p>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor="sp-email"
                          className="flex items-center gap-1.5 text-xs font-medium text-slate-200 mb-1.5"
                        >
                          <Mail className="w-3.5 h-3.5 text-[#60A5FA]" />
                          Email
                        </label>
                        <input
                          id="sp-email"
                          type="email"
                          value={profileForm.email}
                          onChange={(e) => {
                            setProfileForm({ ...profileForm, email: e.target.value });
                            clearFieldError('email');
                          }}
                          onBlur={() => {
                            const trimmed = profileForm.email.trim();
                            if (trimmed && !isValidEmail(trimmed)) {
                              setFieldErrors((prev) => ({
                                ...prev,
                                email: 'Enter a valid Email address (e.g., name@company.com).',
                              }));
                            }
                          }}
                          placeholder="name@company.com"
                          className={inputClass('email')}
                        />
                        {fieldErrors.email && (
                          <p className="mt-1 text-xs text-rose-400">{fieldErrors.email}</p>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor="sp-website"
                          className="flex items-center gap-1.5 text-xs font-medium text-slate-200 mb-1.5"
                        >
                          <Globe className="w-3.5 h-3.5 text-[#60A5FA]" />
                          Website URL
                        </label>
                        <input
                          id="sp-website"
                          type="text"
                          inputMode="url"
                          value={profileForm.website}
                          onChange={(e) => {
                            setProfileForm({ ...profileForm, website: e.target.value });
                            clearFieldError('website');
                          }}
                          onBlur={() => handleProfileUrlBlur('website')}
                          placeholder="https://yourwebsite.com"
                          className={inputClass('website', 'font-mono')}
                        />
                        {fieldErrors.website && (
                          <p className="mt-1 text-xs text-rose-400">{fieldErrors.website}</p>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor="sp-upi"
                          className="flex items-center gap-1.5 text-xs font-medium text-slate-200 mb-1.5"
                        >
                          <Wallet className="w-3.5 h-3.5 text-[#60A5FA]" />
                          UPI ID <span className="text-slate-500 font-normal">(Optional)</span>
                        </label>
                        <input
                          id="sp-upi"
                          type="text"
                          value={profileForm.upiId}
                          onChange={(e) => {
                            setProfileForm({ ...profileForm, upiId: e.target.value });
                            clearFieldError('upiId');
                          }}
                          onBlur={() => {
                            const trimmed = profileForm.upiId.trim();
                            if (trimmed) {
                              setProfileForm((prev) => ({ ...prev, upiId: trimmed }));
                              if (!isValidUpiId(trimmed)) {
                                setFieldErrors((prev) => ({
                                  ...prev,
                                  upiId: 'Enter a valid UPI ID containing "@" (e.g., name@okaxis).',
                                }));
                              }
                            }
                          }}
                          placeholder="name@okaxis"
                          className={inputClass('upiId', 'font-mono')}
                        />
                        {fieldErrors.upiId && (
                          <p className="mt-1 text-xs text-rose-400">{fieldErrors.upiId}</p>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor="sp-instagram"
                          className="flex items-center gap-1.5 text-xs font-medium text-slate-200 mb-1.5"
                        >
                          <Instagram className="w-3.5 h-3.5 text-[#60A5FA]" />
                          Instagram URL
                        </label>
                        <input
                          id="sp-instagram"
                          type="text"
                          inputMode="url"
                          value={profileForm.instagram}
                          onChange={(e) => {
                            setProfileForm({ ...profileForm, instagram: e.target.value });
                            clearFieldError('instagram');
                          }}
                          onBlur={() => handleProfileUrlBlur('instagram')}
                          placeholder="https://instagram.com/..."
                          className={inputClass('instagram')}
                        />
                        {fieldErrors.instagram && (
                          <p className="mt-1 text-xs text-rose-400">{fieldErrors.instagram}</p>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor="sp-linkedin"
                          className="flex items-center gap-1.5 text-xs font-medium text-slate-200 mb-1.5"
                        >
                          <Linkedin className="w-3.5 h-3.5 text-[#60A5FA]" />
                          LinkedIn URL
                        </label>
                        <input
                          id="sp-linkedin"
                          type="text"
                          inputMode="url"
                          value={profileForm.linkedin}
                          onChange={(e) => {
                            setProfileForm({ ...profileForm, linkedin: e.target.value });
                            clearFieldError('linkedin');
                          }}
                          onBlur={() => handleProfileUrlBlur('linkedin')}
                          placeholder="https://linkedin.com/in/..."
                          className={inputClass('linkedin')}
                        />
                        {fieldErrors.linkedin && (
                          <p className="mt-1 text-xs text-rose-400">{fieldErrors.linkedin}</p>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor="sp-youtube"
                          className="flex items-center gap-1.5 text-xs font-medium text-slate-200 mb-1.5"
                        >
                          <Youtube className="w-3.5 h-3.5 text-[#60A5FA]" />
                          YouTube URL
                        </label>
                        <input
                          id="sp-youtube"
                          type="text"
                          inputMode="url"
                          value={profileForm.youtube}
                          onChange={(e) => {
                            setProfileForm({ ...profileForm, youtube: e.target.value });
                            clearFieldError('youtube');
                          }}
                          onBlur={() => handleProfileUrlBlur('youtube')}
                          placeholder="https://youtube.com/@..."
                          className={inputClass('youtube')}
                        />
                        {fieldErrors.youtube && (
                          <p className="mt-1 text-xs text-rose-400">{fieldErrors.youtube}</p>
                        )}
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="sp-maps"
                        className="flex items-center gap-1.5 text-xs font-medium text-slate-200 mb-1.5"
                      >
                        <MapPin className="w-3.5 h-3.5 text-[#60A5FA]" />
                        Google Maps Location URL
                      </label>
                      <input
                        id="sp-maps"
                        type="text"
                        inputMode="url"
                        value={profileForm.googleMaps}
                        onChange={(e) => {
                          setProfileForm({ ...profileForm, googleMaps: e.target.value });
                          clearFieldError('googleMaps');
                        }}
                        onBlur={() => handleProfileUrlBlur('googleMaps')}
                        placeholder="https://maps.google.com/?q=..."
                        className={inputClass('googleMaps')}
                      />
                      {fieldErrors.googleMaps && (
                        <p className="mt-1 text-xs text-rose-400">{fieldErrors.googleMaps}</p>
                      )}
                    </div>
                  </div>
                )}

                {qr.mode === 'REDIRECT_URL' && (
                  <div className="space-y-4">
                    <div>
                      <label
                        htmlFor="tapzo-claim-title"
                        className="flex items-center gap-1.5 text-xs font-medium text-slate-200 mb-1.5"
                      >
                        <Tag className="w-3.5 h-3.5 text-[#60A5FA]" />
                        Name / Title *
                      </label>
                      <input
                        id="tapzo-claim-title"
                        type="text"
                        value={redirectTitle}
                        onChange={(e) => {
                          setRedirectTitle(e.target.value);
                          clearFieldError('redirectTitle');
                        }}
                        placeholder="e.g., Blue Bottle Cafe — Digital Menu"
                        maxLength={120}
                        required
                        className={inputClass('redirectTitle')}
                      />
                      {fieldErrors.redirectTitle && (
                        <p className="mt-1 text-xs text-rose-400">{fieldErrors.redirectTitle}</p>
                      )}
                    </div>

                    <div>
                      <label
                        htmlFor="tapzo-claim-url"
                        className="flex items-center gap-1.5 text-xs font-medium text-slate-200 mb-1.5"
                      >
                        <Globe className="w-3.5 h-3.5 text-[#60A5FA]" />
                        Website URL *
                      </label>
                      <input
                        id="tapzo-claim-url"
                        type="text"
                        inputMode="url"
                        autoComplete="url"
                        value={redirectUrl}
                        onChange={(e) => {
                          setRedirectUrl(e.target.value);
                          clearFieldError('redirectUrl');
                        }}
                        onBlur={() => {
                          const raw = redirectUrl.trim();
                          if (!raw) return;
                          const formatted = formatWebUrlInput(raw);
                          const check = validateUrl(formatted, ['https:', 'http:'], true);
                          setRedirectUrl(
                            check.valid && check.normalized ? check.normalized : formatted
                          );
                          if (!check.valid) {
                            setFieldErrors((prev) => ({
                              ...prev,
                              redirectUrl:
                                check.error ||
                                'Enter a valid Website URL (e.g., https://yourbusiness.com).',
                            }));
                          }
                        }}
                        placeholder="https://yourwebsite.com"
                        required
                        className={inputClass('redirectUrl', 'font-mono')}
                      />
                      {fieldErrors.redirectUrl && (
                        <p className="mt-1 text-xs text-rose-400">{fieldErrors.redirectUrl}</p>
                      )}
                    </div>
                  </div>
                )}

                {qr.mode === 'WHATSAPP' && (
                  <div className="space-y-4">
                    <div>
                      <label
                        htmlFor="tapzo-wa-name"
                        className="flex items-center gap-1.5 text-xs font-medium text-slate-200 mb-1.5"
                      >
                        <User className="w-3.5 h-3.5 text-[#60A5FA]" />
                        Name *
                      </label>
                      <input
                        id="tapzo-wa-name"
                        type="text"
                        value={waName}
                        onChange={(e) => {
                          setWaName(e.target.value);
                          clearFieldError('waName');
                        }}
                        placeholder="e.g., Aarav Mehta or Cafe Aroma"
                        maxLength={120}
                        required
                        className={inputClass('waName')}
                      />
                      {fieldErrors.waName && (
                        <p className="mt-1 text-xs text-rose-400">{fieldErrors.waName}</p>
                      )}
                    </div>

                    <div>
                      <label
                        htmlFor="tapzo-wa-number"
                        className="flex items-center gap-1.5 text-xs font-medium text-slate-200 mb-1.5"
                      >
                        <MessageCircle className="w-3.5 h-3.5 text-emerald-400" />
                        WhatsApp Number *
                      </label>
                      <input
                        id="tapzo-wa-number"
                        type="tel"
                        value={waNumber}
                        onChange={(e) => {
                          setWaNumber(e.target.value);
                          clearFieldError('waNumber');
                        }}
                        onBlur={() => {
                          if (!waNumber.trim()) return;
                          const normalized = normalizePhoneNumber(waNumber);
                          if (normalized) setWaNumber(normalized);
                          if (!isValidPhone(normalized)) {
                            setFieldErrors((prev) => ({
                              ...prev,
                              waNumber:
                                'Enter a valid WhatsApp Number with country code (7–15 digits).',
                            }));
                          }
                        }}
                        placeholder="+91 98201 44510"
                        required
                        className={inputClass('waNumber', 'font-mono')}
                      />
                      {fieldErrors.waNumber && (
                        <p className="mt-1 text-xs text-rose-400">{fieldErrors.waNumber}</p>
                      )}
                    </div>
                  </div>
                )}

                {qr.mode === 'UPI_PAYMENT' && (
                  <div className="space-y-4">
                    <UpiQrModeToggle
                      compact
                      value={upiMode}
                      onChange={(nextMode) => {
                        setUpiMode(nextMode);
                        clearFieldError('upiName');
                      }}
                    />

                    <div>
                      <label
                        htmlFor="tapzo-upi-id"
                        className="flex items-center gap-1.5 text-xs font-medium text-slate-200 mb-1.5"
                      >
                        <Wallet className="w-3.5 h-3.5 text-[#60A5FA]" />
                        UPI ID *
                      </label>
                      <input
                        id="tapzo-upi-id"
                        type="text"
                        value={upiIdInput}
                        onChange={(e) => {
                          setUpiIdInput(e.target.value);
                          clearFieldError('upiIdInput');
                        }}
                        onBlur={() => {
                          const trimmed = upiIdInput.trim();
                          if (!trimmed) return;
                          setUpiIdInput(trimmed);
                          if (!isValidUpiId(trimmed)) {
                            setFieldErrors((prev) => ({
                              ...prev,
                              upiIdInput:
                                'Enter a valid UPI ID containing "@" (e.g., business@icici).',
                            }));
                          }
                        }}
                        placeholder="business@icici"
                        maxLength={120}
                        required
                        className={inputClass('upiIdInput', 'font-mono')}
                      />
                      {fieldErrors.upiIdInput && (
                        <p className="mt-1 text-xs text-rose-400">{fieldErrors.upiIdInput}</p>
                      )}
                    </div>

                    <div>
                      <label
                        htmlFor="tapzo-upi-name"
                        className="flex items-center gap-1.5 text-xs font-medium text-slate-200 mb-1.5"
                      >
                        <User className="w-3.5 h-3.5 text-[#60A5FA]" />
                        {upiMode === 'direct_upi' ? 'Payee Name (Optional)' : 'Payee Name *'}
                      </label>
                      <input
                        id="tapzo-upi-name"
                        type="text"
                        value={upiName}
                        onChange={(e) => {
                          setUpiName(e.target.value);
                          clearFieldError('upiName');
                        }}
                        placeholder={
                          upiMode === 'direct_upi'
                            ? 'Optional — auto-falls back if left blank'
                            : 'e.g., Sharma Traders'
                        }
                        maxLength={120}
                        required={upiMode !== 'direct_upi'}
                        className={inputClass('upiName')}
                      />
                      {fieldErrors.upiName && (
                        <p className="mt-1 text-xs text-rose-400">{fieldErrors.upiName}</p>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div>
                        <label
                          htmlFor="tapzo-upi-amount"
                          className="block text-xs font-medium text-slate-200 mb-1.5"
                        >
                          Fixed Amount{' '}
                          <span className="text-slate-500 font-normal">(Optional INR)</span>
                        </label>
                        <input
                          id="tapzo-upi-amount"
                          type="number"
                          min="0"
                          step="0.01"
                          value={upiAmount}
                          onChange={(e) => {
                            setUpiAmount(e.target.value);
                            clearFieldError('upiAmount');
                          }}
                          placeholder="Open amount"
                          className={inputClass('upiAmount', 'font-mono')}
                        />
                        {fieldErrors.upiAmount && (
                          <p className="mt-1 text-xs text-rose-400">{fieldErrors.upiAmount}</p>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor="tapzo-upi-note"
                          className="block text-xs font-medium text-slate-200 mb-1.5"
                        >
                          Payment Note{' '}
                          <span className="text-slate-500 font-normal">(Optional)</span>
                        </label>
                        <input
                          id="tapzo-upi-note"
                          type="text"
                          value={upiNote}
                          onChange={(e) => setUpiNote(e.target.value)}
                          placeholder="e.g., Order / Invoice"
                          maxLength={120}
                          className={inputClass()}
                        />
                      </div>
                    </div>

                    <div className="p-3.5 rounded-xl bg-[#060911] border border-slate-800 text-xs space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-slate-300 font-medium">
                          {upiMode === 'direct_upi'
                            ? 'Live Direct UPI QR (upi://pay — no /q/:slug fallback)'
                            : `Live TAPZO Page QR (/q/${qr.slug})`}
                        </span>
                        {liveActivationQrPayload && (
                          <button
                            type="button"
                            onClick={() => {
                              void copyTextToClipboard(liveActivationQrPayload);
                              setCopiedActivationPayload(true);
                              setTimeout(() => setCopiedActivationPayload(false), 1800);
                            }}
                            className="inline-flex items-center gap-1 text-[#60A5FA] hover:text-blue-300 cursor-pointer"
                          >
                            {copiedActivationPayload ? (
                              <Check className="w-3 h-3" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            {copiedActivationPayload ? 'Copied' : 'Copy Payload'}
                          </button>
                        )}
                      </div>

                      {liveActivationQrPayload ? (
                        <div className="flex flex-col sm:flex-row items-center gap-3">
                          <div className="p-2 rounded-xl bg-white border border-slate-700 shrink-0">
                            <QRCodeGraphic
                              key={liveActivationQrPayload}
                              value={liveActivationQrPayload}
                              customization={qr.customization}
                              qrStyleJson={qr.qr_style_json}
                              size={120}
                              slug={qr.slug}
                              includeSlug={qr.customization.includePermanentSlug}
                            />
                          </div>
                          <div className="flex-1 min-w-0 space-y-2 w-full">
                            <div className="font-mono text-[11px] text-slate-200 break-all bg-[#0B0F19] border border-slate-800 rounded-lg p-2.5">
                              {liveActivationQrPayload}
                            </div>
                            {upiMode === 'tapzo_page_redirect' && liveActivationDirectUpiUri && (
                              <div className="text-[11px] text-slate-400 break-all">
                                Auto-redirects to:{' '}
                                <span className="font-mono text-slate-300">
                                  {liveActivationDirectUpiUri}
                                </span>
                              </div>
                            )}
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  downloadQRSvg(
                                    liveActivationQrPayload,
                                    qr.customization,
                                    qr.slug,
                                    upiName.trim() || qr.title,
                                    qr.qr_style_json,
                                    { includeSlug: qr.customization.includePermanentSlug !== false }
                                  )
                                }
                                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-700 bg-[#0B0F19] hover:border-blue-500/50 text-[11px] font-semibold text-slate-200 cursor-pointer"
                              >
                                <Download className="w-3 h-3 text-[#60A5FA]" />
                                Download SVG
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  downloadQRPng(
                                    liveActivationQrPayload,
                                    qr.customization,
                                    qr.slug,
                                    1200,
                                    upiName.trim() || qr.title,
                                    qr.qr_style_json,
                                    { includeSlug: qr.customization.includePermanentSlug !== false }
                                  )
                                }
                                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-[11px] font-semibold text-white cursor-pointer"
                              >
                                <Download className="w-3 h-3" />
                                Download PNG
                              </button>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-200 text-[11px]">
                          Enter a valid UPI ID (e.g., business@icici) to preview your Direct UPI (
                          <span className="font-mono">upi://pay</span>) QR code.
                        </div>
                      )}
                    </div>
                  </div>
                )}

                <SmartThemeCustomizer
                  mode={qr.mode}
                  cardTheme={profileForm.cardTheme}
                  smartTheme={profileForm.smartTheme}
                  nicheHighlights={profileForm.nicheHighlights}
                  compact
                  onChange={({ cardTheme, smartTheme, nicheHighlights }) =>
                    setProfileForm((prev) => ({
                      ...prev,
                      cardTheme,
                      smartTheme,
                      nicheHighlights,
                    }))
                  }
                />

                {activationPreviewQr && (
                  <div className="space-y-2.5">
                    <button
                      type="button"
                      onClick={() => setShowActivationCardPreview((prev) => !prev)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-700 hover:border-blue-500/45 bg-[#060911] text-xs font-medium text-[#60A5FA] hover:text-white cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      {showActivationCardPreview
                        ? 'Hide Live Card Preview'
                        : 'Preview Card Appearance'}
                    </button>

                    {showActivationCardPreview && (
                      <div className="rounded-2xl border border-slate-800 overflow-hidden max-h-[540px] overflow-y-auto">
                        <SmartCardRenderer
                          qr={activationPreviewQr}
                          slug={qr.slug}
                          isPreviewMode
                        />
                      </div>
                    )}
                  </div>
                )}

                {claimError && (
                  <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/35 text-rose-300 text-xs flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                    <span>{claimError}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isActivating}
                  className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-semibold shadow-lg shadow-blue-600/25 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {isActivating ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Activating QR...
                    </>
                  ) : (
                    <>
                      <Lock className="w-4 h-4" />
                      Activate QR
                    </>
                  )}
                </button>

                <div className="pt-3 border-t border-slate-800 flex items-center justify-between text-[11px] text-slate-500">
                  <span className="inline-flex items-center gap-1.5">
                    <Lock className="w-3 h-3 text-[#60A5FA]" />
                    Locks after one-time setup
                  </span>
                  <span className="font-display font-semibold text-slate-400">
                    TAPZO Smart Card
                  </span>
                </div>
              </form>
            </div>
          </div>
          )
        ) : isEditingOwnedCard && verifiedOwnerAuth ? (
          <div className="min-h-full bg-[#060911] flex items-center justify-center p-4 sm:p-6">
            <div className="w-full max-w-xl bg-[#111827] border border-blue-500/30 rounded-3xl overflow-hidden shadow-2xl shadow-blue-950/50">
              <div className="bg-gradient-to-br from-[#060911] via-[#0B1530] to-[#1D4ED8] px-6 pt-6 pb-5 border-b border-blue-400/20">
                <div className="flex items-center justify-between mb-3">
                  <div className="inline-flex items-center gap-2 font-display font-bold text-white text-sm">
                    <span className="w-7 h-7 rounded-lg bg-gradient-to-br from-[#2563EB] to-[#1D4ED8] border border-blue-400/40 text-white flex items-center justify-center text-xs font-extrabold shadow-md">
                      T
                    </span>
                    TAPZO
                  </div>
                  <span className="px-2.5 py-1 rounded-md bg-white/10 border border-white/20 font-mono text-[11px] text-blue-100">
                    /q/{qr.slug}
                  </span>
                </div>
                <h1 className="text-xl font-bold text-white font-display leading-snug">
                  Edit Your Live TAPZO Card
                </h1>
                <p className="text-xs text-blue-100/80 mt-1 leading-relaxed">
                  Changes save directly to Supabase and appear immediately on future scans.
                </p>
              </div>

              <div className="p-6">
                <PublicCardEditForm
                  qr={qr}
                  submitLabel="Save Card Updates"
                  onCancel={() => {
                    setIsEditingOwnedCard(false);
                    setVerifiedOwnerAuth(null);
                  }}
                  onSubmit={handleSaveOwnedCard}
                />
              </div>
            </div>
          </div>
        ) : (
          <SmartCardRenderer
            qr={qr}
            slug={slug}
            footerActions={
              qr &&
              qr.status === 'ACTIVE' &&
              !isUnclaimedOrUnassigned &&
              !isSubscriptionSuspended ? (
                <div className="flex flex-col items-center gap-3">
                  {qr.mode === 'REDIRECT_URL' && safeRedirectDestination && redirectAttempted && (
                    <a
                      href={safeRedirectDestination}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-[#60A5FA] hover:underline"
                    >
                      Open {safeRedirectDestination}
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}

                  <div className="w-full rounded-2xl bg-[#111827] border border-slate-800 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setAutoRedirectCancelled(true);
                        setOwnerError(null);
                        setOwnerShowForgotPin(false);
                        setOwnerAuthOpen(true);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#2563EB]/15 hover:bg-[#2563EB]/25 border border-blue-500/35 text-xs font-semibold text-white transition-colors cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5 text-[#60A5FA]" />
                      Owner? Edit Card
                    </button>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setAutoRedirectCancelled(true);
                          setOwnerError(null);
                          setOwnerShowForgotPin(true);
                          setOwnerAuthOpen(true);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-700 hover:border-blue-500/40 text-xs font-medium text-[#60A5FA] hover:text-white transition-colors cursor-pointer"
                      >
                        <KeyRound className="w-3 h-3" />
                        Forgot PIN?
                      </button>

                      {onOpenMyCards ? (
                        <button
                          type="button"
                          onClick={() => {
                            setAutoRedirectCancelled(true);
                            onOpenMyCards();
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-700 hover:border-blue-500/40 text-xs font-medium text-slate-300 hover:text-white transition-colors cursor-pointer"
                        >
                          <Layers className="w-3 h-3 text-[#60A5FA]" />
                          My Cards
                        </button>
                      ) : (
                        <a
                          href="/my-cards"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-700 hover:border-blue-500/40 text-xs font-medium text-slate-300 hover:text-white transition-colors"
                        >
                          <Layers className="w-3 h-3 text-[#60A5FA]" />
                          My Cards
                        </a>
                      )}
                    </div>
                  </div>
                </div>
              ) : undefined
            }
          />
        )}
      </div>

      {/* Owner PIN Prompt Modal for Direct Card Editing */}
      {ownerAuthOpen && qr && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="owner-pin-modal-title"
        >
          <div className="w-full max-w-md bg-[#111827] border border-blue-500/35 rounded-3xl shadow-2xl overflow-hidden">
            <div className="px-6 py-4 bg-[#0B0F19] border-b border-slate-800 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[#2563EB]/20 border border-blue-500/35 text-[#60A5FA] flex items-center justify-center">
                  <KeyRound className="w-4 h-4" />
                </div>
                <div>
                  <h2
                    id="owner-pin-modal-title"
                    className="text-sm font-bold text-white font-display"
                  >
                    Owner Verification · /q/{qr.slug}
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    Enter your 4-digit PIN to edit this live card.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOwnerAuthOpen(false)}
                aria-label="Close owner verification"
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <form onSubmit={handleVerifyOwnerPinSubmit} noValidate className="space-y-4">
                <div>
                  <label
                    htmlFor="owner-contact-input"
                    className="block text-xs font-medium text-slate-200 mb-1.5"
                  >
                    Registered WhatsApp or Email{' '}
                    <span className="text-slate-500 font-normal">(Optional)</span>
                  </label>
                  <input
                    id="owner-contact-input"
                    type="text"
                    value={ownerContact}
                    onChange={(e) => {
                      setOwnerContact(e.target.value);
                      if (ownerError) setOwnerError(null);
                    }}
                    placeholder="+91 98201 44510 or name@company.com"
                    className={inputClass()}
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label
                      htmlFor="owner-pin-input"
                      className="flex items-center gap-1.5 text-xs font-medium text-slate-200"
                    >
                      <Lock className="w-3.5 h-3.5 text-[#60A5FA]" />
                      4-Digit PIN *
                    </label>
                    <button
                      type="button"
                      onClick={() => setOwnerShowForgotPin((prev) => !prev)}
                      className="text-[11px] font-medium text-[#60A5FA] hover:text-white cursor-pointer"
                    >
                      {ownerShowForgotPin ? 'Hide Forgot PIN' : 'Forgot PIN?'}
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      id="owner-pin-input"
                      type={showOwnerPin ? 'text' : 'password'}
                      inputMode="numeric"
                      maxLength={4}
                      value={ownerPin}
                      onChange={(e) => {
                        const digits = e.target.value.replace(/\D/g, '').slice(0, 4);
                        setOwnerPin(digits);
                        if (ownerError) setOwnerError(null);
                      }}
                      placeholder="Enter 4-digit PIN"
                      required
                      className={inputClass(
                        undefined,
                        'pr-10 font-mono tracking-[0.25em] placeholder:tracking-normal'
                      )}
                    />
                    <button
                      type="button"
                      onClick={() => setShowOwnerPin((prev) => !prev)}
                      aria-label={showOwnerPin ? 'Hide PIN' : 'Show PIN'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                    >
                      {showOwnerPin ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                {ownerError && (
                  <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/35 text-rose-300 text-xs flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                    <span>{ownerError}</span>
                  </div>
                )}

                <div className="flex items-center justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={() => setOwnerAuthOpen(false)}
                    className="px-4 py-2.5 rounded-xl border border-slate-700 text-xs font-semibold text-slate-300 hover:text-white cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={ownerVerifying}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                  >
                    {ownerVerifying ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        Verifying...
                      </>
                    ) : (
                      <>
                        <ShieldCheck className="w-3.5 h-3.5" />
                        Unlock Editor
                      </>
                    )}
                  </button>
                </div>
              </form>

              {ownerShowForgotPin && (
                <ForgotPinPanel
                  slug={qr.slug}
                  initialWhatsapp={ownerContact.includes('@') ? '' : ownerContact}
                  initialEmail={ownerContact.includes('@') ? ownerContact : ''}
                  onClose={() => setOwnerShowForgotPin(false)}
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
