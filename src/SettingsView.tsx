import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  Bell,
  Check,
  CheckCircle2,
  CreditCard,
  Database,
  Download,
  Eye,
  EyeOff,
  FileJson,
  FileSpreadsheet,
  Globe,
  Loader2,
  Mail,
  MessageSquare,
  RefreshCw,
  Save,
  Send,
  ShieldCheck,
  Sparkles,
  Upload,
  UserCog,
} from 'lucide-react';
import { ConfirmModal } from '../components/ConfirmModal';
import {
  DEFAULT_NOTIFICATION_SETTINGS,
  normalizeNotificationSettings,
  qrService,
} from '../services/qrService';
import { SUPABASE_URL, SupabaseHealthStatus } from '../services/supabaseClient';
import {
  AdminProfileSettings,
  AlertEventLog,
  AppSettings,
  DynamicQR,
  NotificationSettings,
  PaymentGatewaySettings,
  RenewalPricing,
  WhatsAppApiSettings,
} from '../types/qr';
import {
  BrowserPushPermission,
  getBrowserPushPermission,
  requestBrowserPushPermission,
} from '../utils/notifications';
import {
  DEFAULT_EXPIRY_ALERT_TEMPLATE,
  DEFAULT_RENEWAL_PRICING,
  normalizeRenewalPricing,
  RENEWAL_PLANS,
} from '../utils/subscription';
import {
  classifyInternationalPaymentGateway,
  isValidEmail,
  isValidPhone,
  isValidUpiId,
  normalizePhoneNumber,
  validateCustomBaseDomain,
  validateUrl,
} from '../utils/validation';

