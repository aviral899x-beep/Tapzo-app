import React, { useEffect, useState } from 'react';
import { Calendar, Loader2, X } from 'lucide-react';
import { DynamicQR, RenewalPlanKey } from '../types/qr';
import { formatExpiryDate, getQrCardDisplayName, RENEWAL_PLANS } from '../utils/subscription';

interface CustomValidityModalProps {
  qr: DynamicQR | null;
  onClose: () => void;
  onSaveValidity: (
    qrId: string,
    spec: {
      planKey?: RenewalPlanKey;
      months?: number;
      days?: number;
      customDateIso?: string;
    }
  ) => Promise<void>;
}

export const CustomValidityModal: React.FC<CustomValidityModalProps> = ({
  qr,
  onClose,
  onSaveValidity,
}) => {
  const [mode, setMode] = useState<'duration' | 'date'>('duration');
  const [amount, setAmount] = useState<number>(3);
  const [unit, setUnit] = useState<'months' | 'days'>('months');
  const [customDate, setCustomDate] = useState<string>(() => {
    const d = new Date();
    d.setMonth(d.getMonth() + 6);
    return d.toISOString().slice(0, 10);
  });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!qr) return;
    setError(null);
    setMode('duration');
    setAmount(3);
    setUnit('months');
    if (qr.expiresAt && !Number.isNaN(new Date(qr.expiresAt).getTime())) {
      setCustomDate(new Date(qr.expiresAt).toISOString().slice(0, 10));
    } else {
      const d = new Date();
      d.setMonth(d.getMonth() + 6);
      setCustomDate(d.toISOString().slice(0, 10));
    }
  }, [qr]);

  if (!qr) return null;

  const handleApply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;

    if (mode === 'duration') {
      if (!Number.isFinite(amount) || amount < 1) {
        setError('Enter a duration of at least 1 day or month.');
        return;
      }
      setError(null);
      setSaving(true);
      try {
        await onSaveValidity(
          qr.id,
          unit === 'months' ? { months: Math.round(amount) } : { days: Math.round(amount) }
        );
        onClose();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to update validity.');
      } finally {
        setSaving(false);
      }
      return;
    }

    if (!customDate) {
      setError('Select an expiry date.');
      return;
    }

    setError(null);
    setSaving(true);
    try {
      await onSaveValidity(qr.id, { customDateIso: customDate });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update expiry date.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
    >
      <form
        onSubmit={handleApply}
        className="bg-[#111827] border border-blue-500/30 rounded-2xl w-full max-w-md p-6 shadow-2xl space-y-5"
      >
        <div className="flex items-start justify-between gap-4 pb-3 border-b border-slate-800">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#2563EB]/20 border border-blue-500/30 text-[#60A5FA] flex items-center justify-center shrink-0">
              <Calendar className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold text-white font-display truncate">
                Custom Validity
              </h3>
              <p className="text-xs text-slate-400 truncate">
                {getQrCardDisplayName(qr)} · {qr.slug}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="text-xs text-slate-300 bg-[#060911] border border-slate-800 rounded-xl px-3.5 py-2.5 flex items-center justify-between">
          <span className="text-slate-400">Current Expiry</span>
          <span className="font-mono text-white tabular-nums">
            {qr.expiresAt ? formatExpiryDate(qr.expiresAt) : 'Not activated yet'}
          </span>
        </div>

        {/* Quick Plan Shortcuts */}
        <div>
          <div className="text-[11px] font-medium text-slate-400 mb-2">Quick Extend Plan</div>
          <div className="grid grid-cols-4 gap-2">
            {RENEWAL_PLANS.map((plan) => (
              <button
                key={plan.key}
                type="button"
                disabled={saving}
                onClick={async () => {
                  setSaving(true);
                  setError(null);
                  try {
                    await onSaveValidity(qr.id, { planKey: plan.key });
                    onClose();
                  } catch (err) {
                    setError(err instanceof Error ? err.message : 'Unable to extend validity.');
                  } finally {
                    setSaving(false);
                  }
                }}
                className="px-2 py-2 text-xs font-semibold rounded-lg border border-slate-700 bg-[#060911] hover:border-[#3B82F6] text-slate-200 hover:text-white transition-colors cursor-pointer disabled:opacity-50"
              >
                {plan.label}
              </button>
            ))}
          </div>
        </div>

        {/* Mode Toggle */}
        <div className="grid grid-cols-2 gap-2 p-1 bg-[#060911] border border-slate-800 rounded-lg">
          <button
            type="button"
            onClick={() => setMode('duration')}
            className={`py-1.5 text-xs font-medium rounded-md cursor-pointer ${
              mode === 'duration' ? 'bg-[#2563EB] text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            Add Days / Months
          </button>
          <button
            type="button"
            onClick={() => setMode('date')}
            className={`py-1.5 text-xs font-medium rounded-md cursor-pointer ${
              mode === 'date' ? 'bg-[#2563EB] text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            Set Exact Date
          </button>
        </div>

        {mode === 'duration' ? (
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="cv-amount"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                Duration
              </label>
              <input
                id="cv-amount"
                type="number"
                min={1}
                max={1200}
                value={amount}
                onChange={(e) => setAmount(Math.max(1, Number(e.target.value) || 1))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#060911] border border-slate-800 rounded-lg text-white focus:outline-none focus:border-[#3B82F6]"
              />
            </div>
            <div>
              <label htmlFor="cv-unit" className="block text-xs font-medium text-slate-300 mb-1.5">
                Unit
              </label>
              <select
                id="cv-unit"
                value={unit}
                onChange={(e) => setUnit(e.target.value as 'months' | 'days')}
                className="w-full px-3 py-2 text-sm bg-[#060911] border border-slate-800 rounded-lg text-white focus:outline-none focus:border-[#3B82F6]"
              >
                <option value="months">Months</option>
                <option value="days">Days</option>
              </select>
            </div>
          </div>
        ) : (
          <div>
            <label htmlFor="cv-date" className="block text-xs font-medium text-slate-300 mb-1.5">
              Custom Expiry Date
            </label>
            <input
              id="cv-date"
              type="date"
              value={customDate}
              onChange={(e) => setCustomDate(e.target.value)}
              className="w-full px-3.5 py-2 text-sm font-mono bg-[#060911] border border-slate-800 rounded-lg text-white focus:outline-none focus:border-[#3B82F6]"
            />
          </div>
        )}

        {error && <p className="text-xs text-rose-400">{error}</p>}

        <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white cursor-pointer disabled:opacity-60"
          >
            {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            Save Validity
          </button>
        </div>
      </form>
    </div>
  );
};
