import React, { useEffect, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Globe,
  Instagram,
  KeyRound,
  Linkedin,
  Lock,
  Mail,
  MapPin,
  MessageCircle,
  PauseCircle,
  Phone,
  QrCode,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Tag,
  UserCheck,
  UserPlus,
  Wallet,
  Youtube,
} from 'lucide-react';
import { isQrUnclaimedOrUnassigned } from '../services/qrService';
import { DynamicQR } from '../types/qr';
import { downloadQRPng, downloadQRSvg } from '../utils/qrExport';
import { QRCodeGraphic } from './QRCodeGraphic';
import {
  getButtonRadiusClass,
  hexWithAlpha,
  parseNicheCategoryList,
  resolveSafeCardPalette,
} from '../utils/smartProfileThemes';
import {
  buildMailtoUrl,
  buildTelUrl,
  buildUpiUrl,
  buildWhatsAppUrl,
  copyTextToClipboard,
  getUpiPayeeFallback,
  isSafeImageSrc,
  validateUrl,
} from '../utils/validation';

interface SmartCardRendererProps {
  qr: DynamicQR | null | undefined;
  slug: string;
  isPreviewMode?: boolean;
  footerActions?: React.ReactNode;
}

export const SmartCardRenderer: React.FC<SmartCardRendererProps> = ({
  qr,
  slug,
  isPreviewMode = false,
  footerActions,
}) => {
  const [imgError, setImgError] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [contactCopied, setContactCopied] = useState(false);
  const [contactNotice, setContactNotice] = useState<{
    text: string;
    tone: 'success' | 'empty';
  } | null>(null);

  useEffect(() => {
    setImgError(false);
  }, [qr?.profile?.avatarUrl]);

  const handleCopy = (label: string, value: string) => {
    if (!value) return;
    void copyTextToClipboard(value);
    setCopiedKey(label);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  if (!qr) {
    return (
      <div className="min-h-full bg-[#060911] flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-[#111827] border border-blue-500/25 rounded-2xl p-8 text-center">
          <div className="w-12 h-12 rounded-xl bg-[#0B0F19] border border-slate-800 text-[#60A5FA] flex items-center justify-center mx-auto mb-4">
            <QrCode className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold text-white font-display">QR Code Not Found</h1>
          <p className="text-sm text-slate-400 mt-2 leading-relaxed">
            No dynamic TAPZO card is registered for slug{' '}
            <span className="font-mono text-[#60A5FA] font-medium">{slug}</span>.
          </p>
        </div>
      </div>
    );
  }

  if (qr.status === 'PAUSED' || qr.status === 'ARCHIVED') {
    const isArchived = qr.status === 'ARCHIVED';
    return (
      <div className="min-h-full bg-[#060911] flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-[#111827] border border-amber-500/30 rounded-2xl p-8 text-center">
          <div className="inline-flex items-center gap-2 mb-6 text-white font-display font-bold tracking-tight text-sm">
            <span className="w-6 h-6 rounded-md bg-gradient-to-br from-[#2563EB] to-[#1D4ED8] text-white flex items-center justify-center text-xs font-extrabold">
              T
            </span>
            TAPZO
          </div>
          <div className="w-12 h-12 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-400 flex items-center justify-center mx-auto mb-4">
            <PauseCircle className="w-6 h-6" />
          </div>
          <h1 className="text-lg font-bold text-white font-display text-balance">
            {isArchived
              ? 'This TAPZO Smart QR is Archived'
              : 'This TAPZO Smart QR is Temporarily Paused'}
          </h1>
          <p className="text-sm text-slate-400 mt-2 leading-relaxed">
            The card owner has temporarily disabled scanning for{' '}
            <span className="font-mono text-amber-300">{qr.slug}</span>. Please check back later or
            contact the issuer directly.
          </p>
        </div>
      </div>
    );
  }

  if (isQrUnclaimedOrUnassigned(qr)) {
    const hasPendingPinSignIn = Boolean(
      qr.clientSignIn?.clientId &&
        (qr.clientSignIn.whatsapp || qr.clientSignIn.email) &&
        qr.clientSignIn.pinHash &&
        qr.clientSignIn.pinSalt &&
        qr.clientSignIn.status === 'PENDING_ACTIVATION'
    );

    if (!hasPendingPinSignIn) {
      return (
        <div className="min-h-full bg-[#060911] flex items-center justify-center p-5">
          <div className="w-full max-w-md bg-[#111827] border border-blue-500/30 rounded-3xl overflow-hidden shadow-2xl shadow-blue-950/50">
            <div className="bg-gradient-to-br from-[#060911] via-[#0B1530] to-[#1D4ED8] px-6 pt-6 pb-6 border-b border-blue-400/20">
              <div className="flex items-center justify-between mb-5">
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
                New or existing clients sign in with WhatsApp, Email, and a 4-digit PIN first to
                unlock card activation.
              </p>
            </div>

            <div className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#060911] border border-slate-800 rounded-xl text-xs font-semibold">
                <div className="inline-flex items-center justify-center gap-1.5 py-2 rounded-lg bg-[#2563EB] text-white">
                  <UserPlus className="w-3.5 h-3.5" />
                  New Client
                </div>
                <div className="inline-flex items-center justify-center gap-1.5 py-2 rounded-lg text-slate-400">
                  <UserCheck className="w-3.5 h-3.5" />
                  Existing Client
                </div>
              </div>

              <div>
                <div className="flex items-center gap-1.5 text-xs font-medium text-slate-200 mb-1.5">
                  <MessageCircle className="w-3.5 h-3.5 text-emerald-400" />
                  WhatsApp Number *
                </div>
                <div className="w-full px-3.5 py-2.5 text-xs bg-[#060911] border border-slate-800 rounded-xl text-slate-500 font-mono">
                  +91 98201 44510
                </div>
              </div>

              <div>
                <div className="flex items-center gap-1.5 text-xs font-medium text-slate-200 mb-1.5">
                  <Mail className="w-3.5 h-3.5 text-[#60A5FA]" />
                  Email *
                </div>
                <div className="w-full px-3.5 py-2.5 text-xs bg-[#060911] border border-slate-800 rounded-xl text-slate-500">
                  name@company.com
                </div>
              </div>

              <div>
                <div className="flex items-center gap-1.5 text-xs font-medium text-slate-200 mb-1.5">
                  <KeyRound className="w-3.5 h-3.5 text-[#60A5FA]" />
                  Create 4-Digit PIN *
                </div>
                <div className="w-full px-3.5 py-2.5 text-xs bg-[#060911] border border-slate-800 rounded-xl text-slate-500 font-mono">
                  4-digit PIN (e.g. 4829)
                </div>
              </div>

              <div className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-[#2563EB] text-white text-sm font-semibold shadow-lg shadow-blue-600/25">
                <UserCheck className="w-4 h-4" />
                Continue to Card Setup
              </div>

              <div className="pt-3 border-t border-slate-800 flex items-center justify-between text-[11px] text-slate-500">
                <span className="inline-flex items-center gap-1.5">
                  <Lock className="w-3 h-3 text-[#60A5FA]" />
                  {isPreviewMode ? 'Sign-In Gate Preview' : 'Required before card setup'}
                </span>
                <span className="font-display font-semibold text-slate-400">TAPZO Smart Card</span>
              </div>
            </div>
          </div>
        </div>
      );
    }

    const modePreview = (() => {
      switch (qr.mode) {
        case 'SMART_PROFILE':
          return {
            title: 'Set Up Your Smart Profile',
            subtitle:
              'Complete your digital card details below. Once activated, this QR locks permanently and displays your live card.',
            fields: [
              { label: 'Full Name *', placeholder: 'Aarav Mehta' },
              { label: 'Designation / Role', placeholder: 'Founder & Director' },
              { label: 'Company / Shop Name', placeholder: 'Studio / Business Name' },
              { label: 'Phone, WhatsApp, Email, Website, UPI & Socials', placeholder: '14 profile fields (Photo URL/Upload included)' },
            ],
          };
        case 'WHATSAPP':
          return {
            title: 'Activate WhatsApp Direct QR',
            subtitle:
              'Enter your Name and WhatsApp Number below. Once activated, future scans open your WhatsApp chat directly.',
            fields: [
              { label: 'Name *', placeholder: 'e.g., Aarav Mehta or Cafe Aroma' },
              { label: 'WhatsApp Number *', placeholder: '+91 98201 44510' },
            ],
          };
        case 'UPI_PAYMENT':
          return {
            title: 'Activate UPI Payment QR',
            subtitle:
              'Enter your Name and UPI ID below. Once activated, future scans open your live UPI payment card.',
            fields: [
              { label: 'Name *', placeholder: 'e.g., Sharma Traders' },
              { label: 'UPI ID *', placeholder: 'business@icici' },
            ],
          };
        case 'REDIRECT_URL':
        default:
          return {
            title: 'Activate Direct Website QR',
            subtitle:
              'Enter your Name/Title and Website URL below. Once activated, future scans redirect directly to your link.',
            fields: [
              { label: 'Name / Title *', placeholder: 'e.g., Blue Bottle Cafe — Digital Menu' },
              { label: 'Website URL *', placeholder: 'https://yourwebsite.com' },
            ],
          };
      }
    })();

    return (
      <div className="min-h-full bg-[#060911] flex items-center justify-center p-5">
        <div className="w-full max-w-md bg-[#111827] border border-blue-500/30 rounded-3xl overflow-hidden shadow-2xl shadow-blue-950/50">
          <div className="bg-gradient-to-br from-[#060911] via-[#0B1530] to-[#1D4ED8] px-6 pt-6 pb-6 border-b border-blue-400/20">
            <div className="flex items-center justify-between mb-5">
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
              Step 2 of 2 · Ready to Activate
            </div>

            <h1 className="text-xl font-bold text-white font-display leading-snug">
              {modePreview.title}
            </h1>
            <p className="text-xs text-blue-100/80 mt-1.5 leading-relaxed">
              {modePreview.subtitle}
            </p>
          </div>

          <div className="p-6 space-y-4">
            {modePreview.fields.map((field) => (
              <div key={field.label}>
                <div className="flex items-center gap-1.5 text-xs font-medium text-slate-200 mb-1.5">
                  <Tag className="w-3.5 h-3.5 text-[#60A5FA]" />
                  {field.label}
                </div>
                <div className="w-full px-3.5 py-2.5 text-xs bg-[#060911] border border-slate-800 rounded-xl text-slate-500">
                  {field.placeholder}
                </div>
              </div>
            ))}

            <div className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-[#2563EB] text-white text-sm font-semibold shadow-lg shadow-blue-600/25">
              <Lock className="w-4 h-4" />
              Activate QR
            </div>

            <div className="pt-3 border-t border-slate-800 flex items-center justify-between text-[11px] text-slate-500">
              <span className="inline-flex items-center gap-1.5">
                <Lock className="w-3 h-3 text-[#60A5FA]" />
                {isPreviewMode ? 'Client Activation Preview' : 'Locks after one-time setup'}
              </span>
              <span className="font-display font-semibold text-slate-400">TAPZO Smart Card</span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (qr.mode === 'REDIRECT_URL' || qr.mode === 'WHATSAPP' || qr.mode === 'UPI_PAYMENT') {
    const palette = resolveSafeCardPalette(qr.profile);
    const btnRadiusClass = getButtonRadiusClass(palette.buttonRadius);
    const cardRadiusClass = palette.buttonRadius === 'sharp' ? 'rounded-2xl' : 'rounded-3xl';
    const isBoldMood = palette.layoutMood === 'bold';
    const isMinimalMood = palette.layoutMood === 'minimal';
    const highlights = qr.profile.nicheHighlights;
    const categoryItems = parseNicheCategoryList(highlights?.categories);
    const hasNicheCategoriesOrTimings = Boolean(categoryItems.length > 0 || highlights?.timings);

    const isDefaultUntouchedObsidian =
      (palette.presetId === 'obsidian' || palette.presetId === 'royal-blue') &&
      !qr.profile.smartTheme?.customMode;

    const headerBadgeBg =
      palette.headerText === '#0F172A'
        ? 'rgba(15, 23, 42, 0.06)'
        : 'rgba(255, 255, 255, 0.1)';
    const headerBadgeBorder =
      palette.headerText === '#0F172A'
        ? 'rgba(15, 23, 42, 0.14)'
        : 'rgba(255, 255, 255, 0.2)';

    const renderModeHeader = (brandLabel: string, icon: React.ReactNode, heading: string, subtitle: string) => (
      <>
        {isBoldMood && (
          <div className="h-1.5 w-full" style={{ backgroundColor: palette.primaryAccent }} />
        )}
        <div
          className={`px-6 ${isMinimalMood ? 'pt-5 pb-5' : 'pt-6 pb-6'} border-b`}
          style={{
            background: isMinimalMood
              ? palette.headerStart
              : `linear-gradient(135deg, ${palette.headerStart} 0%, ${palette.headerEnd} 100%)`,
            borderColor: palette.headerBorder,
          }}
        >
          <div className="flex items-center justify-between gap-2 mb-5">
            <span
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-display font-bold tracking-wider uppercase"
              style={{
                backgroundColor: headerBadgeBg,
                borderColor: headerBadgeBorder,
                color: palette.headerText,
              }}
            >
              <span
                className="w-1.5 h-1.5 rounded-full shrink-0"
                style={{ backgroundColor: palette.primaryAccent }}
              />
              {brandLabel}
            </span>
            <span className="font-mono text-[11px] truncate" style={{ color: palette.headerSubtext }}>
              {qr.slug}
            </span>
          </div>

          <div className="flex items-start gap-3.5">
            <div
              className={`w-11 h-11 ${
                palette.buttonRadius === 'pill'
                  ? 'rounded-full'
                  : palette.buttonRadius === 'sharp'
                    ? 'rounded-lg'
                    : 'rounded-xl'
              } border flex items-center justify-center shrink-0`}
              style={{
                backgroundColor:
                  palette.headerText === '#0F172A'
                    ? hexWithAlpha(palette.primaryAccent, 0.12)
                    : 'rgba(15, 23, 42, 0.45)',
                borderColor: hexWithAlpha(palette.primaryAccent, 0.45),
                color: palette.headerText === '#0F172A' ? palette.primaryAccent : '#FFFFFF',
              }}
            >
              {icon}
            </div>
            <div className="min-w-0">
              <h2
                className={`${isBoldMood ? 'text-xl tracking-tight' : 'text-lg'} font-bold font-display leading-snug break-words`}
                style={{ color: palette.headerText }}
              >
                {heading}
              </h2>
              <p className="text-xs mt-1 leading-relaxed" style={{ color: palette.headerSubtext }}>
                {highlights?.tagline || subtitle}
              </p>
            </div>
          </div>
        </div>
      </>
    );

    const renderOptionalOffer = highlights?.offerOrHighlight ? (
      <div
        className={`px-3.5 py-2.5 ${btnRadiusClass} border flex items-start gap-2 text-xs font-medium leading-snug`}
        style={{
          backgroundColor: palette.highlightBg,
          borderColor: palette.highlightBorder,
          color: palette.highlightText,
        }}
      >
        <Sparkles className="w-4 h-4 shrink-0 mt-0.5" style={{ color: palette.primaryAccent }} />
        <span>{highlights.offerOrHighlight}</span>
      </div>
    ) : null;

    const renderOptionalNicheFooter = hasNicheCategoriesOrTimings ? (
      <div className="space-y-3 pt-1">
        {categoryItems.length > 0 && (
          <div className="space-y-2">
            <div
              className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider"
              style={{ color: palette.mutedText }}
            >
              <Tag className="w-3 h-3" style={{ color: palette.primaryAccent }} />
              {palette.sectionHeading}
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {categoryItems.map((item, idx) => (
                <div
                  key={`${item}-${idx}`}
                  className="px-3 py-2 rounded-lg border text-xs font-medium truncate"
                  style={{
                    backgroundColor: palette.tileBg,
                    borderColor: palette.tileBorder,
                    color: palette.tileText,
                  }}
                  title={item}
                >
                  {item}
                </div>
              ))}
            </div>
          </div>
        )}

        {highlights?.timings && (
          <div
            className="flex items-center gap-2 text-xs px-3 py-2 rounded-lg border"
            style={{
              backgroundColor: palette.tileBg,
              borderColor: palette.tileBorder,
              color: palette.tileText,
            }}
          >
            <Clock className="w-3.5 h-3.5 shrink-0" style={{ color: palette.primaryAccent }} />
            <span className="truncate">{highlights.timings}</span>
          </div>
        )}
      </div>
    ) : null;

    if (qr.mode === 'REDIRECT_URL') {
      const primaryCheck = validateUrl(qr.redirect.targetUrl, ['https:', 'http:'], true);
      const fallbackCheck = validateUrl(qr.redirect.fallbackUrl, ['https:', 'http:'], true);
      const destination =
        (primaryCheck.valid && primaryCheck.normalized) ||
        (fallbackCheck.valid && fallbackCheck.normalized) ||
        '';

      return (
        <div
          className="min-h-full flex flex-col items-center justify-center py-4 px-3 sm:py-8 sm:px-4 transition-colors"
          style={{ backgroundColor: palette.pageBackground }}
        >
          <div
            className={`w-full max-w-[420px] ${cardRadiusClass} overflow-hidden shadow-2xl border`}
            style={{
              backgroundColor: palette.cardSurface,
              borderColor: palette.cardBorder,
              color: palette.bodyText,
            }}
          >
            {renderModeHeader(
              'TAPZO',
              <ExternalLink className="w-5 h-5" />,
              qr.title,
              isPreviewMode
                ? 'Dynamic Redirect ready. Visitors route automatically on live scan.'
                : 'Your destination link is ready below.'
            )}

            <div className="p-6 space-y-4">
              {renderOptionalOffer}

              <div
                className="p-3.5 rounded-xl border"
                style={{
                  backgroundColor: palette.tileBg,
                  borderColor: palette.tileBorder,
                }}
              >
                <div className="text-[11px] font-medium mb-1" style={{ color: palette.mutedText }}>
                  Live Destination
                </div>
                <div
                  className="font-mono text-xs break-all"
                  style={{ color: palette.tileText }}
                >
                  {destination || 'No valid URL configured'}
                </div>
              </div>

              {destination ? (
                <a
                  href={destination}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`w-full min-h-[46px] inline-flex items-center justify-center gap-2 px-4 py-3 ${btnRadiusClass} text-sm font-semibold border transition-opacity hover:opacity-95 shadow-md`}
                  style={{
                    backgroundColor: palette.primaryButtonBg,
                    color: palette.primaryButtonText,
                    borderColor: palette.primaryButtonBorder,
                  }}
                >
                  {highlights?.ctaLabel?.trim() || 'Open Destination Link'}
                  <ExternalLink className="w-4 h-4" />
                </a>
              ) : (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 shrink-0" />
                  Destination URL is missing or uses an unsupported protocol.
                </div>
              )}

              {fallbackCheck.valid &&
                fallbackCheck.normalized &&
                primaryCheck.normalized !== fallbackCheck.normalized && (
                  <a
                    href={fallbackCheck.normalized}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 ${btnRadiusClass} border text-xs font-medium transition-opacity hover:opacity-90`}
                    style={{
                      backgroundColor: palette.tileBg,
                      borderColor: palette.tileBorder,
                      color: palette.tileText,
                    }}
                  >
                    Open Fallback Link
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </a>
                )}

              {renderOptionalNicheFooter}
            </div>
          </div>
          {footerActions && <div className="w-full max-w-[420px] mt-4">{footerActions}</div>}
        </div>
      );
    }

    if (qr.mode === 'WHATSAPP') {
      const waUrl = buildWhatsAppUrl(qr.whatsapp.phone, qr.whatsapp.message);
      const waBtnBg = isDefaultUntouchedObsidian ? '#059669' : palette.primaryButtonBg;
      const waBtnText = isDefaultUntouchedObsidian ? '#FFFFFF' : palette.primaryButtonText;
      const waBtnBorder = isDefaultUntouchedObsidian ? '#059669' : palette.primaryButtonBorder;

      return (
        <div
          className="min-h-full flex flex-col items-center justify-center py-4 px-3 sm:py-8 sm:px-4 transition-colors"
          style={{ backgroundColor: palette.pageBackground }}
        >
          <div
            className={`w-full max-w-[420px] ${cardRadiusClass} overflow-hidden shadow-2xl border`}
            style={{
              backgroundColor: palette.cardSurface,
              borderColor: palette.cardBorder,
              color: palette.bodyText,
            }}
          >
            {renderModeHeader(
              'TAPZO',
              <MessageCircle className="w-5 h-5" />,
              qr.title,
              `WhatsApp Direct Chat · ${qr.whatsapp.phone || 'Not set'}`
            )}

            <div className="p-6 space-y-4">
              {renderOptionalOffer}

              <div
                className="p-3.5 rounded-xl border flex items-center justify-between gap-2"
                style={{
                  backgroundColor: palette.tileBg,
                  borderColor: palette.tileBorder,
                }}
              >
                <span className="text-xs" style={{ color: palette.mutedText }}>
                  WhatsApp Number
                </span>
                <span className="font-mono text-xs font-medium" style={{ color: palette.tileText }}>
                  {qr.whatsapp.phone || 'Not set'}
                </span>
              </div>

              {qr.whatsapp.message && (
                <div
                  className="p-3.5 rounded-xl border text-xs leading-relaxed"
                  style={{
                    backgroundColor: palette.tileBg,
                    borderColor: palette.tileBorder,
                    color: palette.tileText,
                  }}
                >
                  <div className="font-medium mb-1" style={{ color: palette.mutedText }}>
                    Pre-filled Message
                  </div>
                  “{qr.whatsapp.message}”
                </div>
              )}

              {waUrl ? (
                <a
                  href={waUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`w-full min-h-[46px] inline-flex items-center justify-center gap-2 px-4 py-3 ${btnRadiusClass} text-sm font-semibold border transition-opacity hover:opacity-95 shadow-md`}
                  style={{
                    backgroundColor: waBtnBg,
                    color: waBtnText,
                    borderColor: waBtnBorder,
                  }}
                >
                  {highlights?.ctaLabel?.trim() || 'Continue to WhatsApp Chat'}
                  <ArrowUpRight className="w-4 h-4" />
                </a>
              ) : (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs">
                  Configure a valid WhatsApp phone number to activate this chat link.
                </div>
              )}

              {renderOptionalNicheFooter}
            </div>
          </div>
          {footerActions && <div className="w-full max-w-[420px] mt-4">{footerActions}</div>}
        </div>
      );
    }

    // UPI_PAYMENT
    const resolvedUpiPayee = getUpiPayeeFallback(
      qr.upi.upiId,
      qr.upi.payeeName,
      qr.clientName || qr.title
    );
    const upiUrl = buildUpiUrl(
      qr.upi.upiId,
      qr.upi.payeeName,
      qr.upi.amount,
      qr.upi.note,
      qr.clientName || qr.title
    );
    return (
      <div
        className="min-h-full flex flex-col items-center justify-center py-4 px-3 sm:py-8 sm:px-4 transition-colors"
        style={{ backgroundColor: palette.pageBackground }}
      >
        <div
          className={`w-full max-w-[420px] ${cardRadiusClass} overflow-hidden shadow-2xl border`}
          style={{
            backgroundColor: palette.cardSurface,
            borderColor: palette.cardBorder,
            color: palette.bodyText,
          }}
        >
          {renderModeHeader(
            'TAPZO Pay',
            <Wallet className="w-5 h-5" />,
            qr.upi.payeeName || resolvedUpiPayee || qr.title,
            qr.upi.upiMode === 'direct_upi'
              ? 'Direct UPI Payment URI'
              : 'Instant UPI Payment Link'
          )}

          <div className="p-6 space-y-4">
            {renderOptionalOffer}

            <div
              className="p-4 rounded-xl border space-y-2.5"
              style={{
                backgroundColor: palette.tileBg,
                borderColor: palette.tileBorder,
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs" style={{ color: palette.mutedText }}>
                  UPI ID
                </span>
                <button
                  type="button"
                  onClick={() => handleCopy('upi', qr.upi.upiId)}
                  className="inline-flex items-center gap-1.5 font-mono text-xs font-medium cursor-pointer hover:opacity-80"
                  style={{ color: palette.tileText }}
                >
                  {qr.upi.upiId || 'Not configured'}
                  {copiedKey === 'upi' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" style={{ color: palette.mutedText }} />
                  )}
                </button>
              </div>
              {qr.upi.amount && (
                <div className="flex items-center justify-between text-xs">
                  <span style={{ color: palette.mutedText }}>Amount</span>
                  <span
                    className="font-mono font-semibold tabular-nums"
                    style={{ color: palette.tileText }}
                  >
                    ₹{Number(qr.upi.amount).toFixed(2)}
                  </span>
                </div>
              )}
              {qr.upi.note && (
                <div className="flex items-center justify-between text-xs gap-2">
                  <span style={{ color: palette.mutedText }}>Note</span>
                  <span className="text-right" style={{ color: palette.tileText }}>
                    {qr.upi.note}
                  </span>
                </div>
              )}
            </div>

            {upiUrl ? (
              <>
                <a
                  href={upiUrl}
                  className={`w-full min-h-[46px] inline-flex items-center justify-center gap-2 px-4 py-3 ${btnRadiusClass} text-sm font-semibold border transition-opacity hover:opacity-95 shadow-md`}
                  style={{
                    backgroundColor: palette.primaryButtonBg,
                    color: palette.primaryButtonText,
                    borderColor: palette.primaryButtonBorder,
                  }}
                >
                  {highlights?.ctaLabel?.trim() || 'Pay with UPI App'}
                  <ArrowUpRight className="w-4 h-4" />
                </a>

                {qr.upi.upiMode === 'direct_upi' && (
                  <div
                    className="p-3.5 rounded-xl border space-y-2.5"
                    style={{
                      backgroundColor: palette.tileBg,
                      borderColor: palette.tileBorder,
                    }}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-semibold" style={{ color: palette.tileText }}>
                        Direct UPI QR (upi://pay)
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopy('upi-uri', upiUrl)}
                        className="inline-flex items-center gap-1 cursor-pointer hover:opacity-80"
                        style={{ color: palette.primaryAccent }}
                      >
                        {copiedKey === 'upi-uri' ? (
                          <Check className="w-3 h-3 text-emerald-500" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        {copiedKey === 'upi-uri' ? 'Copied URI' : 'Copy URI'}
                      </button>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="p-1.5 rounded-xl bg-white border border-slate-200 shrink-0">
                        <QRCodeGraphic
                          key={upiUrl}
                          value={upiUrl}
                          customization={qr.customization}
                          qrStyleJson={qr.qr_style_json}
                          size={96}
                          slug={qr.slug}
                          includeSlug={qr.customization.includePermanentSlug}
                        />
                      </div>
                      <div className="flex-1 min-w-0 space-y-2">
                        <div
                          className="font-mono text-[10px] break-all line-clamp-3 opacity-85"
                          style={{ color: palette.mutedText }}
                        >
                          {upiUrl}
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              downloadQRSvg(
                                upiUrl,
                                qr.customization,
                                qr.slug,
                                qr.upi.payeeName || resolvedUpiPayee || qr.title,
                                qr.qr_style_json,
                                { includeSlug: qr.customization.includePermanentSlug !== false }
                              )
                            }
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-medium cursor-pointer hover:opacity-85"
                            style={{
                              borderColor: palette.tileBorder,
                              color: palette.tileText,
                            }}
                          >
                            <Download className="w-3 h-3" />
                            SVG
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              downloadQRPng(
                                upiUrl,
                                qr.customization,
                                qr.slug,
                                1200,
                                qr.upi.payeeName || resolvedUpiPayee || qr.title,
                                qr.qr_style_json,
                                { includeSlug: qr.customization.includePermanentSlug !== false }
                              )
                            }
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-medium cursor-pointer hover:opacity-85"
                            style={{
                              borderColor: palette.tileBorder,
                              color: palette.tileText,
                            }}
                          >
                            <Download className="w-3 h-3" />
                            PNG
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs">
                Enter a valid UPI ID (e.g. name@okaxis) to enable UPI payments.
              </div>
            )}

            {renderOptionalNicheFooter}
          </div>
        </div>
        {footerActions && <div className="w-full max-w-[420px] mt-4">{footerActions}</div>}
      </div>
    );
  }

  // SMART_PROFILE Mode — Customizable Niche & Default Royal Blue Smart Business Card
  const p = qr.profile;
  const palette = resolveSafeCardPalette(p);
  const btnRadiusClass = getButtonRadiusClass(palette.buttonRadius);
  const cardRadiusClass = palette.buttonRadius === 'sharp' ? 'rounded-2xl' : 'rounded-3xl';
  const avatarRadiusClass =
    palette.buttonRadius === 'pill'
      ? 'rounded-full'
      : palette.buttonRadius === 'sharp'
        ? 'rounded-xl'
        : 'rounded-2xl';

  const displayName = p.fullName.trim() || qr.clientName || qr.title || 'TAPZO Member';
  const initials = displayName
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('');

  const telHref = buildTelUrl(p.phone);
  const waHref = buildWhatsAppUrl(
    p.whatsapp || p.phone,
    `Hi ${displayName}, connecting via your TAPZO smart card.`
  );
  const mailHref = buildMailtoUrl(p.email);
  const webCheck = validateUrl(p.website, ['https:', 'http:'], true);
  const webHref = webCheck.valid ? webCheck.normalized : '';
  const upiHref = p.upiId ? buildUpiUrl(p.upiId, displayName) : '';

  const socialItems = [
    {
      key: 'instagram',
      label: 'Instagram',
      url: validateUrl(p.instagram, ['https:', 'http:'], true),
      icon: Instagram,
    },
    {
      key: 'linkedin',
      label: 'LinkedIn',
      url: validateUrl(p.linkedin, ['https:', 'http:'], true),
      icon: Linkedin,
    },
    {
      key: 'youtube',
      label: 'YouTube',
      url: validateUrl(p.youtube, ['https:', 'http:'], true),
      icon: Youtube,
    },
    {
      key: 'maps',
      label: 'Location',
      url: validateUrl(p.googleMaps, ['https:', 'http:'], true),
      icon: MapPin,
    },
  ].filter((item) => item.url.valid && item.url.normalized);

  const highlights = p.nicheHighlights;
  const categoryItems = parseNicheCategoryList(highlights?.categories);
  const hasNicheSection = Boolean(
    highlights?.offerOrHighlight || categoryItems.length > 0 || highlights?.timings
  );

  const hasAvatar = isSafeImageSrc(p.avatarUrl) && !imgError;

  const handleSaveContact = async () => {
    const rawPhone = (p.phone || '').trim();
    if (!rawPhone) {
      setContactCopied(false);
      setContactNotice({
        text: 'No phone number added on this card',
        tone: 'empty',
      });
      window.setTimeout(() => setContactNotice(null), 2600);
      return;
    }

    await copyTextToClipboard(rawPhone);
    setContactCopied(true);
    setContactNotice({
      text: 'Phone number copied — paste in your Contacts app to save',
      tone: 'success',
    });
    window.setTimeout(() => setContactCopied(false), 2000);
    window.setTimeout(() => setContactNotice(null), 3200);
  };

  const iconAccentColor = palette.isLightSurface ? palette.primaryAccent : palette.primaryAccent;
  const whatsappIconColor = palette.isLightSurface ? '#059669' : '#34D399';
  const dividerColor = palette.isLightSurface
    ? 'rgba(15, 23, 42, 0.1)'
    : 'rgba(148, 163, 184, 0.16)';
  const isBoldMood = palette.layoutMood === 'bold';
  const isMinimalMood = palette.layoutMood === 'minimal';

  return (
    <div
      className="min-h-full flex flex-col items-center py-4 px-3 sm:py-8 sm:px-4 transition-colors"
      style={{ backgroundColor: palette.pageBackground }}
    >
      <div
        className={`w-full max-w-[420px] ${cardRadiusClass} overflow-hidden shadow-2xl border`}
        style={{
          backgroundColor: palette.cardSurface,
          borderColor: palette.cardBorder,
          color: palette.bodyText,
        }}
      >
        {/* Top Accent Bar for Bold Editorial Mood */}
        {isBoldMood && (
          <div
            className="h-1.5 w-full"
            style={{ backgroundColor: palette.primaryAccent }}
          />
        )}

        {/* Dynamic Theme Header */}
        <div
          className={`px-6 ${isMinimalMood ? 'pt-5 pb-5' : 'pt-6 pb-7'} relative border-b`}
          style={{
            background: isMinimalMood
              ? palette.headerStart
              : `linear-gradient(135deg, ${palette.headerStart} 0%, ${palette.headerEnd} 100%)`,
            borderColor: palette.headerBorder,
          }}
        >
          <div className="flex items-center justify-between gap-2 mb-5">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-display font-bold tracking-wider uppercase`}
              style={{
                backgroundColor:
                  palette.headerText === '#0F172A'
                    ? 'rgba(15, 23, 42, 0.06)'
                    : 'rgba(255, 255, 255, 0.1)',
                borderColor:
                  palette.headerText === '#0F172A'
                    ? 'rgba(15, 23, 42, 0.14)'
                    : 'rgba(255, 255, 255, 0.2)',
                color: palette.headerText,
              }}
            >
              <span
                className="w-1.5 h-1.5 rounded-full shrink-0"
                style={{ backgroundColor: palette.primaryAccent }}
              />
              {p.company || 'TAPZO'}
            </span>
            <span
              className="font-mono text-[11px] truncate"
              style={{ color: palette.headerSubtext }}
            >
              {qr.slug}
            </span>
          </div>

          <div className="flex items-center gap-4">
            {hasAvatar ? (
              <img
                src={p.avatarUrl}
                alt={displayName}
                referrerPolicy="no-referrer"
                onError={() => setImgError(true)}
                className={`${isBoldMood ? 'w-18 h-18' : 'w-16 h-16'} ${avatarRadiusClass} object-cover border-2 shrink-0 shadow-lg`}
                style={{
                  borderColor: hexWithAlpha(palette.primaryAccent, 0.55),
                  backgroundColor: palette.cardSurface,
                }}
              />
            ) : (
              <div
                className={`${isBoldMood ? 'w-18 h-18' : 'w-16 h-16'} ${avatarRadiusClass} border flex items-center justify-center text-lg font-display font-bold shrink-0 shadow-md`}
                style={{
                  backgroundColor:
                    palette.headerText === '#0F172A'
                      ? 'rgba(15, 23, 42, 0.08)'
                      : 'rgba(15, 23, 42, 0.55)',
                  borderColor: hexWithAlpha(palette.primaryAccent, 0.45),
                  color: palette.headerText,
                }}
              >
                {initials || 'TP'}
              </div>
            )}

            <div className="min-w-0">
              <h1
                className={`${isBoldMood ? 'text-2xl tracking-tight' : 'text-xl'} font-bold font-display leading-tight truncate`}
                style={{ color: palette.headerText }}
              >
                {displayName}
              </h1>
              {p.designation && (
                <p
                  className="text-sm mt-0.5 leading-snug font-medium"
                  style={{ color: palette.headerSubtext }}
                >
                  {p.designation}
                </p>
              )}
              {highlights?.tagline ? (
                <p
                  className="text-xs mt-1 font-medium"
                  style={{ color: palette.headerSubtext }}
                >
                  {highlights.tagline}
                </p>
              ) : p.company ? (
                <p className="text-xs mt-1" style={{ color: palette.headerSubtext }}>
                  {p.company}
                </p>
              ) : null}
            </div>
          </div>

          {p.bio && (
            <p
              className="mt-4 text-xs leading-relaxed"
              style={{ color: palette.headerSubtext }}
            >
              {p.bio}
            </p>
          )}
        </div>

        {/* High-Contrast Action Controls & Optional Niche Showcase */}
        <div className="p-5 space-y-5">
          {p.saveContactVcfEnabled !== false && (
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => void handleSaveContact()}
                className={`w-full min-h-[46px] flex items-center justify-center gap-2 py-3 px-4 ${btnRadiusClass} text-sm font-semibold border transition-opacity hover:opacity-95 cursor-pointer shadow-md`}
                style={{
                  backgroundColor: palette.primaryButtonBg,
                  color: palette.primaryButtonText,
                  borderColor: palette.primaryButtonBorder,
                }}
              >
                {contactCopied ? (
                  <>
                    <Check className="w-4 h-4" />
                    Number Copied!
                  </>
                ) : (
                  <>
                    <UserPlus className="w-4 h-4" />
                    {highlights?.ctaLabel?.trim() || 'Save Contact'}
                  </>
                )}
              </button>

              {contactNotice && (
                <div
                  role="status"
                  aria-live="polite"
                  className="px-3 py-2 rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 text-center"
                  style={{
                    backgroundColor:
                      contactNotice.tone === 'success'
                        ? palette.highlightBg
                        : palette.tileBg,
                    borderColor:
                      contactNotice.tone === 'success'
                        ? palette.highlightBorder
                        : palette.tileBorder,
                    color:
                      contactNotice.tone === 'success'
                        ? palette.highlightText
                        : palette.mutedText,
                  }}
                >
                  {contactNotice.tone === 'success' && (
                    <Check className="w-3.5 h-3.5 shrink-0 text-emerald-500" />
                  )}
                  <span>{contactNotice.text}</span>
                </div>
              )}
            </div>
          )}

          {/* Optional Niche Highlights (Store Collections, Services, Offer, Timings) */}
          {hasNicheSection && (
            <div className="space-y-3">
              {highlights?.offerOrHighlight && (
                <div
                  className={`px-3.5 py-2.5 ${btnRadiusClass} border flex items-start gap-2 text-xs font-medium leading-snug`}
                  style={{
                    backgroundColor: palette.highlightBg,
                    borderColor: palette.highlightBorder,
                    color: palette.highlightText,
                  }}
                >
                  <Sparkles
                    className="w-4 h-4 shrink-0 mt-0.5"
                    style={{ color: palette.primaryAccent }}
                  />
                  <span>{highlights.offerOrHighlight}</span>
                </div>
              )}

              {categoryItems.length > 0 && (
                <div className="space-y-2">
                  <div
                    className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider"
                    style={{ color: palette.mutedText }}
                  >
                    <Tag className="w-3 h-3" style={{ color: palette.primaryAccent }} />
                    {palette.sectionHeading}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {categoryItems.map((item, idx) => (
                      <div
                        key={`${item}-${idx}`}
                        className="px-3 py-2 rounded-lg border text-xs font-medium truncate"
                        style={{
                          backgroundColor: palette.tileBg,
                          borderColor: palette.tileBorder,
                          color: palette.tileText,
                        }}
                        title={item}
                      >
                        {item}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {highlights?.timings && (
                <div
                  className="flex items-center gap-2 text-xs px-3 py-2 rounded-lg border"
                  style={{
                    backgroundColor: palette.tileBg,
                    borderColor: palette.tileBorder,
                    color: palette.tileText,
                  }}
                >
                  <Clock className="w-3.5 h-3.5 shrink-0" style={{ color: palette.primaryAccent }} />
                  <span className="truncate">{highlights.timings}</span>
                </div>
              )}
            </div>
          )}

          {(telHref || waHref || mailHref || webHref) && (
            <div className="grid grid-cols-2 gap-2.5">
              {telHref && (
                <a
                  href={telHref}
                  className={`min-h-[44px] flex items-center gap-2.5 px-3.5 py-2.5 ${btnRadiusClass} border transition-opacity hover:opacity-90`}
                  style={{
                    backgroundColor: palette.tileBg,
                    borderColor: palette.tileBorder,
                    color: palette.tileText,
                  }}
                >
                  <Phone className="w-4 h-4 shrink-0" style={{ color: iconAccentColor }} />
                  <span className="text-xs font-medium truncate">Call</span>
                </a>
              )}
              {waHref && (
                <a
                  href={waHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`min-h-[44px] flex items-center gap-2.5 px-3.5 py-2.5 ${btnRadiusClass} border transition-opacity hover:opacity-90`}
                  style={{
                    backgroundColor: palette.tileBg,
                    borderColor: palette.tileBorder,
                    color: palette.tileText,
                  }}
                >
                  <MessageCircle
                    className="w-4 h-4 shrink-0"
                    style={{ color: whatsappIconColor }}
                  />
                  <span className="text-xs font-medium truncate">WhatsApp</span>
                </a>
              )}
              {mailHref && (
                <a
                  href={mailHref}
                  className={`min-h-[44px] flex items-center gap-2.5 px-3.5 py-2.5 ${btnRadiusClass} border transition-opacity hover:opacity-90`}
                  style={{
                    backgroundColor: palette.tileBg,
                    borderColor: palette.tileBorder,
                    color: palette.tileText,
                  }}
                >
                  <Mail className="w-4 h-4 shrink-0" style={{ color: iconAccentColor }} />
                  <span className="text-xs font-medium truncate">Email</span>
                </a>
              )}
              {webHref && (
                <a
                  href={webHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`min-h-[44px] flex items-center gap-2.5 px-3.5 py-2.5 ${btnRadiusClass} border transition-opacity hover:opacity-90`}
                  style={{
                    backgroundColor: palette.tileBg,
                    borderColor: palette.tileBorder,
                    color: palette.tileText,
                  }}
                >
                  <Globe className="w-4 h-4 shrink-0" style={{ color: iconAccentColor }} />
                  <span className="text-xs font-medium truncate">Website</span>
                </a>
              )}
            </div>
          )}

          {(p.phone || p.email || p.website || p.upiId) && (
            <div className="pt-4 space-y-2.5 border-t" style={{ borderColor: dividerColor }}>
              {p.phone && (
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span style={{ color: palette.mutedText }}>Phone</span>
                  <button
                    type="button"
                    onClick={() => handleCopy('phone', p.phone)}
                    className="inline-flex items-center gap-1.5 font-mono cursor-pointer hover:opacity-80"
                    style={{ color: palette.bodyText }}
                  >
                    {p.phone}
                    {copiedKey === 'phone' ? (
                      <Check className="w-3 h-3 text-emerald-500" />
                    ) : (
                      <Copy className="w-3 h-3" style={{ color: palette.mutedText }} />
                    )}
                  </button>
                </div>
              )}
              {p.email && (
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span style={{ color: palette.mutedText }}>Email</span>
                  <button
                    type="button"
                    onClick={() => handleCopy('email', p.email)}
                    className="inline-flex items-center gap-1.5 truncate max-w-[230px] cursor-pointer hover:opacity-80"
                    style={{ color: palette.bodyText }}
                  >
                    <span className="truncate">{p.email}</span>
                    {copiedKey === 'email' ? (
                      <Check className="w-3 h-3 text-emerald-500 shrink-0" />
                    ) : (
                      <Copy className="w-3 h-3 shrink-0" style={{ color: palette.mutedText }} />
                    )}
                  </button>
                </div>
              )}
              {p.upiId && (
                <div className="flex items-center justify-between gap-2 text-xs pt-1">
                  <span style={{ color: palette.mutedText }}>UPI ID</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleCopy('upi', p.upiId)}
                      className="inline-flex items-center gap-1 font-mono cursor-pointer hover:opacity-80"
                      style={{ color: palette.bodyText }}
                    >
                      {p.upiId}
                      {copiedKey === 'upi' ? (
                        <Check className="w-3 h-3 text-emerald-500" />
                      ) : (
                        <Copy className="w-3 h-3" style={{ color: palette.mutedText }} />
                      )}
                    </button>
                    {upiHref && (
                      <a
                        href={upiHref}
                        className="px-2.5 py-1 rounded-md border font-medium text-[11px] transition-opacity hover:opacity-90"
                        style={{
                          backgroundColor: palette.highlightBg,
                          borderColor: palette.highlightBorder,
                          color: palette.highlightText,
                        }}
                      >
                        Pay
                      </a>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {socialItems.length > 0 && (
            <div className="pt-4 border-t" style={{ borderColor: dividerColor }}>
              <div
                className="text-xs font-medium mb-2.5"
                style={{ color: palette.mutedText }}
              >
                Connect
              </div>
              <div className="grid grid-cols-2 gap-2">
                {socialItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <a
                      key={item.key}
                      href={item.url.normalized}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`min-h-[42px] flex items-center justify-between px-3 py-2 ${btnRadiusClass} border text-xs font-medium transition-opacity hover:opacity-90`}
                      style={{
                        backgroundColor: palette.tileBg,
                        borderColor: palette.tileBorder,
                        color: palette.tileText,
                      }}
                    >
                      <span className="flex items-center gap-2 truncate">
                        <Icon
                          className="w-3.5 h-3.5 shrink-0"
                          style={{ color: palette.primaryAccent }}
                        />
                        {item.label}
                      </span>
                      <ArrowUpRight
                        className="w-3.5 h-3.5 shrink-0"
                        style={{ color: palette.mutedText }}
                      />
                    </a>
                  );
                })}
              </div>
            </div>
          )}

          <div
            className="pt-3 border-t flex items-center justify-between text-[11px]"
            style={{ borderColor: dividerColor, color: palette.mutedText }}
          >
            <button
              type="button"
              onClick={() => void handleSaveContact()}
              className="inline-flex items-center gap-1 hover:opacity-80 transition-opacity cursor-pointer"
            >
              <Copy className="w-3 h-3" />
              Copy Number
            </button>
            <span className="inline-flex items-center gap-1.5 font-display font-semibold">
              <span
                className="px-1.5 py-0.5 rounded border text-[10px] tracking-wider"
                style={{
                  backgroundColor: palette.tileBg,
                  borderColor: palette.tileBorder,
                  color: palette.tileText,
                }}
              >
                TAPZO
              </span>
              Smart Card
            </span>
          </div>
        </div>
      </div>
      {footerActions && <div className="w-full max-w-[420px] mt-4">{footerActions}</div>}
    </div>
  );
};
