import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  Briefcase,
  CreditCard,
  Layers,
  LayoutGrid,
  Loader2,
  Mail,
  Menu,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  Settings,
  Smartphone,
  X,
} from 'lucide-react';
import { PhoneSimulatorModal } from './components/PhoneSimulatorModal';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { DEFAULT_CUSTOMIZATION, qrService } from './services/qrService';
import { checkSupabaseConnection, SupabaseHealthStatus } from './services/supabaseClient';
import {
  AlertEventLog,
  AppRoute,
  AppSettings,
  CardBillingType,
  CardTemplatePlacement,
  DynamicQR,
  NotificationSettings,
  QRBatch,
  QRCustomization,
  QRMode,
  RenewalNotification,
  RenewalPlanKey,
  ScanLog,
} from './types/qr';
import {
  DEFAULT_CARD_PLACEMENT,
  TemplateImageInfo,
} from './utils/cardTemplateRenderer';
import { buildAlertMailtoHref, getTierLabel } from './utils/notifications';
import { AnalyticsView } from './views/AnalyticsView';
import { BulkBatchView } from './views/BulkBatchView';
import { BusinessCardStudioView } from './views/BusinessCardStudioView';
import { CardStudioView } from './views/CardStudioView';
import { DashboardView } from './views/DashboardView';
import { MyCardsView } from './views/MyCardsView';
import { PrintStudioView } from './views/PrintStudioView';
import { PublicScanView } from './views/PublicScanView';
import { QRStudioView } from './views/QRStudioView';
import { SettingsView } from './views/SettingsView';

