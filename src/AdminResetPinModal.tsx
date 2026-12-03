import React, { useEffect, useState } from 'react';
import { AlertCircle, Dices, KeyRound, Loader2, ShieldCheck, X } from 'lucide-react';
import { DynamicQR } from '../types/qr';
import { generateRandomFourDigitPin, isValidFourDigitPin } from '../utils/pinAuth';

interface AdminResetPinModalProps {
  qr: DynamicQR | null;
  onClose: () => void;
  onSavePin: (qrId: string, newPin: string) => Promise<void>;
}

export const AdminResetPinModal: React.FC<AdminResetPinModalProps> = ({
  qr,
  onClose,
  onSavePin,
}) => {
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (qr) {
      setPin('');
      setError(null);
      setIsSaving(false);
    }
  }, [qr]);

  if (!qr) return null;

  const hasExistingPin = Boolean(qr.clientSignIn?.pinHash);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;

    const cleanPin = pin.trim();
    if (!isValidFourDigitPin(cleanPin)) {
      setError('Enter a valid 4-digit numeric PIN (0000–9999).');
      return;
    }

    setError(null);
    setIsSaving(true);
    try {
      await onSavePin(qr.id, cleanPin);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to save 4-digit PIN in Supabase.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-reset-pin-title"
    >
      <div className="w-full max-w-md bg-[#111827] border border-blue-500/35 rounded-2xl shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-800 bg-[#0B0F19] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#2563EB]/20 border border-blue-500/35 text-[#60A5FA] flex items-center justify-center shrink-0">
              <KeyRound className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="admin-reset-pin-title"
                className="text-sm font-bold text-white font-display truncate"
              >
                {hasExistingPin ? 'Reset Client 4-Digit PIN' : 'Set Client 4-Digit PIN'}
              </h2>
              <p className="text-[11px] text-slate-400 font-mono truncate">{qr.slug}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close PIN modal"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="p-5 space-y-4">
          <div className="rounded-xl bg-[#060911] border border-slate-800 p-3.5 space-y-1 text-xs">
            <div className="font-semibold text-white truncate">{qr.title}</div>
            <div className="text-slate-400">
              Client: <span className="text-slate-200">{qr.clientName || 'Unassigned'}</span>
            </div>
            {qr.clientSignIn && (qr.clientSignIn.whatsapp || qr.clientSignIn.email) && (
              <div className="font-mono text-[11px] text-[#60A5FA] truncate">
                {[qr.clientSignIn.whatsapp, qr.clientSignIn.email].filter(Boolean).join(' · ')}
              </div>
            )}
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="admin-new-pin"
                className="text-xs font-medium text-slate-200"
              >
                New 4-Digit PIN *
              </label>
              <button
                type="button"
                onClick={() => {
                  setPin(generateRandomFourDigitPin());
                  setError(null);
                }}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-[#60A5FA] hover:text-white cursor-pointer"
              >
                <Dices className="w-3.5 h-3.5" />
                Generate Random PIN
              </button>
            </div>
            <input
              id="admin-new-pin"
              type="text"
              inputMode="numeric"
              maxLength={4}
              value={pin}
              onChange={(e) => {
                const digitsOnly = e.target.value.replace(/\D/g, '').slice(0, 4);
                setPin(digitsOnly);
                if (error) setError(null);
              }}
              placeholder="e.g., 4829"
              required
              className="w-full px-3.5 py-2.5 text-base tracking-[0.35em] font-mono text-center bg-[#060911] border border-slate-800 rounded-xl text-white placeholder:text-slate-500 placeholder:tracking-normal focus:outline-none focus:border-[#3B82F6]"
            />
            <p className="text-[11px] text-slate-400 mt-1.5 leading-relaxed">
              Stored securely as a salted SHA-256 hash in Supabase and synced across all cards
              linked to this client profile. Share the new 4-digit PIN privately with your client.
            </p>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/35 text-rose-300 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="px-4 py-2 text-xs font-semibold rounded-xl border border-slate-700 text-slate-300 hover:text-white cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white cursor-pointer disabled:opacity-60"
            >
              {isSaving ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Saving PIN...
                </>
              ) : (
                <>
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Save 4-Digit PIN
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
