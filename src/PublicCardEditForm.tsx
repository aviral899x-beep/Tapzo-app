import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Briefcase,
  Building2,
  Camera,
  Eye,
  FileText,
  Globe,
  Instagram,
  Linkedin,
  Loader2,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  Save,
  Tag,
  Upload,
  User,
  Wallet,
  X,
  Youtube,
} from 'lucide-react';
import {
  CardTheme,
  DynamicQR,
  PublicClaimPayload,
  SmartProfileNicheHighlights,
  SmartProfileThemeConfig,
  UpiQrMode,
} from '../types/qr';
import { SmartCardRenderer } from './SmartCardRenderer';
import { SmartThemeCustomizer } from './SmartThemeCustomizer';
import { UpiQrModeToggle } from './UpiQrModeToggle';
import {
  buildUpiUrl,
  formatWebUrlInput,
  getUpiPayeeFallback,
  isSafeImageSrc,
  isValidEmail,
  isValidPhone,
  isValidUpiId,
  normalizePhoneNumber,
  validateUrl,
} from '../utils/validation';

interface PublicCardEditFormProps {
  qr: DynamicQR;
  submitLabel?: string;
  cancelLabel?: string;
  onCancel?: () => void;
  onSubmit: (payload: PublicClaimPayload) => Promise<void>;
}