function parseRouteFromLocation(): AppRoute {
  const path = window.location.pathname;
  if (/^\/my-cards\/?$/i.test(path)) {
    return { view: 'my-cards' };
  }
  const pathMatch = path.match(/^\/q\/([a-zA-Z0-9_-]+)\/?$/);
  if (pathMatch && pathMatch[1]) {
    return { view: 'public-scan', slug: pathMatch[1] };
  }

  const hash = window.location.hash || '';
  if (/^#\/?my-cards\/?$/i.test(hash)) {
    return { view: 'my-cards' };
  }
  const hashMatch = hash.match(/^#\/?q\/([a-zA-Z0-9_-]+)\/?$/);
  if (hashMatch && hashMatch[1]) {
    return { view: 'public-scan', slug: hashMatch[1] };
  }

  const params = new URLSearchParams(window.location.search);
  const queryView = params.get('view')?.trim().toLowerCase();
  if (queryView === 'my-cards') {
    return { view: 'my-cards' };
  }
  const querySlug = params.get('slug')?.trim();
  if (querySlug && /^[a-zA-Z0-9_-]+$/.test(querySlug)) {
    return { view: 'public-scan', slug: querySlug };
  }

  return { view: 'dashboard' };
}

function isStandalonePublicRoute(r: AppRoute): boolean {
  return r.view === 'public-scan' || r.view === 'my-cards';
}

export default function App() {
  const [route, setRoute] = useState<AppRoute>(() => parseRouteFromLocation());
  const [qrs, setQrs] = useState<DynamicQR[]>([]);
  const [scans, setScans] = useState<ScanLog[]>([]);
  const [batches, setBatches] = useState<QRBatch[]>([]);
  const [settings, setSettings] = useState<AppSettings>(() => qrService.getSettings());
  const [alerts, setAlerts] = useState<AlertEventLog[]>(() => qrService.getAlerts());

  const [isInitialLoading, setIsInitialLoading] = useState<boolean>(
    () => !isStandalonePublicRoute(parseRouteFromLocation())
  );
  const [isSyncing, setIsSyncing] = useState(false);
  const [isRealtimeLive, setIsRealtimeLive] = useState(false);
  const [liveSummary, setLiveSummary] = useState<{
    totalQrs: number;
    activeQrs: number;
    pausedQrs: number;
    totalScans: number;
    syncedAt: string;
  } | null>(null);
  const [supabaseHealth, setSupabaseHealth] = useState<SupabaseHealthStatus | null>(null);
  const [dbErrorToast, setDbErrorToast] = useState<string | null>(null);

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [simulatorQrId, setSimulatorQrId] = useState<string | null>(null);
  const [liveAlertBanner, setLiveAlertBanner] = useState<AlertEventLog | null>(null);
  const [cardStudioTemplate, setCardStudioTemplate] = useState<TemplateImageInfo | null>(null);
  const [cardStudioPlacement, setCardStudioPlacement] = useState<CardTemplatePlacement>(
    () => ({ ...DEFAULT_CARD_PLACEMENT })
  );
  const [cardStudioQrIds, setCardStudioQrIds] = useState<string[]>([]);
  const [cardStudioBatchName, setCardStudioBatchName] = useState<string>('');
  const [cardStudioSavedTemplateId, setCardStudioSavedTemplateId] = useState<string | null>(null);
  const hasLoadedConsoleRef = useRef(false);
  const realtimeSyncTimerRef = useRef<number | null>(null);

  const checkHealth = useCallback(async () => {
    const status = await checkSupabaseConnection();
    setSupabaseHealth(status);
    return status;
  }, []);

  const refreshData = useCallback(async () => {
    setIsSyncing(true);
    try {
      const [workspace, health, summary] = await Promise.all([
        qrService.loadWorkspaceData(),
        checkSupabaseConnection(),
        qrService.fetchLiveScanSummary(),
      ]);
      setQrs(workspace.qrs);
      setBatches(workspace.batches);
      setScans(workspace.scans);
      setAlerts(workspace.alerts);
      setSettings(workspace.settings);
      setLiveSummary(summary);
      setSupabaseHealth(health);
      setDbErrorToast(null);
      hasLoadedConsoleRef.current = true;
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to fetch data from Supabase.';
      setDbErrorToast(message);
      setSupabaseHealth({
        connected: false,
        error: message,
        checkedAt: new Date().toISOString(),
      });
    } finally {
      setIsInitialLoading(false);
      setIsSyncing(false);
    }
  }, []);

  useEffect(() => {
    if (!isStandalonePublicRoute(route) && !hasLoadedConsoleRef.current) {
      refreshData();
    }
  }, [route, refreshData]);

  useEffect(() => {
    if (isStandalonePublicRoute(route)) return;

    const scheduleFullRefresh = () => {
      if (realtimeSyncTimerRef.current) {
        window.clearTimeout(realtimeSyncTimerRef.current);
      }
      realtimeSyncTimerRef.current = window.setTimeout(() => {
        refreshData();
      }, 350);
    };

    const unsubscribe = qrService.subscribeToRealtimeDashboard(
      (evt) => {
        if (evt.table === 'qr_codes' && evt.eventType === 'UPDATE' && evt.newRecord?.id) {
          const rec = evt.newRecord;
          setQrs((prev) => {
            const updated = prev.map((q) =>
              q.id === rec.id
                ? {
                    ...q,
                    scanCount:
                      rec.total_scans !== undefined ? Number(rec.total_scans) : q.scanCount,
                    status:
                      rec.status === 'ACTIVE' || rec.status === 'PAUSED' || rec.status === 'ARCHIVED'
                        ? rec.status
                        : q.status,
                  }
                : q
            );
            setLiveSummary({
              totalQrs: updated.length,
              activeQrs: updated.filter((q) => q.status === 'ACTIVE').length,
              pausedQrs: updated.filter((q) => q.status === 'PAUSED').length,
              totalScans: updated.reduce((sum, q) => sum + (q.scanCount || 0), 0),
              syncedAt: new Date().toISOString(),
            });
            return updated;
          });
        }
        scheduleFullRefresh();
      },
      (subscribed) => {
        setIsRealtimeLive(subscribed);
      }
    );

    const pollSummary = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const summary = await qrService.fetchLiveScanSummary();
        setLiveSummary(summary);
      } catch {
        // Keep existing state on transient poll error
      }
    };

    const intervalId = window.setInterval(pollSummary, 15000);
    window.addEventListener('focus', pollSummary);

    return () => {
      unsubscribe();
      window.clearInterval(intervalId);
      window.removeEventListener('focus', pollSummary);
      if (realtimeSyncTimerRef.current) {
        window.clearTimeout(realtimeSyncTimerRef.current);
      }
    };
  }, [route.view, refreshData]);

  useEffect(() => {
    const onRouteChange = () => {
      setRoute(parseRouteFromLocation());
    };
    window.addEventListener('popstate', onRouteChange);
    window.addEventListener('hashchange', onRouteChange);
    return () => {
      window.removeEventListener('popstate', onRouteChange);
      window.removeEventListener('hashchange', onRouteChange);
    };
  }, []);

  const navigate = useCallback((next: AppRoute) => {
    setRoute(next);
    setMobileNavOpen(false);
    if (next.view === 'public-scan') {
      const targetPath = `/q/${next.slug}`;
      if (window.location.pathname !== targetPath || window.location.search || window.location.hash) {
        window.history.pushState({}, '', targetPath);
      }
    } else if (next.view === 'my-cards') {
      if (window.location.pathname !== '/my-cards' || window.location.search || window.location.hash) {
        window.history.pushState({}, '', '/my-cards');
      }
    } else if (window.location.pathname !== '/' || window.location.search || window.location.hash) {
      window.history.pushState({}, '', '/');
    }
  }, []);

  const allSlugs = useMemo(
    () => new Set(qrs.map((q) => q.slug.toLowerCase())),
    [qrs]
  );

  const simulatorQr = useMemo(
    () => (simulatorQrId ? qrs.find((q) => q.id === simulatorQrId) || null : null),
    [qrs, simulatorQrId]
  );

  const syncLocalSummary = (nextQrs: DynamicQR[]) => {
    setLiveSummary({
      totalQrs: nextQrs.length,
      activeQrs: nextQrs.filter((q) => q.status === 'ACTIVE').length,
      pausedQrs: nextQrs.filter((q) => q.status === 'PAUSED').length,
      totalScans: nextQrs.reduce((sum, q) => sum + (q.scanCount || 0), 0),
      syncedAt: new Date().toISOString(),
    });
  };

  const handleSaveQR = async (
    data: Omit<DynamicQR, 'id' | 'slug' | 'scanCount' | 'createdAt' | 'updatedAt'> & {
      slug?: string;
    },
    editId?: string
  ): Promise<DynamicQR | null> => {
    try {
      const saved = editId
        ? (await qrService.updateQR(editId, data)) || (await qrService.createQR(data))
        : await qrService.createQR(data);
      setQrs((prev) => {
        const exists = prev.some((q) => q.id === saved.id);
        const next = exists
          ? prev.map((q) => (q.id === saved.id ? saved : q))
          : [saved, ...prev];
        syncLocalSummary(next);
        return next;
      });
      await refreshData();
      if (!editId) {
        setRoute({ view: 'studio', editId: saved.id });
      }
      return saved;
    } catch (err) {
      setDbErrorToast(err instanceof Error ? err.message : 'Failed to save QR to Supabase.');
      return null;
    }
  };

  const handleDuplicateQR = async (id: string) => {
    try {
      const cloned = await qrService.duplicateQR(id);
      if (cloned) {
        setQrs((prev) => {
          const next = [cloned, ...prev];
          syncLocalSummary(next);
          return next;
        });
      }
      await refreshData();
      if (cloned) {
        navigate({ view: 'studio', editId: cloned.id });
      }
    } catch (err) {
      setDbErrorToast(
        err instanceof Error ? err.message : 'Failed to duplicate QR in Supabase.'
      );
    }
  };

  const handleQuickAssignQR = async (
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
  ) => {
    try {
      const updated = await qrService.quickAssignQR(id, payload);
      if (updated) {
        setQrs((prev) => {
          const next = prev.map((q) => (q.id === id ? updated : q));
          syncLocalSummary(next);
          return next;
        });
      }
      await refreshData();
    } catch (err) {
      setDbErrorToast(
        err instanceof Error ? err.message : 'Failed to assign card in Supabase.'
      );
    }
  };

  const handleToggleStatus = async (id: string) => {
    try {
      const updated = await qrService.toggleStatus(id);
      if (updated) {
        setQrs((prev) => {
          const next = prev.map((q) => (q.id === id ? updated : q));
          syncLocalSummary(next);
          return next;
        });
      }
      await refreshData();
    } catch (err) {
      setDbErrorToast(
        err instanceof Error ? err.message : 'Failed to update QR status in Supabase.'
      );
    }
  };

  const handleUpdateQrNote = async (id: string, note: string) => {
    try {
      const updated = await qrService.updateQRNote(id, note);
      if (!updated) {
        throw new Error('QR record was not found in Supabase.');
      }
      setQrs((prev) => prev.map((q) => (q.id === id ? updated : q)));
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to save QR note in Supabase.';
      setDbErrorToast(message);
      throw err instanceof Error ? err : new Error(message);
    }
  };

  const handleDeleteQR = async (id: string) => {
    try {
      await qrService.deleteQR(id);
      setQrs((prev) => {
        const next = prev.filter((q) => q.id !== id);
        syncLocalSummary(next);
        return next;
      });
      setScans((prev) => prev.filter((s) => s.qrId !== id));
      await refreshData();
    } catch (err) {
      setDbErrorToast(
        err instanceof Error ? err.message : 'Failed to delete QR from Supabase.'
      );
    }
  };

  const handleDeleteBatch = async (batchId: string) => {
    try {
      await qrService.deleteBatch(batchId, true);
      setBatches((prev) => prev.filter((b) => b.id !== batchId));
      setQrs((prev) => {
        const next = prev.filter((q) => q.batchId !== batchId);
        syncLocalSummary(next);
        return next;
      });
      await refreshData();
    } catch (err) {
      setDbErrorToast(
        err instanceof Error ? err.message : 'Failed to delete batch from Supabase.'
      );
    }
  };

  const handleGenerateBatch = async (params: {
    batchName: string;
    count: number;
    defaultMode: QRMode;
    customization: QRCustomization;
    cardType?: CardBillingType;
    note?: string;
  }) => {
    try {
      const res = await qrService.createBulkBatch(params);
      await refreshData();
      return res;
    } catch (err) {
      setDbErrorToast(
        err instanceof Error ? err.message : 'Failed to generate bulk batch in Supabase.'
      );
      return null;
    }
  };

  const handleGenerateCardBatch = async (params: {
    batchName: string;
    count: number;
    defaultMode: QRMode;
    note?: string;
    includeSlugLabel: boolean;
  }): Promise<{ batchName: string; createdQrs: DynamicQR[] } | null> => {
    try {
      const res = await qrService.createBulkBatch({
        batchName: params.batchName,
        count: params.count,
        defaultMode: params.defaultMode,
        note: params.note,
        customization: {
          ...DEFAULT_CUSTOMIZATION,
          includePermanentSlug: params.includeSlugLabel,
        },
      });
      setQrs((prev) => {
        const next = [...res.createdQrs, ...prev];
        syncLocalSummary(next);
        return next;
      });
      await refreshData();
      return {
        batchName: res.batch.name,
        createdQrs: res.createdQrs,
      };
    } catch (err) {
      setDbErrorToast(
        err instanceof Error ? err.message : 'Failed to generate Card Studio batch in Supabase.'
      );
      return null;
    }
  };

  const unreadAlertCount = useMemo(
    () => alerts.filter((a) => !a.read).length,
    [alerts]
  );

  const handleSaveSettings = async (next: AppSettings) => {
    try {
      const saved = await qrService.saveSettingsAsync(next);
      setSettings(saved);
    } catch (err) {
      setSettings(qrService.getSettings());
      setDbErrorToast(
        err instanceof Error ? err.message : 'Failed to sync settings to Supabase.'
      );
      throw err;
    }
  };

  const handleUpdateNotifications = useCallback((nextNotif: NotificationSettings) => {
    const next = {
      ...qrService.getSettings(),
      notifications: nextNotif,
    };
    const saved = qrService.saveSettings(next);
    setSettings(saved);
    void qrService.saveSettingsAsync(saved).catch(() => {
      // Local settings remain saved even if Supabase sync is transiently unavailable
    });
  }, []);

  const handleExtendValidity = async (
    qrId: string,
    spec: {
      planKey?: RenewalPlanKey;
      months?: number;
      days?: number;
      customDateIso?: string;
    }
  ) => {
    try {
      const updated = await qrService.extendQrValidity(qrId, spec);
      if (updated) {
        setQrs((prev) => {
          const next = prev.map((q) => (q.id === qrId ? updated : q));
          syncLocalSummary(next);
          return next;
        });
      }
      await refreshData();
    } catch (err) {
      setDbErrorToast(
        err instanceof Error ? err.message : 'Failed to update subscription validity in Supabase.'
      );
    }
  };

  const handleApproveRenewalNotification = async (
    qrId: string,
    notificationId: string
  ): Promise<{ qr: DynamicQR; notification: RenewalNotification } | null> => {
    try {
      const result = await qrService.approveRenewalNotification(qrId, notificationId);
      setQrs((prev) => {
        const next = prev.map((q) => (q.id === qrId ? result.qr : q));
        syncLocalSummary(next);
        return next;
      });
      await refreshData();
      return result;
    } catch (err) {
      setDbErrorToast(
        err instanceof Error ? err.message : 'Failed to approve renewal request in Supabase.'
      );
      return null;
    }
  };

  const handleResetClientPin = async (qrId: string, newPin: string): Promise<void> => {
    try {
      const updated = await qrService.resetClientPinByAdmin(qrId, newPin);
      if (updated) {
        setQrs((prev) => prev.map((q) => (q.id === updated.id ? updated : q)));
      }
      await refreshData();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Failed to update client PIN in Supabase.';
      setDbErrorToast(msg);
      throw err instanceof Error ? err : new Error(msg);
    }
  };

  const handleBulkPauseQRs = async (ids: string[]): Promise<void> => {
    try {
      await qrService.bulkPauseQRs(ids);
      await refreshData();
    } catch (err) {
      setDbErrorToast(
        err instanceof Error ? err.message : 'Failed to pause selected QRs in Supabase.'
      );
    }
  };

  const handleBulkExtendQRs = async (ids: string[]): Promise<void> => {
    try {
      await qrService.bulkExtendQRs(ids, 1);
      await refreshData();
    } catch (err) {
      setDbErrorToast(
        err instanceof Error ? err.message : 'Failed to extend selected QRs in Supabase.'
      );
    }
  };

  const handleBulkDeleteQRs = async (ids: string[]): Promise<void> => {
    try {
      await qrService.bulkDeleteQRs(ids);
      const idSet = new Set(ids);
      setQrs((prev) => {
        const next = prev.filter((q) => !idSet.has(q.id));
        syncLocalSummary(next);
        return next;
      });
      setScans((prev) => prev.filter((s) => !idSet.has(s.qrId)));
      await refreshData();
    } catch (err) {
      setDbErrorToast(
        err instanceof Error ? err.message : 'Failed to delete selected QRs from Supabase.'
      );
    }
  };

  const handleSyncAlertsFromLogs = useCallback(() => {
    const prevIds = new Set(qrService.getAlerts().map((a) => a.id));
    const updated = qrService.syncAlertsFromScanLogs(scans, qrs);
    setAlerts(updated);
    const newest = updated.find((a) => !prevIds.has(a.id) && !a.read);
    if (newest) {
      setLiveAlertBanner(newest);
    }
  }, [scans, qrs]);

  const handleTriggerTestAlert = useCallback((): AlertEventLog | null => {
    const created = qrService.triggerTestAlertFromLatestScan(scans, qrs);
    setAlerts(qrService.getAlerts());
    if (created) {
      setLiveAlertBanner(created);
    }
    return created;
  }, [scans, qrs]);

  const handleMarkAllAlertsRead = useCallback(() => {
    const updated = qrService.markAllAlertsRead();
    setLiveAlertBanner(null);
    setAlerts(updated);
  }, []);

  const handleRecordSimulatedScan = useCallback(
    async (slug: string) => {
      try {
        const prevIds = new Set(qrService.getAlerts().map((a) => a.id));
        await qrService.recordScan(slug, 'Simulator');
        await refreshData();
        const nextAlerts = qrService.getAlerts();
        setAlerts(nextAlerts);
        const newest = nextAlerts.find((a) => !prevIds.has(a.id) && !a.read);
        if (newest) {
          setLiveAlertBanner(newest);
        }
      } catch (err) {
        setDbErrorToast(
          err instanceof Error ? err.message : 'Failed to record simulated scan in Supabase.'
        );
      }
    },
    [refreshData]
  );

  const handlePublicScanRecorded = useCallback(() => {
    const nextAlerts = qrService.getAlerts();
    setAlerts(nextAlerts);
    if (hasLoadedConsoleRef.current) {
      refreshData();
    }
  }, [refreshData]);

  if (route.view === 'public-scan') {
    return (
      <PublicScanView
        key={route.slug}
        slug={route.slug}
        onScanRecorded={handlePublicScanRecorded}
        onOpenMyCards={() => navigate({ view: 'my-cards' })}
      />
    );
  }

  if (route.view === 'my-cards') {
    return (
      <MyCardsView
        onOpenCard={(slug) => navigate({ view: 'public-scan', slug })}
      />
    );
  }

  const navItems: Array<{
    id: AppRoute['view'];
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    onClick: () => void;
  }> = [
    {
      id: 'dashboard',
      label: 'Dashboard',
      icon: LayoutGrid,
      onClick: () => navigate({ view: 'dashboard' }),
    },
    {
      id: 'studio',
      label: 'QR & Brand Studio',
      icon: QrCode,
      onClick: () => navigate({ view: 'studio' }),
    },
    {
      id: 'batches',
      label: 'Bulk Batches',
      icon: Layers,
      onClick: () => navigate({ view: 'batches' }),
    },
    {
      id: 'print-studio',
      label: 'Print Studio',
      icon: Printer,
      onClick: () => navigate({ view: 'print-studio' }),
    },
    {
      id: 'card-studio',
      label: 'Card Studio',
      icon: CreditCard,
      onClick: () => navigate({ view: 'card-studio' }),
    },
    {
      id: 'business-cards',
      label: 'Business Cards',
      icon: Briefcase,
      onClick: () => navigate({ view: 'business-cards' }),
    },
    {
      id: 'analytics',
      label: 'Scan Analytics',
      icon: BarChart3,
      onClick: () => navigate({ view: 'analytics' }),
    },
    {
      id: 'settings',
      label: 'Settings & Backup',
      icon: Settings,
      onClick: () => navigate({ view: 'settings' }),
    },
  ];

  const getBreadcrumb = (): string => {
    switch (route.view) {
      case 'dashboard':
        return 'Dashboard / Live QR Manager';
      case 'studio':
        return route.editId
          ? 'QR Studio / Edit Live Destination & Brand'
          : 'QR Studio / Create Dynamic QR';
      case 'batches':
        return 'Bulk Batches / Slug Minting';
      case 'print-studio':
        return 'Print Studio / CR80 & A4 Card Sheets';
      case 'card-studio':
        return 'Card Studio / Custom Template Deck';
      case 'business-cards':
        return 'Business Card Studio / Visiting & PVC Cards';
      case 'analytics':
        return 'Analytics / Scan Performance & Logs';
      case 'settings':
        return 'Settings / Supabase & Data Portability';
      default:
        return 'Workspace';
    }
  };

  const editingQr =
    route.view === 'studio' && route.editId
      ? qrs.find((q) => q.id === route.editId)
      : undefined;

  return (
    <div className="min-h-screen bg-[#060911] flex text-[#F8FAFC]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 bg-[#0B0F19] text-slate-200 shrink-0 border-r border-slate-800/90 no-print">
        <div className="h-16 px-5 flex items-center gap-3 border-b border-slate-800/90">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#2563EB] to-[#1D4ED8] text-white flex items-center justify-center font-display font-extrabold text-sm shadow-lg shadow-blue-600/30">
            T
          </div>
          <span className="font-display font-bold text-base tracking-tight text-white">
            {settings.organizationName || 'TAPZO'}
          </span>
        </div>

        <nav className="flex-1 px-3 py-5 space-y-1" aria-label="Primary navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = route.view === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={item.onClick}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#2563EB] text-white shadow-lg shadow-blue-600/25'
                    : 'text-slate-400 hover:text-white hover:bg-white/5'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-[#60A5FA]'}`} />
                <span className="flex-1 text-left">{item.label}</span>
                {item.id === 'analytics' && unreadAlertCount > 0 && (
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-semibold tabular-nums ${
                      active ? 'bg-white/20 text-white' : 'bg-[#2563EB] text-white'
                    }`}
                  >
                    {unreadAlertCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {qrs.length > 0 && (
          <div className="p-4 border-t border-slate-800/90">
            <button
              type="button"
              onClick={() => setSimulatorQrId(qrs[0].id)}
              className="w-full flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-lg bg-[#111827] border border-blue-500/25 hover:border-blue-500/50 text-slate-200 text-xs font-medium transition-colors cursor-pointer"
            >
              <Smartphone className="w-4 h-4 text-[#60A5FA] shrink-0" />
              <span>Test Phone Simulator</span>
            </button>
          </div>
        )}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div
            className="fixed inset-0 bg-black/75"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative w-64 max-w-[80vw] bg-[#0B0F19] text-slate-200 flex flex-col h-full z-10 border-r border-slate-800">
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-lg bg-[#2563EB] text-white flex items-center justify-center font-display font-extrabold text-xs">
                  T
                </div>
                <span className="font-display font-bold text-base text-white">
                  {settings.organizationName || 'TAPZO'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
                aria-label="Close navigation menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <nav className="flex-1 px-3 py-4 space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = route.view === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={item.onClick}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#2563EB] text-white'
                        : 'text-slate-400 hover:text-white hover:bg-white/5'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="flex-1 text-left">{item.label}</span>
                    {item.id === 'analytics' && unreadAlertCount > 0 && (
                      <span className="px-1.5 py-0.5 rounded-full bg-[#2563EB] text-white text-[10px] font-semibold tabular-nums">
                        {unreadAlertCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Viewport */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar Contract: Breadcrumb Left + Connection Badge + Primary Action Right */}
        <header className="h-16 bg-[#0B0F19] border-b border-slate-800/90 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 shrink-0 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-sm font-medium text-slate-400 truncate">
              <span className="font-display font-bold text-white">TAPZO</span>
              <span className="mx-2 text-slate-600">/</span>
              <span className="text-slate-300">{getBreadcrumb()}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {/* Live Supabase Status Pill */}
            <button
              type="button"
              onClick={() => refreshData()}
              title={
                supabaseHealth?.error ||
                'Click to refresh data and verify Supabase connection'
              }
              className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer ${
                supabaseHealth === null
                  ? 'bg-slate-900 border-slate-700 text-slate-300'
                  : supabaseHealth.connected
                    ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-400 hover:bg-emerald-500/15'
                    : 'bg-rose-500/15 border-rose-500/40 text-rose-400 hover:bg-rose-500/20'
              }`}
            >
              {isSyncing ? (
                <Loader2 className="w-3 h-3 animate-spin shrink-0" />
              ) : (
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    supabaseHealth === null
                      ? 'bg-slate-400'
                      : supabaseHealth.connected
                        ? 'bg-emerald-400'
                        : 'bg-rose-400'
                  }`}
                />
              )}
              <span>
                {supabaseHealth === null
                  ? 'Connecting...'
                  : supabaseHealth.connected
                    ? 'Supabase Connected'
                    : 'Connection Error'}
              </span>
            </button>

            <PWAInstallButton />

            <button
              type="button"
              onClick={() => navigate({ view: 'studio' })}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white transition-colors shadow-lg shadow-blue-600/25 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              New Dynamic QR
            </button>
          </div>
        </header>

        {/* Active View Content */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {route.view === 'dashboard' && (
            <DashboardView
              qrs={qrs}
              scans={scans}
              settings={settings}
              isLoading={isInitialLoading}
              isRealtimeLive={isRealtimeLive || Boolean(supabaseHealth?.connected)}
              liveSummary={liveSummary}
              onCreateNew={() => navigate({ view: 'studio' })}
              onEditQR={(id) => navigate({ view: 'studio', editId: id })}
              onDuplicateQR={handleDuplicateQR}
              onQuickAssignQR={handleQuickAssignQR}
              onToggleStatus={handleToggleStatus}
              onDeleteQR={handleDeleteQR}
              onExtendValidity={handleExtendValidity}
              onApproveRenewalNotification={handleApproveRenewalNotification}
              onResetClientPin={handleResetClientPin}
              onBulkPauseQRs={handleBulkPauseQRs}
              onBulkExtendQRs={handleBulkExtendQRs}
              onBulkDeleteQRs={handleBulkDeleteQRs}
              onSimulateScan={(qr) => setSimulatorQrId(qr.id)}
              onViewAnalytics={(qrId) => navigate({ view: 'analytics', filterQrId: qrId })}
              onOpenPrintStudio={(qrIds) =>
                navigate({ view: 'print-studio', initialQrIds: qrIds })
              }
              onOpenSettings={() => navigate({ view: 'settings' })}
            />
          )}

          {route.view === 'studio' && (
            <QRStudioView
              key={route.editId || 'new'}
              existingQr={editingQr}
              allQrs={qrs}
              allSlugs={allSlugs}
              settings={settings}
              onSave={handleSaveQR}
              onDuplicateQR={handleDuplicateQR}
              onUpdateNote={handleUpdateQrNote}
              onSelectEditQr={(id) => navigate({ view: 'studio', editId: id })}
              onCancel={() => navigate({ view: 'dashboard' })}
              onSimulateScan={(qr) => {
                if (qr.id && qr.id !== 'draft') {
                  setSimulatorQrId(qr.id);
                }
              }}
              onOpenPrintStudio={(qrIds) =>
                navigate({ view: 'print-studio', initialQrIds: qrIds })
              }
              onOpenSettings={() => navigate({ view: 'settings' })}
            />
          )}

          {route.view === 'batches' && (
            <BulkBatchView
              batches={batches}
              qrs={qrs}
              settings={settings}
              onGenerateBatch={handleGenerateBatch}
              onEditQR={(id) => navigate({ view: 'studio', editId: id })}
              onQuickAssignQR={handleQuickAssignQR}
              onOpenPrintStudio={(batchId) =>
                navigate({ view: 'print-studio', initialBatchId: batchId })
              }
              onDeleteBatch={handleDeleteBatch}
              onOpenSettings={() => navigate({ view: 'settings' })}
            />
          )}

          {route.view === 'print-studio' && (
            <PrintStudioView
              qrs={qrs}
              batches={batches}
              settings={settings}
              initialQrIds={route.initialQrIds}
              initialBatchId={route.initialBatchId}
              onEditQR={(id) => navigate({ view: 'studio', editId: id })}
              onUpdateNote={handleUpdateQrNote}
              onOpenSettings={() => navigate({ view: 'settings' })}
            />
          )}

          {route.view === 'card-studio' && (
            <CardStudioView
              qrs={qrs}
              settings={settings}
              template={cardStudioTemplate}
              placement={cardStudioPlacement}
              activeSavedTemplateId={cardStudioSavedTemplateId}
              generatedQrIds={cardStudioQrIds}
              generatedBatchName={cardStudioBatchName}
              onTemplateChange={setCardStudioTemplate}
              onPlacementChange={setCardStudioPlacement}
              onActiveSavedTemplateIdChange={setCardStudioSavedTemplateId}
              onGeneratedDeckChange={(qrIds, name) => {
                setCardStudioQrIds(qrIds);
                setCardStudioBatchName(name);
              }}
              onGenerateCardBatch={handleGenerateCardBatch}
            />
          )}

          {route.view === 'business-cards' && (
            <BusinessCardStudioView
              qrs={qrs}
              settings={settings}
              onGenerateBulkBatch={handleGenerateBatch}
              onUpdateNote={handleUpdateQrNote}
            />
          )}

          {route.view === 'analytics' && (
            <AnalyticsView
              qrs={qrs}
              scans={scans}
              alerts={alerts}
              settings={settings}
              initialFilterQrId={route.filterQrId}
              onUpdateNotifications={handleUpdateNotifications}
              onSyncAlertsFromLogs={handleSyncAlertsFromLogs}
              onTriggerTestAlert={handleTriggerTestAlert}
              onMarkAllAlertsRead={handleMarkAllAlertsRead}
            />
          )}

          {route.view === 'settings' && (
            <SettingsView
              settings={settings}
              qrs={qrs}
              qrCount={qrs.length}
              scanCount={scans.length}
              batchCount={batches.length}
              supabaseHealth={supabaseHealth}
              onRecheckConnection={async () => {
                await checkHealth();
              }}
              onSaveSettings={handleSaveSettings}
              onDataChanged={refreshData}
              onTriggerTestAlert={handleTriggerTestAlert}
            />
          )}
        </main>
      </div>

      {/* Descriptive Supabase / RLS Error Toast */}
      {dbErrorToast && (
        <div
          role="alert"
          className="fixed bottom-5 left-5 z-50 max-w-md w-[calc(100vw-2.5rem)] rounded-xl bg-[#0B0F19] border border-rose-500/45 shadow-2xl shadow-rose-950/60 p-4 no-print"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-rose-500/15 border border-rose-500/35 text-rose-400 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-rose-300">
                  Supabase Database Error
                </div>
                <p className="text-xs text-slate-300 mt-1 break-words leading-relaxed">
                  {dbErrorToast}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setDbErrorToast(null)}
              className="p-1 rounded-lg text-slate-400 hover:text-white cursor-pointer shrink-0"
              aria-label="Dismiss error toast"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="mt-3 pt-2 border-t border-slate-800 flex justify-end">
            <button
              type="button"
              onClick={() => refreshData()}
              className="inline-flex items-center gap-1.5 px-3 py-1 text-[11px] font-semibold rounded-lg border border-slate-700 hover:border-blue-500/40 text-slate-200 cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" />
              Retry Sync
            </button>
          </div>
        </div>
      )}

      {/* Live Flagship / High-Value Scan Alert Toast */}
      {liveAlertBanner && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 max-w-sm w-[calc(100vw-2.5rem)] rounded-xl bg-[#0B0F19] border border-blue-500/45 shadow-2xl shadow-blue-950/60 p-4 no-print"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-[#2563EB]/20 border border-blue-500/35 text-[#60A5FA] flex items-center justify-center shrink-0">
                <Bell className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                      liveAlertBanner.tier === 'FLAGSHIP'
                        ? 'bg-[#2563EB]/25 text-[#60A5FA] border border-blue-500/40'
                        : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                    }`}
                  >
                    {getTierLabel(liveAlertBanner.tier)} Scan Alert
                  </span>
                  <span className="font-mono text-[11px] text-[#60A5FA]">
                    {liveAlertBanner.slug}
                  </span>
                </div>
                <p className="text-xs font-semibold text-white mt-1 truncate">
                  {liveAlertBanner.qrTitle}
                </p>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  {liveAlertBanner.deviceSummary}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setLiveAlertBanner(null)}
              className="p-1 rounded-lg text-slate-400 hover:text-white cursor-pointer shrink-0"
              aria-label="Dismiss scan alert"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="mt-3 pt-2.5 border-t border-slate-800 flex flex-wrap items-center justify-end gap-2">
            {settings.notifications?.emailAlertEnabled &&
              settings.notifications?.alertEmail &&
              buildAlertMailtoHref(settings.notifications.alertEmail, liveAlertBanner) && (
                <a
                  href={buildAlertMailtoHref(settings.notifications.alertEmail, liveAlertBanner)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded-lg border border-blue-500/35 text-[#60A5FA] hover:bg-blue-500/15"
                >
                  <Mail className="w-3 h-3" />
                  Send Email Alert
                </a>
              )}
            <button
              type="button"
              onClick={() => {
                setLiveAlertBanner(null);
                navigate({ view: 'analytics', filterQrId: liveAlertBanner.qrId });
              }}
              className="px-3 py-1 text-[11px] font-semibold rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white cursor-pointer"
            >
              View in Analytics
            </button>
          </div>
        </div>
      )}

      {/* In-App Phone Simulator Modal */}
      <PhoneSimulatorModal
        qr={simulatorQr}
        resolverUrl={
          simulatorQr ? qrService.getResolverUrl(simulatorQr.slug, settings) : ''
        }
        onClose={() => setSimulatorQrId(null)}
        onRecordSimulatedScan={handleRecordSimulatedScan}
        onOpenStandaloneRoute={(slug) => {
          setSimulatorQrId(null);
          navigate({ view: 'public-scan', slug });
        }}
      />

      <OfflineIndicator />
    </div>
  );
}