interface SettingsViewProps {
  settings: AppSettings;
  qrs: DynamicQR[];
  qrCount: number;
  scanCount: number;
  batchCount: number;
  supabaseHealth: SupabaseHealthStatus | null;
  onRecheckConnection: () => Promise<void>;
  onSaveSettings: (next: AppSettings) => Promise<void> | void;
  onDataChanged: () => Promise<void> | void;
  onTriggerTestAlert?: () => AlertEventLog | null;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  qrs,
  qrCount,
  scanCount,
  batchCount,
  supabaseHealth,
  onRecheckConnection,
  onSaveSettings,
  onDataChanged,
  onTriggerTestAlert,
}) => {
  const [customDomain, setCustomDomain] = useState(settings.customBaseDomain);
  const [orgName, setOrgName] = useState(settings.organizationName || 'TAPZO');
  const [domainError, setDomainError] = useState<string | null>(null);
  const [savedToast, setSavedToast] = useState(false);

  const [notif, setNotif] = useState<NotificationSettings>(() =>
    normalizeNotificationSettings(settings.notifications || DEFAULT_NOTIFICATION_SETTINGS)
  );
  const [emailInput, setEmailInput] = useState(settings.notifications?.alertEmail || '');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [notifSavedToast, setNotifSavedToast] = useState(false);
  const [testAlertNotice, setTestAlertNotice] = useState<string | null>(null);
  const [pushPermission, setPushPermission] = useState<BrowserPushPermission>(() =>
    getBrowserPushPermission()
  );

  const [importMode, setImportMode] = useState<'replace' | 'merge'>('merge');
  const [importStatus, setImportStatus] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [isExportingJson, setIsExportingJson] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [isSeeding, setIsSeeding] = useState(false);
  const [seedNotice, setSeedNotice] = useState<string | null>(null);
  const [isCheckingConn, setIsCheckingConn] = useState(false);
  const [seedConfirmOpen, setSeedConfirmOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // 1. Admin Profile & Renewal Details Box
  const [adminProfile, setAdminProfile] = useState<AdminProfileSettings>(() => ({
    whatsappNumber: settings.adminProfile?.whatsappNumber || '',
    notificationEmail: settings.adminProfile?.notificationEmail || '',
    upiId: settings.adminProfile?.upiId || '',
  }));

  // 2. Renewal Plan Pricing Box
  const [renewalPricing, setRenewalPricing] = useState<RenewalPricing>(() =>
    normalizeRenewalPricing(settings.renewalPricing || DEFAULT_RENEWAL_PRICING)
  );

  // 3. Expiry Alert Template Box
  const [expiryAlertTemplate, setExpiryAlertTemplate] = useState<string>(
    () => settings.expiryAlertTemplate || DEFAULT_EXPIRY_ALERT_TEMPLATE
  );

  // 4. WhatsApp API Integration Box
  const [whatsappApi, setWhatsappApi] = useState<WhatsAppApiSettings>(() => ({
    enabled: Boolean(settings.whatsappApi?.enabled),
    endpointUrl: settings.whatsappApi?.endpointUrl || '',
    apiKey: settings.whatsappApi?.apiKey || '',
    senderPhoneId: settings.whatsappApi?.senderPhoneId || '',
  }));
  const [showWaApiKey, setShowWaApiKey] = useState(false);

  // 5. Future Payment / Auto-Renewal Connection & International Gateway Box
  const [paymentGateway, setPaymentGateway] = useState<PaymentGatewaySettings>(() => ({
    autoRenewVerificationEnabled: Boolean(
      settings.paymentGateway?.autoRenewVerificationEnabled
    ),
    webhookUrl: settings.paymentGateway?.webhookUrl || '',
    secretKey: settings.paymentGateway?.secretKey || '',
    internationalPaymentGateway:
      settings.paymentGateway?.internationalPaymentGateway || '',
  }));
  const [showGatewaySecret, setShowGatewaySecret] = useState(false);

  const [subSettingsErrors, setSubSettingsErrors] = useState<Record<string, string>>({});
  const [isSavingSubSettings, setIsSavingSubSettings] = useState(false);
  const [subSavedToast, setSubSavedToast] = useState<string | null>(null);

  const saveNotifPatch = (patch: Partial<NotificationSettings>) => {
    const nextNotif = normalizeNotificationSettings({ ...notif, ...patch });
    setNotif(nextNotif);
    void onSaveSettings({
      ...settings,
      customBaseDomain: settings.customBaseDomain,
      organizationName: settings.organizationName,
      notifications: nextNotif,
      adminProfile,
      renewalPricing,
      expiryAlertTemplate,
      whatsappApi,
      paymentGateway,
    });
    setNotifSavedToast(true);
    setTimeout(() => setNotifSavedToast(false), 1800);
  };

  const handleSaveSubscriptionSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingSubSettings) return;

    const nextErrors: Record<string, string> = {};
    const cleanWhatsapp = adminProfile.whatsappNumber.trim()
      ? normalizePhoneNumber(adminProfile.whatsappNumber)
      : '';
    if (adminProfile.whatsappNumber.trim() && !isValidPhone(cleanWhatsapp)) {
      nextErrors.adminWhatsapp = 'Enter a valid WhatsApp number with country code (7–15 digits).';
    }

    const cleanEmail = adminProfile.notificationEmail.trim();
    if (cleanEmail && !isValidEmail(cleanEmail)) {
      nextErrors.adminEmail = 'Enter a valid notification email address.';
    }

    const cleanUpi = adminProfile.upiId.trim();
    if (cleanUpi && !isValidUpiId(cleanUpi)) {
      nextErrors.adminUpi = 'Enter a valid UPI ID containing "@" (e.g. business@icici).';
    }

    const cleanWaEndpoint = whatsappApi.endpointUrl.trim();
    if (cleanWaEndpoint) {
      const check = validateUrl(cleanWaEndpoint, ['https:', 'http:'], false);
      if (!check.valid) {
        nextErrors.waEndpoint = check.error || 'Enter a valid WhatsApp API endpoint URL.';
      }
    }
    if (whatsappApi.enabled && !cleanWaEndpoint) {
      nextErrors.waEndpoint = 'Enter a WhatsApp API endpoint URL to enable API alerts.';
    }

    const cleanWebhook = paymentGateway.webhookUrl.trim();
    if (cleanWebhook) {
      const check = validateUrl(cleanWebhook, ['https:', 'http:'], false);
      if (!check.valid) {
        nextErrors.webhookUrl = check.error || 'Enter a valid webhook URL.';
      }
    }

    const cleanIntlGateway = (paymentGateway.internationalPaymentGateway || '').trim();
    if (cleanIntlGateway && /^https?:\/\//i.test(cleanIntlGateway)) {
      const intlCheck = validateUrl(cleanIntlGateway, ['https:', 'http:'], false);
      if (!intlCheck.valid) {
        nextErrors.intlGateway =
          intlCheck.error || 'Enter a valid International Payment Link URL or Gateway ID.';
      }
    }

    if (Object.keys(nextErrors).length > 0) {
      setSubSettingsErrors(nextErrors);
      return;
    }

    setSubSettingsErrors({});
    setIsSavingSubSettings(true);
    try {
      const nextAdminProfile: AdminProfileSettings = {
        whatsappNumber: cleanWhatsapp,
        notificationEmail: cleanEmail,
        upiId: cleanUpi,
      };
      const nextPricing = normalizeRenewalPricing(renewalPricing);
      const nextTemplate = expiryAlertTemplate.trim() || DEFAULT_EXPIRY_ALERT_TEMPLATE;
      setAdminProfile(nextAdminProfile);
      setRenewalPricing(nextPricing);
      setExpiryAlertTemplate(nextTemplate);
      setPaymentGateway((prev) => ({
        ...prev,
        webhookUrl: cleanWebhook,
        secretKey: prev.secretKey.trim(),
        internationalPaymentGateway: cleanIntlGateway,
      }));

      await onSaveSettings({
        ...settings,
        customBaseDomain: customDomain,
        organizationName: orgName.trim() || 'TAPZO',
        notifications: notif,
        adminProfile: nextAdminProfile,
        renewalPricing: nextPricing,
        expiryAlertTemplate: nextTemplate,
        whatsappApi: {
          ...whatsappApi,
          endpointUrl: cleanWaEndpoint,
          apiKey: whatsappApi.apiKey.trim(),
          senderPhoneId: whatsappApi.senderPhoneId.trim(),
        },
        paymentGateway: {
          ...paymentGateway,
          webhookUrl: cleanWebhook,
          secretKey: paymentGateway.secretKey.trim(),
          internationalPaymentGateway: cleanIntlGateway,
        },
      });
      setSubSavedToast('Subscription, renewal, and alert settings synced to Supabase.');
      setTimeout(() => setSubSavedToast(null), 2800);
    } catch (err) {
      setSubSettingsErrors({
        general:
          err instanceof Error ? err.message : 'Unable to save settings to Supabase right now.',
      });
    } finally {
      setIsSavingSubSettings(false);
    }
  };

  const handleToggleBrowserPush = async () => {
    const nextVal = !notif.browserPushEnabled;
    if (nextVal && pushPermission === 'default') {
      const res = await requestBrowserPushPermission();
      setPushPermission(res);
    }
    saveNotifPatch({ browserPushEnabled: nextVal });
  };

  const handleRequestPush = async () => {
    const res = await requestBrowserPushPermission();
    setPushPermission(res);
  };

  const handleSaveEmailConfig = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = emailInput.trim();
    if (notif.emailAlertEnabled && !trimmed) {
      setEmailError('Enter an email address to receive scan alert drafts.');
      return;
    }
    if (trimmed && !isValidEmail(trimmed)) {
      setEmailError('Enter a valid email address.');
      return;
    }
    setEmailError(null);
    saveNotifPatch({ alertEmail: trimmed });
  };

  const handleRunTestAlert = () => {
    const created = onTriggerTestAlert ? onTriggerTestAlert() : null;
    if (created) {
      setTestAlertNotice(
        `Triggered alert for ${created.qrTitle} (${created.slug}) from latest scan log.`
      );
      onDataChanged();
    } else {
      setTestAlertNotice('Create or scan a Flagship / High Value QR first to test alerts.');
    }
    setTimeout(() => setTestAlertNotice(null), 3500);
  };

  const previewBase =
    customDomain.trim().replace(/\/+$/, '') ||
    (typeof window !== 'undefined' ? window.location.origin : 'https://qr.tapzo.in');

  const handleSaveDomain = (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateCustomBaseDomain(customDomain);
    if (!check.valid) {
      setDomainError(check.error || 'Enter a valid domain such as https://qr.tapzo.in');
      return;
    }
    setDomainError(null);
    onSaveSettings({
      ...settings,
      customBaseDomain: check.normalized,
      organizationName: orgName.trim() || 'TAPZO',
      notifications: notif,
    });
    setCustomDomain(check.normalized);
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 2200);
  };

  const handleExportJson = async () => {
    if (isExportingJson) return;
    setIsExportingJson(true);
    try {
      const payload = await qrService.exportFullBackup();
      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: 'application/json;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const dateStamp = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `tapzo-supabase-backup-${dateStamp}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      setImportStatus({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to export JSON backup.',
      });
    } finally {
      setIsExportingJson(false);
    }
  };

  const handleExportCsv = () => {
    const csv = qrService.exportQRsCsv(qrs, settings);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const dateStamp = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `tapzo-qrs-${dateStamp}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      setIsImporting(true);
      try {
        const result = await qrService.importBackup(String(reader.result || ''), importMode);
        if (result.ok) {
          setImportStatus({
            type: 'success',
            message: `Synced ${result.importedQRs} dynamic QRs into Supabase (${importMode} mode).`,
          });
          await onDataChanged();
        } else {
          setImportStatus({
            type: 'error',
            message: result.error || 'Import failed.',
          });
        }
      } finally {
        setIsImporting(false);
        if (fileInputRef.current) {
          fileInputRef.current.value = '';
        }
      }
    };
    reader.readAsText(file);
  };

  const handleSeedSamples = async () => {
    setIsSeeding(true);
    setSeedNotice(null);
    try {
      const created = await qrService.seedSampleCards();
      await onDataChanged();
      setSeedNotice(
        created > 0
          ? `Added ${created} sample TAPZO card(s) to Supabase.`
          : 'All 3 sample TAPZO slugs already exist in Supabase.'
      );
      setSeedConfirmOpen(false);
    } catch (err) {
      setSeedNotice(err instanceof Error ? err.message : 'Could not seed sample cards.');
      setSeedConfirmOpen(false);
    } finally {
      setIsSeeding(false);
    }
  };

  return (
    <div className="max-w-4xl space-y-6">
      {/* Live Supabase Connection Card */}
      <div className="tapzo-card rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#060911] border border-slate-800 flex items-center justify-center shrink-0">
              <Database className="w-5 h-5 text-[#60A5FA]" />
            </div>
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <h2 className="text-base font-bold text-white font-display">
                  Supabase Live Database
                </h2>
                {supabaseHealth === null ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-slate-800 text-slate-300 text-xs font-medium">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    Checking...
                  </span>
                ) : supabaseHealth.connected ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-400 text-xs font-semibold">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Supabase Connected
                    {typeof supabaseHealth.latencyMs === 'number' && (
                      <span className="font-mono text-[11px] opacity-80">
                        · {supabaseHealth.latencyMs}ms
                      </span>
                    )}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-rose-500/15 border border-rose-500/40 text-rose-400 text-xs font-semibold">
                    <AlertCircle className="w-3.5 h-3.5" />
                    Connection Error
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400 mt-1 font-mono break-all">{SUPABASE_URL}</p>
            </div>
          </div>

          <button
            type="button"
            disabled={isCheckingConn}
            onClick={async () => {
              setIsCheckingConn(true);
              try {
                await onRecheckConnection();
                await onDataChanged();
              } finally {
                setIsCheckingConn(false);
              }
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-700 hover:border-blue-500/40 text-slate-200 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#60A5FA] ${isCheckingConn ? 'animate-spin' : ''}`} />
            Test & Sync Now
          </button>
        </div>

        {supabaseHealth && !supabaseHealth.connected && supabaseHealth.error && (
          <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
            {supabaseHealth.error}
          </div>
        )}
      </div>

      {/* Custom Resolver Domain */}
      <form onSubmit={handleSaveDomain} className="tapzo-card rounded-xl p-6 space-y-5">
        <div className="flex items-start justify-between gap-4 pb-3 border-b border-slate-800">
          <div>
            <h2 className="text-base font-bold text-white font-display">
              Resolver Base Domain & Brand
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Configure the permanent domain encoded inside all printed QR codes (e.g.,{' '}
              <span className="font-mono text-[#60A5FA]">https://qr.tapzo.in</span>). Leave blank
              to use the current app URL.
            </p>
          </div>
          <Globe className="w-5 h-5 text-[#60A5FA] shrink-0" />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Custom Base Domain (Optional)
            </label>
            <input
              type="text"
              value={customDomain}
              onChange={(e) => setCustomDomain(e.target.value)}
              placeholder="https://qr.tapzo.in"
              className="w-full px-3.5 py-2 text-sm font-mono bg-[#060911] border border-slate-800 rounded-lg text-white focus:outline-none focus:border-[#3B82F6]"
            />
            {domainError && <p className="mt-1 text-xs text-rose-400">{domainError}</p>}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Workspace Organization Name
            </label>
            <input
              type="text"
              value={orgName}
              onChange={(e) => setOrgName(e.target.value)}
              placeholder="TAPZO"
              className="w-full px-3.5 py-2 text-sm bg-[#060911] border border-slate-800 rounded-lg text-white focus:outline-none focus:border-[#3B82F6]"
            />
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-[#060911] border border-slate-800 text-xs">
          <div className="text-slate-500 mb-1">Example Encoded QR URL</div>
          <div className="font-mono text-[#60A5FA] break-all">{previewBase}/q/tpz-8k4m2x</div>
        </div>

        <div className="flex items-center justify-between pt-1">
          <button
            type="button"
            onClick={() => {
              setCustomDomain('');
              onSaveSettings({
                ...settings,
                customBaseDomain: '',
                organizationName: orgName.trim() || 'TAPZO',
                notifications: notif,
              });
              setSavedToast(true);
              setTimeout(() => setSavedToast(false), 2000);
            }}
            className="text-xs font-medium text-slate-400 hover:text-white cursor-pointer"
          >
            Use Current Browser Origin
          </button>

          <div className="flex items-center gap-3">
            {savedToast && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-400">
                <Check className="w-3.5 h-3.5" />
                Settings saved
              </span>
            )}
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              Save Configuration
            </button>
          </div>
        </div>
      </form>

      {/* Organized Subscription, Renewal & Alert Settings Boxes */}
      <form onSubmit={handleSaveSubscriptionSettings} className="space-y-6">
        {/* Box 1: Admin Profile & Renewal Details */}
        <div className="tapzo-card rounded-xl p-6 space-y-4">
          <div className="flex items-start justify-between gap-4 pb-3 border-b border-slate-800">
            <div>
              <h2 className="text-base font-bold text-white font-display">
                Admin Profile & Renewal Details
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                Displayed on the TAPZO Renewal screen for manual UPI receiving and WhatsApp renewal
                support (not an automated payment gateway).
              </p>
            </div>
            <UserCog className="w-5 h-5 text-[#60A5FA] shrink-0" />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label
                htmlFor="set-admin-wa"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                Admin WhatsApp Number
              </label>
              <input
                id="set-admin-wa"
                type="tel"
                value={adminProfile.whatsappNumber}
                onChange={(e) =>
                  setAdminProfile({ ...adminProfile, whatsappNumber: e.target.value })
                }
                placeholder="+91 98201 44510"
                className="w-full px-3.5 py-2 text-sm font-mono bg-[#060911] border border-slate-800 rounded-lg text-white placeholder:text-slate-500 focus:outline-none focus:border-[#3B82F6]"
              />
              {subSettingsErrors.adminWhatsapp && (
                <p className="mt-1 text-xs text-rose-400">{subSettingsErrors.adminWhatsapp}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="set-admin-email"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                Admin Notification Email
              </label>
              <input
                id="set-admin-email"
                type="email"
                value={adminProfile.notificationEmail}
                onChange={(e) =>
                  setAdminProfile({ ...adminProfile, notificationEmail: e.target.value })
                }
                placeholder="admin@tapzo.in"
                className="w-full px-3.5 py-2 text-sm bg-[#060911] border border-slate-800 rounded-lg text-white placeholder:text-slate-500 focus:outline-none focus:border-[#3B82F6]"
              />
              {subSettingsErrors.adminEmail && (
                <p className="mt-1 text-xs text-rose-400">{subSettingsErrors.adminEmail}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="set-admin-upi"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                Admin UPI ID
              </label>
              <input
                id="set-admin-upi"
                type="text"
                value={adminProfile.upiId}
                onChange={(e) => setAdminProfile({ ...adminProfile, upiId: e.target.value })}
                placeholder="tapzo.admin@okaxis"
                className="w-full px-3.5 py-2 text-sm font-mono bg-[#060911] border border-slate-800 rounded-lg text-white placeholder:text-slate-500 focus:outline-none focus:border-[#3B82F6]"
              />
              {subSettingsErrors.adminUpi && (
                <p className="mt-1 text-xs text-rose-400">{subSettingsErrors.adminUpi}</p>
              )}
            </div>
          </div>

          <div className="pt-3 border-t border-slate-800/80">
            <label
              htmlFor="set-intl-gateway"
              className="block text-xs font-medium text-slate-300 mb-1.5"
            >
              International Payment Gateway / Link{' '}
              <span className="text-slate-500 font-normal">(Optional)</span>
            </label>
            <input
              id="set-intl-gateway"
              type="text"
              value={paymentGateway.internationalPaymentGateway || ''}
              onChange={(e) => {
                setPaymentGateway({
                  ...paymentGateway,
                  internationalPaymentGateway: e.target.value,
                });
                if (subSettingsErrors.intlGateway) {
                  setSubSettingsErrors((prev) => {
                    const copy = { ...prev };
                    delete copy.intlGateway;
                    return copy;
                  });
                }
              }}
              placeholder="https://buy.stripe.com/... or PayPal / Wise Gateway ID (e.g., billing@tapzo.in)"
              maxLength={500}
              className="w-full px-3.5 py-2 text-sm font-mono bg-[#060911] border border-slate-800 rounded-lg text-white placeholder:text-slate-500 focus:outline-none focus:border-[#3B82F6]"
            />
            {subSettingsErrors.intlGateway ? (
              <p className="mt-1 text-xs text-rose-400">{subSettingsErrors.intlGateway}</p>
            ) : (
              <p className="mt-1.5 text-[11px] text-slate-400">
                {(() => {
                  const preview = classifyInternationalPaymentGateway(
                    paymentGateway.internationalPaymentGateway
                  );
                  if (!preview.configured) {
                    return 'Shown when clients choose International Payment on the renewal screen. Accepts a checkout URL (https://...) or gateway ID/label.';
                  }
                  if (preview.isUrl) {
                    return `Detected Payment Link URL — renewal screen will show an "Open Payment Link" button for ${preview.safeUrl}.`;
                  }
                  return `Detected Gateway ID / Label — renewal screen will show "${preview.value}" with a one-tap copy button.`;
                })()}
              </p>
            )}
          </div>
        </div>

        {/* Box 2: Renewal Plan Pricing */}
        <div className="tapzo-card rounded-xl p-6 space-y-4">
          <div className="flex items-start justify-between gap-4 pb-3 border-b border-slate-800">
            <div>
              <h2 className="text-base font-bold text-white font-display">Renewal Plan Pricing</h2>
              <p className="text-xs text-slate-400 mt-1">
                Configure renewal prices shown to clients on the expired/paused TAPZO Renewal
                screen.
              </p>
            </div>
            <CreditCard className="w-5 h-5 text-[#60A5FA] shrink-0" />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {RENEWAL_PLANS.map((plan) => (
              <div key={plan.key}>
                <label
                  htmlFor={`plan-price-${plan.key}`}
                  className="block text-xs font-medium text-slate-300 mb-1.5"
                >
                  {plan.label} (INR)
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-slate-400 font-mono">
                    ₹
                  </span>
                  <input
                    id={`plan-price-${plan.key}`}
                    type="number"
                    min={0}
                    step={1}
                    value={renewalPricing[plan.key]}
                    onChange={(e) =>
                      setRenewalPricing((prev) => ({
                        ...prev,
                        [plan.key]: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="w-full pl-7 pr-3 py-2 text-sm font-mono tabular-nums bg-[#060911] border border-slate-800 rounded-lg text-white focus:outline-none focus:border-[#3B82F6]"
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Box 3: Expiry Alert Template */}
        <div className="tapzo-card rounded-xl p-6 space-y-4">
          <div className="flex items-start justify-between gap-4 pb-3 border-b border-slate-800">
            <div>
              <h2 className="text-base font-bold text-white font-display">Expiry Alert Template</h2>
              <p className="text-xs text-slate-400 mt-1">
                Used by the 1-click &ldquo;Send Alert&rdquo; button for expired subscription cards.
                Supports{' '}
                <span className="font-mono text-[#60A5FA]">
                  {'{card_name}'}, {'{shop_name}'}, {'{slug}'}, {'{expiry_date}'}
                </span>
                .
              </p>
            </div>
            <MessageSquare className="w-5 h-5 text-[#60A5FA] shrink-0" />
          </div>

          <textarea
            rows={3}
            value={expiryAlertTemplate}
            onChange={(e) => setExpiryAlertTemplate(e.target.value)}
            className="w-full px-3.5 py-2.5 text-sm bg-[#060911] border border-slate-800 rounded-lg text-white placeholder:text-slate-500 focus:outline-none focus:border-[#3B82F6]"
          />

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              {['{card_name}', '{shop_name}', '{slug}', '{expiry_date}'].map((token) => (
                <button
                  key={token}
                  type="button"
                  onClick={() =>
                    setExpiryAlertTemplate((prev) =>
                      prev.endsWith(' ') || !prev ? `${prev}${token}` : `${prev} ${token}`
                    )
                  }
                  className="px-2 py-1 rounded-md border border-slate-700 bg-[#060911] hover:border-blue-500/40 font-mono text-[11px] text-[#60A5FA] cursor-pointer"
                >
                  +{token}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setExpiryAlertTemplate(DEFAULT_EXPIRY_ALERT_TEMPLATE)}
              className="text-xs text-slate-400 hover:text-white cursor-pointer"
            >
              Reset default template
            </button>
          </div>
        </div>

        {/* Box 4: WhatsApp API Integration */}
        <div className="tapzo-card rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-3 border-b border-slate-800">
            <div>
              <h2 className="text-base font-bold text-white font-display">
                WhatsApp API Integration
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                When enabled and configured, &ldquo;Send Alert&rdquo; dispatches via this API;
                otherwise it falls back to opening a pre-filled WhatsApp (<span className="font-mono">wa.me</span>) link.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                setWhatsappApi((prev) => ({ ...prev, enabled: !prev.enabled }))
              }
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                whatsappApi.enabled
                  ? 'bg-[#2563EB] border-[#2563EB] text-white'
                  : 'bg-[#060911] border-slate-700 text-slate-300'
              }`}
            >
              {whatsappApi.enabled ? 'API Enabled' : 'API Disabled'}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label
                htmlFor="set-wa-endpoint"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                WhatsApp API Endpoint URL
              </label>
              <input
                id="set-wa-endpoint"
                type="url"
                value={whatsappApi.endpointUrl}
                onChange={(e) =>
                  setWhatsappApi({ ...whatsappApi, endpointUrl: e.target.value })
                }
                placeholder="https://graph.facebook.com/v19.0/.../messages"
                className="w-full px-3.5 py-2 text-sm font-mono bg-[#060911] border border-slate-800 rounded-lg text-white placeholder:text-slate-500 focus:outline-none focus:border-[#3B82F6]"
              />
              {subSettingsErrors.waEndpoint && (
                <p className="mt-1 text-xs text-rose-400">{subSettingsErrors.waEndpoint}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="set-wa-token"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                Access Token / API Key
              </label>
              <div className="relative">
                <input
                  id="set-wa-token"
                  type={showWaApiKey ? 'text' : 'password'}
                  value={whatsappApi.apiKey}
                  onChange={(e) => setWhatsappApi({ ...whatsappApi, apiKey: e.target.value })}
                  placeholder="Stored locally in admin browser"
                  className="w-full pl-3.5 pr-9 py-2 text-sm font-mono bg-[#060911] border border-slate-800 rounded-lg text-white placeholder:text-slate-500 focus:outline-none focus:border-[#3B82F6]"
                />
                <button
                  type="button"
                  onClick={() => setShowWaApiKey((v) => !v)}
                  aria-label={showWaApiKey ? 'Hide access token' : 'Show access token'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                >
                  {showWaApiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="set-wa-sender"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                Sender / Phone ID
              </label>
              <input
                id="set-wa-sender"
                type="text"
                value={whatsappApi.senderPhoneId}
                onChange={(e) =>
                  setWhatsappApi({ ...whatsappApi, senderPhoneId: e.target.value })
                }
                placeholder="e.g., 104928371920384"
                className="w-full px-3.5 py-2 text-sm font-mono bg-[#060911] border border-slate-800 rounded-lg text-white placeholder:text-slate-500 focus:outline-none focus:border-[#3B82F6]"
              />
            </div>
          </div>
        </div>

        {/* Box 5: Future Payment / Auto-Renewal Connection */}
        <div className="tapzo-card rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-3 border-b border-slate-800">
            <div>
              <h2 className="text-base font-bold text-white font-display">
                Future Payment / Auto-Renewal Connection
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                Pre-wire webhook and verification settings so payment gateway auto-renewal can be
                connected later without changing core card flows.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                setPaymentGateway((prev) => ({
                  ...prev,
                  autoRenewVerificationEnabled: !prev.autoRenewVerificationEnabled,
                }))
              }
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                paymentGateway.autoRenewVerificationEnabled
                  ? 'bg-[#2563EB] border-[#2563EB] text-white'
                  : 'bg-[#060911] border-slate-700 text-slate-300'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              {paymentGateway.autoRenewVerificationEnabled
                ? 'Auto-Renew Verification On'
                : 'Auto-Renew Verification Off'}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="set-pg-webhook"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                Payment Webhook / Gateway Callback URL
              </label>
              <input
                id="set-pg-webhook"
                type="url"
                value={paymentGateway.webhookUrl}
                onChange={(e) =>
                  setPaymentGateway({ ...paymentGateway, webhookUrl: e.target.value })
                }
                placeholder="https://api.yourdomain.com/webhooks/tapzo-renewal"
                className="w-full px-3.5 py-2 text-sm font-mono bg-[#060911] border border-slate-800 rounded-lg text-white placeholder:text-slate-500 focus:outline-none focus:border-[#3B82F6]"
              />
              {subSettingsErrors.webhookUrl && (
                <p className="mt-1 text-xs text-rose-400">{subSettingsErrors.webhookUrl}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="set-pg-secret"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                Secret / API Key
              </label>
              <div className="relative">
                <input
                  id="set-pg-secret"
                  type={showGatewaySecret ? 'text' : 'password'}
                  value={paymentGateway.secretKey}
                  onChange={(e) =>
                    setPaymentGateway({ ...paymentGateway, secretKey: e.target.value })
                  }
                  placeholder="Stored locally in admin browser"
                  className="w-full pl-3.5 pr-9 py-2 text-sm font-mono bg-[#060911] border border-slate-800 rounded-lg text-white placeholder:text-slate-500 focus:outline-none focus:border-[#3B82F6]"
                />
                <button
                  type="button"
                  onClick={() => setShowGatewaySecret((v) => !v)}
                  aria-label={showGatewaySecret ? 'Hide secret key' : 'Show secret key'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                >
                  {showGatewaySecret ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
          </div>

          {subSettingsErrors.general && (
            <p className="text-xs text-rose-400">{subSettingsErrors.general}</p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800/80">
            <div className="text-xs text-emerald-400">
              {subSavedToast && (
                <span className="inline-flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5" />
                  {subSavedToast}
                </span>
              )}
            </div>
            <button
              type="submit"
              disabled={isSavingSubSettings}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              {isSavingSubSettings ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              {isSavingSubSettings
                ? 'Saving Settings...'
                : 'Save Renewal, Alert & Integration Settings'}
            </button>
          </div>
        </div>
      </form>

      {/* Scan Alerts & Notification Channels */}
      <form onSubmit={handleSaveEmailConfig} className="tapzo-card rounded-xl p-6 space-y-5">
        <div className="flex items-start justify-between gap-4 pb-3 border-b border-slate-800">
          <div>
            <h2 className="text-base font-bold text-white font-display">
              Scan Alerts & Push Notifications
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Trigger browser push or email alerts whenever a Flagship or High Value QR scan log is
              recorded.
            </p>
          </div>
          <Bell className="w-5 h-5 text-[#60A5FA] shrink-0" />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <button
            type="button"
            onClick={() => saveNotifPatch({ enabled: !notif.enabled })}
            className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer flex items-center justify-between gap-2 ${
              notif.enabled
                ? 'bg-[#2563EB]/15 border-[#3B82F6] text-white'
                : 'bg-[#060911] border-slate-800 text-slate-400'
            }`}
          >
            <div>
              <div className="text-xs font-bold">Master Alerts</div>
              <div className="text-[11px] opacity-80 mt-0.5">
                {notif.enabled ? 'Active on scans' : 'Muted'}
              </div>
            </div>
            <span
              className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                notif.enabled ? 'bg-[#2563EB] text-white' : 'bg-slate-800 text-slate-400'
              }`}
            >
              {notif.enabled ? 'ON' : 'OFF'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => saveNotifPatch({ triggerOnFlagship: !notif.triggerOnFlagship })}
            className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer flex items-center justify-between gap-2 ${
              notif.triggerOnFlagship
                ? 'bg-[#2563EB]/15 border-[#3B82F6] text-white'
                : 'bg-[#060911] border-slate-800 text-slate-400'
            }`}
          >
            <div>
              <div className="text-xs font-bold">Flagship QRs</div>
              <div className="text-[11px] opacity-80 mt-0.5">Founder & VIP cards</div>
            </div>
            <span
              className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                notif.triggerOnFlagship ? 'bg-[#2563EB] text-white' : 'bg-slate-800 text-slate-400'
              }`}
            >
              {notif.triggerOnFlagship ? 'ON' : 'OFF'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => saveNotifPatch({ triggerOnHighValue: !notif.triggerOnHighValue })}
            className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer flex items-center justify-between gap-2 ${
              notif.triggerOnHighValue
                ? 'bg-amber-500/15 border-amber-500/45 text-white'
                : 'bg-[#060911] border-slate-800 text-slate-400'
            }`}
          >
            <div>
              <div className="text-xs font-bold">High Value QRs</div>
              <div className="text-[11px] opacity-80 mt-0.5">Enterprise & retail</div>
            </div>
            <span
              className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                notif.triggerOnHighValue ? 'bg-amber-600 text-white' : 'bg-slate-800 text-slate-400'
              }`}
            >
              {notif.triggerOnHighValue ? 'ON' : 'OFF'}
            </span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="p-4 rounded-xl bg-[#060911] border border-slate-800 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-semibold text-white">Browser Push Notification</div>
              <button
                type="button"
                onClick={handleToggleBrowserPush}
                className={`px-2.5 py-1 text-[11px] font-semibold rounded-md cursor-pointer ${
                  notif.browserPushEnabled
                    ? 'bg-[#2563EB] text-white'
                    : 'bg-slate-800 text-slate-400'
                }`}
              >
                {notif.browserPushEnabled ? 'Enabled' : 'Disabled'}
              </button>
            </div>
            <p className="text-[11px] text-slate-400">
              Permission status:{' '}
              <span className="font-mono text-[#60A5FA] capitalize">{pushPermission}</span>
            </p>
            {pushPermission === 'default' && (
              <button
                type="button"
                onClick={handleRequestPush}
                className="px-3 py-1.5 text-xs font-medium rounded-lg border border-blue-500/40 text-[#60A5FA] hover:bg-blue-500/10 cursor-pointer"
              >
                Allow Browser Notifications
              </button>
            )}
            {pushPermission === 'denied' && (
              <p className="text-[11px] text-amber-400">
                Browser push is blocked; in-app scan alert banners will still trigger automatically.
              </p>
            )}
          </div>

          <div className="p-4 rounded-xl bg-[#060911] border border-slate-800 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-semibold text-white inline-flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5 text-[#60A5FA]" />
                Email Alert Notifications
              </div>
              <button
                type="button"
                onClick={() => saveNotifPatch({ emailAlertEnabled: !notif.emailAlertEnabled })}
                className={`px-2.5 py-1 text-[11px] font-semibold rounded-md cursor-pointer ${
                  notif.emailAlertEnabled
                    ? 'bg-[#2563EB] text-white'
                    : 'bg-slate-800 text-slate-400'
                }`}
              >
                {notif.emailAlertEnabled ? 'Enabled' : 'Disabled'}
              </button>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="email"
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                placeholder="alerts@tapzo.in"
                className="flex-1 px-3 py-1.5 text-xs font-mono bg-[#0B0F19] border border-slate-800 rounded-lg text-white placeholder:text-slate-500 focus:outline-none focus:border-[#3B82F6]"
              />
              <button
                type="submit"
                className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white cursor-pointer"
              >
                Save
              </button>
            </div>
            {emailError && <p className="text-[11px] text-rose-400">{emailError}</p>}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <button
            type="button"
            onClick={handleRunTestAlert}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-blue-500/30 bg-blue-500/10 hover:bg-blue-500/20 text-[#60A5FA] cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            Test Alert from Latest Scan Log
          </button>

          <div className="flex items-center gap-3 text-xs">
            {notifSavedToast && (
              <span className="inline-flex items-center gap-1 text-emerald-400">
                <Check className="w-3.5 h-3.5" />
                Alert preferences saved
              </span>
            )}
            {testAlertNotice && <span className="text-emerald-300">{testAlertNotice}</span>}
          </div>
        </div>
      </form>

      {/* Data Portability & Backups */}
      <div className="tapzo-card rounded-xl p-6 space-y-5">
        <div className="pb-3 border-b border-slate-800">
          <h2 className="text-base font-bold text-white font-display">
            Backup & Cross-Device Portability
          </h2>
          <p className="text-xs text-slate-400 mt-1 tabular-nums">
            Live Supabase snapshot: {qrCount} Dynamic QRs · {scanCount} Scan Logs · {batchCount}{' '}
            Batches
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="p-4 rounded-xl bg-[#060911] border border-slate-800 space-y-3">
            <div className="flex items-center gap-2.5">
              <FileJson className="w-5 h-5 text-[#60A5FA]" />
              <div>
                <div className="text-sm font-semibold text-white">Full JSON Backup</div>
                <div className="text-xs text-slate-400">
                  Exports all Supabase QR slugs, smart profiles, logs, and batches.
                </div>
              </div>
            </div>
            <button
              type="button"
              disabled={isExportingJson}
              onClick={handleExportJson}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white cursor-pointer disabled:opacity-60"
            >
              {isExportingJson ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              {isExportingJson ? 'Exporting from Supabase...' : 'Export Backup (.json)'}
            </button>
          </div>

          <div className="p-4 rounded-xl bg-[#060911] border border-slate-800 space-y-3">
            <div className="flex items-center gap-2.5">
              <FileSpreadsheet className="w-5 h-5 text-emerald-400" />
              <div>
                <div className="text-sm font-semibold text-white">QR Directory CSV</div>
                <div className="text-xs text-slate-400">
                  Spreadsheet-ready list of slugs, resolver URLs, and scans.
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={handleExportCsv}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg border border-slate-700 hover:border-blue-500/40 text-slate-200 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export Directory (.csv)
            </button>
          </div>
        </div>

        {/* Import JSON */}
        <div className="p-4 rounded-xl bg-[#060911] border border-slate-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-sm font-semibold text-white">Restore from JSON Backup</div>
              <div className="text-xs text-slate-400">
                Import a previously exported TAPZO `.json` snapshot into Supabase.
              </div>
            </div>

            <div className="inline-flex items-center p-1 bg-[#111827] border border-slate-800 rounded-lg">
              <button
                type="button"
                onClick={() => setImportMode('merge')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer ${
                  importMode === 'merge' ? 'bg-[#2563EB] text-white' : 'text-slate-400'
                }`}
              >
                Merge New Slugs
              </button>
              <button
                type="button"
                onClick={() => setImportMode('replace')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer ${
                  importMode === 'replace' ? 'bg-[#2563EB] text-white' : 'text-slate-400'
                }`}
              >
                Replace All
              </button>
            </div>
          </div>

          <label className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-[#111827] border border-slate-700 hover:border-[#3B82F6] text-slate-200 cursor-pointer">
            {isImporting ? (
              <Loader2 className="w-3.5 h-3.5 text-[#60A5FA] animate-spin" />
            ) : (
              <Upload className="w-3.5 h-3.5 text-[#60A5FA]" />
            )}
            {isImporting ? 'Syncing Backup to Supabase...' : 'Choose Backup JSON File'}
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              disabled={isImporting}
              onChange={handleImportFile}
              className="hidden"
            />
          </label>

          {importStatus && (
            <p
              className={`text-xs font-medium ${
                importStatus.type === 'success' ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {importStatus.message}
            </p>
          )}
        </div>
      </div>

      {/* Optional Sample Seed */}
      <div className="tapzo-card rounded-xl p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-bold text-white font-display">Sample TAPZO Demo Cards</h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Insert 3 ready-to-test TAPZO sample cards into Supabase (existing slugs are preserved).
          </p>
          {seedNotice && <p className="text-xs text-emerald-300 mt-1.5">{seedNotice}</p>}
        </div>
        <button
          type="button"
          disabled={isSeeding}
          onClick={() => setSeedConfirmOpen(true)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-blue-500/30 bg-blue-500/10 text-[#60A5FA] hover:bg-blue-500/20 cursor-pointer disabled:opacity-60"
        >
          {isSeeding ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Sparkles className="w-3.5 h-3.5" />
          )}
          Seed 3 Sample Cards
        </button>
      </div>

      <ConfirmModal
        open={seedConfirmOpen}
        title="Insert 3 Sample TAPZO Cards?"
        description="This adds 3 demo dynamic QR cards (Smart Profiles & WhatsApp Concierge) to your Supabase qr_codes and smart_profiles tables without deleting your existing records."
        confirmLabel="Insert Sample Cards"
        onCancel={() => setSeedConfirmOpen(false)}
        onConfirm={handleSeedSamples}
      />
    </div>
  );
};
