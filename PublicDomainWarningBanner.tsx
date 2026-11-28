import React from 'react';
import { AlertTriangle, Globe } from 'lucide-react';
import { qrService } from '../services/qrService';
import { AppSettings } from '../types/qr';
import { analyzePublicBaseDomain } from '../utils/validation';

interface PublicDomainWarningBannerProps {
  settings?: AppSettings;
  compact?: boolean;
  onOpenSettings?: () => void;
}

export const PublicDomainWarningBanner: React.FC<PublicDomainWarningBannerProps> = ({
  settings,
  compact = false,
  onOpenSettings,
}) => {
  const effectiveBase = qrService.getResolverBaseUrl(settings);
  const check = analyzePublicBaseDomain(effectiveBase);

  if (!check.isPrivateOrLocal) return null;

  return (
    <div
      role="status"
      className={`rounded-xl bg-amber-500/12 border border-amber-500/35 text-amber-200 flex flex-wrap items-center justify-between gap-3 no-print ${
        compact ? 'px-3 py-2.5 text-[11px]' : 'px-4 py-3 text-xs'
      }`}
    >
      <div className="flex items-start gap-2.5 min-w-0 flex-1">
        <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
        <div className="min-w-0 leading-relaxed">
          <span className="font-semibold text-amber-300">
            {check.reason === 'aistudio'
              ? 'Preview Domain Detected (Login Required on Phones): '
              : 'Localhost Domain Detected: '}
          </span>
          <span>
            Current QR links encode{' '}
            <span className="font-mono text-white break-all">{check.baseUrl}/q/...</span>. Physical
            printed QRs should use your deployed public domain (e.g.,{' '}
            <span className="font-mono text-amber-100">https://your-app.vercel.app</span> or{' '}
            <span className="font-mono text-amber-100">https://tapzo.in</span>).
          </span>
        </div>
      </div>

      {onOpenSettings && (
        <button
          type="button"
          onClick={onOpenSettings}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-100 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Globe className="w-3.5 h-3.5" />
          Set Public Domain
        </button>
      )}
    </div>
  );
};
