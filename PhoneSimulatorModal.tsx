import React, { useEffect, useRef } from 'react';
import { ExternalLink, RefreshCw, Smartphone, X } from 'lucide-react';
import { DynamicQR } from '../types/qr';
import { SmartCardRenderer } from './SmartCardRenderer';

interface PhoneSimulatorModalProps {
  qr: DynamicQR | null;
  resolverUrl: string;
  onClose: () => void;
  onRecordSimulatedScan: (slug: string) => void;
  onOpenStandaloneRoute: (slug: string) => void;
}

export const PhoneSimulatorModal: React.FC<PhoneSimulatorModalProps> = ({
  qr,
  resolverUrl,
  onClose,
  onRecordSimulatedScan,
  onOpenStandaloneRoute,
}) => {
  const recordedSlugRef = useRef<string | null>(null);

  useEffect(() => {
    if (!qr) {
      recordedSlugRef.current = null;
      return;
    }
    if (recordedSlugRef.current !== qr.slug) {
      recordedSlugRef.current = qr.slug;
      onRecordSimulatedScan(qr.slug);
    }
  }, [qr, onRecordSimulatedScan]);

  if (!qr) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="In-App Phone Simulator"
    >
      <div className="bg-[#111827] border border-blue-500/30 rounded-2xl w-full max-w-lg overflow-hidden shadow-2xl flex flex-col max-h-[92vh]">
        {/* Top Bar */}
        <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between gap-4 bg-[#0B0F19] shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#2563EB]/20 border border-blue-500/30 text-[#60A5FA] flex items-center justify-center shrink-0">
              <Smartphone className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-white font-display truncate">
                Live Scan Simulator
              </div>
              <div className="text-xs font-mono text-slate-400 truncate">{resolverUrl}</div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onRecordSimulatedScan(qr.slug)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-700 text-slate-200 hover:bg-slate-800 transition-colors cursor-pointer"
              title="Trigger another scan event"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Re-Scan
            </button>
            <button
              type="button"
              onClick={() => onOpenStandaloneRoute(qr.slug)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg bg-[#2563EB] text-white hover:bg-[#1D4ED8] transition-colors cursor-pointer"
            >
              Open /q/{qr.slug}
              <ExternalLink className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
              aria-label="Close simulator"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Simulated Phone Viewport */}
        <div className="p-5 bg-[#060911] overflow-y-auto flex justify-center">
          <div className="w-full max-w-[380px] rounded-[2rem] border-[6px] border-[#1E293B] bg-[#060911] overflow-hidden shadow-2xl">
            <div className="bg-[#0B0F19] text-white px-5 py-2 flex items-center justify-between text-[11px] font-mono border-b border-slate-800">
              <span className="text-[#60A5FA]">tapzo.scan</span>
              <span className="text-slate-400">
                Scans: <strong className="text-white tabular-nums">{qr.scanCount}</strong>
              </span>
            </div>
            <div className="max-h-[65vh] overflow-y-auto">
              <SmartCardRenderer qr={qr} slug={qr.slug} isPreviewMode />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
