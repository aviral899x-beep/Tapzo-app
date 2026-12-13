import React, { useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  Bell,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CopyPlus,
  Download,
  Edit3,
  ExternalLink,
  FileSpreadsheet,
  KeyRound,
  Loader2,
  Mail,
  Pause,
  Play,
  Plus,
  Printer,
  QrCode,
  Search,
  Send,
  Smartphone,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { AdminResetPinModal } from '../components/AdminResetPinModal';
import { ConfirmModal } from '../components/ConfirmModal';
import { CustomValidityModal } from '../components/CustomValidityModal';
import { QRCodeGraphic } from '../components/QRCodeGraphic';
import { QuickAssignModal } from '../components/QuickAssignModal';
import { qrService } from '../services/qrService';
import {
  AppSettings,
  DynamicQR,
  QRMode,
  QRStatus,
  RenewalNotification,
  RenewalPlanKey,
  ScanLog,
} from '../types/qr';
import { downloadQRPng, downloadQRSvg } from '../utils/qrExport';
import {
  buildRenewalApprovalEmailHref,
  formatExpiryDate,
  formatInrPrice,
  getDaysUntilExpiry,
  getSubscriptionDisplayStatus,
  isSubscriptionExpiringSoon,
} from '../utils/subscription';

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
  onExtendValidity: (
    qrId: string,
    spec: {
      planKey?: RenewalPlanKey;
      months?: number;
      days?: number;
      customDateIso?: string;
    }
  ) => Promise<void>;
  onApproveRenewalNotification: (
    qrId: string,
    notificationId: string
  ) => Promise<{ qr: DynamicQR; notification: RenewalNotification } | null>;
  onResetClientPin: (qrId: string, newPin: string) => Promise<void>;
  onBulkPauseQRs: (ids: string[]) => Promise<void>;
  onBulkExtendQRs: (ids: string[]) => Promise<void>;
  onBulkDeleteQRs: (ids: string[]) => Promise<void>;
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
  onExtendValidity,
  onApproveRenewalNotification,
  onResetClientPin,
  onBulkPauseQRs,
  onBulkExtendQRs,
  onBulkDeleteQRs,
  onSimulateScan,
  onViewAnalytics,
  onOpenPrintStudio,
  onOpenSettings,
}) => {
  const [activeTab, setActiveTab] = useState<'cards' | 'notifications'>('cards');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<
    'ALL' | QRStatus | 'EXPIRING_SOON' | 'EXPIRED'
  >('ALL');
  const [modeFilter, setModeFilter] = useState<'ALL' | QRMode>('ALL');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [downloadMenuId, setDownloadMenuId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DynamicQR | null>(null);
  const [assignTarget, setAssignTarget] = useState<DynamicQR | null>(null);
  const [validityTarget, setValidityTarget] = useState<DynamicQR | null>(null);
  const [pinResetTarget, setPinResetTarget] = useState<DynamicQR | null>(null);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [bulkBusy, setBulkBusy] = useState<'pause' | 'extend' | 'delete' | null>(null);
  const [extendingId, setExtendingId] = useState<string | null>(null);
  const [sendingAlertId, setSendingAlertId] = useState<string | null>(null);
  const [approvingNotifId, setApprovingNotifId] = useState<string | null>(null);
  const [actionBanner, setActionBanner] = useState<{
    message: string;
    href?: string;
    hrefLabel?: string;
  } | null>(null);

  const renewalNotifications = useMemo(() => {
    const all: RenewalNotification[] = [];
    for (const qr of qrs) {
      if (Array.isArray(qr.renewalRequests)) {
        for (const req of qr.renewalRequests) {
          all.push(req);
        }
      }
    }
    return all.sort((a, b) => {
      if (a.status !== b.status) return a.status === 'PENDING' ? -1 : 1;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [qrs]);

  const pendingNotificationCount = useMemo(
    () => renewalNotifications.filter((n) => n.status === 'PENDING').length,
    [renewalNotifications]
  );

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

  const expiringSoonCount = useMemo(
    () => qrs.filter((q) => isSubscriptionExpiringSoon(q)).length,
    [qrs]
  );

  const filteredQrs = useMemo(() => {
    const query = search.trim().toLowerCase();
    return qrs.filter((q) => {
      const displayStatus = getSubscriptionDisplayStatus(q);
      if (statusFilter === 'EXPIRING_SOON') {
        if (!isSubscriptionExpiringSoon(q)) return false;
      } else if (statusFilter === 'EXPIRED') {
        if (displayStatus !== 'Expired') return false;
      } else if (statusFilter !== 'ALL' && q.status !== statusFilter) {
        return false;
      }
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
        q.clientSignIn?.whatsapp || '',
        q.clientSignIn?.email || '',
        q.batchName || '',
        q.note || '',
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(query);
    });
  }, [qrs, search, statusFilter, modeFilter]);

  const handleExportCsv = () => {
    const exportList = filteredQrs.length > 0 ? filteredQrs : qrs;
    if (exportList.length === 0) return;
    const csv = qrService.exportQRsCsv(exportList, settings);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tapzo-cards-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setActionBanner({
      message: `Exported ${exportList.length} card ${exportList.length === 1 ? 'record' : 'records'} to CSV.`,
    });
  };

  const handleBulkPause = async () => {
    if (selectedIds.length === 0 || bulkBusy) return;
    setBulkBusy('pause');
    try {
      const count = selectedIds.length;
      await onBulkPauseQRs(selectedIds);
      setSelectedIds([]);
      setActionBanner({ message: `Paused ${count} selected QR cards in Supabase.` });
    } finally {
      setBulkBusy(null);
    }
  };

  const handleBulkExtend = async () => {
    if (selectedIds.length === 0 || bulkBusy) return;
    setBulkBusy('extend');
    try {
      const count = selectedIds.length;
      await onBulkExtendQRs(selectedIds);
      setSelectedIds([]);
      setActionBanner({
        message: `Extended subscription validity by +1 Month on ${count} selected QR cards in Supabase.`,
      });
    } finally {
      setBulkBusy(null);
    }
  };

  const handleConfirmBulkDelete = async () => {
    if (selectedIds.length === 0 || bulkBusy) return;
    setBulkBusy('delete');
    try {
      const count = selectedIds.length;
      await onBulkDeleteQRs(selectedIds);
      setSelectedIds([]);
      setBulkDeleteOpen(false);
      setActionBanner({ message: `Deleted ${count} selected QR cards from Supabase.` });
    } finally {
      setBulkBusy(null);
    }
  };

  const handleQuickPlusOneMonth = async (qrId: string) => {
    if (extendingId) return;
    setExtendingId(qrId);
    try {
      await onExtendValidity(qrId, { months: 1 });
      setActionBanner({ message: 'Extended subscription validity by +1 Month in Supabase.' });
    } finally {
      setExtendingId(null);
    }
  };

  const handleSendExpiryAlert = async (qr: DynamicQR) => {
    if (sendingAlertId) return;
    setSendingAlertId(qr.id);
    try {
      const res = await qrService.sendExpiryAlertViaApi(qr, settings);
      if (res.channel === 'whatsapp_api') {
        setActionBanner({
          message: `Expiry alert dispatched via WhatsApp API for ${qr.slug}.`,
        });
      } else if (res.targetUrl) {
        const anchor = document.createElement('a');
        anchor.href = res.targetUrl;
        anchor.target = '_blank';
        anchor.rel = 'noopener noreferrer';
        document.body.appendChild(anchor);
        anchor.click();
        document.body.removeChild(anchor);
        setActionBanner({
          message:
            res.apiError ||
            `Prepared expiry alert message for ${qr.slug} using your Alert Template.`,
          href: res.targetUrl,
          hrefLabel: res.channel === 'mailto' ? 'Open Email Draft' : 'Open WhatsApp Alert',
        });
      } else {
        navigator.clipboard?.writeText(res.message);
        setActionBanner({
          message: `No client WhatsApp/Email stored on ${qr.slug}. Alert text copied to clipboard.`,
        });
      }
    } finally {
      setSendingAlertId(null);
    }
  };

  const handleApproveNotification = async (notif: RenewalNotification) => {
    if (approvingNotifId) return;
    setApprovingNotifId(notif.id);
    try {
      const result = await onApproveRenewalNotification(notif.qrId, notif.id);
      if (result) {
        const adminEmail =
          settings.adminProfile?.notificationEmail ||
          settings.notifications?.alertEmail ||
          '';
        const mailtoHref = adminEmail
          ? buildRenewalApprovalEmailHref(
              adminEmail,
              result.notification,
              result.qr.expiresAt || new Date().toISOString()
            )
          : '';
        setActionBanner({
          message: `Approved ${result.notification.planLabel} for ${result.notification.cardName} (${result.qr.slug}). New expiry: ${formatExpiryDate(result.qr.expiresAt)}.${
            adminEmail ? ` Admin email alert prepared for ${adminEmail}.` : ''
          }`,
          href: mailtoHref || undefined,
          hrefLabel: mailtoHref ? 'Send Admin Email Alert' : undefined,
        });
      }
    } finally {
      setApprovingNotifId(null);
    }
  };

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
        return qr.upi.upiId
          ? `${qr.upi.upiId}${qr.upi.upiMode === 'direct_upi' ? ' · Direct UPI' : ' · TAPZO Page'}`
          : 'No UPI ID set';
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

      {/* Admin Dashboard Tabs: Live QR Cards vs Notifications */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center p-1 bg-[#0B0F19] border border-slate-800 rounded-xl">
          <button
            type="button"
            onClick={() => setActiveTab('cards')}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'cards'
                ? 'bg-[#2563EB] text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <QrCode className="w-3.5 h-3.5" />
            Live QR Cards
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('notifications')}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
              activeTab === 'notifications'
                ? 'bg-[#2563EB] text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Bell className="w-3.5 h-3.5" />
            Notifications
            {pendingNotificationCount > 0 && (
              <span
                className={`px-1.5 py-0.5 rounded text-[11px] font-bold ${
                  activeTab === 'notifications'
                    ? 'bg-white/20 text-white'
                    : 'bg-[#2563EB] text-white'
                }`}
              >
                {pendingNotificationCount}
              </span>
            )}
          </button>
        </div>

        {actionBanner && (
          <div className="flex flex-wrap items-center gap-3 px-3.5 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/35 text-xs text-emerald-200">
            <span>{actionBanner.message}</span>
            {actionBanner.href && (
              <a
                href={actionBanner.href}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-[#60A5FA] hover:underline"
              >
                {actionBanner.hrefLabel || 'Open'}
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
            <button
              type="button"
              onClick={() => setActionBanner(null)}
              className="text-slate-400 hover:text-white cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}
      </div>

      {activeTab === 'notifications' ? (
        <div className="tapzo-card rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-800 bg-[#0B0F19] flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-white font-display">
                Subscription Renewal Notifications
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                National (UPI) and International payment confirmations submitted by clients on
                expired or paused TAPZO cards.
              </p>
            </div>
            <span className="text-xs text-slate-400 tabular-nums">
              {pendingNotificationCount} pending · {renewalNotifications.length} total
            </span>
          </div>

          {renewalNotifications.length === 0 ? (
            <div className="p-12 text-center space-y-2">
              <Bell className="w-8 h-8 text-[#60A5FA] mx-auto" />
              <div className="text-sm font-semibold text-white">No Renewal Notifications Yet</div>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                Notifications appear here only after a client completes National (UPI) or
                International payment, enters their details and transaction reference on the TAPZO
                Renewal screen, and clicks &ldquo;Confirm Payment Submitted&rdquo;.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-800/80">
              {renewalNotifications.map((notif) => {
                const isIntl = notif.paymentMethod === 'international';
                const displayClientName = notif.clientName || notif.clientNameOrEmail;
                return (
                  <div
                    key={notif.id}
                    className="px-5 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-blue-500/5"
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-semibold text-white text-sm">{notif.cardName}</span>
                        <span className="text-slate-500">·</span>
                        <span className="font-mono text-[#60A5FA]">{notif.slug}</span>
                        <span className="text-slate-500">·</span>
                        <span className="font-semibold text-slate-200">
                          {isIntl ? 'International' : 'National · UPI'}
                        </span>
                        <span className="text-slate-500">·</span>
                        <span
                          className={`font-semibold ${
                            notif.status === 'APPROVED' ? 'text-emerald-400' : 'text-amber-300'
                          }`}
                        >
                          {notif.status === 'APPROVED'
                            ? 'Approved & Extended'
                            : 'Pending Verification'}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-1.5 text-xs text-slate-300 pt-1">
                        <div className="min-w-0">
                          <span className="text-slate-500">Client: </span>
                          <span className="text-white font-medium">{displayClientName}</span>
                          {notif.clientEmail && (
                            <div className="text-[11px] font-mono text-slate-400 truncate">
                              {notif.clientEmail}
                            </div>
                          )}
                        </div>
                        <div>
                          <span className="text-slate-500">Client UPI ID: </span>
                          <span
                            className={`font-mono font-semibold ${
                              notif.clientUpiId ? 'text-emerald-300' : 'text-slate-500'
                            }`}
                          >
                            {notif.clientUpiId ||
                              (isIntl ? 'N/A (International)' : 'Not recorded')}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-500">Transaction Ref / UTR: </span>
                          <span className="font-mono font-semibold text-[#60A5FA]">
                            {notif.utrNumber}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-500">Plan &amp; Amount: </span>
                          <span className="text-white font-semibold tabular-nums">
                            {notif.planLabel} ({formatInrPrice(notif.price)})
                          </span>
                        </div>
                      </div>

                      <div className="text-[11px] text-slate-500 tabular-nums">
                        Submitted {new Date(notif.createdAt).toLocaleString()}
                        {notif.approvedAt
                          ? ` · Approved ${new Date(notif.approvedAt).toLocaleString()}`
                          : ''}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {notif.status === 'PENDING' ? (
                        <button
                          type="button"
                          disabled={approvingNotifId === notif.id}
                          onClick={() => void handleApproveNotification(notif)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
                        >
                          {approvingNotifId === notif.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          )}
                          Approve &amp; Extend
                        </button>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400">
                          <CheckCircle2 className="w-4 h-4" />
                          Approved
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Filter, Search, Export CSV & Bulk Actions */}
          <div className="tapzo-card rounded-xl p-4 space-y-3">
            <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search by title, client, slug, phone, email, or batch..."
                  className="w-full pl-10 pr-4 py-2 text-sm bg-[#060911] border border-slate-800 rounded-lg text-white placeholder:text-slate-500 focus:outline-none focus:border-[#3B82F6] transition-colors"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {/* Segmented Status Filter */}
                <div
                  className="inline-flex flex-wrap items-center p-1 bg-[#060911] border border-slate-800 rounded-lg"
                  role="group"
                  aria-label="Filter by status"
                >
                  {(['ALL', 'ACTIVE', 'EXPIRING_SOON', 'EXPIRED', 'PAUSED'] as const).map(
                    (status) => (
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
                        {status === 'ALL'
                          ? 'All'
                          : status === 'ACTIVE'
                            ? 'Active'
                            : status === 'EXPIRING_SOON'
                              ? `Expiring Soon${expiringSoonCount > 0 ? ` (${expiringSoonCount})` : ''}`
                              : status === 'EXPIRED'
                                ? 'Expired'
                                : 'Paused'}
                      </button>
                    )
                  )}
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

                {/* Export CSV */}
                <button
                  type="button"
                  onClick={handleExportCsv}
                  disabled={qrs.length === 0}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-700 bg-[#060911] hover:border-blue-500/45 text-slate-200 hover:text-white transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-[#60A5FA]" />
                  Export CSV
                </button>
              </div>
            </div>

            {selectedIds.length > 0 && (
              <div className="pt-3 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs font-semibold text-[#60A5FA] tabular-nums">
                  {selectedIds.length} {selectedIds.length === 1 ? 'card' : 'cards'} selected
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenPrintStudio(selectedIds)}
                    disabled={Boolean(bulkBusy)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    Print Selected ({selectedIds.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleBulkPause()}
                    disabled={Boolean(bulkBusy)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-amber-500/35 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
                  >
                    <Pause className="w-3.5 h-3.5" />
                    {bulkBusy === 'pause' ? 'Pausing...' : 'Bulk Pause'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleBulkExtend()}
                    disabled={Boolean(bulkBusy)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-blue-500/35 bg-[#2563EB]/15 hover:bg-[#2563EB]/25 text-[#60A5FA] transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
                  >
                    <Calendar className="w-3.5 h-3.5" />
                    {bulkBusy === 'extend' ? 'Extending...' : 'Bulk Extend (+1M)'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setBulkDeleteOpen(true)}
                    disabled={Boolean(bulkBusy)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-rose-500/35 bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Bulk Delete
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedIds([])}
                    disabled={Boolean(bulkBusy)}
                    className="px-2.5 py-1.5 text-xs font-medium text-slate-400 hover:text-white cursor-pointer"
                  >
                    Clear
                  </button>
                </div>
              </div>
            )}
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
                  const resolverUrl = qrService.getQrPayload(qr, settings);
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
                            <div className="text-xs text-slate-400 flex items-center gap-1.5 truncate max-w-[240px]">
                              <span>{qr.clientName || 'Unassigned'}</span>
                              {qr.batchName && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-[#60A5FA]">{qr.batchName}</span>
                                </>
                              )}
                            </div>
                            {!qr.isClaimed && qr.clientSignIn?.status === 'PENDING_ACTIVATION' && (
                              <div className="text-[11px] font-medium text-amber-300 mt-0.5">
                                Sign-In Done - Activation Pending
                              </div>
                            )}
                            {qr.clientSignIn && (qr.clientSignIn.whatsapp || qr.clientSignIn.email) && (
                              <div className="text-[11px] text-slate-400 mt-0.5 truncate max-w-[250px] font-mono">
                                {[qr.clientSignIn.whatsapp, qr.clientSignIn.email]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </div>
                            )}
                            <button
                              type="button"
                              onClick={() => setPinResetTarget(qr)}
                              className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-[#60A5FA] hover:text-white cursor-pointer"
                            >
                              <KeyRound className="w-3 h-3" />
                              {qr.clientSignIn?.pinHash ? 'Reset 4-Digit PIN' : 'Set 4-Digit PIN'}
                            </button>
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
                        <div className="space-y-1.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            <button
                              type="button"
                              onClick={() => onToggleStatus(qr.id)}
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border transition-colors cursor-pointer ${
                                getSubscriptionDisplayStatus(qr) === 'Active'
                                  ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/25'
                                  : getSubscriptionDisplayStatus(qr) === 'Expired'
                                    ? 'bg-rose-500/15 border-rose-500/35 text-rose-300 hover:bg-rose-500/25'
                                    : 'bg-amber-500/15 border-amber-500/30 text-amber-400 hover:bg-amber-500/25'
                              }`}
                              title="Click to toggle Active / Paused"
                            >
                              {getSubscriptionDisplayStatus(qr) === 'Active' ? (
                                <>
                                  <Play className="w-3 h-3 fill-emerald-400 text-emerald-400" />
                                  Active
                                </>
                              ) : getSubscriptionDisplayStatus(qr) === 'Expired' ? (
                                <>
                                  <Pause className="w-3 h-3 text-rose-400" />
                                  Expired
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

                          {qr.cardType === 'SUBSCRIPTION' && (
                            <div className="space-y-1">
                              <div className="text-[11px] text-slate-400 tabular-nums">
                                {qr.expiresAt
                                  ? `Expires ${formatExpiryDate(qr.expiresAt)}`
                                  : 'Subscription (6m on claim)'}
                              </div>
                              {isSubscriptionExpiringSoon(qr) && (
                                <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-300 tabular-nums">
                                  <Clock className="w-3 h-3" />
                                  Expiring Soon
                                  {getDaysUntilExpiry(qr) !== null
                                    ? ` · ${getDaysUntilExpiry(qr)}d left`
                                    : ''}
                                </div>
                              )}
                              <div className="flex flex-wrap items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={extendingId === qr.id}
                                  onClick={() => void handleQuickPlusOneMonth(qr.id)}
                                  className="px-2 py-0.5 text-[11px] font-semibold rounded border border-blue-500/35 bg-[#2563EB]/15 hover:bg-[#2563EB]/25 text-[#60A5FA] cursor-pointer whitespace-nowrap disabled:opacity-50"
                                >
                                  {extendingId === qr.id ? 'Saving...' : '+1 Month'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setValidityTarget(qr)}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded border border-slate-700 hover:border-blue-500/40 text-slate-300 hover:text-white cursor-pointer whitespace-nowrap"
                                >
                                  <Calendar className="w-3 h-3" />
                                  Custom Validity
                                </button>
                                {getSubscriptionDisplayStatus(qr) === 'Expired' && (
                                  <button
                                    type="button"
                                    disabled={sendingAlertId === qr.id}
                                    onClick={() => void handleSendExpiryAlert(qr)}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded border border-rose-500/40 bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 cursor-pointer whitespace-nowrap disabled:opacity-50"
                                  >
                                    <Send className="w-3 h-3" />
                                    {sendingAlertId === qr.id ? 'Sending...' : 'Send Alert'}
                                  </button>
                                )}
                              </div>
                            </div>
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
              const resolverUrl = qrService.getQrPayload(qr, settings);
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
                  {!qr.isClaimed && qr.clientSignIn?.status === 'PENDING_ACTIVATION' && (
                    <div className="text-[11px] font-medium text-amber-300">
                      Sign-In Done - Activation Pending
                    </div>
                  )}
                  {qr.clientSignIn && (qr.clientSignIn.whatsapp || qr.clientSignIn.email) && (
                    <div className="text-[11px] text-slate-400 font-mono truncate">
                      {[qr.clientSignIn.whatsapp, qr.clientSignIn.email].filter(Boolean).join(' · ')}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => setPinResetTarget(qr)}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[#60A5FA] hover:text-white cursor-pointer"
                  >
                    <KeyRound className="w-3 h-3" />
                    {qr.clientSignIn?.pinHash ? 'Reset 4-Digit PIN' : 'Set 4-Digit PIN'}
                  </button>
                  {qr.cardType === 'SUBSCRIPTION' && (
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      <span className="text-slate-400 tabular-nums">
                        {qr.expiresAt
                          ? `Expires ${formatExpiryDate(qr.expiresAt)}`
                          : 'Subscription (6m on claim)'}
                      </span>
                      {isSubscriptionExpiringSoon(qr) && (
                        <span className="inline-flex items-center gap-1 font-semibold text-amber-300 tabular-nums">
                          <Clock className="w-3 h-3" />
                          Expiring Soon
                          {getDaysUntilExpiry(qr) !== null
                            ? ` · ${getDaysUntilExpiry(qr)}d`
                            : ''}
                        </span>
                      )}
                      <button
                        type="button"
                        disabled={extendingId === qr.id}
                        onClick={() => void handleQuickPlusOneMonth(qr.id)}
                        className="px-2 py-0.5 font-semibold rounded border border-blue-500/35 bg-[#2563EB]/15 text-[#60A5FA] cursor-pointer"
                      >
                        +1 Month
                      </button>
                      <button
                        type="button"
                        onClick={() => setValidityTarget(qr)}
                        className="px-2 py-0.5 font-medium rounded border border-slate-700 text-slate-300 cursor-pointer"
                      >
                        Custom Validity
                      </button>
                      {getSubscriptionDisplayStatus(qr) === 'Expired' && (
                        <button
                          type="button"
                          disabled={sendingAlertId === qr.id}
                          onClick={() => void handleSendExpiryAlert(qr)}
                          className="px-2 py-0.5 font-semibold rounded border border-rose-500/40 bg-rose-500/15 text-rose-300 cursor-pointer"
                        >
                          Send Alert
                        </button>
                      )}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onToggleStatus(qr.id)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border cursor-pointer ${
                          getSubscriptionDisplayStatus(qr) === 'Active'
                            ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400'
                            : getSubscriptionDisplayStatus(qr) === 'Expired'
                              ? 'bg-rose-500/15 border-rose-500/35 text-rose-300'
                              : 'bg-amber-500/15 border-amber-500/30 text-amber-400'
                        }`}
                      >
                        {getSubscriptionDisplayStatus(qr)}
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
        </>
      )}

      <QuickAssignModal
        qr={assignTarget}
        settings={settings}
        onClose={() => setAssignTarget(null)}
        onAssign={onQuickAssignQR}
        onOpenFullStudio={onEditQR}
        onOpenSettings={onOpenSettings}
      />

      <CustomValidityModal
        qr={validityTarget}
        onClose={() => setValidityTarget(null)}
        onSaveValidity={onExtendValidity}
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

      <ConfirmModal
        open={bulkDeleteOpen}
        title={`Delete ${selectedIds.length} Selected QR Cards?`}
        description={`This will permanently remove ${selectedIds.length} selected QR ${
          selectedIds.length === 1 ? 'card' : 'cards'
        } and their scan history from Supabase.`}
        confirmLabel={bulkBusy === 'delete' ? 'Deleting...' : 'Delete Selected'}
        destructive
        onCancel={() => setBulkDeleteOpen(false)}
        onConfirm={() => void handleConfirmBulkDelete()}
      />

      <AdminResetPinModal
        qr={pinResetTarget}
        onClose={() => setPinResetTarget(null)}
        onSavePin={async (qrId, newPin) => {
          await onResetClientPin(qrId, newPin);
          setActionBanner({
            message: `Saved new 4-digit PIN for ${pinResetTarget?.slug || 'client'} in Supabase.`,
          });
        }}
      />
    </div>
  );
};
