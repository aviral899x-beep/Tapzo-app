import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, ArrowLeft, ExternalLink, Loader2 } from 'lucide-react';
import { SmartCardRenderer } from '../components/SmartCardRenderer';
import { qrService } from '../services/qrService';
import { DynamicQR } from '../types/qr';
import { buildWhatsAppUrl, validateUrl } from '../utils/validation';

interface PublicScanViewProps {
  slug: string;
  onBackToDashboard: () => void;
  onScanRecorded: () => void;
}

export const PublicScanView: React.FC<PublicScanViewProps> = ({
  slug,
  onBackToDashboard,
  onScanRecorded,
}) => {
  const [qr, setQr] = useState<DynamicQR | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [autoRedirectCancelled, setAutoRedirectCancelled] = useState(false);
  const [redirectAttempted, setRedirectAttempted] = useState(false);
  const loggedRef = useRef<string | null>(null);

  useEffect(() => {
    let active = true;
    if (loggedRef.current === slug) return;
    loggedRef.current = slug;
    setLoading(true);
    setErrorMsg(null);

    (async () => {
      try {
        const resolved = await qrService.recordScan(slug, 'Public Link');
        if (!active) return;
        setQr(resolved);
        onScanRecorded();
      } catch (err) {
        if (!active) return;
        setErrorMsg(
          err instanceof Error ? err.message : 'Unable to resolve dynamic QR from Supabase.'
        );
        try {
          const fallback = await qrService.getQRBySlug(slug);
          if (active) setQr(fallback);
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
  }, [slug, onScanRecorded]);

  useEffect(() => {
    if (!qr || qr.status !== 'ACTIVE' || autoRedirectCancelled) return;

    let target = '';
    if (qr.mode === 'REDIRECT_URL') {
      const check = validateUrl(qr.redirect.targetUrl, ['https:', 'http:'], true);
      if (check.valid && check.normalized) {
        target = check.normalized;
      } else {
        const fbCheck = validateUrl(qr.redirect.fallbackUrl, ['https:', 'http:'], true);
        if (fbCheck.valid && fbCheck.normalized) target = fbCheck.normalized;
      }
    } else if (qr.mode === 'WHATSAPP') {
      target = buildWhatsAppUrl(qr.whatsapp.phone, qr.whatsapp.message);
    }

    if (!target) return;

    const timer = window.setTimeout(() => {
      setRedirectAttempted(true);
      try {
        if (window.self === window.top) {
          window.location.assign(target);
        }
      } catch {
        // Fallback button remains visible
      }
    }, 1200);

    return () => window.clearTimeout(timer);
  }, [qr, autoRedirectCancelled]);

  const showRedirectBanner =
    qr &&
    qr.status === 'ACTIVE' &&
    (qr.mode === 'REDIRECT_URL' || qr.mode === 'WHATSAPP');

  return (
    <div className="min-h-screen bg-[#060911] flex flex-col">
      <div className="px-4 py-3 bg-[#0B0F19] border-b border-slate-800 flex items-center justify-between">
        <button
          type="button"
          onClick={onBackToDashboard}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300 hover:text-white cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          TAPZO Console
        </button>
        <span className="font-mono text-xs text-[#60A5FA]">/q/{slug}</span>
      </div>

      {errorMsg && (
        <div className="bg-rose-500/15 border-b border-rose-500/30 text-rose-200 px-4 py-2.5 text-xs flex items-center justify-center gap-2">
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
          <span>{errorMsg}</span>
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

      <div className="flex-1 flex flex-col">
        {loading ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 gap-3">
            <Loader2 className="w-8 h-8 text-[#60A5FA] animate-spin" />
            <p className="text-xs text-slate-400 font-mono">Resolving /q/{slug}...</p>
          </div>
        ) : (
          <SmartCardRenderer
            qr={qr}
            slug={slug}
            onBackToDashboard={onBackToDashboard}
          />
        )}
      </div>

      {qr && qr.status === 'ACTIVE' && qr.mode === 'REDIRECT_URL' && redirectAttempted && (
        <div className="pb-6 text-center">
          <a
            href={qr.redirect.targetUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#60A5FA] hover:underline"
          >
            Open {qr.redirect.targetUrl}
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      )}
    </div>
  );
};
