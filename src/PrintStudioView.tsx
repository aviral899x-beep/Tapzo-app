import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  CreditCard,
  Download,
  FileSpreadsheet,
  Grid3X3,
  Layers,
  Printer,
  Scissors,
  Search,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import { PublicDomainWarningBanner } from '../components/PublicDomainWarningBanner';
import { QRCodeGraphic } from '../components/QRCodeGraphic';
import { SlugReferenceSheet } from '../components/SlugReferenceSheet';
import { qrService, serializeQrStyleJson } from '../services/qrService';
import { AppSettings, DynamicQR, QRBatch } from '../types/qr';
import {
  buildQRPngBlob,
  buildQRSvgString,
  downloadQRPng,
  downloadQRSvg,
  resolveQRStyle,
} from '../utils/qrExport';
import { getBackdropAdjustedContrast, getHexContrastRatio, validateUrl } from '../utils/validation';
import { createZipBlob, triggerBlobDownload, ZipEntryInput } from '../utils/zipExport';

interface PrintStudioViewProps {
  qrs: DynamicQR[];
  batches: QRBatch[];
  settings: AppSettings;
  initialQrIds?: string[];
  initialBatchId?: string;
  onEditQR: (id: string) => void;
  onUpdateNote: (id: string, note: string) => Promise<void>;
  onOpenSettings?: () => void;
}

type LayoutPreset = 'sticker_grid' | 'cr80_cards' | 'slug_sheet';
type CardSideMode = 'front_back' | 'back_only' | 'front_only';
type CardVisualTheme = 'black_royal' | 'obsidian_matte' | 'ivory_shop';
type SpacingPreset = 'compact' | 'standard' | 'spacious';

interface PrePrintCheckItem {
  qr: DynamicQR;
  resolverUrl: string;
  contrast: number;
  themeSummary: string;
  passed: boolean;
  warnings: string[];
}

