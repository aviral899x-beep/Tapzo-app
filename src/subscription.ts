import {
  DynamicQR,
  RenewalNotification,
  RenewalPlanKey,
  RenewalPricing,
} from '../types/qr';
import { isValidEmail } from './validation';

export const DEFAULT_RENEWAL_PRICING: RenewalPricing = {
  '1_MONTH': 199,
  '3_MONTHS': 499,
  '6_MONTHS': 899,
  '1_YEAR': 1499,
};

export const DEFAULT_EXPIRY_ALERT_TEMPLATE =
  'Hello {shop_name}, your TAPZO card "{card_name}" ({slug}) expired on {expiry_date}. Please complete your renewal to reactivate live scans.';

export const UTR_PAYMENT_INSTRUCTION =
  'After completing payment in your UPI app, enter your Name, optional Email, the UPI ID you paid from, and your UTR / Transaction Reference ID.';

export const INTERNATIONAL_PAYMENT_INSTRUCTION =
  'After completing your international payment using the configured gateway link or ID above, enter your Name, optional Email, and your Transaction Reference ID below.';

export const RENEWAL_PLANS: Array<{
  key: RenewalPlanKey;
  label: string;
  months: number;
}> = [
  { key: '1_MONTH', label: '+1 Month', months: 1 },
  { key: '3_MONTHS', label: '+3 Months', months: 3 },
  { key: '6_MONTHS', label: '+6 Months', months: 6 },
  { key: '1_YEAR', label: '+1 Year', months: 12 },
];

export function normalizeRenewalPricing(raw?: Partial<RenewalPricing>): RenewalPricing {
  const sanitizePrice = (val: unknown, fallback: number): number => {
    const num = Number(val);
    if (!Number.isFinite(num) || num < 0) return fallback;
    return Math.round(num);
  };
  return {
    '1_MONTH': sanitizePrice(raw?.['1_MONTH'], DEFAULT_RENEWAL_PRICING['1_MONTH']),
    '3_MONTHS': sanitizePrice(raw?.['3_MONTHS'], DEFAULT_RENEWAL_PRICING['3_MONTHS']),
    '6_MONTHS': sanitizePrice(raw?.['6_MONTHS'], DEFAULT_RENEWAL_PRICING['6_MONTHS']),
    '1_YEAR': sanitizePrice(raw?.['1_YEAR'], DEFAULT_RENEWAL_PRICING['1_YEAR']),
  };
}

export function getRenewalPlanMeta(planKey: RenewalPlanKey): {
  key: RenewalPlanKey;
  label: string;
  months: number;
} {
  return RENEWAL_PLANS.find((p) => p.key === planKey) || RENEWAL_PLANS[0];
}

export function addMonthsIso(baseIso: string | undefined, months: number): string {
  const now = new Date();
  const baseDate = baseIso ? new Date(baseIso) : now;
  const start = Number.isNaN(baseDate.getTime()) || baseDate.getTime() < now.getTime()
    ? now
    : baseDate;
  const result = new Date(start.getTime());
  const wholeMonths = Math.max(1, Math.round(months));
  result.setMonth(result.getMonth() + wholeMonths);
  return result.toISOString();
}

export function addDaysIso(baseIso: string | undefined, days: number): string {
  const now = new Date();
  const baseDate = baseIso ? new Date(baseIso) : now;
  const start = Number.isNaN(baseDate.getTime()) || baseDate.getTime() < now.getTime()
    ? now
    : baseDate;
  const result = new Date(start.getTime());
  const wholeDays = Math.max(1, Math.round(days));
  result.setDate(result.getDate() + wholeDays);
  return result.toISOString();
}

export function extendExpiryByPlan(
  currentExpiresAt: string | undefined,
  planKey: RenewalPlanKey
): string {
  const meta = getRenewalPlanMeta(planKey);
  return addMonthsIso(currentExpiresAt, meta.months);
}

export function isSubscriptionExpired(
  qr: Pick<DynamicQR, 'cardType' | 'expiresAt'> | null | undefined,
  nowMs = Date.now()
): boolean {
  if (!qr || qr.cardType !== 'SUBSCRIPTION' || !qr.expiresAt) return false;
  const ts = new Date(qr.expiresAt).getTime();
  if (Number.isNaN(ts)) return false;
  return ts <= nowMs;
}

export const EXPIRING_SOON_DAYS = 7;

