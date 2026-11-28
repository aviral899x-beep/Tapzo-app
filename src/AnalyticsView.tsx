import React, { useMemo, useState } from 'react';
import {
  Bell,
  Check,
  CheckCheck,
  Download,
  Mail,
  Monitor,
  RefreshCw,
  Send,
  Smartphone,
  Tablet,
} from 'lucide-react';
import {
  DEFAULT_NOTIFICATION_SETTINGS,
  normalizeNotificationSettings,
  qrService,
} from '../services/qrService';
import {
  AlertEventLog,
  AppSettings,
  DynamicQR,
  NotificationSettings,
  QRMode,
  ScanLog,
} from '../types/qr';
import {
  buildAlertMailtoHref,
  getTierLabel,
  requestBrowserPushPermission,
} from '../utils/notifications';

interface AnalyticsViewProps {
  qrs: DynamicQR[];
  scans: ScanLog[];
  alerts?: AlertEventLog[];
  settings?: AppSettings;
  initialFilterQrId?: string;
  onUpdateNotifications?: (next: NotificationSettings) => void;
  onSyncAlertsFromLogs?: () => void;
  onTriggerTestAlert?: () => AlertEventLog | null;
  onMarkAllAlertsRead?: () => void;
}

const MODE_LABELS: Record<QRMode, string> = {
  SMART_PROFILE: 'Smart Profile',
  REDIRECT_URL: 'Direct URL',
  WHATSAPP: 'WhatsApp',
  UPI_PAYMENT: 'UPI Payment',
};

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({
  qrs,
  scans,
  alerts = [],
  settings,
  initialFilterQrId,
  onUpdateNotifications,
  onSyncAlertsFromLogs,
  onTriggerTestAlert,
  onMarkAllAlertsRead,
}) => {
  const [selectedQrId, setSelectedQrId] = useState<string>(initialFilterQrId || 'ALL');
  const [rangeDays, setRangeDays] = useState<7 | 30>(7);
  const [hoveredDay, setHoveredDay] = useState<{ label: string; count: number } | null>(null);
  const [alertFeedback, setAlertFeedback] = useState<string | null>(null);
  const [exportSuccess, setExportSuccess] = useState(false);

  const notif = useMemo(
    () =>
      normalizeNotificationSettings(
        settings?.notifications || DEFAULT_NOTIFICATION_SETTINGS
      ),
    [settings?.notifications]
  );

  const unreadAlertsCount = useMemo(
    () => alerts.filter((a) => !a.read).length,
    [alerts]
  );

  const toggleNotif = async (patch: Partial<NotificationSettings>) => {
    if (patch.browserPushEnabled) {
      await requestBrowserPushPermission();
    }
    onUpdateNotifications?.(normalizeNotificationSettings({ ...notif, ...patch }));
  };

  const filteredScans = useMemo(() => {
    if (selectedQrId === 'ALL') return scans;
    return scans.filter((s) => s.qrId === selectedQrId);
  }, [scans, selectedQrId]);

  const selectedQr = useMemo(
    () => (selectedQrId === 'ALL' ? null : qrs.find((q) => q.id === selectedQrId) || null),
    [qrs, selectedQrId]
  );

  const handleExportLogsCsv = () => {
    if (filteredScans.length === 0) return;
    const csv = qrService.exportScanLogsCsv(filteredScans, qrs, settings);
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const dateStamp = new Date().toISOString().slice(0, 10);
    const scopeSlug = selectedQr
      ? selectedQr.slug.replace(/[^a-z0-9-_]/gi, '-').toLowerCase()
      : 'all';
    a.href = url;
    a.download = `tapzo-scan-logs-${scopeSlug}-${dateStamp}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setExportSuccess(true);
    setTimeout(() => setExportSuccess(false), 2200);
  };

  const dailySeries = useMemo(() => {
    const today = new Date();
    today.setHours(23, 59, 59, 999);
    const buckets: Array<{ key: string; label: string; count: number }> = [];
    const map = new Map<string, number>();

    for (let i = rangeDays - 1; i >= 0; i--) {
      const d = new Date(today.getTime() - i * 24 * 60 * 60 * 1000);
      const key = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
      buckets.push({ key, label, count: 0 });
      map.set(key, 0);
    }

    for (const log of filteredScans) {
      const key = log.timestamp.slice(0, 10);
      if (map.has(key)) {
        map.set(key, (map.get(key) || 0) + 1);
      }
    }

    return buckets.map((b) => ({ ...b, count: map.get(b.key) || 0 }));
  }, [filteredScans, rangeDays]);

  const maxDaily = useMemo(
    () => Math.max(4, ...dailySeries.map((d) => d.count)),
    [dailySeries]
  );

  const totalRangeScans = useMemo(
    () => dailySeries.reduce((sum, d) => sum + d.count, 0),
    [dailySeries]
  );

  const deviceStats = useMemo(() => {
    const counts = { Mobile: 0, Desktop: 0, Tablet: 0 };
    for (const log of filteredScans) {
      counts[log.deviceType] = (counts[log.deviceType] || 0) + 1;
    }
    const total = Math.max(1, filteredScans.length);
    return {
      total: filteredScans.length,
      items: [
        {
          label: 'Mobile',
          count: counts.Mobile,
          pct: Math.round((counts.Mobile / total) * 100),
          icon: Smartphone,
          barColor: 'bg-[#2563EB]',
        },
        {
          label: 'Desktop',
          count: counts.Desktop,
          pct: Math.round((counts.Desktop / total) * 100),
          icon: Monitor,
          barColor: 'bg-[#60A5FA]',
        },
        {
          label: 'Tablet',
          count: counts.Tablet,
          pct: Math.round((counts.Tablet / total) * 100),
          icon: Tablet,
          barColor: 'bg-emerald-500',
        },
      ],
    };
  }, [filteredScans]);

  const topPerformers = useMemo(() => {
    return [...qrs].sort((a, b) => b.scanCount - a.scanCount).slice(0, 6);
  }, [qrs]);

  const maxTopScans = useMemo(
    () => Math.max(1, ...topPerformers.map((q) => q.scanCount)),
    [topPerformers]
  );

  return (
    <div className="space-y-6">
      {/* Controls Bar */}
      <div className="tapzo-card rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <label className="text-xs font-medium text-slate-400">Scope:</label>
          <select
            value={selectedQrId}
            onChange={(e) => setSelectedQrId(e.target.value)}
            className="px-3 py-2 text-xs font-medium bg-[#060911] border border-slate-800 rounded-lg text-white focus:outline-none focus:border-[#3B82F6] cursor-pointer"
          >
            <option value="ALL">All Dynamic QRs ({qrs.length})</option>
            {qrs.map((q) => (
              <option key={q.id} value={q.id}>
                {q.title} ({q.slug})
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center p-1 bg-[#060911] border border-slate-800 rounded-lg">
            <button
              type="button"
              onClick={() => setRangeDays(7)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                rangeDays === 7 ? 'bg-[#2563EB] text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              Last 7 Days
            </button>
            <button
              type="button"
              onClick={() => setRangeDays(30)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                rangeDays === 30 ? 'bg-[#2563EB] text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              Last 30 Days
            </button>
          </div>

          <button
            type="button"
            onClick={handleExportLogsCsv}
            disabled={filteredScans.length === 0}
            title={
              filteredScans.length === 0
                ? 'No scan logs available for current filter'
                : `Export ${filteredScans.length} filtered scan log${filteredScans.length === 1 ? '' : 's'} to CSV`
            }
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors ${
              filteredScans.length === 0
                ? 'bg-[#060911] border-slate-800 text-slate-600 cursor-not-allowed'
                : exportSuccess
                  ? 'bg-emerald-500/15 border-emerald-500/45 text-emerald-300 cursor-pointer'
                  : 'bg-[#2563EB] hover:bg-[#1D4ED8] border-[#3B82F6]/60 text-white cursor-pointer'
            }`}
          >
            {exportSuccess ? (
              <>
                <Check className="w-3.5 h-3.5" />
                Exported CSV
              </>
            ) : (
              <>
                <Download className="w-3.5 h-3.5" />
                Export CSV ({filteredScans.length})
              </>
            )}
          </button>
        </div>
      </div>

      {/* Trend Chart + Device Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 tapzo-card rounded-xl p-6">
          <div className="flex items-start justify-between gap-4 mb-6">
            <div>
              <h2 className="text-base font-bold text-white font-display">Scan Activity Trend</h2>
              <p className="text-xs text-slate-400 mt-0.5 tabular-nums">
                {totalRangeScans.toLocaleString()} logged scans in the last {rangeDays} days
              </p>
            </div>
            {hoveredDay && (
              <div className="text-right">
                <div className="text-xs text-slate-400">{hoveredDay.label}</div>
                <div className="text-sm font-mono font-bold text-[#60A5FA] tabular-nums">
                  {hoveredDay.count} scans
                </div>
              </div>
            )}
          </div>

          <div className="h-56 flex items-end gap-1.5 pt-6 border-b border-slate-800 pb-2">
            {dailySeries.map((day) => {
              const heightPct = Math.max(4, Math.round((day.count / maxDaily) * 100));
              return (
                <div
                  key={day.key}
                  onMouseEnter={() => setHoveredDay({ label: day.label, count: day.count })}
                  onMouseLeave={() => setHoveredDay(null)}
                  className="flex-1 h-full flex flex-col justify-end items-center group cursor-pointer"
                >
                  <div
                    className={`w-full max-w-[34px] rounded-t-md transition-colors ${
                      day.count > 0
                        ? 'bg-[#2563EB] group-hover:bg-[#3B82F6]'
                        : 'bg-slate-800/70 group-hover:bg-slate-700'
                    }`}
                    style={{ height: `${heightPct}%` }}
                    title={`${day.label}: ${day.count} scans`}
                  />
                </div>
              );
            })}
          </div>

          <div className="mt-2 flex items-center justify-between text-[11px] font-mono text-slate-500">
            <span>{dailySeries[0]?.label}</span>
            <span>{dailySeries[Math.floor(dailySeries.length / 2)]?.label}</span>
            <span>{dailySeries[dailySeries.length - 1]?.label}</span>
          </div>
        </div>

        {/* Device Breakdown */}
        <div className="lg:col-span-4 tapzo-card rounded-xl p-6 flex flex-col justify-between">
          <div>
            <h2 className="text-base font-bold text-white font-display">Device Breakdown</h2>
            <p className="text-xs text-slate-400 mt-0.5 tabular-nums">
              Based on {deviceStats.total.toLocaleString()} logged scan events
            </p>

            <div className="mt-6 space-y-5">
              {deviceStats.items.map((item) => {
                const Icon = item.icon;
                return (
                  <div key={item.label} className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="inline-flex items-center gap-2 font-medium text-slate-200">
                        <Icon className="w-4 h-4 text-[#60A5FA]" />
                        {item.label}
                      </span>
                      <span className="font-mono text-slate-300 tabular-nums">
                        {item.count} ({item.pct}%)
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-[#060911] border border-slate-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${item.barColor}`}
                        style={{ width: `${item.pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="mt-6 pt-4 border-t border-slate-800 text-xs text-slate-400">
            Real-time user agent detection runs on every `/q/:slug` visit and simulator test.
          </div>
        </div>
      </div>

      {/* Top Performing QR Codes */}
      <div className="tapzo-card rounded-xl p-6">
        <h2 className="text-base font-bold text-white font-display mb-4">
          Top-Performing Dynamic QR Codes
        </h2>
        {topPerformers.length === 0 ? (
          <p className="text-sm text-slate-400">No QR codes created yet.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {topPerformers.map((qr) => {
              const pct = Math.max(4, Math.round((qr.scanCount / maxTopScans) * 100));
              return (
                <div
                  key={qr.id}
                  className="p-3.5 rounded-xl border border-slate-800 bg-[#060911] space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-white truncate">{qr.title}</div>
                      <div className="text-[11px] text-slate-400 flex items-center gap-1.5 mt-0.5">
                        <span className="font-mono text-[#60A5FA]">{qr.slug}</span>
                        <span aria-hidden="true">·</span>
                        <span>{MODE_LABELS[qr.mode]}</span>
                      </div>
                    </div>
                    <span className="font-mono text-xs font-bold text-white tabular-nums shrink-0">
                      {qr.scanCount.toLocaleString()} scans
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-[#2563EB] rounded-full"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* High-Value & Flagship Scan Alerts Panel */}
      <div className="tapzo-card rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-800">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#2563EB]/20 border border-blue-500/30 text-[#60A5FA] flex items-center justify-center shrink-0">
              <Bell className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-white font-display">
                  Flagship & High-Value Scan Alerts
                </h2>
                {unreadAlertsCount > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-[#2563EB] text-white text-[10px] font-semibold tabular-nums">
                    {unreadAlertsCount} new
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Monitors incoming scan logs for Flagship and High Value QRs and triggers browser
                push or email alerts.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onSyncAlertsFromLogs && (
              <button
                type="button"
                onClick={() => {
                  onSyncAlertsFromLogs();
                  setAlertFeedback('Synced alerts from recent scan logs.');
                  setTimeout(() => setAlertFeedback(null), 2500);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-700 hover:border-blue-500/40 text-slate-200 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5 text-[#60A5FA]" />
                Scan Logs Now
              </button>
            )}
            {onTriggerTestAlert && (
              <button
                type="button"
                onClick={() => {
                  const created = onTriggerTestAlert();
                  setAlertFeedback(
                    created
                      ? `Alert triggered for ${created.slug} (${getTierLabel(created.tier)}).`
                      : 'No Flagship or High Value QR found to test.'
                  );
                  setTimeout(() => setAlertFeedback(null), 2800);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                Test Alert
              </button>
            )}
            {unreadAlertsCount > 0 && onMarkAllAlertsRead && (
              <button
                type="button"
                onClick={onMarkAllAlertsRead}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-700 text-slate-300 hover:text-white cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5 text-emerald-400" />
                Mark Read
              </button>
            )}
          </div>
        </div>

        {/* Quick Toggle Strip */}
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => toggleNotif({ enabled: !notif.enabled })}
            className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
              notif.enabled
                ? 'bg-[#2563EB]/20 border-[#3B82F6] text-white'
                : 'bg-[#060911] border-slate-800 text-slate-400'
            }`}
          >
            Alerts: {notif.enabled ? 'On' : 'Off'}
          </button>

          <button
            type="button"
            onClick={() => toggleNotif({ browserPushEnabled: !notif.browserPushEnabled })}
            className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
              notif.browserPushEnabled
                ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                : 'bg-[#060911] border-slate-800 text-slate-400'
            }`}
          >
            Browser Push: {notif.browserPushEnabled ? 'On' : 'Off'}
          </button>

          <button
            type="button"
            onClick={() => toggleNotif({ emailAlertEnabled: !notif.emailAlertEnabled })}
            className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
              notif.emailAlertEnabled
                ? 'bg-[#2563EB]/20 border-[#3B82F6] text-white'
                : 'bg-[#060911] border-slate-800 text-slate-400'
            }`}
          >
            Email Alert: {notif.emailAlertEnabled ? 'On' : 'Off'}
          </button>

          <button
            type="button"
            onClick={() => toggleNotif({ triggerOnFlagship: !notif.triggerOnFlagship })}
            className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
              notif.triggerOnFlagship
                ? 'bg-[#2563EB]/20 border-[#3B82F6] text-[#60A5FA]'
                : 'bg-[#060911] border-slate-800 text-slate-400'
            }`}
          >
            Flagship Tier
          </button>

          <button
            type="button"
            onClick={() => toggleNotif({ triggerOnHighValue: !notif.triggerOnHighValue })}
            className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
              notif.triggerOnHighValue
                ? 'bg-amber-500/15 border-amber-500/35 text-amber-300'
                : 'bg-[#060911] border-slate-800 text-slate-400'
            }`}
          >
            High Value Tier
          </button>

          {notif.emailAlertEnabled && (
            <span className="text-[11px] font-mono text-slate-400 ml-auto">
              {notif.alertEmail ? `Email → ${notif.alertEmail}` : 'Set recipient email in Settings'}
            </span>
          )}
        </div>

        {alertFeedback && <p className="text-xs text-emerald-300">{alertFeedback}</p>}

        {/* Triggered Alerts List */}
        {alerts.length === 0 ? (
          <div className="p-6 rounded-xl bg-[#060911] border border-slate-800 text-center text-xs text-slate-400">
            No Flagship or High Value scan alerts triggered yet. Scan a tagged QR or click Test
            Alert above.
          </div>
        ) : (
          <div className="divide-y divide-slate-800/80 border border-slate-800 rounded-xl bg-[#060911] overflow-hidden">
            {alerts.slice(0, 8).map((item) => {
              const mailtoHref =
                notif.emailAlertEnabled && notif.alertEmail
                  ? buildAlertMailtoHref(notif.alertEmail, item)
                  : '';
              return (
                <div
                  key={item.id}
                  className={`px-4 py-3 flex flex-wrap items-center justify-between gap-3 ${
                    !item.read ? 'bg-[#2563EB]/10' : ''
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                          item.tier === 'FLAGSHIP'
                            ? 'bg-[#2563EB]/25 text-[#60A5FA] border border-blue-500/40'
                            : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                        }`}
                      >
                        {getTierLabel(item.tier)}
                      </span>
                      <span className="text-xs font-semibold text-white truncate">
                        {item.qrTitle}
                      </span>
                      <span className="font-mono text-[11px] text-[#60A5FA]">{item.slug}</span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-1">
                      {item.deviceSummary} · {new Date(item.timestamp).toLocaleString()}
                    </div>
                  </div>

                  {mailtoHref && (
                    <a
                      href={mailtoHref}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded-lg border border-blue-500/35 text-[#60A5FA] hover:bg-blue-500/15 shrink-0"
                    >
                      <Mail className="w-3 h-3" />
                      Send Email Alert
                    </a>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Live Scan Logs Table */}
      <div className="tapzo-card rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-800 bg-[#0B0F19] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-white font-display">Recent Scan Logs</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Latest verified scan events recorded by the TAPZO resolver
            </p>
          </div>
          <div className="flex items-center gap-3">
            <span className="font-mono text-xs text-[#60A5FA] tabular-nums">
              Showing {Math.min(50, filteredScans.length)} of {filteredScans.length}
            </span>
            <button
              type="button"
              onClick={handleExportLogsCsv}
              disabled={filteredScans.length === 0}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                filteredScans.length === 0
                  ? 'bg-[#060911] border-slate-800 text-slate-600 cursor-not-allowed'
                  : exportSuccess
                    ? 'bg-emerald-500/15 border-emerald-500/45 text-emerald-300 cursor-pointer'
                    : 'bg-[#060911] border-slate-700 hover:border-blue-500/50 text-slate-200 hover:text-white cursor-pointer'
              }`}
            >
              {exportSuccess ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  Exported
                </>
              ) : (
                <>
                  <Download className="w-3.5 h-3.5 text-[#60A5FA]" />
                  Export Filtered CSV
                </>
              )}
            </button>
          </div>
        </div>

        {filteredScans.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-400">
            No scan logs recorded yet for this selection. Test a QR scan to log an event.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 bg-[#060911] text-xs font-medium text-slate-400">
                  <th className="py-3 px-4">Timestamp</th>
                  <th className="py-3 px-4">QR Card</th>
                  <th className="py-3 px-4">Slug</th>
                  <th className="py-3 px-4">Mode</th>
                  <th className="py-3 px-4">Device & OS</th>
                  <th className="py-3 px-4">Browser</th>
                  <th className="py-3 px-4 text-right">Source</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80 text-xs">
                {filteredScans.slice(0, 50).map((log) => (
                  <tr key={log.id} className="hover:bg-blue-500/5">
                    <td className="py-3 px-4 font-mono text-slate-400 tabular-nums whitespace-nowrap">
                      {new Date(log.timestamp).toLocaleString()}
                    </td>
                    <td className="py-3 px-4 font-medium text-white max-w-[200px] truncate">
                      {log.qrTitle}
                    </td>
                    <td className="py-3 px-4 font-mono text-[#60A5FA]">{log.slug}</td>
                    <td className="py-3 px-4 text-slate-300">{MODE_LABELS[log.mode]}</td>
                    <td className="py-3 px-4 text-slate-200">
                      {log.deviceType} · {log.os}
                    </td>
                    <td className="py-3 px-4 text-slate-400">{log.browser}</td>
                    <td className="py-3 px-4 text-right text-slate-400">{log.source}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
