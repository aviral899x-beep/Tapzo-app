import React, { useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  Check,
  Copy,
  CopyPlus,
  Download,
  Edit3,
  Loader2,
  Pause,
  Play,
  Plus,
  Printer,
  QrCode,
  Search,
  Smartphone,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { ConfirmModal } from '../components/ConfirmModal';
import { QRCodeGraphic } from '../components/QRCodeGraphic';
import { QuickAssignModal } from '../components/QuickAssignModal';
import { qrService } from '../services/qrService';
import { AppSettings, DynamicQR, QRMode, QRStatus, ScanLog } from '../types/qr';
import { downloadQRPng, downloadQRSvg } from '../utils/qrExport';

interface DashboardViewProps {
  qrs: DynamicQR[];
  scans?: ScanLog[];
  settings: AppSettings;
  isLoading?: boolean;
  isRealtimeLive?: boolean;
  liveSummary?: {
    totalQrs: number;
    activeQrs: number;
    pausedQrs: number;
    totalScans: number;
    syncedAt: string;
  } | null;
  onCreateNew: () => void;
  onEditQR: (id: string) => void;
  onDuplicateQR: (id: string) => Promise<void> | void;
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
  onToggleStatus: (id: string) => Promise<void> | void;
  onDeleteQR: (id: string) => Promise<void> | void;
  onSimulateScan: (qr: DynamicQR) => void;
  onViewAnalytics: (qrId: string) => void;
  onOpenPrintStudio: (qrIds?: string[]) => void;
  onOpenSettings?: () => void;
}

const MODE_LABELS: Record<QRMode, string> = {
  SMART_PROFILE: 'Smart Profile',
  REDIRECT_URL: 'Direct URL',
  WHATSAPP: 'WhatsApp',
  UPI_PAYMENT: 'UPI Payment',
};

export const DashboardView: React.FC<DashboardViewProps> = ({
  qrs,
  scans = [],
  settings,
  isLoading = false,
  isRealtimeLive = false,
  liveSummary = null,
  onCreateNew,
  onEditQR,
  onDuplicateQR,
  onQuickAssignQR,
  onToggleStatus,
  onDeleteQR,
  onSimulateScan,
  onViewAnalytics,
  onOpenPrintStudio,
  onOpenSettings,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | QRStatus>('ALL');
  const [modeFilter, setModeFilter] = useState<'ALL' | QRMode>('ALL');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [downloadMenuId, setDownloadMenuId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DynamicQR | null>(null);
  const [assignTarget, setAssignTarget] = useState<DynamicQR | null>(null);

  const stats = useMemo(() => {
    const localTotal = qrs.length;
    const localActive = qrs.filter((q) => q.status === 'ACTIVE').length;
    const localPaused = qrs.filter((q) => q.status === 'PAUSED').length;
    const localScans = qrs.reduce((acc, q) => acc + (q.scanCount || 0), 0);

    const total = liveSummary ? liveSummary.totalQrs : localTotal;
    const active = liveSummary ? liveSummary.activeQrs : localActive;
    const paused = liveSummary ? liveSummary.pausedQrs : localPaused;
    const totalScans = liveSummary ? liveSummary.totalScans : localScans;

    const todayKey = new Date().toISOString().slice(0, 10);
    const scansToday = scans.filter((s) => s.timestamp.slice(0, 10) === todayKey).length;

    return { total, active, paused, totalScans, scansToday };
  }, [qrs, scans, liveSummary]);

  const filteredQrs = useMemo(() => {
    const query = search.trim().toLowerCase();
    return qrs.filter((q) => {
      if (statusFilter !== 'ALL' && q.status !== statusFilter) return false;
      if (modeFilter !== 'ALL' && q.mode !== modeFilter) return false;
      if (!query) return true;
      const haystack = [
        q.title,
        q.clientName,
        q.slug,
        q.profile.fullName,
        q.profile.company,
        q.redirect.targetUrl,
        q.whatsapp.phone,
        q.upi.upiId,
        q.batchName || '',
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(query);
    });
  }, [qrs, search, statusFilter, modeFilter]);

  const handleCopyLink = (qr: DynamicQR) => {
    const url = qrService.getResolverUrl(qr.slug, settings);
    navigator.clipboard?.writeText(url);
    setCopiedId(qr.id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleSelectAllFiltered = () => {
    const filteredIds = filteredQrs.map((q) => q.id);
    const allSelected =
      filteredIds.length > 0 && filteredIds.every((id) => selectedIds.includes(id));
    if (allSelected) {
      setSelectedIds((prev) => prev.filter((id) => !filteredIds.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...filteredIds])));
    }
  };

  const getTargetSummary = (qr: DynamicQR): string => {
    switch (qr.mode) {
      case 'SMART_PROFILE':
        if (!qr.assigned && !qr.profile.fullName) return 'Unassigned smart card';
        return [qr.profile.fullName, qr.profile.designation, qr.profile.company]
          .filter(Boolean)
          .join(' · ');
      case 'REDIRECT_URL':
        return qr.redirect.targetUrl || 'No destination URL set';
      case 'WHATSAPP':
        return qr.whatsapp.phone ? `wa.me/${qr.whatsapp.phone.replace(/[^\d]/g, '')}` : 'No phone set';
      case 'UPI_PAYMENT':
        return qr.upi.upiId || 'No UPI ID set';
    }
  };

  return (
    <div className="space-y-6">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="tapzo-card-hover rounded-xl p-5">
          <div className="text-xs font-medium text-slate-400">Total Dynamic QRs</div>
          <div className="mt-2 text-2xl font-bold text-white font-display tabular-nums">
            {stats.total.toLocaleString()}
          </div>
          <div className="mt-1 text-xs text-slate-400">Permanent slugs issued</div>
        </div>

        <div className="tapzo-card-hover rounded-xl p-5">
          <div className="text-xs font-medium text-slate-400">Active QRs</div>
          <div className="mt-2 text-2xl font-bold text-emerald-400 font-display tabular-nums">
            {stats.active.toLocaleString()}
          </div>
          <div className="mt-1 text-xs text-slate-400">Resolving live scans</div>
        </div>

        <div className="rounded-xl p-5 bg-gradient-to-br from-[#111827] to-[#0B1530] border border-[#2563EB]/45 shadow-lg shadow-blue-950/30 transition-colors hover:border-[#3B82F6]/70">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-200">
              <Activity className="w-3.5 h-3.5 text-[#60A5FA]" />
              Total Scans
            </span>
            <span
              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-semibold ${
                isRealtimeLive
                  ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                  : 'bg-blue-500/15 text-[#60A5FA] border border-blue-500/30'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  isRealtimeLive ? 'bg-emerald-400 animate-pulse' : 'bg-[#60A5FA]'
                }`}
              />
              {isRealtimeLive ? 'Live' : 'Synced'}
            </span>
          </div>
          <div className="mt-2 text-2xl font-bold text-white font-display tabular-nums">
            {stats.totalScans.toLocaleString()}
          </div>
          <div className="mt-1 text-xs text-blue-200/75 tabular-nums">
            {stats.scansToday > 0
              ? `+${stats.scansToday.toLocaleString()} today across all QRs`
              : 'Aggregated across all Supabase QRs'}
          </div>
        </div>

        <div className="tapzo-card-hover rounded-xl p-5">
          <div className="text-xs font-medium text-slate-400">Paused QRs</div>
          <div className="mt-2 text-2xl font-bold text-amber-400 font-display tabular-nums">
            {stats.paused.toLocaleString()}
          </div>
          <div className="mt-1 text-xs text-slate-400">Temporarily disabled</div>
        </div>
      </div>

      {/* Filter, Search & Bulk Print Bar */}
      <div className="tapzo-card rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by title, client, slug, URL, or batch..."
            className="w-full pl-10 pr-4 py-2 text-sm bg-[#060911] border border-slate-800 rounded-lg text-white placeholder:text-slate-500 focus:outline-none focus:border-[#3B82F6] transition-colors"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {selectedIds.length > 0 && (
            <button
              type="button"
              onClick={() => onOpenPrintStudio(selectedIds)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              Print Selected ({selectedIds.length})
            </button>
          )}

          {/* Segmented Status Filter */}
          <div
            className="inline-flex items-center p-1 bg-[#060911] border border-slate-800 rounded-lg"
            role="group"
            aria-label="Filter by status"
          >
            {(['ALL', 'ACTIVE', 'PAUSED'] as const).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setStatusFilter(status)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  statusFilter === status
                    ? 'bg-[#2563EB] text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {status === 'ALL' ? 'All' : status === 'ACTIVE' ? 'Active' : 'Paused'}
              </button>
            ))}
          </div>

          {/* Mode Selector */}
          <select
            value={modeFilter}
            onChange={(e) => setModeFilter(e.target.value as 'ALL' | QRMode)}
            aria-label="Filter by QR mode"
            className="px-3 py-2 text-xs font-medium bg-[#060911] border border-slate-800 rounded-lg text-slate-200 focus:outline-none focus:border-[#3B82F6] cursor-pointer"
          >
            <option value="ALL">All Modes</option>
            <option value="SMART_PROFILE">Smart Profile</option>
            <option value="REDIRECT_URL">Direct URL</option>
            <option value="WHATSAPP">WhatsApp</option>
            <option value="UPI_PAYMENT">UPI Payment</option>
          </select>
        </div>
      </div>

      {/* Live QR List / Table */}
      {isLoading && qrs.length === 0 ? (
        <div className="tapzo-card rounded-xl p-12 text-center space-y-3">
          <Loader2 className="w-8 h-8 text-[#60A5FA] animate-spin mx-auto" />
          <div className="text-sm font-medium text-white">Syncing TAPZO Database...</div>
          <p className="text-xs text-slate-400">
            Loading dynamic QR codes, smart profiles, and analytics from Supabase.
          </p>
        </div>
      ) : filteredQrs.length === 0 ? (
        <div className="tapzo-card rounded-xl p-12 text-center">
          <div className="w-12 h-12 rounded-xl bg-[#0B0F19] border border-slate-800 text-[#60A5FA] flex items-center justify-center mx-auto mb-4">
            <QrCode className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold text-white font-display">
            {qrs.length === 0 ? 'No Dynamic QR Codes Yet' : 'No Matching QR Codes'}
          </h3>
          <p className="text-sm text-slate-400 mt-1.5 max-w-md mx-auto">
            {qrs.length === 0
              ? 'Create your first permanent dynamic QR code or load sample TAPZO cards in Settings & Backup.'
              : 'Try adjusting your search keywords or clearing the status and mode filters.'}
          </p>
          <div className="mt-6 flex items-center justify-center gap-3">
            {qrs.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setStatusFilter('ALL');
                  setModeFilter('ALL');
                }}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800 cursor-pointer"
              >
                Reset Filters
              </button>
            )}
            <button
              type="button"
              onClick={onCreateNew}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Create Dynamic QR
            </button>
          </div>
        </div>
      ) : (
        <div className="tapzo-card rounded-xl overflow-hidden">
          {/* Desktop Data Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 bg-[#0B0F19] text-xs font-medium text-slate-400">
                  <th className="py-3 px-4 w-10">
                    <input
                      type="checkbox"
                      checked={
                        filteredQrs.length > 0 &&
                        filteredQrs.every((q) => selectedIds.includes(q.id))
                      }
                      onChange={toggleSelectAllFiltered}
                      aria-label="Select all filtered QRs"
                      className="accent-[#2563EB] rounded cursor-pointer"
                    />
                  </th>
                  <th className="py-3 px-4">QR & Card Identity</th>
                  <th className="py-3 px-4">Permanent Slug</th>
                  <th className="py-3 px-4">Mode & Live Destination</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Scans</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80 text-sm">
                {filteredQrs.map((qr) => {
                  const resolverUrl = qrService.getResolverUrl(qr.slug, settings);
                  const isChecked = selectedIds.includes(qr.id);
                  return (
                    <tr
                      key={qr.id}
                      className={`hover:bg-blue-500/5 transition-colors ${
                        isChecked ? 'bg-blue-500/10' : ''
                      }`}
                    >
                      <td className="py-3.5 px-4">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleSelect(qr.id)}
                          aria-label={`Select ${qr.title}`}
                          className="accent-[#2563EB] rounded cursor-pointer"
                        />
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-3">
                          <div className="w-11 h-11 rounded-lg border border-slate-700 bg-white p-1 shrink-0 flex items-center justify-center overflow-hidden">
                            <QRCodeGraphic
                              value={resolverUrl}
                              customization={qr.customization}
                              qrStyleJson={qr.qr_style_json}
                              size={36}
                              className="max-w-full max-h-full w-auto h-auto"
                            />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-white truncate max-w-[200px]">
                                {qr.title}
                              </span>
                              {qr.priorityTier === 'FLAGSHIP' && (
                                <span className="px-1.5 py-0.5 rounded bg-[#2563EB]/20 border border-blue-500/40 text-[10px] font-semibold text-[#60A5FA] shrink-0">
                                  Flagship
                                </span>
                              )}
                              {qr.priorityTier === 'HIGH_VALUE' && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-[10px] font-semibold text-amber-300 shrink-0">
                                  High Value
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-slate-400 flex items-center gap-1.5 truncate max-w-[220px]">
                              <span>{qr.clientName || 'Unassigned'}</span>
                              {qr.batchName && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-[#60A5FA]">{qr.batchName}</span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-xs font-medium text-[#60A5FA]">
                            {qr.slug}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopyLink(qr)}
                            className="p-1 rounded-md text-slate-400 hover:text-[#60A5FA] hover:bg-blue-500/10 transition-colors cursor-pointer"
                            title={`Copy ${resolverUrl}`}
                            aria-label={`Copy scan URL for ${qr.slug}`}
                          >
                            {copiedId === qr.id ? (
                              <Check className="w-3.5 h-3.5 text-emerald-400" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="text-xs font-medium text-slate-200">
                          {MODE_LABELS[qr.mode]}
                        </div>
                        <div className="text-xs text-slate-400 truncate max-w-[220px] mt-0.5">
                          {getTargetSummary(qr)}
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onToggleStatus(qr.id)}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border transition-colors cursor-pointer ${
                              qr.status === 'ACTIVE'
                                ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/25'
                                : 'bg-amber-500/15 border-amber-500/30 text-amber-400 hover:bg-amber-500/25'
                            }`}
                            title="Click to toggle Active / Paused"
                          >
                            {qr.status === 'ACTIVE' ? (
                              <>
                                <Play className="w-3 h-3 fill-emerald-400 text-emerald-400" />
                                Active
                              </>
                            ) : (
                              <>
                                <Pause className="w-3 h-3 fill-amber-400 text-amber-400" />
                                Paused
                              </>
                            )}
                          </button>

                          {!qr.assigned && (
                            <button
                              type="button"
                              onClick={() => setAssignTarget(qr)}
                              className="px-2 py-1 rounded-full text-[11px] font-medium bg-slate-800 border border-slate-700 text-slate-300 hover:border-blue-500/40 hover:text-[#60A5FA] cursor-pointer"
                            >
                              Assign
                            </button>
                          )}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 text-right font-mono text-xs font-semibold text-white tabular-nums">
                        {qr.scanCount.toLocaleString()}
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="flex items-center justify-end gap-0.5 relative">
                          <button
                            type="button"
                            onClick={() => onEditQR(qr.id)}
                            className="p-2 rounded-lg text-slate-400 hover:text-[#60A5FA] hover:bg-blue-500/10 transition-colors cursor-pointer"
                            title="Edit Live Info & Brand Logo"
                            aria-label={`Edit ${qr.title}`}
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDuplicateQR(qr.id)}
                            className="p-2 rounded-lg text-slate-400 hover:text-[#60A5FA] hover:bg-blue-500/10 transition-colors cursor-pointer"
                            title="Clone / Duplicate with fresh slug"
                            aria-label={`Duplicate ${qr.title}`}
                          >
                            <CopyPlus className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenPrintStudio([qr.id])}
                            className="p-2 rounded-lg text-slate-400 hover:text-[#60A5FA] hover:bg-blue-500/10 transition-colors cursor-pointer"
                            title="Open in Print Studio"
                            aria-label={`Print ${qr.title}`}
                          >
                            <Printer className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onSimulateScan(qr)}
                            className="p-2 rounded-lg text-slate-400 hover:text-emerald-400 hover:bg-emerald-500/10 transition-colors cursor-pointer"
                            title="Test Scan (/q/:slug)"
                            aria-label={`Preview scan for ${qr.title}`}
                          >
                            <Smartphone className="w-4 h-4" />
                          </button>

                          <div className="relative">
                            <button
                              type="button"
                              onClick={() =>
                                setDownloadMenuId(downloadMenuId === qr.id ? null : qr.id)
                              }
                              className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
                              title="Download SVG / PNG"
                              aria-label={`Download QR for ${qr.title}`}
                            >
                              <Download className="w-4 h-4" />
                            </button>
                            {downloadMenuId === qr.id && (
                              <div
                                className="absolute right-0 mt-1 w-44 bg-[#0B0F19] border border-blue-500/30 rounded-xl shadow-2xl py-1.5 z-20"
                                onMouseLeave={() => setDownloadMenuId(null)}
                              >
                                <button
                                  type="button"
                                  onClick={() => {
                                    downloadQRSvg(
                                      resolverUrl,
                                      qr.customization,
                                      qr.slug,
                                      qr.profile.company || qr.title,
                                      qr.qr_style_json
                                    );
                                    setDownloadMenuId(null);
                                  }}
                                  className="w-full text-left px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-blue-500/15 cursor-pointer"
                                >
                                  Print-Ready SVG
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    downloadQRPng(
                                      resolverUrl,
                                      qr.customization,
                                      qr.slug,
                                      1600,
                                      qr.profile.company || qr.title,
                                      qr.qr_style_json
                                    );
                                    setDownloadMenuId(null);
                                  }}
                                  className="w-full text-left px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-blue-500/15 cursor-pointer"
                                >
                                  High-DPI PNG (1600px)
                                </button>
                              </div>
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={() => onViewAnalytics(qr.id)}
                            className="p-2 rounded-lg text-slate-400 hover:text-[#60A5FA] hover:bg-blue-500/10 transition-colors cursor-pointer"
                            title="View Scan Analytics"
                            aria-label={`View analytics for ${qr.title}`}
                          >
                            <BarChart3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(qr)}
                            className="p-2 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                            title="Delete QR"
                            aria-label={`Delete ${qr.title}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Card List */}
          <div className="md:hidden divide-y divide-slate-800">
            {filteredQrs.map((qr) => {
              const resolverUrl = qrService.getResolverUrl(qr.slug, settings);
              return (
                <div key={qr.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-12 h-12 rounded-lg border border-slate-700 bg-white p-1 shrink-0 flex items-center justify-center overflow-hidden">
                        <QRCodeGraphic
                          value={resolverUrl}
                          customization={qr.customization}
                          qrStyleJson={qr.qr_style_json}
                          size={38}
                          className="max-w-full max-h-full w-auto h-auto"
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="font-semibold text-sm text-white truncate">{qr.title}</div>
                        <div className="text-xs text-slate-400 flex items-center gap-1.5 mt-0.5">
                          <span className="font-mono text-[#60A5FA]">{qr.slug}</span>
                          <span aria-hidden="true">·</span>
                          <span>{MODE_LABELS[qr.mode]}</span>
                        </div>
                      </div>
                    </div>
                    <span className="font-mono text-xs font-semibold text-white tabular-nums shrink-0">
                      {qr.scanCount} scans
                    </span>
                  </div>

                  <div className="text-xs text-slate-400 truncate">{getTargetSummary(qr)}</div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onToggleStatus(qr.id)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border cursor-pointer ${
                          qr.status === 'ACTIVE'
                            ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400'
                            : 'bg-amber-500/15 border-amber-500/30 text-amber-400'
                        }`}
                      >
                        {qr.status === 'ACTIVE' ? 'Active' : 'Paused'}
                      </button>
                      {qr.priorityTier === 'FLAGSHIP' && (
                        <span className="px-1.5 py-0.5 rounded bg-[#2563EB]/20 border border-blue-500/40 text-[10px] font-semibold text-[#60A5FA]">
                          Flagship
                        </span>
                      )}
                      {qr.priorityTier === 'HIGH_VALUE' && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-[10px] font-semibold text-amber-300">
                          High Value
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {!qr.assigned && (
                        <button
                          type="button"
                          onClick={() => setAssignTarget(qr)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-blue-500/30 text-[#60A5FA] cursor-pointer"
                        >
                          <UserCheck className="w-3.5 h-3.5" />
                          Assign
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleCopyLink(qr)}
                        className="p-1.5 rounded-lg border border-slate-800 text-slate-300 hover:text-[#60A5FA] cursor-pointer"
                        title="Copy Link"
                        aria-label={`Copy scan URL for ${qr.slug}`}
                      >
                        {copiedId === qr.id ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          downloadQRPng(
                            resolverUrl,
                            qr.customization,
                            qr.slug,
                            1600,
                            qr.profile.company || qr.title,
                            qr.qr_style_json
                          )
                        }
                        className="p-1.5 rounded-lg border border-slate-800 text-slate-300 hover:text-white cursor-pointer"
                        title="Download High-DPI PNG"
                        aria-label={`Download PNG for ${qr.title}`}
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenPrintStudio([qr.id])}
                        className="p-1.5 rounded-lg border border-slate-800 text-slate-300 hover:text-[#60A5FA] cursor-pointer"
                        title="Open in Print Studio"
                        aria-label={`Print ${qr.title}`}
                      >
                        <Printer className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onViewAnalytics(qr.id)}
                        className="p-1.5 rounded-lg border border-slate-800 text-slate-300 hover:text-[#60A5FA] cursor-pointer"
                        title="View Analytics"
                        aria-label={`View analytics for ${qr.title}`}
                      >
                        <BarChart3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDuplicateQR(qr.id)}
                        className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-700 text-slate-300 cursor-pointer"
                      >
                        Clone
                      </button>
                      <button
                        type="button"
                        onClick={() => onSimulateScan(qr)}
                        className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-700 text-slate-300 cursor-pointer"
                      >
                        Test
                      </button>
                      <button
                        type="button"
                        onClick={() => onEditQR(qr.id)}
                        className="px-2.5 py-1.5 text-xs font-medium rounded-lg bg-[#2563EB] text-white cursor-pointer"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(qr)}
                        className="p-1.5 rounded-lg border border-rose-500/25 text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                        title="Delete QR"
                        aria-label={`Delete ${qr.title}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <QuickAssignModal
        qr={assignTarget}
        settings={settings}
        onClose={() => setAssignTarget(null)}
        onAssign={onQuickAssignQR}
        onOpenFullStudio={onEditQR}
        onOpenSettings={onOpenSettings}
      />

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Dynamic QR Code?"
        description={
          deleteTarget
            ? `Deleting "${deleteTarget.title}" (${deleteTarget.slug}) will permanently remove it from this workspace. Any printed cards encoding this slug will stop resolving.`
            : ''
        }
        confirmLabel="Delete QR"
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) {
            onDeleteQR(deleteTarget.id);
            setSelectedIds((prev) => prev.filter((id) => id !== deleteTarget.id));
            setDeleteTarget(null);
          }
        }}
      />
    </div>
  );
};