export function isSubscriptionExpiringSoon(
  qr: Pick<DynamicQR, 'status' | 'cardType' | 'expiresAt'> | null | undefined,
  nowMs = Date.now()
): boolean {
  if (!qr || qr.cardType !== 'SUBSCRIPTION' || qr.status !== 'ACTIVE' || !qr.expiresAt) {
    return false;
  }
  const ts = new Date(qr.expiresAt).getTime();
  if (Number.isNaN(ts)) return false;
  const diff = ts - nowMs;
  return diff > 0 && diff <= EXPIRING_SOON_DAYS * 24 * 60 * 60 * 1000;
}

export function getDaysUntilExpiry(
  qr: Pick<DynamicQR, 'cardType' | 'expiresAt'> | null | undefined,
  nowMs = Date.now()
): number | null {
  if (!qr || qr.cardType !== 'SUBSCRIPTION' || !qr.expiresAt) return null;
  const ts = new Date(qr.expiresAt).getTime();
  if (Number.isNaN(ts)) return null;
  return Math.ceil((ts - nowMs) / (24 * 60 * 60 * 1000));
}

export type SubscriptionDisplayStatus = 'Active' | 'Expired' | 'Paused';

export function getSubscriptionDisplayStatus(
  qr: Pick<DynamicQR, 'status' | 'cardType' | 'expiresAt'>
): SubscriptionDisplayStatus {
  if (qr.status === 'PAUSED' || qr.status === 'ARCHIVED') return 'Paused';
  if (qr.cardType === 'SUBSCRIPTION' && isSubscriptionExpired(qr)) {
    return 'Expired';
  }
  return 'Active';
}

export function formatExpiryDate(iso?: string): string {
  if (!iso) return 'Not activated';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatInrPrice(amount: number): string {
  return `₹${Math.max(0, Math.round(amount)).toLocaleString('en-IN')}`;
}

export function getQrCardDisplayName(qr: DynamicQR): string {
  if (qr.mode === 'SMART_PROFILE' && qr.profile.fullName.trim()) {
    return qr.profile.fullName.trim();
  }
  return qr.title || `TAPZO ${qr.slug}`;
}

export function getQrShopDisplayName(qr: DynamicQR): string {
  if (qr.mode === 'SMART_PROFILE' && qr.profile.company.trim()) {
    return qr.profile.company.trim();
  }
  if (qr.clientName && !/^unassigned(\s+card)?$/i.test(qr.clientName.trim())) {
    return qr.clientName.trim();
  }
  return getQrCardDisplayName(qr);
}

export function renderExpiryAlertMessage(template: string | undefined, qr: DynamicQR): string {
  const safeTemplate = (template || '').trim() || DEFAULT_EXPIRY_ALERT_TEMPLATE;
  const cardName = getQrCardDisplayName(qr);
  const shopName = getQrShopDisplayName(qr);
  const expiryDate = formatExpiryDate(qr.expiresAt);
  return safeTemplate
    .replace(/\{card_name\}/g, cardName)
    .replace(/\{shop_name\}/g, shopName)
    .replace(/\{slug\}/g, qr.slug)
    .replace(/\{expiry_date\}/g, expiryDate);
}

export function buildRenewalApprovalEmailHref(
  adminEmail: string,
  notification: RenewalNotification,
  newExpiryIso: string
): string {
  const trimmed = adminEmail.trim();
  if (!trimmed || !isValidEmail(trimmed)) return '';
  const subject = `[TAPZO Renewal Approved] ${notification.cardName} (${notification.slug})`;
  const modeLabel =
    notification.paymentMethod === 'international' ? 'International Payment' : 'National Payment (UPI)';
  const clientName = notification.clientName || notification.clientNameOrEmail;
  const body = [
    'TAPZO Subscription Renewal Approved',
    '-----------------------------------',
    `Card Name: ${notification.cardName}`,
    `Slug: ${notification.slug}`,
    `Payment Mode: ${modeLabel}`,
    `Client Name: ${clientName}`,
    notification.clientEmail ? `Client Email: ${notification.clientEmail}` : '',
    notification.clientUpiId ? `Client UPI ID: ${notification.clientUpiId}` : '',
    `Transaction Reference / UTR: ${notification.utrNumber}`,
    `Plan Approved: ${notification.planLabel} (${formatInrPrice(notification.price)})`,
    `New Expiry Date: ${formatExpiryDate(newExpiryIso)}`,
    `Approved At: ${new Date().toLocaleString()}`,
  ]
    .filter(Boolean)
    .join('\n');

  return `mailto:${encodeURIComponent(trimmed)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export function isValidUtrNumber(raw: string): boolean {
  const cleaned = raw.trim();
  return /^[a-zA-Z0-9_-]{6,48}$/.test(cleaned);
}

export function normalizeUtrNumber(raw: string): string {
  return raw.trim().toUpperCase();
}