interface SmartProfileEditState {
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

export const PublicCardEditForm: React.FC<PublicCardEditFormProps> = ({
  qr,
  submitLabel = 'Save Card Changes',
  cancelLabel = 'Cancel',
  onCancel,
  onSubmit,
}) => {
  const [profileForm, setProfileForm] = useState<SmartProfileEditState>(() => ({
    fullName: qr.profile.fullName || '',
    designation: qr.profile.designation || '',
    company: qr.profile.company || '',
    bio: qr.profile.bio || '',
    avatarUrl: qr.profile.avatarUrl || '',
    phone: qr.profile.phone || '',
    whatsapp: qr.profile.whatsapp || '',
    email: qr.profile.email || '',
    website: qr.profile.website || '',
    upiId: qr.profile.upiId || '',
    instagram: qr.profile.instagram || '',
    linkedin: qr.profile.linkedin || '',
    youtube: qr.profile.youtube || '',
    googleMaps: qr.profile.googleMaps || '',
    cardTheme: qr.profile.cardTheme || 'obsidian',
    smartTheme: qr.profile.smartTheme,
    nicheHighlights: qr.profile.nicheHighlights,
  }));

  const [redirectTitle, setRedirectTitle] = useState(
    () => qr.clientName || qr.title || ''
  );
  const [redirectUrl, setRedirectUrl] = useState(() => qr.redirect.targetUrl || '');
  const [waName, setWaName] = useState(() => qr.clientName || qr.title || '');
  const [waNumber, setWaNumber] = useState(() => qr.whatsapp.phone || '');
  const [upiMode, setUpiMode] = useState<UpiQrMode>(
    () => qr.upi.upiMode || 'tapzo_page_redirect'
  );
  const [upiName, setUpiName] = useState(
    () => qr.upi.payeeName || (qr.upi.upiMode === 'direct_upi' ? '' : qr.clientName || qr.title || '')
  );
  const [upiIdInput, setUpiIdInput] = useState(() => qr.upi.upiId || '');
  const [upiAmount, setUpiAmount] = useState(() => qr.upi.amount || '');
  const [upiNote, setUpiNote] = useState(() => qr.upi.note || '');

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [showLivePreview, setShowLivePreview] = useState(false);

  const previewQr = useMemo<DynamicQR>(() => {
    const resolvedTitle =
      qr.mode === 'REDIRECT_URL'
        ? redirectTitle.trim() || qr.title
        : qr.mode === 'WHATSAPP'
          ? waName.trim() || qr.title
          : qr.mode === 'UPI_PAYMENT'
            ? upiName.trim() || qr.title
            : profileForm.fullName.trim() || qr.title;

    return {
      ...qr,
      isClaimed: true,
      assigned: true,
      title: resolvedTitle,
      clientName: resolvedTitle || qr.clientName,
      profile: {
        ...qr.profile,
        ...profileForm,
      },
      redirect: {
        ...qr.redirect,
        targetUrl: redirectUrl.trim() || qr.redirect.targetUrl,
      },
      whatsapp: {
        ...qr.whatsapp,
        phone: waNumber.trim() || qr.whatsapp.phone,
      },
      upi: {
        ...qr.upi,
        upiMode,
        payeeName: upiName.trim(),
        upiId: upiIdInput.trim() || qr.upi.upiId,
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

  const clearFieldError = (key: string) => {
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
    if (formError) setFormError(null);
  };

  const inputClass = (errKey?: string, extra = '') =>
    `w-full px-3.5 py-2.5 text-sm bg-[#060911] border rounded-xl text-white placeholder:text-slate-500 focus:outline-none ${
      errKey && fieldErrors[errKey]
        ? 'border-rose-500/80 focus:border-rose-400'
        : 'border-slate-800 focus:border-[#3B82F6]'
    } ${extra}`;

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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;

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
        nextFieldErrors.upiName = 'Please enter your Payee Name.';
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
            : getUpiPayeeFallback(cleanUpi, '', qr.clientName || qr.title);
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
      setFormError('Please review the highlighted fields below and try again.');
      return;
    }

    setFieldErrors({});
    setFormError(null);
    setIsSaving(true);
    try {
      await onSubmit(payload);
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : 'Unable to save card changes right now. Please try again.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      {qr.mode === 'SMART_PROFILE' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="edit-sp-full-name"
                className="flex items-center gap-1.5 text-xs font-medium text-slate-200 mb-1.5"
              >
                <User className="w-3.5 h-3.5 text-[#60A5FA]" />
                Full Name *
              </label>
              <input
                id="edit-sp-full-name"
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
                htmlFor="edit-sp-designation"
                className="flex items-center gap-1.5 text-xs font-medium text-slate-200 mb-1.5"
              >
                <Briefcase className="w-3.5 h-3.5 text-[#60A5FA]" />
                Designation / Role
              </label>
              <input
                id="edit-sp-designation"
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
              htmlFor="edit-sp-company"
              className="flex items-center gap-1.5 text-xs font-medium text-slate-200 mb-1.5"
            >
              <Building2 className="w-3.5 h-3.5 text-[#60A5FA]" />
              Company / Shop Name
            </label>
            <input
              id="edit-sp-company"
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
              htmlFor="edit-sp-bio"
              className="flex items-center gap-1.5 text-xs font-medium text-slate-200 mb-1.5"
            >
              <FileText className="w-3.5 h-3.5 text-[#60A5FA]" />
              Bio
            </label>
            <textarea
              id="edit-sp-bio"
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
              htmlFor="edit-sp-avatar-url"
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
                id="edit-sp-avatar-url"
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
                htmlFor="edit-sp-phone"
                className="flex items-center gap-1.5 text-xs font-medium text-slate-200 mb-1.5"
              >
                <Phone className="w-3.5 h-3.5 text-[#60A5FA]" />
                Phone Number
              </label>
              <input
                id="edit-sp-phone"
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
                htmlFor="edit-sp-whatsapp"
                className="flex items-center gap-1.5 text-xs font-medium text-slate-200 mb-1.5"
              >
                <MessageCircle className="w-3.5 h-3.5 text-emerald-400" />
                WhatsApp Number
              </label>
              <input
                id="edit-sp-whatsapp"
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
                htmlFor="edit-sp-email"
                className="flex items-center gap-1.5 text-xs font-medium text-slate-200 mb-1.5"
              >
                <Mail className="w-3.5 h-3.5 text-[#60A5FA]" />
                Email
              </label>
              <input
                id="edit-sp-email"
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
                htmlFor="edit-sp-website"
                className="flex items-center gap-1.5 text-xs font-medium text-slate-200 mb-1.5"
              >
                <Globe className="w-3.5 h-3.5 text-[#60A5FA]" />
                Website URL
              </label>
              <input
                id="edit-sp-website"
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
                htmlFor="edit-sp-upi"
                className="flex items-center gap-1.5 text-xs font-medium text-slate-200 mb-1.5"
              >
                <Wallet className="w-3.5 h-3.5 text-[#60A5FA]" />
                UPI ID <span className="text-slate-500 font-normal">(Optional)</span>
              </label>
              <input
                id="edit-sp-upi"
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
                htmlFor="edit-sp-instagram"
                className="flex items-center gap-1.5 text-xs font-medium text-slate-200 mb-1.5"
              >
                <Instagram className="w-3.5 h-3.5 text-[#60A5FA]" />
                Instagram URL
              </label>
              <input
                id="edit-sp-instagram"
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
                htmlFor="edit-sp-linkedin"
                className="flex items-center gap-1.5 text-xs font-medium text-slate-200 mb-1.5"
              >
                <Linkedin className="w-3.5 h-3.5 text-[#60A5FA]" />
                LinkedIn URL
              </label>
              <input
                id="edit-sp-linkedin"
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
                htmlFor="edit-sp-youtube"
                className="flex items-center gap-1.5 text-xs font-medium text-slate-200 mb-1.5"
              >
                <Youtube className="w-3.5 h-3.5 text-[#60A5FA]" />
                YouTube URL
              </label>
              <input
                id="edit-sp-youtube"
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
              htmlFor="edit-sp-maps"
              className="flex items-center gap-1.5 text-xs font-medium text-slate-200 mb-1.5"
            >
              <MapPin className="w-3.5 h-3.5 text-[#60A5FA]" />
              Google Maps Location URL
            </label>
            <input
              id="edit-sp-maps"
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
              htmlFor="edit-redirect-title"
              className="flex items-center gap-1.5 text-xs font-medium text-slate-200 mb-1.5"
            >
              <Tag className="w-3.5 h-3.5 text-[#60A5FA]" />
              Name / Title *
            </label>
            <input
              id="edit-redirect-title"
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
              htmlFor="edit-redirect-url"
              className="flex items-center gap-1.5 text-xs font-medium text-slate-200 mb-1.5"
            >
              <Globe className="w-3.5 h-3.5 text-[#60A5FA]" />
              Website URL *
            </label>
            <input
              id="edit-redirect-url"
              type="text"
              inputMode="url"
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
                setRedirectUrl(check.valid && check.normalized ? check.normalized : formatted);
                if (!check.valid) {
                  setFieldErrors((prev) => ({
                    ...prev,
                    redirectUrl:
                      check.error || 'Enter a valid Website URL (e.g., https://yourbusiness.com).',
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
              htmlFor="edit-wa-name"
              className="flex items-center gap-1.5 text-xs font-medium text-slate-200 mb-1.5"
            >
              <User className="w-3.5 h-3.5 text-[#60A5FA]" />
              Name *
            </label>
            <input
              id="edit-wa-name"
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
              htmlFor="edit-wa-number"
              className="flex items-center gap-1.5 text-xs font-medium text-slate-200 mb-1.5"
            >
              <MessageCircle className="w-3.5 h-3.5 text-emerald-400" />
              WhatsApp Number *
            </label>
            <input
              id="edit-wa-number"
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
                    waNumber: 'Enter a valid WhatsApp Number with country code (7–15 digits).',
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
              htmlFor="edit-upi-id"
              className="flex items-center gap-1.5 text-xs font-medium text-slate-200 mb-1.5"
            >
              <Wallet className="w-3.5 h-3.5 text-[#60A5FA]" />
              UPI ID *
            </label>
            <input
              id="edit-upi-id"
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
                    upiIdInput: 'Enter a valid UPI ID containing "@" (e.g., business@icici).',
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
              htmlFor="edit-upi-name"
              className="flex items-center gap-1.5 text-xs font-medium text-slate-200 mb-1.5"
            >
              <User className="w-3.5 h-3.5 text-[#60A5FA]" />
              {upiMode === 'direct_upi' ? 'Payee Name (Optional)' : 'Payee Name *'}
            </label>
            <input
              id="edit-upi-name"
              type="text"
              value={upiName}
              onChange={(e) => {
                setUpiName(e.target.value);
                clearFieldError('upiName');
              }}
              placeholder={
                upiMode === 'direct_upi'
                  ? 'Optional — auto-falls back to handle or card title'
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
                htmlFor="edit-upi-amount"
                className="block text-xs font-medium text-slate-200 mb-1.5"
              >
                Fixed Amount <span className="text-slate-500 font-normal">(Optional INR)</span>
              </label>
              <input
                id="edit-upi-amount"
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
                htmlFor="edit-upi-note"
                className="block text-xs font-medium text-slate-200 mb-1.5"
              >
                Payment Note <span className="text-slate-500 font-normal">(Optional)</span>
              </label>
              <input
                id="edit-upi-note"
                type="text"
                value={upiNote}
                onChange={(e) => setUpiNote(e.target.value)}
                placeholder="e.g., Order / Bill"
                maxLength={120}
                className={inputClass()}
              />
            </div>
          </div>

          <div className="p-3 rounded-xl bg-[#060911] border border-slate-800 text-xs space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-400">
                {upiMode === 'direct_upi'
                  ? 'Direct UPI Payload (updated for new downloads/prints)'
                  : 'TAPZO Page Redirect URI (/q/' + qr.slug + ')'}
              </span>
            </div>
            <div className="font-mono text-slate-200 break-all">
              {buildUpiUrl(upiIdInput, upiName, upiAmount, upiNote, qr.clientName || qr.title) ||
                'Enter UPI ID to preview upi://pay link'}
            </div>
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

      <div className="space-y-2.5">
        <button
          type="button"
          onClick={() => setShowLivePreview((prev) => !prev)}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-700 hover:border-blue-500/45 bg-[#060911] text-xs font-medium text-[#60A5FA] hover:text-white cursor-pointer"
        >
          <Eye className="w-3.5 h-3.5" />
          {showLivePreview ? 'Hide Live Card Preview' : 'Preview Card Appearance'}
        </button>

        {showLivePreview && (
          <div className="rounded-2xl border border-slate-800 overflow-hidden max-h-[540px] overflow-y-auto">
            <SmartCardRenderer qr={previewQr} slug={qr.slug} isPreviewMode />
          </div>
        )}
      </div>

      {formError && (
        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/35 text-rose-300 text-xs flex items-start gap-2">
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          <span>{formError}</span>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            disabled={isSaving}
            className="px-4 py-2.5 rounded-xl border border-slate-700 hover:border-slate-600 text-xs font-semibold text-slate-300 hover:text-white cursor-pointer disabled:opacity-50"
          >
            {cancelLabel}
          </button>
        )}
        <button
          type="submit"
          disabled={isSaving}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold shadow-lg shadow-blue-600/25 transition-colors cursor-pointer disabled:opacity-60"
        >
          {isSaving ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              Saving to Supabase...
            </>
          ) : (
            <>
              <Save className="w-3.5 h-3.5" />
              {submitLabel}
            </>
          )}
        </button>
      </div>
    </form>
  );
};