export const PrintStudioView: React.FC<PrintStudioViewProps> = ({
  qrs,
  batches,
  settings,
  initialQrIds,
  initialBatchId,
  onEditQR,
  onUpdateNote,
  onOpenSettings,
}) => {
  const [selectedIds, setSelectedIds] = useState<string[]>(() => {
    if (initialBatchId) {
      const batch = batches.find((b) => b.id === initialBatchId);
      if (batch) {
        const set = new Set(batch.qrIds);
        return qrs
          .filter((q) => set.has(q.id) || q.batchId === batch.id)
          .map((q) => q.id);
      }
    }
    if (initialQrIds && initialQrIds.length > 0) {
      return initialQrIds;
    }
    return qrs.slice(0, 3).map((q) => q.id);
  });

  const [activeBatchId, setActiveBatchId] = useState<string>(initialBatchId || '');
  const [search, setSearch] = useState('');

  // Print Layout Options
  const [layoutPreset, setLayoutPreset] = useState<LayoutPreset>('cr80_cards');
  const [gridColumns, setGridColumns] = useState<2 | 3 | 4>(3);
  const [cardSides, setCardSides] = useState<CardSideMode>('front_back');
  const [cardTheme, setCardTheme] = useState<CardVisualTheme>('black_royal');
  const [spacing, setSpacing] = useState<SpacingPreset>('standard');
  const [showCropMarks, setShowCropMarks] = useState(true);
  const [showSlugLabel, setShowSlugLabel] = useState(true);
  const [showTitleLabel, setShowTitleLabel] = useState(true);
  const [scanPrompt, setScanPrompt] = useState('Scan to Connect');
  const [verificationRan, setVerificationRan] = useState(false);
  const [exportStatus, setExportStatus] = useState<string | null>(null);

  const filteredSelectorQrs = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return qrs;
    return qrs.filter((item) =>
      [item.title, item.clientName, item.slug, item.batchName || '']
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [qrs, search]);

  const selectedQrs = useMemo(() => {
    const idSet = new Set(selectedIds);
    return qrs.filter((q) => idSet.has(q.id));
  }, [qrs, selectedIds]);

  const toggleSelectId = (id: string) => {
    setActiveBatchId('');
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSelectBatch = (batchId: string) => {
    setActiveBatchId(batchId);
    if (!batchId) return;
    const batch = batches.find((b) => b.id === batchId);
    if (!batch) return;
    const idSet = new Set(batch.qrIds);
    setSelectedIds(
      qrs.filter((q) => idSet.has(q.id) || q.batchId === batch.id).map((q) => q.id)
    );
  };

  const getStyleJson = (qr: DynamicQR) =>
    qr.qr_style_json || serializeQrStyleJson(qr.customization);

  const prePrintChecks: PrePrintCheckItem[] = useMemo(() => {
    return selectedQrs.map((qr) => {
      const resolverUrl = qrService.getQrPayload(qr, settings);
      const styleJson = getStyleJson(qr);
      const style = resolveQRStyle(
        qr.customization,
        qr.profile.company || qr.title,
        styleJson
      );
      const contrast = getBackdropAdjustedContrast(style.fgColor, style.bgColor, {
        themeMode: style.themeMode,
        backdropOpacity: style.backdropOpacity,
        backdropScrim: style.backdropScrim,
      });
      const baseBg = style.themeMode === 'shop_backdrop' ? style.scrimBaseColor : style.bgColor;
      const eyeContrast = getHexContrastRatio(style.eyeColor, baseBg);
      const secondaryContrast =
        style.themeMode === 'brand_gradient'
          ? getBackdropAdjustedContrast(style.secondaryColor, style.bgColor, {
              themeMode: style.themeMode,
              backdropOpacity: style.backdropOpacity,
              backdropScrim: style.backdropScrim,
            })
          : contrast;
      const minContrast = Math.min(contrast, eyeContrast, secondaryContrast);
      const isDirectUpiPayload =
        qr.mode === 'UPI_PAYMENT' &&
        qr.upi?.upiMode === 'direct_upi' &&
        resolverUrl.toLowerCase().startsWith('upi://pay?');
      const urlCheck = isDirectUpiPayload
        ? { valid: true }
        : validateUrl(resolverUrl, ['https:', 'http:'], false);

      const warnings: string[] = [];
      if (
        !urlCheck.valid ||
        (!isDirectUpiPayload && !resolverUrl.includes(`/q/${qr.slug}`))
      ) {
        warnings.push('Invalid resolver URL');
      }
      if (qr.status === 'PAUSED') {
        warnings.push('QR is currently Paused');
      }
      if (minContrast < 4.5) {
        warnings.push(`Low contrast (${minContrast}:1)`);
      }
      if ((style.hasCenterOverlay || style.themeMode === 'shop_backdrop') && style.effectiveEcc !== 'H') {
        warnings.push('ECC H required');
      }

      const modeLabel =
        style.themeMode === 'brand_gradient'
          ? `${style.gradientType === 'radial' ? 'Radial' : 'Linear'} Gradient`
          : style.themeMode === 'shop_backdrop'
            ? 'Shop Backdrop'
            : 'Classic';
      const themeSummary = `${modeLabel} · ${style.moduleShape} modules · ${style.eyeShape} eyes`;

      return {
        qr,
        resolverUrl,
        contrast: minContrast,
        themeSummary,
        passed: warnings.length === 0,
        warnings,
      };
    });
  }, [selectedQrs, settings]);

  const allChecksPassed =
    prePrintChecks.length > 0 && prePrintChecks.every((item) => item.passed);

  const handleBatchSvgDownload = () => {
    if (selectedQrs.length === 0) return;
    if (selectedQrs.length === 1) {
      const qr = selectedQrs[0];
      const resolverUrl = qrService.getQrPayload(qr, settings);
      downloadQRSvg(
        resolverUrl,
        qr.customization,
        qr.slug,
        qr.profile.company || qr.title,
        getStyleJson(qr),
        { includeSlug: showSlugLabel }
      );
      return;
    }

    const encoder = new TextEncoder();
    const entries: ZipEntryInput[] = selectedQrs.map((qr) => {
      const resolverUrl = qrService.getQrPayload(qr, settings);
      const svgString = buildQRSvgString(
        resolverUrl,
        qr.customization,
        1024,
        qr.profile.company || qr.title,
        getStyleJson(qr),
        { slug: qr.slug, includeSlug: showSlugLabel }
      );
      return {
        name: `tapzo-${qr.slug}.svg`,
        data: encoder.encode(svgString),
      };
    });
    const zipBlob = createZipBlob(entries);
    triggerBlobDownload(zipBlob, `tapzo-qrs-svg-${selectedQrs.length}.zip`);
    setExportStatus(`Downloaded ${selectedQrs.length} SVGs as ZIP.`);
    setTimeout(() => setExportStatus(null), 3000);
  };

  const handleBatchPngDownload = async () => {
    if (selectedQrs.length === 0) return;
    if (selectedQrs.length === 1) {
      const qr = selectedQrs[0];
      const resolverUrl = qrService.getQrPayload(qr, settings);
      await downloadQRPng(
        resolverUrl,
        qr.customization,
        qr.slug,
        1600,
        qr.profile.company || qr.title,
        getStyleJson(qr),
        { includeSlug: showSlugLabel }
      );
      return;
    }

    const entries: ZipEntryInput[] = [];
    for (let i = 0; i < selectedQrs.length; i++) {
      const qr = selectedQrs[i];
      setExportStatus(`Packing PNG ${i + 1} of ${selectedQrs.length}...`);
      const resolverUrl = qrService.getQrPayload(qr, settings);
      const blob = await buildQRPngBlob(
        resolverUrl,
        qr.customization,
        1600,
        qr.profile.company || qr.title,
        getStyleJson(qr),
        { slug: qr.slug, includeSlug: showSlugLabel }
      );
      if (blob) {
        const buffer = await blob.arrayBuffer();
        entries.push({
          name: `tapzo-${qr.slug}-print.png`,
          data: new Uint8Array(buffer),
        });
      }
    }
    if (entries.length > 0) {
      const zipBlob = createZipBlob(entries);
      triggerBlobDownload(zipBlob, `tapzo-qrs-png-${entries.length}.zip`);
      setExportStatus(`Downloaded ${entries.length} High-DPI PNGs as ZIP.`);
    } else {
      setExportStatus(null);
    }
    setTimeout(() => setExportStatus(null), 3200);
  };

  const gapClass =
    spacing === 'compact' ? 'gap-3' : spacing === 'spacious' ? 'gap-7' : 'gap-5';

  const getHolderName = (qr: DynamicQR) =>
    qr.profile.fullName.trim() ||
    (qr.clientName && qr.clientName !== 'Unassigned Card' ? qr.clientName : '') ||
    qr.title;

  const getHolderSubtitle = (qr: DynamicQR) =>
    [qr.profile.designation, qr.profile.company].filter(Boolean).join(' · ') ||
    (qr.assigned ? 'Smart Dynamic Card' : 'Unassigned Batch Card');

  return (
    <div className="space-y-6">
      <PublicDomainWarningBanner settings={settings} onOpenSettings={onOpenSettings} />

      {/* Studio Control Header (Hidden on Print) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start no-print">
        {/* Left: QR / Batch Picker + Pre-Print Verification */}
        <div className="xl:col-span-4 space-y-5">
          <div className="tapzo-card rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-[#60A5FA]" />
                <h2 className="text-sm font-bold text-white font-display">
                  1. Select QRs or Batch
                </h2>
              </div>
              <span className="font-mono text-xs text-[#60A5FA] tabular-nums">
                {selectedQrs.length} selected
              </span>
            </div>

            {batches.length > 0 && (
              <div>
                <label className="block text-[11px] font-medium text-slate-400 mb-1.5">
                  Load Entire Bulk Batch
                </label>
                <select
                  value={activeBatchId}
                  onChange={(e) => handleSelectBatch(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-[#060911] border border-slate-800 rounded-lg text-slate-200 focus:outline-none focus:border-[#3B82F6] cursor-pointer"
                >
                  <option value="">Custom Selection...</option>
                  {batches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.count} cards)
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter QRs..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#060911] border border-slate-800 rounded-lg text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-[#3B82F6]"
                />
              </div>
              <button
                type="button"
                onClick={() => setSelectedIds(qrs.map((q) => q.id))}
                className="px-2.5 py-1.5 text-[11px] font-medium rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800 cursor-pointer"
              >
                All
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveBatchId('');
                  setSelectedIds([]);
                }}
                className="px-2.5 py-1.5 text-[11px] font-medium rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800 cursor-pointer"
              >
                Clear
              </button>
            </div>

            <div className="max-h-64 overflow-y-auto divide-y divide-slate-800/80 border border-slate-800 rounded-lg bg-[#060911]">
              {filteredSelectorQrs.map((qr) => {
                const checked = selectedIds.includes(qr.id);
                return (
                  <label
                    key={qr.id}
                    className="flex items-center justify-between gap-2.5 px-3 py-2.5 hover:bg-white/5 cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleSelectId(qr.id)}
                        className="accent-[#2563EB] rounded cursor-pointer"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-slate-200 truncate">
                          {qr.title}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500">
                          {qr.slug} · {qr.status === 'ACTIVE' ? 'Active' : 'Paused'}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        onEditQR(qr.id);
                      }}
                      className="text-[11px] text-[#60A5FA] hover:underline shrink-0 cursor-pointer"
                    >
                      Style
                    </button>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Pre-Print Scan Check */}
          <div className="tapzo-card rounded-xl p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#60A5FA]" />
                <h3 className="text-sm font-bold text-white font-display">
                  Pre-Print Scan Check
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setVerificationRan(true)}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white cursor-pointer"
              >
                Verify Scannability
              </button>
            </div>

            <p className="text-xs text-slate-400">
              Confirms every selected QR encodes a valid <span className="font-mono">/q/:slug</span>{' '}
              link, active status, ECC H logo tolerance, and ≥4.5:1 print contrast.
            </p>

            {selectedQrs.length === 0 ? (
              <div className="text-xs text-slate-500">Select at least one QR to verify.</div>
            ) : (
              <div className="space-y-2 max-h-48 overflow-y-auto">
                {(verificationRan || !allChecksPassed) &&
                  prePrintChecks.map((check) => (
                    <div
                      key={check.qr.id}
                      className={`px-3 py-2 rounded-lg border text-xs flex items-start justify-between gap-2 ${
                        check.passed
                          ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
                          : 'bg-amber-500/10 border-amber-500/30 text-amber-300'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-mono font-semibold truncate">{check.qr.slug}</div>
                        <div className="text-[11px] opacity-90 truncate">
                          {check.passed
                            ? `Verified · ${check.contrast}:1 · ${check.themeSummary}`
                            : check.warnings.join(' · ')}
                        </div>
                      </div>
                      {check.passed ? (
                        <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400 mt-0.5" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 shrink-0 text-amber-400 mt-0.5" />
                      )}
                    </div>
                  ))}
                {!verificationRan && allChecksPassed && (
                  <div className="px-3 py-2 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 text-xs flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
                    <span>
                      All {prePrintChecks.length} selected QRs pass slug & contrast checks.
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right: Layout Preset & Print Controls */}
        <div className="xl:col-span-8 space-y-5">
          <div className="tapzo-card rounded-xl p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-[#60A5FA]" />
                <h2 className="text-sm font-bold text-white font-display">
                  2. Print Sheet Layout & Export Controls
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {exportStatus && (
                  <span className="text-xs text-emerald-300 font-medium mr-1">{exportStatus}</span>
                )}
                <button
                  type="button"
                  disabled={selectedQrs.length === 0}
                  onClick={handleBatchSvgDownload}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-700 bg-[#0B0F19] hover:border-blue-500/40 text-slate-200 disabled:opacity-40 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-[#60A5FA]" />
                  {selectedQrs.length > 1 ? `Export SVGs (.zip)` : 'Export SVG'}
                </button>
                <button
                  type="button"
                  disabled={selectedQrs.length === 0}
                  onClick={handleBatchPngDownload}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-700 bg-[#0B0F19] hover:border-blue-500/40 text-slate-200 disabled:opacity-40 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-[#60A5FA]" />
                  {selectedQrs.length > 1 ? `Export PNGs (.zip)` : 'Export PNG'}
                </button>
                <button
                  type="button"
                  disabled={selectedQrs.length === 0}
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white disabled:opacity-40 cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  Print Sheet / Save PDF
                </button>
              </div>
            </div>

            {/* Layout Preset Selector */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <button
                type="button"
                onClick={() => setLayoutPreset('cr80_cards')}
                className={`p-3.5 rounded-xl border text-left flex items-start gap-3 transition-colors cursor-pointer ${
                  layoutPreset === 'cr80_cards'
                    ? 'border-[#3B82F6] bg-[#2563EB]/15'
                    : 'border-slate-800 bg-[#060911] hover:border-slate-700'
                }`}
              >
                <CreditCard className="w-5 h-5 text-[#60A5FA] shrink-0 mt-0.5" />
                <div>
                  <div className="text-xs font-bold text-white">
                    CR80 Smart Business Card Sheet
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    85.6mm × 54mm front & back NFC/QR card pairs
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setLayoutPreset('sticker_grid')}
                className={`p-3.5 rounded-xl border text-left flex items-start gap-3 transition-colors cursor-pointer ${
                  layoutPreset === 'sticker_grid'
                    ? 'border-[#3B82F6] bg-[#2563EB]/15'
                    : 'border-slate-800 bg-[#060911] hover:border-slate-700'
                }`}
              >
                <Grid3X3 className="w-5 h-5 text-[#60A5FA] shrink-0 mt-0.5" />
                <div>
                  <div className="text-xs font-bold text-white">
                    QR Label / Sticker Grid (A4)
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    High-density table tents, shop stickers & cut guides
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setLayoutPreset('slug_sheet')}
                className={`p-3.5 rounded-xl border text-left flex items-start gap-3 transition-colors cursor-pointer ${
                  layoutPreset === 'slug_sheet'
                    ? 'border-[#3B82F6] bg-[#2563EB]/15'
                    : 'border-slate-800 bg-[#060911] hover:border-slate-700'
                }`}
              >
                <FileSpreadsheet className="w-5 h-5 text-[#60A5FA] shrink-0 mt-0.5" />
                <div>
                  <div className="text-xs font-bold text-white">
                    Slug Reference Sheet (A4)
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    Printable tracking table with slug, type, status & notes
                  </div>
                </div>
              </button>
            </div>

            {/* Fine Controls */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
              {layoutPreset === 'cr80_cards' ? (
                <>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1.5">Card Sides</label>
                    <select
                      value={cardSides}
                      onChange={(e) => setCardSides(e.target.value as CardSideMode)}
                      className="w-full px-3 py-2 text-xs bg-[#060911] border border-slate-800 rounded-lg text-slate-200 cursor-pointer"
                    >
                      <option value="front_back">Front + Back Pairs</option>
                      <option value="back_only">QR Side Only</option>
                      <option value="front_only">Identity Front Only</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1.5">Card Theme</label>
                    <select
                      value={cardTheme}
                      onChange={(e) => setCardTheme(e.target.value as CardVisualTheme)}
                      className="w-full px-3 py-2 text-xs bg-[#060911] border border-slate-800 rounded-lg text-slate-200 cursor-pointer"
                    >
                      <option value="black_royal">Black + Royal Blue</option>
                      <option value="obsidian_matte">Obsidian Matte</option>
                      <option value="ivory_shop">Crisp White Shop Card</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1.5">Scan Prompt</label>
                    <input
                      type="text"
                      value={scanPrompt}
                      onChange={(e) => setScanPrompt(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-[#060911] border border-slate-800 rounded-lg text-slate-200"
                    />
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1.5">
                      Grid Columns
                    </label>
                    <div className="grid grid-cols-3 gap-1 p-0.5 bg-[#060911] border border-slate-800 rounded-lg">
                      {([2, 3, 4] as const).map((cols) => (
                        <button
                          key={cols}
                          type="button"
                          onClick={() => setGridColumns(cols)}
                          className={`py-1.5 text-xs font-mono rounded-md cursor-pointer ${
                            gridColumns === cols
                              ? 'bg-[#2563EB] text-white'
                              : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          {cols} Cols
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1.5">Spacing</label>
                    <select
                      value={spacing}
                      onChange={(e) => setSpacing(e.target.value as SpacingPreset)}
                      className="w-full px-3 py-2 text-xs bg-[#060911] border border-slate-800 rounded-lg text-slate-200 cursor-pointer"
                    >
                      <option value="compact">Compact</option>
                      <option value="standard">Standard</option>
                      <option value="spacious">Spacious</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1.5">Scan Prompt</label>
                    <input
                      type="text"
                      value={scanPrompt}
                      onChange={(e) => setScanPrompt(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-[#060911] border border-slate-800 rounded-lg text-slate-200"
                    />
                  </div>
                </>
              )}
            </div>

            {/* Toggle Marks & Labels */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800">
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowCropMarks(!showCropMarks)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border cursor-pointer ${
                    showCropMarks
                      ? 'bg-[#2563EB]/20 border-[#3B82F6] text-white'
                      : 'bg-[#060911] border-slate-800 text-slate-400'
                  }`}
                >
                  <Scissors className="w-3.5 h-3.5" />
                  Cut / Crop Marks
                </button>
                <button
                  type="button"
                  onClick={() => setShowTitleLabel(!showTitleLabel)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border cursor-pointer ${
                    showTitleLabel
                      ? 'bg-[#2563EB]/20 border-[#3B82F6] text-white'
                      : 'bg-[#060911] border-slate-800 text-slate-400'
                  }`}
                >
                  {showTitleLabel && <Check className="w-3.5 h-3.5" />}
                  Show Name / Shop Label
                </button>
              </div>

              <div className="inline-flex items-center gap-2">
                <span className="text-[11px] font-medium text-slate-400">
                  Include Permanent Slug:
                </span>
                <div className="inline-flex items-center p-0.5 bg-[#060911] border border-slate-800 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setShowSlugLabel(true)}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer ${
                      showSlugLabel
                        ? 'bg-[#2563EB] text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    With Slug
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowSlugLabel(false)}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer ${
                      !showSlugLabel
                        ? 'bg-[#2563EB] text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Without Slug
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* LIVE PRINTABLE A4 SHEET PREVIEW (Rendered both on-screen and during window.print()) */}
      {layoutPreset === 'slug_sheet' ? (
        <SlugReferenceSheet
          qrs={selectedQrs.length > 0 ? selectedQrs : qrs}
          settings={settings}
          onUpdateNote={onUpdateNote}
          onSelectQr={onEditQR}
        />
      ) : (
      <div className="bg-white text-slate-900 rounded-2xl p-6 sm:p-8 border border-slate-300 shadow-2xl print:border-0 print:shadow-none print:p-0">
        <div className="flex items-center justify-between pb-4 mb-6 border-b border-slate-200 no-print">
          <div>
            <h3 className="text-sm font-bold text-slate-900 font-display">
              A4 Print Sheet Live Preview
            </h3>
            <p className="text-xs text-slate-500 tabular-nums">
              {selectedQrs.length} {layoutPreset === 'cr80_cards' ? 'CR80 Cards' : 'QR Stickers'} ·
              Ready for high-DPI print or Save as PDF
            </p>
          </div>
          <span className="font-mono text-xs text-slate-500">
            {layoutPreset === 'cr80_cards' ? '85.6mm × 54mm' : 'A4 Sticker Grid'}
          </span>
        </div>

        {selectedQrs.length === 0 ? (
          <div className="py-16 text-center text-sm text-slate-500">
            Select one or more QR codes above to preview your printable sheet.
          </div>
        ) : layoutPreset === 'sticker_grid' ? (
          <div
            className={`grid ${gapClass} ${
              gridColumns === 2
                ? 'grid-cols-2'
                : gridColumns === 4
                  ? 'grid-cols-2 sm:grid-cols-4'
                  : 'grid-cols-2 sm:grid-cols-3'
            }`}
          >
            {selectedQrs.map((qr) => {
              const resolverUrl = qrService.getQrPayload(qr, settings);
              const styleJson = getStyleJson(qr);
              return (
                <div
                  key={qr.id}
                  className={`relative p-4 flex flex-col items-center text-center break-inside-avoid bg-white rounded-xl ${
                    showCropMarks
                      ? 'border border-dashed border-slate-400'
                      : 'border border-slate-200'
                  }`}
                >
                  {showTitleLabel && (
                    <div className="text-xs font-bold text-slate-900 truncate w-full mb-2">
                      {getHolderName(qr)}
                    </div>
                  )}
                  <QRCodeGraphic
                    value={resolverUrl}
                    customization={qr.customization}
                    qrStyleJson={styleJson}
                    size={gridColumns === 4 ? 120 : 150}
                    fallbackCaption={qr.profile.company || qr.title}
                    includeSlug={false}
                  />
                  {scanPrompt && (
                    <div className="mt-2 text-[10px] font-semibold uppercase tracking-wider text-blue-700">
                      {scanPrompt}
                    </div>
                  )}
                  {showSlugLabel && (
                    <div className="mt-0.5 font-mono text-[11px] font-semibold text-slate-700">
                      {qr.slug}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          /* CR80 Smart Business Card Sheet (85.6mm x 54mm physical dimensions on print) */
          <div className={`grid grid-cols-1 md:grid-cols-2 ${gapClass} print:flex print:flex-wrap print:gap-[6mm]`}>
            {selectedQrs.map((qr) => {
              const resolverUrl = qrService.getQrPayload(qr, settings);
              const styleJson = getStyleJson(qr);
              const resolvedStyle = resolveQRStyle(
                qr.customization,
                qr.profile.company || qr.title,
                styleJson
              );
              const isDarkQrFrame =
                resolvedStyle.themeMode === 'shop_backdrop' &&
                resolvedStyle.backdropScrim === 'dark';
              const isIvory = cardTheme === 'ivory_shop';
              const cardBg =
                cardTheme === 'black_royal'
                  ? 'bg-gradient-to-br from-[#060911] via-[#0B142C] to-[#1D4ED8] text-white'
                  : cardTheme === 'obsidian_matte'
                    ? 'bg-[#0B0F19] text-white'
                    : 'bg-white text-slate-900 border border-slate-300';

              return (
                <React.Fragment key={qr.id}>
                  {/* Front Side */}
                  {(cardSides === 'front_back' || cardSides === 'front_only') && (
                    <div
                      className={`relative rounded-xl overflow-hidden break-inside-avoid aspect-[85.6/54] print:aspect-auto print:w-[85.6mm] print:h-[54mm] print:shrink-0 p-5 flex flex-col justify-between ${cardBg} ${
                        showCropMarks ? 'ring-1 ring-dashed ring-slate-400 ring-offset-4' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span
                            className={`w-6 h-6 rounded-md flex items-center justify-center font-display font-extrabold text-xs ${
                              isIvory
                                ? 'bg-[#0B0F19] text-white'
                                : 'bg-[#2563EB] text-white'
                            }`}
                          >
                            T
                          </span>
                          <span className="font-display font-bold text-xs tracking-widest uppercase">
                            {qr.profile.company || settings.organizationName || 'TAPZO'}
                          </span>
                        </div>
                        <span
                          className={`font-mono text-[10px] ${
                            isIvory ? 'text-slate-500' : 'text-blue-200/70'
                          }`}
                        >
                          NFC · QR
                        </span>
                      </div>

                      <div>
                        <div className="text-lg font-bold font-display leading-tight truncate">
                          {getHolderName(qr)}
                        </div>
                        <div
                          className={`text-xs mt-1 truncate ${
                            isIvory ? 'text-slate-600' : 'text-blue-100/80'
                          }`}
                        >
                          {getHolderSubtitle(qr)}
                        </div>
                      </div>

                      <div className="flex items-center justify-between text-[10px]">
                        <span className={isIvory ? 'text-slate-500' : 'text-slate-300'}>
                          {qr.profile.website || qr.profile.email || 'Tap or scan back'}
                        </span>
                        {showSlugLabel && (
                          <span
                            className={`font-mono ${
                              isIvory ? 'text-slate-600' : 'text-blue-200/80'
                            }`}
                          >
                            {qr.slug}
                          </span>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Back Side (QR Code Side) */}
                  {(cardSides === 'front_back' || cardSides === 'back_only') && (
                    <div
                      className={`relative rounded-xl overflow-hidden break-inside-avoid aspect-[85.6/54] print:aspect-auto print:w-[85.6mm] print:h-[54mm] print:shrink-0 p-5 flex items-center justify-between gap-4 ${cardBg} ${
                        showCropMarks ? 'ring-1 ring-dashed ring-slate-400 ring-offset-4' : ''
                      }`}
                    >
                      <div className="flex flex-col justify-between h-full min-w-0 py-0.5">
                        <div>
                          <div className="text-[10px] font-display font-bold uppercase tracking-widest text-[#60A5FA]">
                            {qr.profile.company || 'TAPZO'}
                          </div>
                          {showTitleLabel && (
                            <div className="text-sm font-bold font-display mt-1 truncate">
                              {getHolderName(qr)}
                            </div>
                          )}
                          <div
                            className={`text-[11px] mt-1 ${
                              isIvory ? 'text-slate-600' : 'text-slate-300'
                            }`}
                          >
                            {scanPrompt || 'Scan to Connect'}
                          </div>
                        </div>

                        {showSlugLabel && (
                          <div
                            className={`font-mono text-[11px] ${
                              isIvory ? 'text-slate-500' : 'text-blue-200/80'
                            }`}
                          >
                            {qr.slug}
                          </div>
                        )}
                      </div>

                      <div
                        className={`p-2 rounded-xl shadow-md shrink-0 flex items-center justify-center ${
                          isDarkQrFrame
                            ? 'bg-[#060911] ring-1 ring-white/15'
                            : 'bg-white'
                        }`}
                      >
                        <QRCodeGraphic
                          value={resolverUrl}
                          customization={qr.customization}
                          qrStyleJson={styleJson}
                          size={108}
                          fallbackCaption={qr.profile.company || qr.title}
                          includeSlug={false}
                        />
                      </div>
                    </div>
                  )}
                </React.Fragment>
              );
            })}
          </div>
        )}
      </div>
      )}
    </div>
  );
};
