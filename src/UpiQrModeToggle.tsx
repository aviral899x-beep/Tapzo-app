import React from 'react';
import { ExternalLink, QrCode, Smartphone } from 'lucide-react';
import { UpiQrMode } from '../types/qr';

interface UpiQrModeToggleProps {
  value: UpiQrMode;
  onChange: (mode: UpiQrMode) => void;
  compact?: boolean;
}

export const UpiQrModeToggle: React.FC<UpiQrModeToggleProps> = ({
  value,
  onChange,
  compact = false,
}) => {
  const isDirect = value === 'direct_upi';

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-slate-200">
          UPI QR Scan Behavior
        </span>
        <span className="text-[11px] font-mono text-[#60A5FA]">
          {isDirect ? 'upi://pay' : '/q/:slug'}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => onChange('direct_upi')}
          aria-pressed={isDirect}
          className={`text-left rounded-xl border transition-all cursor-pointer ${
            compact ? 'p-3' : 'p-3.5'
          } ${
            isDirect
              ? 'bg-[#2563EB]/20 border-[#3B82F6] text-white shadow-sm shadow-blue-950/50'
              : 'bg-[#060911] border-slate-800 text-slate-300 hover:border-slate-700 hover:text-white'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
              <QrCode
                className={`w-3.5 h-3.5 shrink-0 ${
                  isDirect ? 'text-[#60A5FA]' : 'text-slate-400'
                }`}
              />
              Direct UPI
            </span>
            <span
              className={`px-1.5 py-0.5 rounded text-[10px] font-mono ${
                isDirect
                  ? 'bg-[#2563EB] text-white'
                  : 'bg-slate-800 text-slate-400'
              }`}
            >
              upi://pay
            </span>
          </div>
          <p className="mt-1.5 text-[11px] leading-relaxed text-slate-400">
            Opens GPay, PhonePe, Paytm or BHIM payment screen directly. Only UPI ID is required.
          </p>
        </button>

        <button
          type="button"
          onClick={() => onChange('tapzo_page_redirect')}
          aria-pressed={!isDirect}
          className={`text-left rounded-xl border transition-all cursor-pointer ${
            compact ? 'p-3' : 'p-3.5'
          } ${
            !isDirect
              ? 'bg-[#2563EB]/20 border-[#3B82F6] text-white shadow-sm shadow-blue-950/50'
              : 'bg-[#060911] border-slate-800 text-slate-300 hover:border-slate-700 hover:text-white'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
              <Smartphone
                className={`w-3.5 h-3.5 shrink-0 ${
                  !isDirect ? 'text-[#60A5FA]' : 'text-slate-400'
                }`}
              />
              TAPZO Page + Redirect
            </span>
            <span
              className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-mono ${
                !isDirect
                  ? 'bg-[#2563EB] text-white'
                  : 'bg-slate-800 text-slate-400'
              }`}
            >
              <ExternalLink className="w-2.5 h-2.5" />
              /q/:slug
            </span>
          </div>
          <p className="mt-1.5 text-[11px] leading-relaxed text-slate-400">
            Opens your branded TAPZO page, tracks scans, supports PIN edits, and auto-redirects on mobile.
          </p>
        </button>
      </div>
    </div>
  );
};
