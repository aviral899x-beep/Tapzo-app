import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  FileDown,
  FileSpreadsheet,
  Loader2,
  Printer,
  Search,
} from 'lucide-react';
import { isQrUnclaimedOrUnassigned, qrService } from '../services/qrService';
import { AppSettings, DynamicQR, QRMode } from '../types/qr';
import { downloadSlugReferencePdf } from '../utils/slugSheetPdf';

interface SlugReferenceSheetProps {
  qrs: DynamicQR[];
  settings: AppSettings;
  onUpdateNote: (id: string, note: string) => Promise<void>;
  onSelectQr?: (id: string) => void;
  title?: string;
  subtitle?: string;
}

const MODE_LABELS: Record<QRMode, string> = {
  SMART_PROFILE: 'Smart Profile',
  REDIRECT_URL: 'Direct Website',
  WHATSAPP: 'WhatsApp',
  UPI_PAYMENT: 'UPI Payment',
};

export const SlugReferenceSheet: React.FC<SlugReferenceSheetProps> = ({
  qrs,
  settings,
  onUpdateNote,
  onSelectQr,
  title = 'Slug Reference Sheet',
  subtitle = 'Track permanent slugs, QR types, claim status, and shop/batch notes without scanning each physical card.',
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'UNCLAIMED' | 'CLAIMED'>('ALL');
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);
  const [copiedAll, setCopiedAll] = useState(false);

  const [draftNotes, setDraftNotes] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);

  const filteredQrs = useMemo(() => {
    const query = search.trim().toLowerCase();
    return qrs.filter((qr) => {
      const unclaimed = isQrUnclaimedOrUnassigned(qr);
      if (statusFilter === 'UNCLAIMED' && !unclaimed) return false;
      if (statusFilter === 'CLAIMED' && unclaimed) return false;
      if (!query) return true;
      return [
        qr.slug,
        qr.title,
        qr.clientName,
        qr.batchName || '',
        qr.note || '',
        MODE_LABELS[qr.mode] || qr.mode,
      ]
        .join(' ')
        .toLowerCase()
        .includes(query);
    });
  }, [qrs, search, statusFilter]);

  const counts = useMemo(() => {
    let unclaimed = 0;
    let claimed = 0;
    for (const q of qrs) {
      if (isQrUnclaimedOrUnassigned(q)) unclaimed++;
      else claimed++;
    }
    return { total: qrs.length, unclaimed, claimed };
  }, [qrs]);

  const handleCopy = (key: string, text: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedSlug(key);
    setTimeout(() => setCopiedSlug(null), 1600);
  };

  const handleCopyReferenceList = () => {
    const header = ['Slug', 'URL', 'QR Type', 'Status', 'Card Title', 'Batch', 'Shop / Batch Note'].join('\t');
    const lines = filteredQrs.map((qr) => {
      const unclaimed = isQrUnclaimedOrUnassigned(qr);
      const claimStatus = unclaimed ? 'Unclaimed' : 'Claimed';
      const noteText = (draftNotes[qr.id] ?? qr.note ?? '').replace(/\s+/g, ' ').trim();
      return [
        qr.slug,
        qrService.getResolverUrl(qr.slug, settings),
        MODE_LABELS[qr.mode] || qr.mode,
        claimStatus,
        qr.title,
        qr.batchName || '',
        noteText,
      ].join('\t');
    });
    navigator.clipboard?.writeText([header, ...lines].join('\n'));
    setCopiedAll(true);
    setTimeout(() => setCopiedAll(false), 2000);
  };

  const handleSaveNote = async (qr: DynamicQR) => {
    const rawDraft = draftNotes[qr.id];
    if (rawDraft === undefined) return;
    const trimmed = rawDraft.trim();
    const existingTrimmed = (qr.note || '').trim();
    if (trimmed === existingTrimmed) {
      setDraftNotes((prev) => {
        const copy = { ...prev };
        delete copy[qr.id];
        return copy;
      });
      return;
    }

    setSavingId(qr.id);
    try {
      await onUpdateNote(qr.id, trimmed);
      setDraftNotes((prev) => {
        const copy = { ...prev };
        delete copy[qr.id];
        return copy;
      });
      setSavedId(qr.id);
      setTimeout(() => {
        setSavedId((prev) => (prev === qr.id ? null : prev));
      }, 1800);
    } catch {
      // Keep unsaved draft in place when Supabase save fails; App surfaces the error toast
    } finally {
      setSavingId((prev) => (prev === qr.id ? null : prev));
    }
  };

  const handleDownloadPdf = () => {
    if (filteredQrs.length === 0 || isDownloadingPdf) return;
    setIsDownloadingPdf(true);
    try {
      downloadSlugReferencePdf(
        filteredQrs.map((qr) => ({
          qr,
          noteOverride: draftNotes[qr.id],
        })),
        settings
      );
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Interactive Filter & Action Bar (Hidden when printing) */}
      <div className="tapzo-card rounded-xl p-5 space-y-4 no-print">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-800">
          <div>
            <h2 className="text-base font-bold text-white font-display">{title}</h2>
            <p className="text-xs text-slate-400 mt-0.5">{subtitle}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={filteredQrs.length === 0}
              onClick={handleCopyReferenceList}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-700 bg-[#060911] hover:border-blue-500/40 text-slate-200 disabled:opacity-40 cursor-pointer"
            >
              {copiedAll ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <FileSpreadsheet className="w-3.5 h-3.5 text-[#60A5FA]" />
              )}
              {copiedAll ? 'Copied List' : 'Copy Sheet'}
            </button>
            <button
              type="button"
              disabled={filteredQrs.length === 0 || isDownloadingPdf}
              onClick={handleDownloadPdf}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-blue-500/40 bg-[#060911] hover:border-[#3B82F6] hover:bg-[#111827] text-white disabled:opacity-40 cursor-pointer"
            >
              {isDownloadingPdf ? (
                <Loader2 className="w-4 h-4 text-[#60A5FA] animate-spin" />
              ) : (
                <FileDown className="w-4 h-4 text-[#60A5FA]" />
              )}
              Download as PDF
            </button>
            <button
              type="button"
              disabled={filteredQrs.length === 0}
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white disabled:opacity-40 cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              Print Slug Sheet
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search slug, card title, batch, or shop note..."
              className="w-full pl-8 pr-3 py-2 text-xs bg-[#060911] border border-slate-800 rounded-lg text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-[#3B82F6]"
            />
          </div>

          <div className="inline-flex items-center p-1 bg-[#060911] border border-slate-800 rounded-lg">
            {(
              [
                { id: 'ALL', label: `All (${counts.total})` },
                { id: 'UNCLAIMED', label: `Unclaimed (${counts.unclaimed})` },
                { id: 'CLAIMED', label: `Claimed (${counts.claimed})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  statusFilter === tab.id
                    ? 'bg-[#2563EB] text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Printable A4 Reference Sheet */}
      <div className="bg-white text-slate-900 rounded-2xl p-6 sm:p-8 border border-slate-300 shadow-2xl print:border-0 print:shadow-none print:p-0">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-5 border-b border-slate-200">
          <div>
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 rounded-md bg-[#0B0F19] text-white inline-flex items-center justify-center font-display font-extrabold text-xs">
                T
              </span>
              <h3 className="text-sm font-bold text-slate-900 font-display">
                {settings.organizationName || 'TAPZO'} — Permanent Slug Reference Sheet
              </h3>
            </div>
            <p className="text-xs text-slate-500 mt-1 tabular-nums">
              Showing {filteredQrs.length} of {qrs.length} QR cards · Generated{' '}
              {new Date().toLocaleDateString()}
            </p>
          </div>

          <span className="font-mono text-xs text-slate-500">
            {qrService.getResolverBaseUrl(settings)}/q/:slug
          </span>
        </div>

        {filteredQrs.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-500">
            No QR records match the current filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b-2 border-slate-300 text-[11px] uppercase tracking-wider text-slate-600">
                  <th className="py-2.5 pr-3 font-semibold w-8">#</th>
                  <th className="py-2.5 px-3 font-semibold">Permanent Slug</th>
                  <th className="py-2.5 px-3 font-semibold">QR Type</th>
                  <th className="py-2.5 px-3 font-semibold">Status</th>
                  <th className="py-2.5 px-3 font-semibold">Card / Batch</th>
                  <th className="py-2.5 pl-3 font-semibold min-w-[220px]">Shop / Batch Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredQrs.map((qr, idx) => {
                  const unclaimed = isQrUnclaimedOrUnassigned(qr);
                  const noteValue = draftNotes[qr.id] ?? qr.note ?? '';
                  const isDirty = noteValue.trim() !== (qr.note || '').trim();
                  const isSavingThis = savingId === qr.id;
                  const isSavedThis = savedId === qr.id;
                  const resolverUrl = qrService.getResolverUrl(qr.slug, settings);

                  return (
                    <tr key={qr.id} className="break-inside-avoid hover:bg-slate-50/70">
                      <td className="py-3 pr-3 font-mono text-slate-400 tabular-nums align-middle">
                        {String(idx + 1).padStart(2, '0')}
                      </td>

                      <td className="py-3 px-3 align-middle">
                        <div className="flex items-center gap-1.5">
                          {onSelectQr ? (
                            <button
                              type="button"
                              onClick={() => onSelectQr(qr.id)}
                              className="font-mono font-bold text-slate-900 hover:text-blue-700 cursor-pointer no-print"
                            >
                              {qr.slug}
                            </button>
                          ) : null}
                          <span className={`font-mono font-bold text-slate-900 ${onSelectQr ? 'hidden print:inline' : ''}`}>
                            {qr.slug}
                          </span>

                          <button
                            type="button"
                            onClick={() => handleCopy(`slug-${qr.id}`, qr.slug)}
                            title="Copy permanent slug"
                            className="p-1 rounded hover:bg-slate-200 text-slate-500 hover:text-slate-900 cursor-pointer no-print"
                          >
                            {copiedSlug === `slug-${qr.id}` ? (
                              <Check className="w-3 h-3 text-emerald-600" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCopy(`url-${qr.id}`, resolverUrl)}
                            title="Copy full /q/:slug link"
                            className="px-1.5 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-[10px] font-medium text-slate-600 cursor-pointer no-print"
                          >
                            {copiedSlug === `url-${qr.id}` ? 'Copied' : 'URL'}
                          </button>
                        </div>
                        <div className="text-[10px] font-mono text-slate-500 mt-0.5 hidden print:block">
                          /q/{qr.slug}
                        </div>
                      </td>

                      <td className="py-3 px-3 align-middle text-slate-700 font-medium whitespace-nowrap">
                        {MODE_LABELS[qr.mode] || qr.mode}
                      </td>

                      <td className="py-3 px-3 align-middle whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold border ${
                            unclaimed
                              ? 'bg-amber-50 text-amber-800 border-amber-300'
                              : 'bg-emerald-50 text-emerald-800 border-emerald-300'
                          }`}
                        >
                          {unclaimed ? 'Unclaimed' : 'Claimed'}
                        </span>
                        {qr.status === 'PAUSED' && (
                          <span className="ml-1.5 text-[10px] font-medium text-rose-700">
                            (Paused)
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-3 align-middle">
                        <div className="font-medium text-slate-900 max-w-[200px] truncate">
                          {qr.title}
                        </div>
                        {qr.batchName && (
                          <div className="text-[10px] text-slate-500 truncate">
                            Batch: {qr.batchName}
                          </div>
                        )}
                      </td>

                      <td className="py-3 pl-3 align-middle">
                        <div className="flex items-center gap-1.5 no-print">
                          <input
                            type="text"
                            value={noteValue}
                            maxLength={240}
                            onChange={(e) =>
                              setDraftNotes((prev) => ({
                                ...prev,
                                [qr.id]: e.target.value,
                              }))
                            }
                            onBlur={() => handleSaveNote(qr)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleSaveNote(qr);
                              }
                            }}
                            placeholder="Add shop / batch note..."
                            className="w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-blue-600 focus:bg-white"
                          />
                          {isSavingThis ? (
                            <Loader2 className="w-3.5 h-3.5 text-blue-600 animate-spin shrink-0" />
                          ) : isDirty ? (
                            <button
                              type="button"
                              onClick={() => handleSaveNote(qr)}
                              className="px-2 py-1 text-[11px] font-semibold rounded bg-[#2563EB] text-white shrink-0 cursor-pointer"
                            >
                              Save
                            </button>
                          ) : isSavedThis ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          ) : null}
                        </div>
                        <div className="hidden print:block text-xs text-slate-800 whitespace-pre-wrap">
                          {noteValue.trim() || '—'}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
