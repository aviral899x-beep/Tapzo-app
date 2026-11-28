import { AlertEventLog, QRTier } from '../types/qr';
import { isValidEmail } from './validation';

export type BrowserPushPermission = NotificationPermission | 'unsupported';

export function getTierLabel(tier?: QRTier): string {
  switch (tier) {
    case 'FLAGSHIP':
      return 'Flagship';
    case 'HIGH_VALUE':
      return 'High Value';
    default:
      return 'Standard';
  }
}

export function getBrowserPushPermission(): BrowserPushPermission {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestBrowserPushPermission(): Promise<BrowserPushPermission> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

export function dispatchBrowserPushNotification(
  title: string,
  body: string,
  tag?: string
): boolean {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return false;
  }
  if (Notification.permission !== 'granted') {
    return false;
  }
  try {
    new Notification(title, {
      body,
      tag,
    });
    return true;
  } catch {
    return false;
  }
}

export function buildAlertMailtoHref(
  recipientEmail: string,
  alert: Pick<AlertEventLog, 'qrTitle' | 'slug' | 'tier' | 'timestamp' | 'deviceSummary'>
): string {
  const cleanEmail = recipientEmail.trim();
  if (!cleanEmail || !isValidEmail(cleanEmail)) {
    return '';
  }
  const tierLabel = getTierLabel(alert.tier);
  const subject = `[TAPZO Alert] ${tierLabel} QR Scanned: ${alert.qrTitle} (${alert.slug})`;
  const body = [
    `TAPZO High-Priority Scan Alert`,
    `--------------------------------`,
    `Card / QR: ${alert.qrTitle}`,
    `Slug: ${alert.slug}`,
    `Priority Tier: ${tierLabel}`,
    `Device: ${alert.deviceSummary}`,
    `Scanned At: ${new Date(alert.timestamp).toLocaleString()}`,
  ].join('\n');

  return `mailto:${encodeURIComponent(cleanEmail)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
