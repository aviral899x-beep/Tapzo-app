import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CopyPlus,
  FileSpreadsheet,
  Globe,
  Loader2,
  Lock,
  MessageCircle,
  QrCode,
  Save,
  Smartphone,
  Upload,
  UserCheck,
  Wallet,
} from 'lucide-react';
import { InteractiveQRPreview } from '../components/InteractiveQRPreview';
import { PublicDomainWarningBanner } from '../components/PublicDomainWarningBanner';
import { SlugReferenceSheet } from '../components/SlugReferenceSheet';
import { SmartCardRenderer } from '../components/SmartCardRenderer';
import { SmartThemeCustomizer } from '../components/SmartThemeCustomizer';
import { UpiQrModeToggle } from '../components/UpiQrModeToggle';
import {
  createEmptyProfile,
  DEFAULT_AVATARS,
  DEFAULT_CUSTOMIZATION,
  generateUniqueSlug,
  normalizeCustomization,
  qrService,
} from '../services/qrService';
import {
  AppSettings,
  CardBillingType,
  DynamicQR,
  QRCustomization,
  QRMode,
  QRStatus,
  QRTier,
  RedirectData,
  SmartProfileData,
  UpiData,
  UpiQrMode,
  WhatsAppData,
} from '../types/qr';
import { formatExpiryDate } from '../utils/subscription';
import {
  buildUpiUrl,
  buildWhatsAppUrl,
  getUpiPayeeFallback,
  isValidEmail,
  isValidPhone,
  isValidUpiId,
  normalizePhoneNumber,
  validateUrl,
} from '../utils/validation';

interface QRStudioViewProps {
  existingQr?: DynamicQR;
  allQrs: DynamicQR[];
  allSlugs: Set<string>;
  settings: AppSettings;
  onSave: (
    data: Omit<DynamicQR, 'id' | 'slug' | 'scanCount' | 'createdAt' | 'updatedAt'> & {
      slug?: string;
    },
    editId?: string
  ) => Promise<DynamicQR | null>;
  onDuplicateQR?: (id: string) => Promise<void> | void;
  onUpdateNote: (id: string, note: string) => Promise<void>;
  onSelectEditQr?: (id: string) => void;
  onCancel: () => void;
  onSimulateScan: (qr: DynamicQR) => void;
  onOpenPrintStudio: (qrIds: string[]) => void;
  onOpenSettings?: () => void;
}

const MODE_OPTIONS: Array<{
  mode: QRMode;
  label: string;
  desc: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    mode: 'SMART_PROFILE',
    label: 'Smart Digital Profile',
    desc: 'Interactive NFC/QR card + vCard',
    icon: UserCheck,
  },
  {
    mode: 'REDIRECT_URL',
    label: 'Direct Website / Offer',
    desc: 'Instant live URL redirect',
    icon: Globe,
  },
  {
    mode: 'WHATSAPP',
    label: 'WhatsApp Direct Chat',
    desc: 'Pre-filled chat launcher',
    icon: MessageCircle,
  },
  {
    mode: 'UPI_PAYMENT',
    label: 'UPI Payment Link',
    desc: 'Dynamic payee & amount',
    icon: Wallet,
  },
];

