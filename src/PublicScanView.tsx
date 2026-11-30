import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Briefcase,
  Building2,
  Camera,
  CheckCircle2,
  ExternalLink,
  FileText,
  Globe,
  Instagram,
  Linkedin,
  Loader2,
  Lock,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  Sparkles,
  Tag,
  Upload,
  User,
  Wallet,
  X,
  Youtube,
} from 'lucide-react';
import { SmartCardRenderer } from '../components/SmartCardRenderer';
import { isQrUnclaimedOrUnassigned, qrService } from '../services/qrService';
import { DynamicQR, PublicClaimPayload } from '../types/qr';
import {
  buildWhatsAppUrl,
  isSafeImageSrc,
  isValidEmail,
  isValidPhone,
  isValidUpiId,
  validateUrl,
} from '../utils/validation';

interface PublicScanViewProps {
  slug: string;
  onScanRecorded: () => void;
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

export const PublicScanView: React.FC<PublicScanViewProps> = ({
  slug,
  onScanRecorded,
}) => {
  const [qr, setQr] = useState<DynamicQR | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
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
  const [upiName, setUpiName] = useState('');
  const [upiIdInput, setUpiIdInput] = useState('');

  const [claimError, setClaimError] = useState<string | null>(null);
  const [isActivating, setIsActivating] = useState(false);
  const [justActivatedNotice, setJustActivatedNotice] = useState<string | null>(null);

  const hydrateActivationDefaults = (resolved: DynamicQR | null) => {
    if (!resolved) return;
    const cleanTitle = !isPlaceholderTitle(resolved.title, slug) ? resolved.title.trim() : '';
    const cleanClient =
      resolved.clientName && !/^unassigned(\s+card)?$/i.test(resolved.clientName.trim())
        ? resolved.clientName.trim()
        : '';

    setRedirectTitle(cleanTitle || cleanClient);
    setWaName(cleanClient || cleanTitle);
    setUpiName(cleanClient || cleanTitle);
    setProfileForm({
      ...EMPTY_SMART_PROFILE_FORM,
      fullName: cleanClient,
    });
  };

  useEffect(() => {
    let active = true;
    if (loggedRef.current === slug) return;
    loggedRef.current = slug;
    setLoading(true);
    setErrorMsg(null);
    setClaimError(null);
    setJustActivatedNotice(null);

    (async () => {
      try {
        const resolved = await qrService.recordScan(slug, 'Public Link');
        if (!active) return;
        setQr(resolved);
        hydrateActivationDefaults(resolved);
        onScanRecorded();
      } catch (err) {
        if (!active) return;
        setErrorMsg(
          err instanceof Error ? err.message : 'Unable to resolve dynamic QR from Supabase.'
        );
        try {
          const fallback = await qrService.getQRBySlug(slug);
          if (active) {
            setQr(fallback);
            hydrateActivationDefaults(fallback);
          }
        } catch {
          // Keep errorMsg visible
        }
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug, onScanRecorded]);

  const isUnclaimedOrUnassigned = useMemo(
    () => isQrUnclaimedOrUnassigned(qr),
    [qr]
  );

  const safeRedirectDestination = useMemo(() => {
    if (!qr || qr.status !== 'ACTIVE' || isUnclaimedOrUnassigned) {
      return '';
    }
    if (qr.mode === 'REDIRECT_URL') {
      const check = validateUrl(qr.redirect.targetUrl, ['https:', 'http:'], true);
      if (check.valid && check.normalized) return check.normalized;
      const fbCheck = validateUrl(qr.redirect.fallbackUrl, ['https:', 'http:'], true);
      if (fbCheck.valid && fbCheck.normalized) return fbCheck.normalized;
    } else if (qr.mode === 'WHATSAPP') {
      return buildWhatsAppUrl(qr.whatsapp.phone, qr.whatsapp.message);
    }
    return '';
  }, [qr, isUnclaimedOrUnassigned]);

  useEffect(() => {
    if (
      !qr ||
      qr.status !== 'ACTIVE' ||
      isUnclaimedOrUnassigned ||
      autoRedirectCancelled ||
      !safeRedirectDestination
    ) {
      return;
    }

    const delayMs = justActivatedNotice ? 900 : 700;
    const timer = window.setTimeout(() => {
      setRedirectAttempted(true);
      try {
        if (window.self === window.top) {
          window.location.assign(safeRedirectDestination);
        }
      } catch {
        // Fallback link remains visible
      }
    }, delayMs);

    return () => window.clearTimeout(timer);
  }, [
    qr,
    isUnclaimedOrUnassigned,
    autoRedirectCancelled,
    safeRedirectDestination,
    justActivatedNotice,
  ]);

  const handleProfilePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setClaimError('Profile Photo supports PNG, JPEG, or WebP images only.');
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
        setClaimError(null);
      };
      img.onerror = () => {
        setClaimError('Unable to process the selected image file.');
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleActivateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isActivating || !qr || !isUnclaimedOrUnassigned) return;

    let payload: PublicClaimPayload;

    if (qr.mode === 'SMART_PROFILE') {
      const fullName = profileForm.fullName.trim();
      if (!fullName || /^unassigned(\s+card)?$/i.test(fullName)) {
        setClaimError('Please enter your Full Name.');
        return;
      }
      if (profileForm.phone.trim() && !isValidPhone(profileForm.phone)) {
        setClaimError('Enter a valid Phone Number (7–15 digits).');
        return;
      }
      if (profileForm.whatsapp.trim() && !isValidPhone(profileForm.whatsapp)) {
        setClaimError('Enter a valid WhatsApp Number (7–15 digits).');
        return;
      }
      if (profileForm.email.trim() && !isValidEmail(profileForm.email)) {
        setClaimError('Enter a valid Email address.');
        return;
      }
      if (profileForm.upiId.trim() && !isValidUpiId(profileForm.upiId)) {
        setClaimError('Enter a valid UPI ID (e.g., name@okaxis).');
        return;
      }
      if (profileForm.avatarUrl.trim() && !isSafeImageSrc(profileForm.avatarUrl)) {
        setClaimError('Profile Photo must be a valid https:// image URL or uploaded image.');
        return;
      }

      const webChecks: Array<[string, string]> = [
        [profileForm.website, 'Website URL'],
        [profileForm.instagram, 'Instagram URL'],
        [profileForm.linkedin, 'LinkedIn URL'],
        [profileForm.youtube, 'YouTube URL'],
        [profileForm.googleMaps, 'Google Maps Location URL'],
      ];
      for (const [val, label] of webChecks) {
        if (val.trim()) {
          const check = validateUrl(val, ['https:', 'http:'], true);
          if (!check.valid) {
            setClaimError(`${label}: ${check.error || 'Enter a valid http:// or https:// URL.'}`);
            return;
          }
        }
      }

      payload = {
        mode: 'SMART_PROFILE',
        profile: { ...profileForm, fullName },
      };
    } else if (qr.mode === 'REDIRECT_URL') {
      const cleanTitle = redirectTitle.trim();
      if (!cleanTitle || /^unassigned(\s+card)?$/i.test(cleanTitle)) {
        setClaimError('Please enter a Name / Title.');
        return;
      }
      const trimmedUrl = redirectUrl.trim();
      if (!trimmedUrl) {
        setClaimError('Please enter your Website URL (e.g., https://yourbusiness.com).');
        return;
      }
      const urlCheck = validateUrl(trimmedUrl, ['https:', 'http:'], true);
      if (!urlCheck.valid || !urlCheck.normalized) {
        setClaimError(urlCheck.error || 'Enter a valid http:// or https:// Website URL.');
        return;
      }

      payload = {
        mode: 'REDIRECT_URL',
        title: cleanTitle,
        websiteUrl: urlCheck.normalized,
      };
    } else if (qr.mode === 'WHATSAPP') {
      const cleanName = waName.trim();
      if (!cleanName || /^unassigned(\s+card)?$/i.test(cleanName)) {
        setClaimError('Please enter your Name.');
        return;
      }
      const cleanPhone = waNumber.trim();
      if (!cleanPhone || !isValidPhone(cleanPhone)) {
        setClaimError('Enter a valid WhatsApp Number with country code (e.g., +91 98201 44510).');
        return;
      }

      payload = {
        mode: 'WHATSAPP',
        name: cleanName,
        whatsappNumber: cleanPhone,
      };
    } else {
      const cleanName = upiName.trim();
      if (!cleanName || /^unassigned(\s+card)?$/i.test(cleanName)) {
        setClaimError('Please enter your Name.');
        return;
      }
      const cleanUpi = upiIdInput.trim();
      if (!cleanUpi || !isValidUpiId(cleanUpi)) {
        setClaimError('Enter a valid UPI ID (e.g., business@icici or name@okaxis).');
        return;
      }

      payload = {
        mode: 'UPI_PAYMENT',
        name: cleanName,
        upiId: cleanUpi,
      };
    }

    setClaimError(null);
    setIsActivating(true);

    try {
      const result = await qrService.claimPublicQR(slug, payload);
      setQr(result.qr);
      setAutoRedirectCancelled(false);
      setRedirectAttempted(false);

      const isRedirectMode =
        result.qr.mode === 'REDIRECT_URL' || result.qr.mode === 'WHATSAPP';

      if (result.alreadyClaimed) {
        setJustActivatedNotice(
          isRedirectMode
            ? 'This QR card was already activated and locked. Redirecting to its live destination...'
            : 'This QR card was already activated and locked.'
        );
      } else {
        setJustActivatedNotice(
          isRedirectMode
            ? 'QR activated and locked! Redirecting to your destination now...'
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

  const showRedirectBanner =
    qr &&
    qr.status === 'ACTIVE' &&
    !isUnclaimedOrUnassigned &&
    (qr.mode === 'REDIRECT_URL' || qr.mode === 'WHATSAPP') &&
    Boolean(safeRedirectDestination);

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

  const inputCls =
    'w-full px-3.5 py-2.5 text-sm bg-[#060911] border border-slate-800 rounded-xl text-white placeholder:text-slate-500 focus:outline-none focus:border-[#3B82F6]';

  return (
    <div className="min-h-screen bg-[#060911] flex flex-col">
      {errorMsg && (
        <div className="bg-rose-500/15 border-b border-rose-500/30 text-rose-200 px-4 py-2.5 text-xs flex items-center justify-center gap-2">
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {justActivatedNotice && (
        <div className="bg-emerald-500/15 border-b border-emerald-500/35 text-emerald-200 px-4 py-2.5 text-xs flex items-center justify-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{justActivatedNotice}</span>
        </div>
      )}

      {showRedirectBanner && !autoRedirectCancelled && (
        <div className="bg-[#1D4ED8] text-white px-4 py-2.5 text-xs flex items-center justify-center gap-4">
          <span>
            {redirectAttempted
              ? 'If your browser blocked automatic redirection, tap the button below.'
              : 'Redirecting to live destination...'}
          </span>
          <button
            type="button"
            onClick={() => setAutoRedirectCancelled(true)}
            className="underline text-blue-100 hover:text-white cursor-pointer"
          >
            Stay on card
          </button>
        </div>
      )}

      <div className="flex-1 flex flex-col [&>*]:flex-1">
        {loading ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 gap-3">
            <Loader2 className="w-8 h-8 text-[#60A5FA] animate-spin" />
            <p className="text-xs text-slate-400 font-mono">Resolving /q/{slug}...</p>
          </div>
        ) : isUnclaimedOrUnassigned && qr ? (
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
                  <span className="px-2.5 py-1 rounded-md bg-white/10 border border-white/20 font-mono text-[11px] text-blue-100">
                    /q/{qr.slug}
                  </span>
                </div>

                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-blue-500/20 border border-blue-400/30 text-[11px] font-medium text-blue-100 mb-3">
                  <Sparkles className="w-3.5 h-3.5 text-[#60A5FA]" />
                  Ready to Activate
                </div>

                <h1 className="text-xl font-bold text-white font-display leading-snug">
                  {activationHeading.title}
                </h1>
                <p className="text-xs text-blue-100/80 mt-1.5 leading-relaxed">
                  {activationHeading.subtitle}
                </p>
              </div>

              {/* Standalone Mode-Specific Activation Form */}
              <form onSubmit={handleActivateSubmit} className="p-6 space-y-4">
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
                            if (claimError) setClaimError(null);
                          }}
                          placeholder="Aarav Mehta"
                          maxLength={120}
                          required
                          className={inputCls}
                        />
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
                          className={inputCls}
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
                        className={inputCls}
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
                        className={inputCls}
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
                              onClick={() => setProfileForm({ ...profileForm, avatarUrl: '' })}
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
                            if (claimError) setClaimError(null);
                          }}
                          placeholder={
                            profileForm.avatarUrl.startsWith('data:image/')
                              ? 'Uploaded photo ready (or paste image URL)'
                              : 'https://... or upload photo'
                          }
                          className="flex-1 min-w-[180px] px-3.5 py-2.5 text-sm bg-[#060911] border border-slate-800 rounded-xl text-white placeholder:text-slate-500 focus:outline-none focus:border-[#3B82F6]"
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
                          onChange={(e) =>
                            setProfileForm({ ...profileForm, phone: e.target.value })
                          }
                          placeholder="+91 98201 44510"
                          className={inputCls}
                        />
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
                          onChange={(e) =>
                            setProfileForm({ ...profileForm, whatsapp: e.target.value })
                          }
                          placeholder="+91 98201 44510"
                          className={inputCls}
                        />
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
                          onChange={(e) =>
                            setProfileForm({ ...profileForm, email: e.target.value })
                          }
                          placeholder="name@company.com"
                          className={inputCls}
                        />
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
                          onChange={(e) =>
                            setProfileForm({ ...profileForm, website: e.target.value })
                          }
                          placeholder="https://yourwebsite.com"
                          className={`${inputCls} font-mono`}
                        />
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
                          onChange={(e) =>
                            setProfileForm({ ...profileForm, upiId: e.target.value })
                          }
                          placeholder="name@okaxis"
                          className={`${inputCls} font-mono`}
                        />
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
                          onChange={(e) =>
                            setProfileForm({ ...profileForm, instagram: e.target.value })
                          }
                          placeholder="https://instagram.com/..."
                          className={inputCls}
                        />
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
                          onChange={(e) =>
                            setProfileForm({ ...profileForm, linkedin: e.target.value })
                          }
                          placeholder="https://linkedin.com/in/..."
                          className={inputCls}
                        />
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
                          onChange={(e) =>
                            setProfileForm({ ...profileForm, youtube: e.target.value })
                          }
                          placeholder="https://youtube.com/@..."
                          className={inputCls}
                        />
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
                        onChange={(e) =>
                          setProfileForm({ ...profileForm, googleMaps: e.target.value })
                        }
                        placeholder="https://maps.google.com/?q=..."
                        className={inputCls}
                      />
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
                          if (claimError) setClaimError(null);
                        }}
                        placeholder="e.g., Blue Bottle Cafe — Digital Menu"
                        maxLength={120}
                        required
                        className={inputCls}
                      />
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
                          if (claimError) setClaimError(null);
                        }}
                        placeholder="https://yourwebsite.com"
                        required
                        className={`${inputCls} font-mono`}
                      />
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
                          if (claimError) setClaimError(null);
                        }}
                        placeholder="e.g., Aarav Mehta or Cafe Aroma"
                        maxLength={120}
                        required
                        className={inputCls}
                      />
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
                          if (claimError) setClaimError(null);
                        }}
                        placeholder="+91 98201 44510"
                        required
                        className={`${inputCls} font-mono`}
                      />
                    </div>
                  </div>
                )}

                {qr.mode === 'UPI_PAYMENT' && (
                  <div className="space-y-4">
                    <div>
                      <label
                        htmlFor="tapzo-upi-name"
                        className="flex items-center gap-1.5 text-xs font-medium text-slate-200 mb-1.5"
                      >
                        <User className="w-3.5 h-3.5 text-[#60A5FA]" />
                        Name *
                      </label>
                      <input
                        id="tapzo-upi-name"
                        type="text"
                        value={upiName}
                        onChange={(e) => {
                          setUpiName(e.target.value);
                          if (claimError) setClaimError(null);
                        }}
                        placeholder="e.g., Sharma Traders"
                        maxLength={120}
                        required
                        className={inputCls}
                      />
                    </div>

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
                          if (claimError) setClaimError(null);
                        }}
                        placeholder="business@icici"
                        maxLength={120}
                        required
                        className={`${inputCls} font-mono`}
                      />
                    </div>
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
        ) : (
          <SmartCardRenderer qr={qr} slug={slug} />
        )}
      </div>

      {qr &&
        qr.status === 'ACTIVE' &&
        !isUnclaimedOrUnassigned &&
        qr.mode === 'REDIRECT_URL' &&
        safeRedirectDestination &&
        redirectAttempted && (
          <div className="pb-6 text-center">
            <a
              href={safeRedirectDestination}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#60A5FA] hover:underline"
            >
              Open {safeRedirectDestination}
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        )}
    </div>
  );
};
