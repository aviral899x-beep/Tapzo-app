import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Edit3,
  FileSpreadsheet,
  Layers,
  Loader2,
  Printer,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { ConfirmModal } from '../components/ConfirmModal';
import { QRCodeGraphic } from '../components/QRCodeGraphic';
import { QuickAssignModal } from '../components/QuickAssignModal';
import { DEFAULT_CUSTOMIZATION, qrService } from '../services/qrService';
import {
  AppSettings,
  CardBillingType,
  DynamicQR,
  FullQRThemeMode,
  QRBatch,
  QRCustomization,
  QREyeShape,
  QRMode,
  QRModuleShape,
} from '../types/qr';
import { downloadQRSvg } from '../utils/qrExport';

interface BulkBatchViewProps {
  batches: QRBatch[];
  qrs: DynamicQR[];
  settings: AppSettings;
  onGenerateBatch: (params: {
    batchName: string;
    count: number;
    defaultMode: QRMode;
    customization: QRCustomization;
    cardType?: CardBillingType;
  }) => Promise<{ batch: QRBatch; createdQrs: DynamicQR[] } | null>;
  onEditQR: (id: string) => void;
  onQuickAssignQR: (
    id: string,
    payload: {
      title: string;
      clientName: string;
      mode: QRMode;
      targetUrl?: string;
      fullName?: string;
      designation?: string;
      company?: string;
      phone?: string;
      upiId?: string;
      payeeName?: string;
    }
  ) => Promise<void> | void;
  onOpenPrintStudio: (batchId: string) => void;
  onDeleteBatch?: (batchId: string) => Promise<void> | void;
  onOpenSettings?: () => void;
}