export const QRStudioView: React.FC<QRStudioViewProps> = ({
  existingQr,
  allQrs,
  allSlugs,
  settings,
  onSave,
  onDuplicateQR,
  onUpdateNote,
  onSelectEditQr,
  onCancel,
  onSimulateScan,
  onOpenPrintStudio,
  onOpenSettings,
}) => {
  const isEditing = Boolean(existingQr);
  const [slug, setSlug] = useState<string>(
    () => existingQr?.slug || generateUniqueSlug(allSlugs)
  );
  const [title, setTitle] = useState(existingQr?.title || '');
  const [clientName, setClientName] = useState(existingQr?.clientName || '');
  const [note, setNote] = useState(existingQr?.note || '');
  const [mode, setMode] = useState<QRMode>(existingQr?.mode || 'SMART_PROFILE');
  const [status, setStatus] = useState<QRStatus>(existingQr?.status || 'ACTIVE');
  const [priorityTier, setPriorityTier] = useState<QRTier>(
    existingQr?.priorityTier || 'STANDARD'
  );
  const [isClaimed, setIsClaimed] = useState<boolean>(
    existingQr ? existingQr.isClaimed !== false : true
  );
  const [cardType, setCardType] = useState<CardBillingType>(
    existingQr?.cardType || 'NON_SUBSCRIPTION'
  );

  const [profile, setProfile] = useState<SmartProfileData>(() =>
    existingQr?.profile ? { ...existingQr.profile } : createEmptyProfile()
  );
  const [redirect, setRedirect] = useState<RedirectData>(() =>
    existingQr?.redirect
      ? { ...existingQr.redirect }
      : { targetUrl: '', fallbackUrl: '' }
  );
  const [whatsapp, setWhatsapp] = useState<WhatsAppData>(() =>
    existingQr?.whatsapp ? { ...existingQr.whatsapp } : { phone: '', message: '' }
  );
  const [upi, setUpi] = useState<UpiData>(() =>
    existingQr?.upi
      ? {
          ...existingQr.upi,
          upiMode: existingQr.upi.upiMode || 'tapzo_page_redirect',
        }
      : {
          upiId: '',
          payeeName: '',
          amount: '',
          note: '',
          upiMode: 'tapzo_page_redirect',
        }
  );
  const [customization, setCustomization] = useState<QRCustomization>(() =>
    existingQr?.customization
      ? normalizeCustomization(existingQr.customization)
      : { ...DEFAULT_CUSTOMIZATION }
  );

  const [previewTab, setPreviewTab] = useState<'qr' | 'card'>('qr');
  const [showSlugSheet, setShowSlugSheet] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [savedNotice, setSavedNotice] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (existingQr) {
      setSlug(existingQr.slug);
      setTitle(existingQr.title);
      setClientName(existingQr.clientName);
      setNote(existingQr.note || '');
      setMode(existingQr.mode);
      setStatus(existingQr.status);
      setPriorityTier(existingQr.priorityTier || 'STANDARD');
      setIsClaimed(existingQr.isClaimed !== false);
      setCardType(existingQr.cardType || 'NON_SUBSCRIPTION');
      setProfile({ ...existingQr.profile });
      setRedirect({ ...existingQr.redirect });
      setWhatsapp({ ...existingQr.whatsapp });
      setUpi({
        ...existingQr.upi,
        upiMode: existingQr.upi.upiMode || 'tapzo_page_redirect',
      });
      setCustomization(normalizeCustomization(existingQr.customization));
      setErrors({});
    } else {
      setSlug(generateUniqueSlug(allSlugs));
      setTitle('');
      setClientName('');
      setNote('');
      setMode('SMART_PROFILE');
      setStatus('ACTIVE');
      setPriorityTier('STANDARD');
      setIsClaimed(true);
      setCardType('NON_SUBSCRIPTION');
      setProfile(createEmptyProfile());
      setRedirect({ targetUrl: '', fallbackUrl: '' });
      setWhatsapp({ phone: '', message: '' });
      setUpi({
        upiId: '',
        payeeName: '',
        amount: '',
        note: '',
        upiMode: 'tapzo_page_redirect',
      });
      setCustomization({ ...DEFAULT_CUSTOMIZATION });
      setErrors({});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [existingQr?.id]);

  useEffect(() => {
    if (existingQr) {
      setNote(existingQr.note || '');
    }
  }, [existingQr?.id, existingQr?.note]);

  const resolverUrl = useMemo(
    () => qrService.getResolverUrl(slug, settings),
    [slug, settings]
  );

  const encodedQrValue = useMemo(() => {
    if (
      mode === 'UPI_PAYMENT' &&
      upi.upiMode === 'direct_upi' &&
      isClaimed &&
      isValidUpiId(upi.upiId)
    ) {
      return (
        buildUpiUrl(
          upi.upiId,
          upi.payeeName,
          upi.amount,
          upi.note,
          clientName || title
        ) || resolverUrl
      );
    }
    return resolverUrl;
  }, [mode, upi, isClaimed, clientName, title, resolverUrl]);

  const draftHasDestination = useMemo(() => {
    switch (mode) {
      case 'REDIRECT_URL':
        return Boolean(redirect.targetUrl.trim());
      case 'SMART_PROFILE':
        return Boolean(
          profile.fullName.trim() ||
            profile.phone.trim() ||
            profile.email.trim() ||
            profile.website.trim() ||
            profile.upiId.trim()
        );
      case 'WHATSAPP':
        return Boolean(whatsapp.phone.trim());
      case 'UPI_PAYMENT':
        return Boolean(upi.upiId.trim());
      default:
        return false;
    }
  }, [mode, redirect.targetUrl, profile, whatsapp.phone, upi.upiId]);

  const effectiveDraftClaimed = isClaimed && draftHasDestination;

  const liveDraftQr: DynamicQR = useMemo(
    () => ({
      id: existingQr?.id || 'draft',
      slug,
      title:
        title.trim() ||
        profile.fullName.trim() ||
        (mode === 'UPI_PAYMENT' && upi.upiId.trim()
          ? upi.payeeName.trim() || getUpiPayeeFallback(upi.upiId, '', clientName)
          : '') ||
        'Untitled TAPZO QR',
      clientName:
        clientName.trim() ||
        profile.fullName.trim() ||
        (mode === 'UPI_PAYMENT' && upi.upiId.trim()
          ? upi.payeeName.trim() || getUpiPayeeFallback(upi.upiId)
          : '') ||
        (effectiveDraftClaimed ? 'Client' : 'Unassigned Card'),
      mode,
      status,
      priorityTier,
      assigned: effectiveDraftClaimed,
      isClaimed: effectiveDraftClaimed,
      cardType,
      validityMonths: cardType === 'SUBSCRIPTION' ? existingQr?.validityMonths || 6 : undefined,
      activatedAt: existingQr?.activatedAt,
      expiresAt: existingQr?.expiresAt,
      batchId: existingQr?.batchId,
      batchName: existingQr?.batchName,
      note: note.trim(),
      profile,
      redirect,
      whatsapp,
      upi,
      customization,
      scanCount: existingQr?.scanCount || 0,
      createdAt: existingQr?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }),
    [
      existingQr,
      slug,
      title,
      clientName,
      mode,
      status,
      priorityTier,
      effectiveDraftClaimed,
      cardType,
      profile,
      redirect,
      whatsapp,
      upi,
      customization,
    ]
  );

  const handleAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setErrors((prev) => ({
        ...prev,
        avatarUrl: 'Only PNG, JPEG, or WebP images are supported.',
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
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
        setProfile((prev) => ({ ...prev, avatarUrl: dataUrl }));
        setErrors((prev) => {
          const copy = { ...prev };
          delete copy.avatarUrl;
          return copy;
        });
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const validateForm = (): boolean => {
    const nextErrors: Record<string, string> = {};

    if (!isClaimed) {
      if (mode === 'REDIRECT_URL' && redirect.targetUrl.trim()) {
        const check = validateUrl(redirect.targetUrl, ['https:', 'http:'], true);
        if (!check.valid) nextErrors.targetUrl = check.error || 'Invalid URL.';
      }
      setErrors(nextErrors);
      return Object.keys(nextErrors).length === 0;
    }

    const isDirectUpiMode =
      mode === 'UPI_PAYMENT' && upi.upiMode === 'direct_upi';

    if (
      !title.trim() &&
      !(mode === 'SMART_PROFILE' && profile.fullName.trim()) &&
      !isDirectUpiMode
    ) {
      nextErrors.title = 'Enter a card title or profile name.';
    }

    if (mode === 'SMART_PROFILE') {
      if (!profile.fullName.trim()) {
        nextErrors.fullName = 'Full name is required for Smart Digital Profile.';
      }
      if (profile.phone.trim() && !isValidPhone(profile.phone)) {
        nextErrors.profilePhone = 'Enter a valid phone number (7–15 digits).';
      }
      if (profile.whatsapp.trim() && !isValidPhone(profile.whatsapp)) {
        nextErrors.profileWhatsapp = 'Enter a valid WhatsApp number (7–15 digits).';
      }
      if (profile.email && !isValidEmail(profile.email)) {
        nextErrors.email = 'Enter a valid email address.';
      }
      const urlFields: Array<[keyof SmartProfileData, string]> = [
        ['website', 'Website URL'],
        ['instagram', 'Instagram URL'],
        ['linkedin', 'LinkedIn URL'],
        ['youtube', 'YouTube URL'],
        ['googleMaps', 'Google Maps URL'],
      ];
      for (const [key, label] of urlFields) {
        const val = profile[key];
        if (typeof val === 'string' && val) {
          const check = validateUrl(val, ['https:', 'http:'], true);
          if (!check.valid) {
            nextErrors[key] = `${label}: ${check.error}`;
          }
        }
      }
      if (profile.upiId && !isValidUpiId(profile.upiId)) {
        nextErrors.profileUpiId = 'Enter a valid UPI ID (e.g. name@okaxis).';
      }
    }

    if (mode === 'REDIRECT_URL') {
      if (redirect.targetUrl.trim()) {
        const check = validateUrl(redirect.targetUrl, ['https:', 'http:'], true);
        if (!check.valid) nextErrors.targetUrl = check.error || 'Invalid URL.';
      }
      if (redirect.fallbackUrl.trim()) {
        const fbCheck = validateUrl(redirect.fallbackUrl, ['https:', 'http:'], true);
        if (!fbCheck.valid) nextErrors.fallbackUrl = fbCheck.error || 'Invalid fallback URL.';
      }
    }

    if (mode === 'WHATSAPP') {
      if (!isValidPhone(whatsapp.phone)) {
        nextErrors.waPhone = 'Enter a valid phone number with country code (7–15 digits).';
      }
    }

    if (mode === 'UPI_PAYMENT') {
      if (!isValidUpiId(upi.upiId)) {
        nextErrors.upiId = 'Enter a valid UPI ID (e.g. business@icici).';
      }
      if (upi.upiMode !== 'direct_upi' && !upi.payeeName.trim()) {
        nextErrors.payeeName = 'Payee name is required in TAPZO Page mode.';
      }
      const cleanAmt = upi.amount.trim();
      if (cleanAmt && (Number.isNaN(Number(cleanAmt)) || Number(cleanAmt) <= 0)) {
        nextErrors.upiAmount = 'Enter a valid positive amount or leave blank.';
      }
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving || !validateForm()) return;

    const normalizeWeb = (val: string) => {
      const check = validateUrl(val, ['https:', 'http:'], true);
      return check.valid ? check.normalized : '';
    };

    const normalizedTargetUrl = normalizeWeb(redirect.targetUrl);
    const hasDestination = (() => {
      switch (mode) {
        case 'REDIRECT_URL':
          return Boolean(normalizedTargetUrl);
        case 'SMART_PROFILE':
          return Boolean(
            profile.fullName.trim() ||
              profile.phone.trim() ||
              profile.email.trim() ||
              profile.website.trim() ||
              profile.upiId.trim()
          );
        case 'WHATSAPP':
          return Boolean(whatsapp.phone.trim());
        case 'UPI_PAYMENT':
          return Boolean(upi.upiId.trim());
        default:
          return false;
      }
    })();

    const effectiveClaimed = isClaimed && hasDestination;

    const upiAutoFallback =
      mode === 'UPI_PAYMENT' && effectiveClaimed
        ? upi.payeeName.trim() || getUpiPayeeFallback(upi.upiId, '', clientName || title)
        : '';

    const resolvedTitle =
      title.trim() ||
      (mode === 'SMART_PROFILE' && profile.fullName.trim()
        ? `${profile.fullName.trim()} — Smart Card`
        : mode === 'UPI_PAYMENT' && effectiveClaimed
          ? upiAutoFallback || 'UPI Payment'
          : !effectiveClaimed
            ? `Pre-Printed Card — ${slug}`
            : `TAPZO ${slug}`);

    setIsSaving(true);
    try {
      const saved = await onSave(
        {
          slug,
          title: resolvedTitle,
          clientName:
            clientName.trim() ||
            profile.fullName.trim() ||
            upiAutoFallback ||
            (effectiveClaimed ? 'TAPZO Client' : 'Unassigned Card'),
          mode,
          status,
          priorityTier,
          assigned: effectiveClaimed,
          isClaimed: effectiveClaimed,
          cardType,
          validityMonths: cardType === 'SUBSCRIPTION' ? existingQr?.validityMonths || 6 : undefined,
          activatedAt: existingQr?.activatedAt,
          expiresAt: existingQr?.expiresAt,
          clientSignIn: existingQr?.clientSignIn,
          renewalRequests: existingQr?.renewalRequests,
          batchId: existingQr?.batchId,
          batchName: existingQr?.batchName,
          note: note.trim().slice(0, 240),
          profile: effectiveClaimed
            ? {
                ...profile,
                phone: normalizePhoneNumber(profile.phone),
                whatsapp: normalizePhoneNumber(profile.whatsapp),
                website: normalizeWeb(profile.website),
                instagram: normalizeWeb(profile.instagram),
                linkedin: normalizeWeb(profile.linkedin),
                youtube: normalizeWeb(profile.youtube),
                googleMaps: normalizeWeb(profile.googleMaps),
              }
            : {
                ...createEmptyProfile(),
                company: '',
                cardTheme: profile.cardTheme,
                ...(profile.smartTheme ? { smartTheme: profile.smartTheme } : {}),
                ...(profile.nicheHighlights ? { nicheHighlights: profile.nicheHighlights } : {}),
                saveContactVcfEnabled: profile.saveContactVcfEnabled,
              },
          redirect: effectiveClaimed
            ? {
                targetUrl: normalizedTargetUrl,
                fallbackUrl: normalizeWeb(redirect.fallbackUrl),
              }
            : { targetUrl: '', fallbackUrl: '' },
          whatsapp: effectiveClaimed
            ? { ...whatsapp, phone: normalizePhoneNumber(whatsapp.phone) }
            : { phone: '', message: '' },
          upi: effectiveClaimed
            ? { ...upi, upiMode: upi.upiMode || 'tapzo_page_redirect' }
            : {
                upiId: '',
                payeeName: '',
                amount: '',
                note: '',
                upiMode: upi.upiMode || 'tapzo_page_redirect',
              },
          customization: normalizeCustomization(customization),
        },
        existingQr?.id
      );

      if (saved) {
        setIsClaimed(saved.isClaimed !== false);
        setSavedNotice(true);
        setTimeout(() => setSavedNotice(false), 2600);
      }
    } finally {
      setIsSaving(false);
    }
  };

  if (showSlugSheet) {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 no-print">
          <button
            type="button"
            onClick={() => setShowSlugSheet(false)}
            className="inline-flex items-center gap-2 text-sm font-medium text-slate-400 hover:text-white cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to QR Editor
          </button>
        </div>

        <SlugReferenceSheet
          qrs={allQrs}
          settings={settings}
          onUpdateNote={onUpdateNote}
          onSelectQr={(id) => {
            setShowSlugSheet(false);
            onSelectEditQr?.(id);
          }}
        />
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {/* Studio Action Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <button
          type="button"
          onClick={onCancel}
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-400 hover:text-white cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Dashboard
        </button>

        <div className="flex flex-wrap items-center gap-2.5">
          {savedNotice && (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400">
              <Check className="w-4 h-4" />
              Saved to Supabase
            </span>
          )}
          <button
            type="button"
            onClick={() => setShowSlugSheet(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-700 bg-[#111827] text-slate-200 hover:border-blue-500/40 transition-colors cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-[#60A5FA]" />
            Slug Reference Sheet ({allQrs.length})
          </button>
          {existingQr && onDuplicateQR && (
            <button
              type="button"
              disabled={isSaving}
              onClick={() => onDuplicateQR(existingQr.id)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-700 bg-[#111827] text-slate-200 hover:border-blue-500/40 transition-colors cursor-pointer disabled:opacity-50"
            >
              <CopyPlus className="w-3.5 h-3.5 text-[#60A5FA]" />
              Duplicate
            </button>
          )}
          {existingQr && (
            <button
              type="button"
              onClick={() => onSimulateScan(liveDraftQr)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-700 bg-[#111827] text-slate-200 hover:border-blue-500/40 transition-colors cursor-pointer"
            >
              <Smartphone className="w-3.5 h-3.5 text-emerald-400" />
              Test Live Scan
            </button>
          )}
          <button
            type="submit"
            disabled={isSaving}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            {isSaving
              ? 'Saving...'
              : isEditing
                ? 'Update Live Destination'
                : 'Create Dynamic QR'}
          </button>
        </div>
      </div>

      <PublicDomainWarningBanner settings={settings} onOpenSettings={onOpenSettings} />

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left Editor Column */}
        <div className="xl:col-span-7 space-y-6">
          {/* Card Identity & Immutable Slug */}
          <div className="tapzo-card rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800">
              <h2 className="text-base font-bold text-white font-display">
                01. Dynamic QR Identity
              </h2>
              <div className="inline-flex items-center gap-1.5 text-xs text-slate-400">
                <Lock className="w-3.5 h-3.5 text-[#60A5FA]" />
                <span>Immutable Slug:</span>
                <span className="font-mono font-semibold text-[#60A5FA]">{slug}</span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  QR Card Title
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Aarav Mehta — Metal NFC Card"
                  className="w-full px-3.5 py-2 text-sm bg-[#060911] border border-slate-800 rounded-lg text-white placeholder:text-slate-500 focus:outline-none focus:border-[#3B82F6]"
                />
                {errors.title && <p className="mt-1 text-xs text-rose-400">{errors.title}</p>}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Client / Shop / Cardholder Name
                </label>
                <input
                  type="text"
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  placeholder="e.g., Aarav Mehta"
                  className="w-full px-3.5 py-2 text-sm bg-[#060911] border border-slate-800 rounded-lg text-white placeholder:text-slate-500 focus:outline-none focus:border-[#3B82F6]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Shop / Batch Note <span className="text-slate-500 font-normal">(Optional)</span>
              </label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={240}
                placeholder="e.g., Bandra Counter Standee Pack · Box #2 (shown in Slug Reference Sheet)"
                className="w-full px-3.5 py-2 text-sm bg-[#060911] border border-slate-800 rounded-lg text-white placeholder:text-slate-500 focus:outline-none focus:border-[#3B82F6]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-800/80">
              <div>
                <div className="text-xs font-medium text-slate-200 mb-1.5">Resolver Status</div>
                <div className="inline-flex items-center p-1 bg-[#060911] border border-slate-800 rounded-lg">
                  {(['ACTIVE', 'PAUSED'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setStatus(st)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                        status === st
                          ? st === 'ACTIVE'
                            ? 'bg-emerald-600 text-white'
                            : 'bg-amber-600 text-white'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {st === 'ACTIVE' ? 'Active' : 'Paused'}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-xs font-medium text-slate-200 mb-1.5">
                  Alert Priority Tier
                </div>
                <div className="inline-flex items-center p-1 bg-[#060911] border border-slate-800 rounded-lg">
                  {(
                    [
                      { id: 'STANDARD', label: 'Standard' },
                      { id: 'HIGH_VALUE', label: 'High Value' },
                      { id: 'FLAGSHIP', label: 'Flagship' },
                    ] as Array<{ id: QRTier; label: string }>
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setPriorityTier(t.id)}
                      className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                        priorityTier === t.id
                          ? t.id === 'FLAGSHIP'
                            ? 'bg-[#2563EB] text-white'
                            : t.id === 'HIGH_VALUE'
                              ? 'bg-amber-600 text-white'
                              : 'bg-slate-700 text-white'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs font-medium text-slate-200">
                  Pre-Printed Card Claim Status
                </div>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Unclaimed cards open a standalone mode-specific Client Activation page on first
                  scan, then lock once claimed.
                </p>
              </div>
              <div className="inline-flex items-center p-1 bg-[#060911] border border-slate-800 rounded-lg">
                <button
                  type="button"
                  onClick={() => setIsClaimed(true)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    isClaimed ? 'bg-[#2563EB] text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Claimed / Active
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsClaimed(false);
                    setRedirect({ targetUrl: '', fallbackUrl: '' });
                    setWhatsapp({ phone: '', message: '' });
                    setUpi({ upiId: '', payeeName: '', amount: '', note: '' });
                    setProfile((prev) => ({
                      ...createEmptyProfile(),
                      company: '',
                      cardTheme: prev.cardTheme,
                      saveContactVcfEnabled: prev.saveContactVcfEnabled,
                    }));
                    setErrors({});
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    !isClaimed ? 'bg-amber-600 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Unclaimed (Client Activates)
                </button>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs font-medium text-slate-200">
                  Card Plan &amp; Subscription Validity
                </div>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Subscription cards default to 6 months validity starting upon activation
                  {existingQr?.expiresAt
                    ? ` (current expiry: ${formatExpiryDate(existingQr.expiresAt)})`
                    : ''}.
                </p>
              </div>
              <div className="inline-flex items-center p-1 bg-[#060911] border border-slate-800 rounded-lg">
                <button
                  type="button"
                  onClick={() => setCardType('NON_SUBSCRIPTION')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    cardType === 'NON_SUBSCRIPTION'
                      ? 'bg-[#2563EB] text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Non-Subscription Card
                </button>
                <button
                  type="button"
                  onClick={() => setCardType('SUBSCRIPTION')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    cardType === 'SUBSCRIPTION'
                      ? 'bg-[#2563EB] text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Subscription Card (6 Months)
                </button>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs font-medium text-slate-200">
                  QR Export & Render Slug Label
                </div>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Choose whether downloaded PNG/SVG QR graphics display{' '}
                  <span className="font-mono text-[#60A5FA]">{slug}</span> outside the quiet zone.
                </p>
              </div>
              <div className="inline-flex items-center p-1 bg-[#060911] border border-slate-800 rounded-lg">
                <button
                  type="button"
                  onClick={() =>
                    setCustomization((prev) => ({ ...prev, includePermanentSlug: true }))
                  }
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    customization.includePermanentSlug !== false
                      ? 'bg-[#2563EB] text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  With Slug
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setCustomization((prev) => ({ ...prev, includePermanentSlug: false }))
                  }
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    customization.includePermanentSlug === false
                      ? 'bg-[#2563EB] text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Without Slug
                </button>
              </div>
            </div>
          </div>

          {/* Mode Selector */}
          <div className="tapzo-card rounded-xl p-6 space-y-4">
            <h2 className="text-base font-bold text-white font-display pb-3 border-b border-slate-800">
              02. Resolution Mode
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {MODE_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = mode === opt.mode;
                return (
                  <button
                    key={opt.mode}
                    type="button"
                    onClick={() => setMode(opt.mode)}
                    className={`text-left p-3.5 rounded-xl border transition-colors cursor-pointer flex items-start gap-3 ${
                      active
                        ? 'border-[#3B82F6] bg-[#2563EB]/15'
                        : 'border-slate-800 hover:border-slate-700 bg-[#060911]'
                    }`}
                  >
                    <div
                      className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                        active ? 'bg-[#2563EB] text-white' : 'bg-[#111827] text-slate-400'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white">{opt.label}</div>
                      <div className="text-xs text-slate-400 mt-0.5">{opt.desc}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Mode-Specific Live Destination Form */}
          <div className="tapzo-card rounded-xl p-6 space-y-4">
            <h2 className="text-base font-bold text-white font-display pb-3 border-b border-slate-800">
              03. Live Destination Details
            </h2>

            {!isClaimed && (
              <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs leading-relaxed">
                Unclaimed activation is enabled for{' '}
                <span className="font-semibold text-white">
                  {MODE_OPTIONS.find((m) => m.mode === mode)?.label}
                </span>
                . Any destination fields entered below will remain blank until your client
                completes the standalone activation form on{' '}
                <span className="font-mono text-amber-300">/q/{slug}</span>.
              </div>
            )}

            {mode === 'SMART_PROFILE' && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      Full Name *
                    </label>
                    <input
                      type="text"
                      value={profile.fullName}
                      onChange={(e) => setProfile({ ...profile, fullName: e.target.value })}
                      placeholder="Aarav Mehta"
                      className="w-full px-3.5 py-2 text-sm bg-[#060911] border border-slate-800 rounded-lg text-white focus:outline-none focus:border-[#3B82F6]"
                    />
                    {errors.fullName && (
                      <p className="mt-1 text-xs text-rose-400">{errors.fullName}</p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      Designation / Role
                    </label>
                    <input
                      type="text"
                      value={profile.designation}
                      onChange={(e) => setProfile({ ...profile, designation: e.target.value })}
                      placeholder="Founder & Chief Architect"
                      className="w-full px-3.5 py-2 text-sm bg-[#060911] border border-slate-800 rounded-lg text-white focus:outline-none focus:border-[#3B82F6]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      Company / Shop Name
                    </label>
                    <input
                      type="text"
                      value={profile.company}
                      onChange={(e) => setProfile({ ...profile, company: e.target.value })}
                      placeholder="TAPZO"
                      className="w-full px-3.5 py-2 text-sm bg-[#060911] border border-slate-800 rounded-lg text-white focus:outline-none focus:border-[#3B82F6]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">Bio</label>
                  <textarea
                    rows={2}
                    value={profile.bio}
                    onChange={(e) => setProfile({ ...profile, bio: e.target.value })}
                    placeholder="Short intro displayed on the digital card..."
                    className="w-full px-3.5 py-2 text-sm bg-[#060911] border border-slate-800 rounded-lg text-white focus:outline-none focus:border-[#3B82F6]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Profile Photo (URL or Upload)
                  </label>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <input
                      type="text"
                      value={profile.avatarUrl}
                      onChange={(e) => setProfile({ ...profile, avatarUrl: e.target.value })}
                      placeholder="https://... or upload below"
                      className="flex-1 min-w-[200px] px-3.5 py-2 text-sm bg-[#060911] border border-slate-800 rounded-lg text-white focus:outline-none focus:border-[#3B82F6]"
                    />
                    <label className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-700 bg-[#0B0F19] hover:border-blue-500/40 text-slate-200 cursor-pointer">
                      <Upload className="w-3.5 h-3.5 text-[#60A5FA]" />
                      Upload
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={handleAvatarUpload}
                        className="hidden"
                      />
                    </label>
                    {DEFAULT_AVATARS.map((av) => (
                      <button
                        key={av.id}
                        type="button"
                        onClick={() => setProfile({ ...profile, avatarUrl: av.url })}
                        className="w-8 h-8 rounded-lg overflow-hidden border border-slate-700 hover:border-[#3B82F6] cursor-pointer"
                        title={`Use ${av.label}`}
                      >
                        <img src={av.url} alt={av.label} className="w-full h-full object-cover" />
                      </button>
                    ))}
                  </div>
                  {errors.avatarUrl && (
                    <p className="mt-1 text-xs text-rose-400">{errors.avatarUrl}</p>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      Phone Number
                    </label>
                    <input
                      type="text"
                      value={profile.phone}
                      onChange={(e) => setProfile({ ...profile, phone: e.target.value })}
                      placeholder="+91 98201 44510"
                      className="w-full px-3.5 py-2 text-sm bg-[#060911] border border-slate-800 rounded-lg text-white focus:outline-none focus:border-[#3B82F6]"
                    />
                    {errors.profilePhone && (
                      <p className="mt-1 text-xs text-rose-400">{errors.profilePhone}</p>
                    )}
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      WhatsApp Number
                    </label>
                    <input
                      type="text"
                      value={profile.whatsapp}
                      onChange={(e) => setProfile({ ...profile, whatsapp: e.target.value })}
                      placeholder="+91 98201 44510"
                      className="w-full px-3.5 py-2 text-sm bg-[#060911] border border-slate-800 rounded-lg text-white focus:outline-none focus:border-[#3B82F6]"
                    />
                    {errors.profileWhatsapp && (
                      <p className="mt-1 text-xs text-rose-400">{errors.profileWhatsapp}</p>
                    )}
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">Email</label>
                    <input
                      type="email"
                      value={profile.email}
                      onChange={(e) => setProfile({ ...profile, email: e.target.value })}
                      placeholder="name@tapzo.in"
                      className="w-full px-3.5 py-2 text-sm bg-[#060911] border border-slate-800 rounded-lg text-white focus:outline-none focus:border-[#3B82F6]"
                    />
                    {errors.email && <p className="mt-1 text-xs text-rose-400">{errors.email}</p>}
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      Website URL
                    </label>
                    <input
                      type="text"
                      value={profile.website}
                      onChange={(e) => setProfile({ ...profile, website: e.target.value })}
                      placeholder="https://tapzo.in"
                      className="w-full px-3.5 py-2 text-sm bg-[#060911] border border-slate-800 rounded-lg text-white focus:outline-none focus:border-[#3B82F6]"
                    />
                    {errors.website && (
                      <p className="mt-1 text-xs text-rose-400">{errors.website}</p>
                    )}
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      UPI ID (Optional)
                    </label>
                    <input
                      type="text"
                      value={profile.upiId}
                      onChange={(e) => setProfile({ ...profile, upiId: e.target.value })}
                      placeholder="name@okaxis"
                      className="w-full px-3.5 py-2 text-sm bg-[#060911] border border-slate-800 rounded-lg text-white focus:outline-none focus:border-[#3B82F6]"
                    />
                    {errors.profileUpiId && (
                      <p className="mt-1 text-xs text-rose-400">{errors.profileUpiId}</p>
                    )}
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      Instagram URL
                    </label>
                    <input
                      type="text"
                      value={profile.instagram}
                      onChange={(e) => setProfile({ ...profile, instagram: e.target.value })}
                      placeholder="https://instagram.com/..."
                      className="w-full px-3.5 py-2 text-sm bg-[#060911] border border-slate-800 rounded-lg text-white focus:outline-none focus:border-[#3B82F6]"
                    />
                    {errors.instagram && (
                      <p className="mt-1 text-xs text-rose-400">{errors.instagram}</p>
                    )}
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      LinkedIn URL
                    </label>
                    <input
                      type="text"
                      value={profile.linkedin}
                      onChange={(e) => setProfile({ ...profile, linkedin: e.target.value })}
                      placeholder="https://linkedin.com/in/..."
                      className="w-full px-3.5 py-2 text-sm bg-[#060911] border border-slate-800 rounded-lg text-white focus:outline-none focus:border-[#3B82F6]"
                    />
                    {errors.linkedin && (
                      <p className="mt-1 text-xs text-rose-400">{errors.linkedin}</p>
                    )}
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      YouTube URL
                    </label>
                    <input
                      type="text"
                      value={profile.youtube}
                      onChange={(e) => setProfile({ ...profile, youtube: e.target.value })}
                      placeholder="https://youtube.com/@..."
                      className="w-full px-3.5 py-2 text-sm bg-[#060911] border border-slate-800 rounded-lg text-white focus:outline-none focus:border-[#3B82F6]"
                    />
                    {errors.youtube && (
                      <p className="mt-1 text-xs text-rose-400">{errors.youtube}</p>
                    )}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Google Maps Location URL
                  </label>
                  <input
                    type="text"
                    value={profile.googleMaps}
                    onChange={(e) => setProfile({ ...profile, googleMaps: e.target.value })}
                    placeholder="https://maps.google.com/?q=..."
                    className="w-full px-3.5 py-2 text-sm bg-[#060911] border border-slate-800 rounded-lg text-white focus:outline-none focus:border-[#3B82F6]"
                  />
                  {errors.googleMaps && (
                    <p className="mt-1 text-xs text-rose-400">{errors.googleMaps}</p>
                  )}
                </div>
              </div>
            )}

            {mode === 'REDIRECT_URL' && (
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Target Destination URL *
                  </label>
                  <input
                    type="text"
                    value={redirect.targetUrl}
                    onChange={(e) => setRedirect({ ...redirect, targetUrl: e.target.value })}
                    placeholder="https://tapzo.in/offers"
                    className="w-full px-3.5 py-2 text-sm font-mono bg-[#060911] border border-slate-800 rounded-lg text-white focus:outline-none focus:border-[#3B82F6]"
                  />
                  {errors.targetUrl && (
                    <p className="mt-1 text-xs text-rose-400">{errors.targetUrl}</p>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Fallback URL (Optional)
                  </label>
                  <input
                    type="text"
                    value={redirect.fallbackUrl}
                    onChange={(e) => setRedirect({ ...redirect, fallbackUrl: e.target.value })}
                    placeholder="https://tapzo.in"
                    className="w-full px-3.5 py-2 text-sm font-mono bg-[#060911] border border-slate-800 rounded-lg text-white focus:outline-none focus:border-[#3B82F6]"
                  />
                  {errors.fallbackUrl && (
                    <p className="mt-1 text-xs text-rose-400">{errors.fallbackUrl}</p>
                  )}
                </div>
              </div>
            )}

            {mode === 'WHATSAPP' && (
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    WhatsApp Phone Number (with Country Code) *
                  </label>
                  <input
                    type="text"
                    value={whatsapp.phone}
                    onChange={(e) => setWhatsapp({ ...whatsapp, phone: e.target.value })}
                    placeholder="+91 98200 11223"
                    className="w-full px-3.5 py-2 text-sm font-mono bg-[#060911] border border-slate-800 rounded-lg text-white focus:outline-none focus:border-[#3B82F6]"
                  />
                  {errors.waPhone && (
                    <p className="mt-1 text-xs text-rose-400">{errors.waPhone}</p>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Pre-filled Welcome Message
                  </label>
                  <textarea
                    rows={3}
                    value={whatsapp.message}
                    onChange={(e) => setWhatsapp({ ...whatsapp, message: e.target.value })}
                    placeholder="Hi! I scanned your TAPZO card..."
                    className="w-full px-3.5 py-2 text-sm bg-[#060911] border border-slate-800 rounded-lg text-white focus:outline-none focus:border-[#3B82F6]"
                  />
                </div>
                <div className="p-3 rounded-lg bg-[#060911] border border-slate-800 text-xs">
                  <div className="text-slate-500 mb-1">Generated WhatsApp Deep Link</div>
                  <div className="font-mono text-slate-200 break-all">
                    {buildWhatsAppUrl(whatsapp.phone, whatsapp.message) || 'Enter phone number'}
                  </div>
                </div>
              </div>
            )}

            {mode === 'UPI_PAYMENT' && (
              <div className="space-y-4">
                <UpiQrModeToggle
                  value={upi.upiMode || 'tapzo_page_redirect'}
                  onChange={(nextUpiMode: UpiQrMode) => {
                    setUpi((prev) => ({ ...prev, upiMode: nextUpiMode }));
                    setErrors((prev) => {
                      const copy = { ...prev };
                      delete copy.payeeName;
                      delete copy.title;
                      return copy;
                    });
                  }}
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      UPI ID *
                    </label>
                    <input
                      type="text"
                      value={upi.upiId}
                      onChange={(e) => setUpi({ ...upi, upiId: e.target.value })}
                      placeholder="merchant@icici"
                      className="w-full px-3.5 py-2 text-sm font-mono bg-[#060911] border border-slate-800 rounded-lg text-white focus:outline-none focus:border-[#3B82F6]"
                    />
                    {errors.upiId && <p className="mt-1 text-xs text-rose-400">{errors.upiId}</p>}
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      {upi.upiMode === 'direct_upi'
                        ? 'Payee Name (Optional)'
                        : 'Payee Name *'}
                    </label>
                    <input
                      type="text"
                      value={upi.payeeName}
                      onChange={(e) => setUpi({ ...upi, payeeName: e.target.value })}
                      placeholder={
                        upi.upiMode === 'direct_upi'
                          ? 'Optional — auto-falls back if blank'
                          : 'TAPZO Technologies'
                      }
                      className="w-full px-3.5 py-2 text-sm bg-[#060911] border border-slate-800 rounded-lg text-white focus:outline-none focus:border-[#3B82F6]"
                    />
                    {errors.payeeName && (
                      <p className="mt-1 text-xs text-rose-400">{errors.payeeName}</p>
                    )}
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      Fixed Amount (Optional INR)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={upi.amount}
                      onChange={(e) => setUpi({ ...upi, amount: e.target.value })}
                      placeholder="Leave blank for open amount"
                      className="w-full px-3.5 py-2 text-sm font-mono bg-[#060911] border border-slate-800 rounded-lg text-white focus:outline-none focus:border-[#3B82F6]"
                    />
                    {errors.upiAmount && (
                      <p className="mt-1 text-xs text-rose-400">{errors.upiAmount}</p>
                    )}
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      Payment Note (Optional)
                    </label>
                    <input
                      type="text"
                      value={upi.note}
                      onChange={(e) => setUpi({ ...upi, note: e.target.value })}
                      placeholder="Card Order / Invoice"
                      className="w-full px-3.5 py-2 text-sm bg-[#060911] border border-slate-800 rounded-lg text-white focus:outline-none focus:border-[#3B82F6]"
                    />
                  </div>
                </div>

                <div className="p-3 rounded-lg bg-[#060911] border border-slate-800 text-xs space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500">
                      {upi.upiMode === 'direct_upi'
                        ? 'Encoded QR Payload (Direct UPI)'
                        : 'Generated UPI URI (via /q/:slug auto-redirect)'}
                    </span>
                    <span className="font-mono text-[10px] text-[#60A5FA]">
                      {upi.upiMode === 'direct_upi' ? 'upi://pay' : `/q/${slug}`}
                    </span>
                  </div>
                  <div className="font-mono text-slate-200 break-all">
                    {buildUpiUrl(upi.upiId, upi.payeeName, upi.amount, upi.note, clientName || title) ||
                      'Enter UPI ID to preview upi://pay link'}
                  </div>
                </div>
              </div>
            )}

            <div className="pt-2">
              <SmartThemeCustomizer
                mode={mode}
                cardTheme={profile.cardTheme}
                smartTheme={profile.smartTheme}
                nicheHighlights={profile.nicheHighlights}
                onChange={({ cardTheme, smartTheme, nicheHighlights }) =>
                  setProfile((prev) => ({
                    ...prev,
                    cardTheme,
                    smartTheme,
                    nicheHighlights,
                  }))
                }
              />
            </div>
          </div>
        </div>

        {/* Right Sticky Interactive Preview Column */}
        <div className="xl:col-span-5 xl:sticky xl:top-6 space-y-4">
          <div className="tapzo-card rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-2 bg-[#0B0F19]">
              <div className="inline-flex items-center p-1 bg-[#060911] border border-slate-800 rounded-lg">
                <button
                  type="button"
                  onClick={() => setPreviewTab('qr')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    previewTab === 'qr'
                      ? 'bg-[#2563EB] text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <QrCode className="w-3.5 h-3.5" />
                  Print & Brand QR
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewTab('card')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    previewTab === 'card'
                      ? 'bg-[#2563EB] text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  Mobile Preview
                </button>
              </div>

              <span className="font-mono text-xs text-[#60A5FA]">{slug}</span>
            </div>

            {previewTab === 'qr' ? (
              <div className="p-4">
                <InteractiveQRPreview
                  resolverUrl={encodedQrValue}
                  slug={slug}
                  defaultCaption={profile.company || title || slug}
                  customization={customization}
                  onChange={setCustomization}
                  onOpenPrintStudio={
                    existingQr ? () => onOpenPrintStudio([existingQr.id]) : undefined
                  }
                />
              </div>
            ) : (
              <div className="p-4 bg-[#060911] flex justify-center">
                <div className="w-full max-w-[360px] rounded-[1.8rem] border-[5px] border-[#1E293B] bg-[#060911] overflow-hidden shadow-xl">
                  <div className="bg-[#0B0F19] text-white px-4 py-1.5 flex items-center justify-between text-[11px] font-mono border-b border-slate-800">
                    <span className="text-[#60A5FA]">{slug}</span>
                    <span className="text-slate-400">Live Preview</span>
                  </div>
                  <div className="max-h-[580px] overflow-y-auto">
                    <SmartCardRenderer qr={liveDraftQr} slug={slug} isPreviewMode />
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </form>
  );
};
