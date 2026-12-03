import React, { useEffect, useState } from 'react';
import {
  ArrowUpRight,
  Check,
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
import { CardTheme, DynamicQR } from '../types/qr';
import {
  buildMailtoUrl,
  buildTelUrl,
  buildUpiUrl,
  buildWhatsAppUrl,
  downloadVCard,
  isSafeImageSrc,
  validateUrl,
} from '../utils/validation';

interface SmartCardRendererProps {
  qr: DynamicQR | null | undefined;
  slug: string;
  isPreviewMode?: boolean;
  footerActions?: React.ReactNode;
}

const THEME_CONFIG: Record<
  CardTheme,
  {
    headerBg: string;
    headerText: string;
    headerSub: string;
    primaryBtn: string;
    accentText: string;
  }
> = {
  obsidian: {
    headerBg: 'bg-gradient-to-br from-[#060911] via-[#0B1530] to-[#1D4ED8]',
    headerText: 'text-white',
    headerSub: 'text-blue-100/85',
    primaryBtn: 'bg-[#2563EB] hover:bg-[#1D4ED8] text-white shadow-lg shadow-blue-600/25',
    accentText: 'text-[#60A5FA]',
  },
  indigo: {
    headerBg: 'bg-gradient-to-br from-[#0F172A] via-[#1E3A8A] to-[#2563EB]',
    headerText: 'text-white',
    headerSub: 'text-blue-100/90',
    primaryBtn: 'bg-[#1D4ED8] hover:bg-blue-600 text-white shadow-lg shadow-blue-700/25',
    accentText: 'text-[#60A5FA]',
  },
  emerald: {
    headerBg: 'bg-gradient-to-br from-[#060911] via-[#064E3B] to-[#047857]',
    headerText: 'text-white',
    headerSub: 'text-emerald-100/85',
    primaryBtn: 'bg-emerald-600 hover:bg-emerald-500 text-white',
    accentText: 'text-emerald-400',
  },
  ivory: {
    headerBg: 'bg-gradient-to-br from-[#0B0F19] via-[#1E293B] to-[#0F172A]',
    headerText: 'text-white',
    headerSub: 'text-slate-300',
    primaryBtn: 'bg-[#2563EB] hover:bg-[#1D4ED8] text-white',
    accentText: 'text-[#60A5FA]',
  },
};

export const SmartCardRenderer: React.FC<SmartCardRendererProps> = ({
  qr,
  slug,
  isPreviewMode = false,
  footerActions,
}) => {
  const [imgError, setImgError] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [vcfSaved, setVcfSaved] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [qr?.profile?.avatarUrl]);

  const handleCopy = (label: string, value: string) => {
    if (!value) return;
    navigator.clipboard?.writeText(value);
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

  if (qr.mode === 'REDIRECT_URL') {
    const primaryCheck = validateUrl(qr.redirect.targetUrl, ['https:', 'http:'], true);
    const fallbackCheck = validateUrl(qr.redirect.fallbackUrl, ['https:', 'http:'], true);
    const destination =
      (primaryCheck.valid && primaryCheck.normalized) ||
      (fallbackCheck.valid && fallbackCheck.normalized) ||
      '';

    return (
      <div className="min-h-full bg-[#060911] flex flex-col items-center justify-center p-5">
        <div className="w-full max-w-md bg-[#111827] border border-blue-500/25 rounded-2xl p-7">
          <div className="flex items-center justify-between mb-6 pb-4 border-b border-slate-800">
            <div className="flex items-center gap-2 font-display font-bold text-white text-sm">
              <span className="w-6 h-6 rounded-md bg-gradient-to-br from-[#2563EB] to-[#1D4ED8] text-white flex items-center justify-center text-xs font-extrabold">
                T
              </span>
              TAPZO
            </div>
            <span className="font-mono text-xs text-[#60A5FA]">{qr.slug}</span>
          </div>

          <h2 className="text-lg font-bold text-white font-display">{qr.title}</h2>
          <p className="text-sm text-slate-400 mt-1">
            {isPreviewMode
              ? 'Dynamic Redirect ready. In a live browser scan, visitors route automatically to the link below.'
              : 'Your destination link is ready below.'}
          </p>

          <div className="mt-5 p-3.5 rounded-xl bg-[#060911] border border-slate-800">
            <div className="text-xs font-medium text-slate-500 mb-1">Live Destination</div>
            <div className="font-mono text-xs text-slate-200 break-all">
              {destination || 'No valid URL configured'}
            </div>
          </div>

          {destination ? (
            <a
              href={destination}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-5 w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-semibold transition-colors"
            >
              Open Destination Link
              <ExternalLink className="w-4 h-4" />
            </a>
          ) : (
            <div className="mt-5 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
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
                className="mt-2.5 w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-700 hover:bg-slate-800 text-slate-300 text-xs font-medium transition-colors"
              >
                Open Fallback Link
                <ArrowUpRight className="w-3.5 h-3.5" />
              </a>
            )}
        </div>
        {footerActions && <div className="w-full max-w-md mt-4">{footerActions}</div>}
      </div>
    );
  }

  if (qr.mode === 'WHATSAPP') {
    const waUrl = buildWhatsAppUrl(qr.whatsapp.phone, qr.whatsapp.message);
    return (
      <div className="min-h-full bg-[#060911] flex flex-col items-center justify-center p-5">
        <div className="w-full max-w-md bg-[#111827] border border-blue-500/25 rounded-2xl p-7">
          <div className="flex items-center justify-between mb-6 pb-4 border-b border-slate-800">
            <div className="flex items-center gap-2 font-display font-bold text-white text-sm">
              <span className="w-6 h-6 rounded-md bg-gradient-to-br from-[#2563EB] to-[#1D4ED8] text-white flex items-center justify-center text-xs font-extrabold">
                T
              </span>
              TAPZO
            </div>
            <span className="font-mono text-xs text-[#60A5FA]">{qr.slug}</span>
          </div>

          <div className="w-11 h-11 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center mb-4">
            <MessageCircle className="w-5 h-5" />
          </div>
          <h2 className="text-lg font-bold text-white font-display">{qr.title}</h2>
          <p className="text-sm text-slate-400 mt-1">
            WhatsApp Direct Chat ·{' '}
            <span className="font-mono text-slate-200">{qr.whatsapp.phone || 'Not set'}</span>
          </p>

          {qr.whatsapp.message && (
            <div className="mt-4 p-3.5 rounded-xl bg-[#060911] border border-slate-800 text-xs text-slate-300 leading-relaxed">
              <div className="text-slate-500 font-medium mb-1">Pre-filled Message</div>
              “{qr.whatsapp.message}”
            </div>
          )}

          {waUrl ? (
            <a
              href={waUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-5 w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold transition-colors"
            >
              Continue to WhatsApp Chat
              <ArrowUpRight className="w-4 h-4" />
            </a>
          ) : (
            <div className="mt-5 p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs">
              Configure a valid WhatsApp phone number to activate this chat link.
            </div>
          )}
        </div>
        {footerActions && <div className="w-full max-w-md mt-4">{footerActions}</div>}
      </div>
    );
  }

  if (qr.mode === 'UPI_PAYMENT') {
    const upiUrl = buildUpiUrl(qr.upi.upiId, qr.upi.payeeName, qr.upi.amount, qr.upi.note);
    return (
      <div className="min-h-full bg-[#060911] flex flex-col items-center justify-center p-5">
        <div className="w-full max-w-md bg-[#111827] border border-blue-500/25 rounded-2xl p-7">
          <div className="flex items-center justify-between mb-6 pb-4 border-b border-slate-800">
            <div className="flex items-center gap-2 font-display font-bold text-white text-sm">
              <span className="w-6 h-6 rounded-md bg-gradient-to-br from-[#2563EB] to-[#1D4ED8] text-white flex items-center justify-center text-xs font-extrabold">
                T
              </span>
              TAPZO Pay
            </div>
            <span className="font-mono text-xs text-[#60A5FA]">{qr.slug}</span>
          </div>

          <div className="w-11 h-11 rounded-xl bg-[#2563EB]/15 border border-blue-500/30 text-[#60A5FA] flex items-center justify-center mb-4">
            <Wallet className="w-5 h-5" />
          </div>

          <h2 className="text-lg font-bold text-white font-display">
            {qr.upi.payeeName || qr.title}
          </h2>
          <p className="text-sm text-slate-400 mt-1">Instant UPI Payment Link</p>

          <div className="mt-4 p-4 rounded-xl bg-[#060911] border border-slate-800 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-slate-500">UPI ID</span>
              <button
                type="button"
                onClick={() => handleCopy('upi', qr.upi.upiId)}
                className="inline-flex items-center gap-1.5 font-mono text-xs font-medium text-slate-200 hover:text-[#60A5FA] cursor-pointer"
              >
                {qr.upi.upiId || 'Not configured'}
                {copiedKey === 'upi' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-slate-500" />
                )}
              </button>
            </div>
            {qr.upi.amount && (
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500">Amount</span>
                <span className="font-mono font-semibold text-white tabular-nums">
                  ₹{Number(qr.upi.amount).toFixed(2)}
                </span>
              </div>
            )}
            {qr.upi.note && (
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500">Note</span>
                <span className="text-slate-300">{qr.upi.note}</span>
              </div>
            )}
          </div>

          {upiUrl ? (
            <a
              href={upiUrl}
              className="mt-5 w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-semibold transition-colors"
            >
              Pay with UPI App
              <ArrowUpRight className="w-4 h-4" />
            </a>
          ) : (
            <div className="mt-5 p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs">
              Enter a valid UPI ID (e.g. name@okaxis) to enable UPI payments.
            </div>
          )}
        </div>
        {footerActions && <div className="w-full max-w-md mt-4">{footerActions}</div>}
      </div>
    );
  }

  // SMART_PROFILE Mode — Luxury Black + Royal Blue Smart Business Card
  const p = qr.profile;
  const theme = THEME_CONFIG[p.cardTheme || 'obsidian'];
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

  const hasAvatar = isSafeImageSrc(p.avatarUrl) && !imgError;

  const handleSaveContact = () => {
    downloadVCard(p, qr.slug);
    setVcfSaved(true);
    setTimeout(() => setVcfSaved(false), 2200);
  };

  return (
    <div className="min-h-full bg-[#060911] flex flex-col items-center py-4 px-3 sm:py-8 sm:px-4">
      <div className="w-full max-w-[420px] bg-[#111827] border border-blue-500/30 rounded-3xl overflow-hidden shadow-2xl shadow-blue-950/50">
        {/* Sleek Dark Obsidian + Royal Blue Gradient Header */}
        <div className={`${theme.headerBg} px-6 pt-6 pb-7 relative border-b border-blue-400/20`}>
          <div className="flex items-center justify-between mb-6">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white/10 border border-white/20 backdrop-blur-xs text-[11px] font-display font-bold tracking-wider uppercase text-white">
              <span className="w-1.5 h-1.5 rounded-full bg-[#60A5FA]" />
              {p.company || 'TAPZO'}
            </span>
            <span className="font-mono text-[11px] text-blue-200/80">{qr.slug}</span>
          </div>

          <div className="flex items-center gap-4">
            {hasAvatar ? (
              <img
                src={p.avatarUrl}
                alt={displayName}
                referrerPolicy="no-referrer"
                onError={() => setImgError(true)}
                className="w-16 h-16 rounded-2xl object-cover border-2 border-blue-400/40 shrink-0 bg-slate-900 shadow-lg"
              />
            ) : (
              <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-slate-800 to-slate-900 border border-blue-400/30 flex items-center justify-center text-lg font-display font-bold text-white shrink-0">
                {initials || 'TP'}
              </div>
            )}

            <div className="min-w-0">
              <h1 className={`text-xl font-bold font-display leading-tight truncate ${theme.headerText}`}>
                {displayName}
              </h1>
              {p.designation && (
                <p className={`text-sm mt-0.5 leading-snug ${theme.headerSub}`}>
                  {p.designation}
                </p>
              )}
              {p.company && (
                <p className="text-xs mt-1 text-blue-200/70">{p.company}</p>
              )}
            </div>
          </div>

          {p.bio && (
            <p className="mt-4 text-xs leading-relaxed text-slate-200/90">{p.bio}</p>
          )}
        </div>

        {/* High-Contrast Action Controls */}
        <div className="p-5 space-y-5">
          {p.saveContactVcfEnabled !== false && (
            <button
              type="button"
              onClick={handleSaveContact}
              className={`w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl text-sm font-semibold transition-colors cursor-pointer ${theme.primaryBtn}`}
            >
              {vcfSaved ? (
                <>
                  <Check className="w-4 h-4" />
                  Contact File (.vcf) Downloaded
                </>
              ) : (
                <>
                  <UserPlus className="w-4 h-4" />
                  Save Contact (.vcf)
                </>
              )}
            </button>
          )}

          <div className="grid grid-cols-2 gap-2.5">
            {telHref && (
              <a
                href={telHref}
                className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-[#0B0F19] border border-slate-800 hover:border-blue-500/40 transition-colors text-slate-100"
              >
                <Phone className={`w-4 h-4 shrink-0 ${theme.accentText}`} />
                <span className="text-xs font-medium truncate">Call</span>
              </a>
            )}
            {waHref && (
              <a
                href={waHref}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-[#0B0F19] border border-slate-800 hover:border-emerald-500/40 transition-colors text-slate-100"
              >
                <MessageCircle className="w-4 h-4 shrink-0 text-emerald-400" />
                <span className="text-xs font-medium truncate">WhatsApp</span>
              </a>
            )}
            {mailHref && (
              <a
                href={mailHref}
                className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-[#0B0F19] border border-slate-800 hover:border-blue-500/40 transition-colors text-slate-100"
              >
                <Mail className={`w-4 h-4 shrink-0 ${theme.accentText}`} />
                <span className="text-xs font-medium truncate">Email</span>
              </a>
            )}
            {webHref && (
              <a
                href={webHref}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-[#0B0F19] border border-slate-800 hover:border-blue-500/40 transition-colors text-slate-100"
              >
                <Globe className={`w-4 h-4 shrink-0 ${theme.accentText}`} />
                <span className="text-xs font-medium truncate">Website</span>
              </a>
            )}
          </div>

          {(p.phone || p.email || p.website || p.upiId) && (
            <div className="border-t border-slate-800 pt-4 space-y-2.5">
              {p.phone && (
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-slate-400">Phone</span>
                  <button
                    type="button"
                    onClick={() => handleCopy('phone', p.phone)}
                    className="inline-flex items-center gap-1.5 font-mono text-slate-200 hover:text-[#60A5FA] cursor-pointer"
                  >
                    {p.phone}
                    {copiedKey === 'phone' ? (
                      <Check className="w-3 h-3 text-emerald-400" />
                    ) : (
                      <Copy className="w-3 h-3 text-slate-500" />
                    )}
                  </button>
                </div>
              )}
              {p.email && (
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-slate-400">Email</span>
                  <button
                    type="button"
                    onClick={() => handleCopy('email', p.email)}
                    className="inline-flex items-center gap-1.5 text-slate-200 hover:text-[#60A5FA] truncate max-w-[230px] cursor-pointer"
                  >
                    <span className="truncate">{p.email}</span>
                    {copiedKey === 'email' ? (
                      <Check className="w-3 h-3 text-emerald-400 shrink-0" />
                    ) : (
                      <Copy className="w-3 h-3 text-slate-500 shrink-0" />
                    )}
                  </button>
                </div>
              )}
              {p.upiId && (
                <div className="flex items-center justify-between gap-2 text-xs pt-1">
                  <span className="text-slate-400">UPI ID</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleCopy('upi', p.upiId)}
                      className="inline-flex items-center gap-1 font-mono text-slate-200 hover:text-[#60A5FA] cursor-pointer"
                    >
                      {p.upiId}
                      {copiedKey === 'upi' ? (
                        <Check className="w-3 h-3 text-emerald-400" />
                      ) : (
                        <Copy className="w-3 h-3 text-slate-500" />
                      )}
                    </button>
                    {upiHref && (
                      <a
                        href={upiHref}
                        className="px-2.5 py-1 rounded-md bg-[#2563EB]/20 border border-blue-500/30 text-[#60A5FA] hover:bg-[#2563EB]/30 font-medium text-[11px] transition-colors"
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
            <div className="border-t border-slate-800 pt-4">
              <div className="text-xs font-medium text-slate-400 mb-2.5">Connect</div>
              <div className="grid grid-cols-2 gap-2">
                {socialItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <a
                      key={item.key}
                      href={item.url.normalized}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between px-3 py-2 rounded-xl bg-[#0B0F19] hover:border-blue-500/40 border border-slate-800 text-slate-200 text-xs font-medium transition-colors"
                    >
                      <span className="flex items-center gap-2 truncate">
                        <Icon className="w-3.5 h-3.5 text-[#60A5FA] shrink-0" />
                        {item.label}
                      </span>
                      <ArrowUpRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    </a>
                  );
                })}
              </div>
            </div>
          )}

          <div className="pt-3 border-t border-slate-800 flex items-center justify-between text-[11px] text-slate-500">
            <button
              type="button"
              onClick={handleSaveContact}
              className="inline-flex items-center gap-1 hover:text-slate-300 transition-colors cursor-pointer"
            >
              <Download className="w-3 h-3" />
              vCard 3.0
            </button>
            <span className="inline-flex items-center gap-1.5 font-display font-semibold text-slate-400">
              <span className="px-1.5 py-0.5 rounded bg-gradient-to-r from-slate-800 to-slate-700 border border-slate-600 text-[10px] text-slate-200 tracking-wider">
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