export const BulkBatchView: React.FC<BulkBatchViewProps> = ({
  batches,
  qrs,
  settings,
  onGenerateBatch,
  onEditQR,
  onQuickAssignQR,
  onOpenPrintStudio,
  onDeleteBatch,
  onOpenSettings,
}) => {
  const [batchName, setBatchName] = useState(
    () => `Batch #${String(batches.length + 1).padStart(2, '0')} — Corporate NFC Cards`
  );
  const [count, setCount] = useState(25);
  const [defaultMode, setDefaultMode] = useState<QRMode>('SMART_PROFILE');
  const [cardType, setCardType] = useState<CardBillingType>('NON_SUBSCRIPTION');
  const [customization, setCustomization] = useState<QRCustomization>({
    ...DEFAULT_CUSTOMIZATION,
  });

  const [selectedBatchId, setSelectedBatchId] = useState<string | null>(
    () => batches[0]?.id || null
  );
  const [assignTarget, setAssignTarget] = useState<DynamicQR | null>(null);
  const [deleteBatchTarget, setDeleteBatchTarget] = useState<QRBatch | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);

  const selectedBatch = useMemo(
    () => batches.find((b) => b.id === selectedBatchId) || batches[0] || null,
    [batches, selectedBatchId]
  );

  const selectedBatchQrs = useMemo(() => {
    if (!selectedBatch) return [];
    const idSet = new Set(selectedBatch.qrIds);
    return qrs.filter((q) => idSet.has(q.id) || q.batchId === selectedBatch.id);
  }, [selectedBatch, qrs]);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isGenerating) return;
    setIsGenerating(true);
    try {
      const safeCount = Math.max(5, Math.min(100, Number(count) || 10));
      const res = await onGenerateBatch({
        batchName: batchName.trim() || `Batch #${batches.length + 1}`,
        count: safeCount,
        defaultMode,
        customization,
        cardType,
      });
      if (res) {
        setSelectedBatchId(res.batch.id);
        setBatchName(`Batch #${String(batches.length + 2).padStart(2, '0')} — NFC Cards`);
      }
    } finally {
      setIsGenerating(false);
    }
  };

  const handleDownloadCsv = (batch: QRBatch, batchQrs: DynamicQR[]) => {
    const csv = qrService.exportQRsCsv(batchQrs, settings);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tapzo-${batch.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Batch Generator Form */}
        <form
          onSubmit={handleGenerate}
          className="xl:col-span-5 tapzo-card rounded-xl p-6 space-y-5"
        >
          <div className="pb-3 border-b border-slate-800">
            <h2 className="text-base font-bold text-white font-display">
              Bulk Card Batch Generator
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Pre-issue 5 to 100 unassigned dynamic QR slugs for factory printing, then assign
              individual cards to clients or shops anytime.
            </p>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Batch Name</label>
            <input
              type="text"
              value={batchName}
              onChange={(e) => setBatchName(e.target.value)}
              placeholder="e.g., Batch #01 — 50 Metal Cards"
              className="w-full px-3.5 py-2 text-sm bg-[#060911] border border-slate-800 rounded-lg text-white focus:outline-none focus:border-[#3B82F6]"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-medium text-slate-300">Number of Cards (5–100)</label>
              <span className="font-mono text-xs font-semibold text-[#60A5FA] tabular-nums">
                {count} cards
              </span>
            </div>
            <div className="flex items-center gap-3">
              <input
                type="range"
                min={5}
                max={100}
                step={1}
                value={count}
                onChange={(e) => setCount(Number(e.target.value))}
                className="flex-1 accent-[#2563EB] cursor-pointer"
              />
              <input
                type="number"
                min={5}
                max={100}
                value={count}
                onChange={(e) =>
                  setCount(Math.max(5, Math.min(100, Number(e.target.value) || 5)))
                }
                className="w-20 px-2.5 py-1.5 text-xs font-mono bg-[#060911] border border-slate-800 rounded-lg text-white text-center tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Default Card Mode
            </label>
            <select
              value={defaultMode}
              onChange={(e) => setDefaultMode(e.target.value as QRMode)}
              className="w-full px-3.5 py-2 text-sm bg-[#060911] border border-slate-800 rounded-lg text-white focus:outline-none focus:border-[#3B82F6]"
            >
              <option value="SMART_PROFILE">Smart Digital Profile (Business Card)</option>
              <option value="REDIRECT_URL">Direct Website / Offer Redirect</option>
              <option value="WHATSAPP">WhatsApp Direct Chat</option>
              <option value="UPI_PAYMENT">UPI Payment Link</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Card Plan Type
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setCardType('NON_SUBSCRIPTION')}
                className={`px-3 py-2 text-xs font-medium rounded-lg border text-left transition-colors cursor-pointer ${
                  cardType === 'NON_SUBSCRIPTION'
                    ? 'bg-[#2563EB]/20 border-[#3B82F6] text-white'
                    : 'bg-[#060911] border-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                <div className="font-semibold">Non-Subscription Card</div>
                <div className="text-[11px] opacity-80 mt-0.5">No expiry</div>
              </button>
              <button
                type="button"
                onClick={() => setCardType('SUBSCRIPTION')}
                className={`px-3 py-2 text-xs font-medium rounded-lg border text-left transition-colors cursor-pointer ${
                  cardType === 'SUBSCRIPTION'
                    ? 'bg-[#2563EB]/20 border-[#3B82F6] text-white'
                    : 'bg-[#060911] border-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                <div className="font-semibold">Subscription Card</div>
                <div className="text-[11px] opacity-80 mt-0.5">6 months on activation</div>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Primary Ink</label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={customization.fgColor}
                  onChange={(e) =>
                    setCustomization({ ...customization, fgColor: e.target.value })
                  }
                  className="w-8 h-8 rounded border border-slate-700 bg-transparent cursor-pointer"
                />
                <span className="font-mono text-xs text-slate-300">{customization.fgColor}</span>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Center Badge</label>
              <button
                type="button"
                onClick={() => {
                  const nextShow = !customization.showTapzoBadge;
                  setCustomization({
                    ...customization,
                    showTapzoBadge: nextShow,
                    centerMode: nextShow ? 'tapzo' : 'none',
                    errorCorrection: 'H',
                  });
                }}
                className={`w-full px-3 py-2 text-xs font-medium rounded-lg border cursor-pointer ${
                  customization.showTapzoBadge
                    ? 'bg-[#2563EB] text-white border-[#2563EB]'
                    : 'bg-[#060911] text-slate-300 border-slate-800'
                }`}
              >
                {customization.showTapzoBadge ? 'TAPZO Badge On' : 'No Badge'}
              </button>
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-[#060911] border border-slate-800 space-y-3">
            <div className="text-[11px] font-semibold text-slate-300">Batch QR Theme & Shapes</div>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'classic', label: 'Classic' },
                  { id: 'brand_gradient', label: 'Gradient' },
                  { id: 'shop_backdrop', label: 'Backdrop' },
                ] as Array<{ id: FullQRThemeMode; label: string }>
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() =>
                    setCustomization({
                      ...customization,
                      themeMode: t.id,
                      errorCorrection: 'H',
                    })
                  }
                  className={`py-1.5 text-[11px] font-medium rounded-md border cursor-pointer ${
                    (customization.themeMode || 'classic') === t.id
                      ? 'bg-[#2563EB] border-[#2563EB] text-white'
                      : 'bg-[#0B0F19] border-slate-800 text-slate-400 hover:text-white'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {(customization.themeMode || 'classic') !== 'classic' && (
              <div className="flex items-center justify-between gap-3">
                <span className="text-[11px] text-slate-400">Gradient Accent Color</span>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={customization.secondaryColor || '#2563EB'}
                    onChange={(e) =>
                      setCustomization({ ...customization, secondaryColor: e.target.value })
                    }
                    className="w-6 h-6 rounded border border-slate-700 bg-transparent cursor-pointer"
                  />
                  <span className="font-mono text-[11px] text-slate-300">
                    {customization.secondaryColor || '#2563EB'}
                  </span>
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Module Shape</label>
                <select
                  value={customization.moduleShape || 'square'}
                  onChange={(e) =>
                    setCustomization({
                      ...customization,
                      moduleShape: e.target.value as QRModuleShape,
                    })
                  }
                  className="w-full px-2.5 py-1.5 text-xs bg-[#0B0F19] border border-slate-800 rounded-lg text-slate-200 cursor-pointer"
                >
                  <option value="square">Square</option>
                  <option value="rounded">Rounded</option>
                  <option value="dot">Dot</option>
                  <option value="circle">Circle</option>
                  <option value="classy">Classy</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Finder Eye Shape</label>
                <select
                  value={customization.eyeShape || 'square'}
                  onChange={(e) =>
                    setCustomization({
                      ...customization,
                      eyeShape: e.target.value as QREyeShape,
                    })
                  }
                  className="w-full px-2.5 py-1.5 text-xs bg-[#0B0F19] border border-slate-800 rounded-lg text-slate-200 cursor-pointer"
                >
                  <option value="square">Square</option>
                  <option value="rounded">Rounded</option>
                  <option value="circle">Circle</option>
                  <option value="classy">Classy</option>
                </select>
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={isGenerating}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white transition-colors cursor-pointer disabled:opacity-60"
          >
            {isGenerating ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Layers className="w-4 h-4" />
            )}
            {isGenerating
              ? `Generating ${count} QRs in Supabase...`
              : `Generate ${count} Unassigned Dynamic QRs`}
          </button>
        </form>

        {/* Batch History & Card Inspector */}
        <div className="xl:col-span-7 space-y-4">
          {batches.length === 0 ? (
            <div className="tapzo-card rounded-xl p-12 text-center">
              <div className="w-12 h-12 rounded-xl bg-[#0B0F19] border border-slate-800 text-[#60A5FA] flex items-center justify-center mx-auto mb-4">
                <Layers className="w-6 h-6" />
              </div>
              <h3 className="text-base font-bold text-white font-display">
                No Bulk Batches Generated Yet
              </h3>
              <p className="text-sm text-slate-400 mt-1.5 max-w-md mx-auto">
                Use the generator on the left to mint 5 to 100 permanent dynamic QR slugs in one
                click, then open them directly in Print Studio or export CSVs.
              </p>
            </div>
          ) : (
            <>
              {/* Batch Selector Strip */}
              <div className="tapzo-card rounded-xl p-4 space-y-3">
                <div className="text-xs font-semibold text-slate-300">Generated Batches</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {batches.map((b) => {
                    const active = selectedBatch?.id === b.id;
                    return (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => setSelectedBatchId(b.id)}
                        className={`text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                          active
                            ? 'border-[#3B82F6] bg-[#2563EB]/15'
                            : 'border-slate-800 bg-[#060911] hover:border-slate-700'
                        }`}
                      >
                        <div className="font-semibold text-xs text-white truncate">{b.name}</div>
                        <div className="text-xs text-slate-400 mt-1 flex items-center gap-2 tabular-nums">
                          <span className="text-[#60A5FA]">{b.count} cards</span>
                          <span aria-hidden="true">·</span>
                          <span>{new Date(b.createdAt).toLocaleDateString()}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Selected Batch Details */}
              {selectedBatch && (
                <div className="tapzo-card rounded-xl overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-800 bg-[#0B0F19] flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-bold text-white font-display">
                        {selectedBatch.name}
                      </h3>
                      <div className="text-xs text-slate-400 mt-0.5 tabular-nums">
                        {selectedBatchQrs.filter((q) => q.assigned).length} assigned ·{' '}
                        {selectedBatchQrs.filter((q) => !q.assigned).length} unassigned
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleDownloadCsv(selectedBatch, selectedBatchQrs)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-700 hover:border-blue-500/40 text-slate-200 cursor-pointer"
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
                        Export CSV
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenPrintStudio(selectedBatch.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        Open in Print Studio
                      </button>
                      {onDeleteBatch && (
                        <button
                          type="button"
                          onClick={() => setDeleteBatchTarget(selectedBatch)}
                          className="p-1.5 rounded-lg border border-rose-500/30 text-rose-400 hover:bg-rose-500/15 cursor-pointer"
                          title="Delete Batch & Its Cards"
                          aria-label={`Delete batch ${selectedBatch.name}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="max-h-[440px] overflow-y-auto divide-y divide-slate-800/80">
                    {selectedBatchQrs.map((qr) => {
                      const resolverUrl = qrService.getResolverUrl(qr.slug, settings);
                      return (
                        <div
                          key={qr.id}
                          className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-blue-500/5"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-10 h-10 rounded-lg border border-slate-700 bg-white p-1 shrink-0 flex items-center justify-center overflow-hidden">
                              <QRCodeGraphic
                                value={resolverUrl}
                                customization={qr.customization}
                                qrStyleJson={qr.qr_style_json}
                                size={30}
                                className="max-w-full max-h-full w-auto h-auto"
                              />
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="font-mono text-xs font-semibold text-[#60A5FA]">
                                  {qr.slug}
                                </span>
                                {qr.assigned ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-[10px] font-medium text-emerald-400">
                                    <CheckCircle2 className="w-3 h-3" />
                                    Assigned
                                  </span>
                                ) : (
                                  <span className="px-2 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-[10px] text-slate-400">
                                    Unassigned
                                  </span>
                                )}
                              </div>
                              <div className="text-xs text-slate-300 truncate max-w-[260px] mt-0.5">
                                {qr.assigned ? `${qr.title} (${qr.clientName})` : resolverUrl}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                downloadQRSvg(
                                  resolverUrl,
                                  qr.customization,
                                  qr.slug,
                                  qr.profile.company || qr.title,
                                  qr.qr_style_json
                                )
                              }
                              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                              title="Download SVG"
                              aria-label={`Download SVG for ${qr.slug}`}
                            >
                              <Download className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setAssignTarget(qr)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-blue-500/30 bg-[#2563EB]/15 hover:bg-[#2563EB]/25 text-[#60A5FA] cursor-pointer"
                            >
                              <UserCheck className="w-3.5 h-3.5" />
                              {qr.assigned ? 'Reassign' : 'Quick Assign'}
                            </button>
                            <button
                              type="button"
                              onClick={() => onEditQR(qr.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-700 hover:border-slate-600 text-slate-300 cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              Studio
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      <QuickAssignModal
        qr={assignTarget}
        settings={settings}
        onClose={() => setAssignTarget(null)}
        onAssign={onQuickAssignQR}
        onOpenFullStudio={onEditQR}
        onOpenSettings={onOpenSettings}
      />

      <ConfirmModal
        open={Boolean(deleteBatchTarget)}
        title="Delete Bulk Batch & Cards?"
        description={
          deleteBatchTarget
            ? `This will permanently delete "${deleteBatchTarget.name}" along with its ${deleteBatchTarget.count} cards and their scan history.`
            : ''
        }
        confirmLabel="Delete Batch"
        destructive
        onCancel={() => setDeleteBatchTarget(null)}
        onConfirm={() => {
          if (deleteBatchTarget && onDeleteBatch) {
            onDeleteBatch(deleteBatchTarget.id);
            setSelectedBatchId(null);
            setDeleteBatchTarget(null);
          }
        }}
      />
    </div>
  );
};
