import React, { useEffect, useState } from 'react';
import { AlertCircle, KeyRound, Mail, MessageCircle, X } from 'lucide-react';
import { qrService } from '../services/qrService';
import { buildPinResetWhatsAppUrl } from '../utils/pinAuth';
import { isValidEmail, isValidPhone, normalizePhoneNumber } from '../utils/validation';

interface ForgotPinPanelProps {
  slug?: string;
  initialWhatsapp?: string;
  initialEmail?: string;
  onClose?: () => void;
}

export const ForgotPinPanel: React.FC<ForgotPinPanelProps> = ({
  slug,
  initialWhatsapp = '',
  initialEmail = '',
  onClose,
}) => {
  const [whatsapp, setWhatsapp] = useState(initialWhatsapp);
  const [email, setEmail] = useState(initialEmail);
  const [adminWhatsapp, setAdminWhatsapp] = useState('');
  const [loadingAdmin, setLoadingAdmin] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [readyUrl, setReadyUrl] = useState<string>('');

  useEffect(() => {
    let active = true;
    qrService
      .getPublicRenewalSettings()
      .then((s) => {
        if (active) setAdminWhatsapp(s.adminWhatsapp || '');
      })
      .catch(() => {
        // Keep empty if unreachable
      })
      .finally(() => {
        if (active) setLoadingAdmin(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handlePrepareRequest = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setReadyUrl('');

    const rawWa = whatsapp.trim();
    const normWa = rawWa ? normalizePhoneNumber(rawWa) : '';
    const cleanEmail = email.trim().toLowerCase();

    if (!rawWa || !isValidPhone(normWa)) {
      setError('Enter your registered WhatsApp Number (7–15 digits with country code).');
      return;
    }
    if (!cleanEmail || !isValidEmail(cleanEmail)) {
      setError('Enter your registered Email address.');
      return;
    }
    if (!adminWhatsapp.trim()) {
      setError(
        'Admin WhatsApp support number is not configured yet. Please reach out directly to your TAPZO issuer.'
      );
      return;
    }

    const url = buildPinResetWhatsAppUrl(adminWhatsapp, normWa, cleanEmail, slug);
    if (!url) {
      setError('Unable to prepare WhatsApp reset request right now.');
      return;
    }
    setReadyUrl(url);
  };

  return (
    <div className="rounded-2xl bg-[#060911] border border-blue-500/30 p-4 space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-[#2563EB]/20 border border-blue-500/35 text-[#60A5FA] flex items-center justify-center shrink-0">
            <KeyRound className="w-3.5 h-3.5" />
          </div>
          <div>
            <h3 className="text-xs font-bold text-white font-display">
              Forgot Your 4-Digit PIN?
            </h3>
            <p className="text-[11px] text-slate-400">
              Send a pre-filled WhatsApp PIN reset request to the TAPZO admin.
            </p>
          </div>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Forgot PIN panel"
            className="p-1 rounded-lg text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      <form onSubmit={handlePrepareRequest} noValidate className="space-y-3">
        <div>
          <label
            htmlFor="forgot-wa"
            className="flex items-center gap-1.5 text-[11px] font-medium text-slate-300 mb-1"
          >
            <MessageCircle className="w-3 h-3 text-emerald-400" />
            Registered WhatsApp Number *
          </label>
          <input
            id="forgot-wa"
            type="tel"
            value={whatsapp}
            onChange={(e) => {
              setWhatsapp(e.target.value);
              setError(null);
              setReadyUrl('');
            }}
            onBlur={() => {
              if (!whatsapp.trim()) return;
              const norm = normalizePhoneNumber(whatsapp);
              if (norm) setWhatsapp(norm);
            }}
            placeholder="+91 98201 44510"
            required
            className="w-full px-3 py-2 text-xs bg-[#0B0F19] border border-slate-800 rounded-lg text-white font-mono placeholder:text-slate-500 focus:outline-none focus:border-[#3B82F6]"
          />
        </div>

        <div>
          <label
            htmlFor="forgot-email"
            className="flex items-center gap-1.5 text-[11px] font-medium text-slate-300 mb-1"
          >
            <Mail className="w-3 h-3 text-[#60A5FA]" />
            Registered Email *
          </label>
          <input
            id="forgot-email"
            type="email"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              setError(null);
              setReadyUrl('');
            }}
            placeholder="name@company.com"
            required
            className="w-full px-3 py-2 text-xs bg-[#0B0F19] border border-slate-800 rounded-lg text-white placeholder:text-slate-500 focus:outline-none focus:border-[#3B82F6]"
          />
        </div>

        {error && (
          <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/35 text-rose-300 text-[11px] flex items-start gap-2">
            <AlertCircle className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {readyUrl ? (
          <a
            href={readyUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            Open WhatsApp PIN Reset Request
          </a>
        ) : (
          <button
            type="submit"
            disabled={loadingAdmin}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            {loadingAdmin ? 'Checking Admin Contact...' : 'Prepare WhatsApp Reset Request'}
          </button>
        )}
      </form>
    </div>
  );
};
