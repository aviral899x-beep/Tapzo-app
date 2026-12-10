import { SmartProfileData } from '../types/qr';

const SAFE_LINK_PROTOCOLS = ['https:', 'http:', 'upi:', 'tel:', 'mailto:'] as const;
const WEB_PROTOCOLS = ['https:', 'http:'] as const;

export type AllowedProtocol = (typeof SAFE_LINK_PROTOCOLS)[number];

export interface UrlValidationResult {
  valid: boolean;
  normalized: string;
  error?: string;
}

export function validateUrl(
  raw: string,
  allowedProtocols: readonly string[] = WEB_PROTOCOLS,
  autoPrefixHttps = true
): UrlValidationResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: true, normalized: '' };
  }

  if (/\s/.test(trimmed)) {
    return {
      valid: false,
      normalized: '',
      error: 'URL cannot contain spaces.',
    };
  }

  let candidate = trimmed;
  const hasScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(candidate);

  if (!hasScheme && autoPrefixHttps) {
    if (candidate.startsWith('//')) {
      return { valid: false, normalized: '', error: 'Protocol-relative URLs are not allowed.' };
    }
    candidate = `https://${candidate}`;
  }

  try {
    const parsed = new URL(candidate);
    if (!allowedProtocols.includes(parsed.protocol)) {
      return {
        valid: false,
        normalized: '',
        error: `Unsupported protocol "${parsed.protocol}". Allowed: ${allowedProtocols.join(', ')}`,
      };
    }

    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      const host = parsed.hostname.toLowerCase();
      const isLocalhost = host === 'localhost';
      const isIpv4 = /^(?:\d{1,3}\.){3}\d{1,3}$/.test(host);
      const isDomainWithTld =
        host.includes('.') &&
        !host.startsWith('.') &&
        !host.endsWith('.') &&
        !host.includes('..') &&
        /[a-z]{2,}$/i.test(host.split('.').pop() || '');

      if (!isLocalhost && !isIpv4 && !isDomainWithTld) {
        return {
          valid: false,
          normalized: '',
          error: 'Enter a valid domain URL (e.g., https://yourbusiness.com).',
        };
      }
    }

    return { valid: true, normalized: parsed.toString() };
  } catch {
    return {
      valid: false,
      normalized: '',
      error: 'Enter a valid URL (e.g., https://tapzo.in).',
    };
  }
}

export function formatWebUrlInput(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) || trimmed.startsWith('//')) {
    return trimmed;
  }
  return `https://${trimmed}`;
}

export function validateAnySafeProtocolUrl(raw: string): UrlValidationResult {
  return validateUrl(raw, SAFE_LINK_PROTOCOLS, true);
}

export function validateCustomBaseDomain(raw: string): UrlValidationResult {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) {
    return { valid: true, normalized: '' };
  }
  const res = validateUrl(trimmed, WEB_PROTOCOLS, true);
  if (!res.valid) return res;
  try {
    const parsed = new URL(res.normalized);
    return { valid: true, normalized: parsed.origin };
  } catch {
    return { valid: false, normalized: '', error: 'Enter a valid domain such as https://qr.tapzo.in' };
  }
}

export function analyzePublicBaseDomain(rawBaseUrl: string): {
  baseUrl: string;
  isPrivateOrLocal: boolean;
  reason: 'aistudio' | 'localhost' | null;
} {
  const baseUrl = (
    rawBaseUrl.trim().replace(/\/+$/, '') ||
    (typeof window !== 'undefined' ? window.location.origin : '')
  );
  const lower = baseUrl.toLowerCase();

  if (
    lower.includes('aistudio.google.com') ||
    lower.includes('ais-dev-') ||
    lower.includes('ais-pre-')
  ) {
    return { baseUrl, isPrivateOrLocal: true, reason: 'aistudio' };
  }

  if (
    lower.includes('localhost') ||
    lower.includes('127.0.0.1') ||
    lower.includes('0.0.0.0')
  ) {
    return { baseUrl, isPrivateOrLocal: true, reason: 'localhost' };
  }

  return { baseUrl, isPrivateOrLocal: false, reason: null };
}

export function sanitizePhoneDigits(phone: string): string {
  return phone.replace(/[^\d]/g, '');
}

export function normalizePhoneNumber(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';

  const compact = trimmed.replace(/[\s\-().]+/g, '');
  if (compact.startsWith('+')) {
    const digits = sanitizePhoneDigits(compact.slice(1)).slice(0, 15);
    return digits ? `+${digits}` : '';
  }

  if (compact.startsWith('00')) {
    const digits = sanitizePhoneDigits(compact.slice(2)).slice(0, 15);
    return digits ? `+${digits}` : '';
  }

  const digits = sanitizePhoneDigits(compact).slice(0, 15);
  if (!digits) return '';

  if (digits.length > 10 && !digits.startsWith('0')) {
    return `+${digits}`;
  }

  return digits;
}

export function isValidPhone(phone: string): boolean {
  const normalized = normalizePhoneNumber(phone);
  const digits = sanitizePhoneDigits(normalized);
  return digits.length >= 7 && digits.length <= 15;
}

export function isValidEmail(email: string): boolean {
  if (!email.trim()) return true;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

export function isValidUpiId(upiId: string): boolean {
  const trimmed = upiId.trim();
  if (!trimmed || !trimmed.includes('@')) return false;
  return /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z0-9.-]{2,64}$/.test(trimmed);
}

export function buildWhatsAppUrl(phone: string, message: string): string {
  const normalized = normalizePhoneNumber(phone);
  const digits = sanitizePhoneDigits(normalized);
  if (!digits || digits.length < 7) return '';
  const base = `https://wa.me/${digits}`;
  const trimmedMsg = message.trim();
  if (!trimmedMsg) return base;
  return `${base}?text=${encodeURIComponent(trimmedMsg)}`;
}

const GENERIC_UPI_FALLBACK_TITLES = [
  /^unassigned(\s+card)?$/i,
  /^untitled(\s+tapzo\s+qr)?$/i,
  /^pre-printed\s+card/i,
  /^tapzo\s+[a-z0-9-]+$/i,
  /^batch\s*#/i,
];

export function getUpiPayeeFallback(
  upiId: string,
  payeeName?: string,
  fallbackName?: string
): string {
  const cleanPayee = (payeeName || '').trim();
  if (cleanPayee) return cleanPayee;

  const cleanFallback = (fallbackName || '').trim();
  if (
    cleanFallback &&
    !GENERIC_UPI_FALLBACK_TITLES.some((re) => re.test(cleanFallback))
  ) {
    return cleanFallback;
  }

  const handle = upiId
    .trim()
    .split('@')[0]
    ?.replace(/[._-]+/g, ' ')
    .trim();
  return handle || 'Merchant';
}

export function buildUpiUrl(
  upiId: string,
  payeeName = '',
  amount?: string,
  note?: string,
  fallbackPayeeName?: string
): string {
  const cleanId = upiId.trim();
  if (!cleanId) return '';
  const resolvedPayee = getUpiPayeeFallback(cleanId, payeeName, fallbackPayeeName);
  const parts: string[] = [
    `pa=${encodeURIComponent(cleanId)}`,
    `pn=${encodeURIComponent(resolvedPayee)}`,
  ];
  const cleanAmount = amount?.trim();
  if (cleanAmount && !Number.isNaN(Number(cleanAmount)) && Number(cleanAmount) > 0) {
    parts.push(`am=${encodeURIComponent(Number(cleanAmount).toFixed(2))}`);
  }
  if (note?.trim()) {
    parts.push(`tn=${encodeURIComponent(note.trim())}`);
  }
  parts.push('cu=INR');
  return `upi://pay?${parts.join('&')}`;
}

export function buildTelUrl(phone: string): string {
  const normalized = normalizePhoneNumber(phone);
  return normalized ? `tel:${normalized}` : '';
}

export function buildMailtoUrl(email: string): string {
  const trimmed = email.trim();
  return trimmed && isValidEmail(trimmed) ? `mailto:${trimmed}` : '';
}

export function isSafeImageSrc(src: string): boolean {
  const trimmed = src.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/src/assets/')) return true;
  if (/^data:image\/(png|jpeg|jpg|webp);base64,[a-zA-Z0-9+/=]+$/.test(trimmed)) {
    return true;
  }
  const parsed = validateUrl(trimmed, WEB_PROTOCOLS, false);
  return parsed.valid;
}

export function parseHexColor(hex: string): [number, number, number] | null {
  const clean = hex.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  }
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    return [
      parseInt(clean[0] + clean[0], 16),
      parseInt(clean[1] + clean[1], 16),
      parseInt(clean[2] + clean[2], 16),
    ];
  }
  return null;
}

export function relativeLuminance(rgb: [number, number, number]): number {
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function getHexContrastRatio(hexA: string, hexB: string): number {
  const rgbA = parseHexColor(hexA);
  const rgbB = parseHexColor(hexB);
  if (!rgbA || !rgbB) return 1;
  const lumA = relativeLuminance(rgbA);
  const lumB = relativeLuminance(rgbB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
}

export function getBackdropAdjustedContrast(
  fgHex: string,
  bgHex: string,
  options?: {
    themeMode?: string;
    backdropOpacity?: number;
    backdropScrim?: 'light' | 'dark';
  }
): number {
  if (options?.themeMode !== 'shop_backdrop') {
    return getHexContrastRatio(fgHex, bgHex);
  }
  const fgRgb = parseHexColor(fgHex);
  if (!fgRgb) return 1;

  const fgLum = relativeLuminance(fgRgb);
  const alpha = Math.max(0.1, Math.min(0.45, (options.backdropOpacity ?? 28) / 100));
  const scrimLum = options.backdropScrim === 'dark' ? 0.02 : 0.96;

  // Worst-case opposite photo luminance behind scrim: dark photo (0.04) under light scrim, or bright photo (0.9) under dark scrim
  const worstPhotoLum = options.backdropScrim === 'dark' ? 0.85 : 0.04;
  const effectiveBgLum = scrimLum * (1 - alpha) + worstPhotoLum * alpha;

  const lighter = Math.max(fgLum, effectiveBgLum);
  const darker = Math.min(fgLum, effectiveBgLum);
  return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
}

function escapeVCardField(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

export function generateVCard(profile: SmartProfileData): string {
  const name = profile.fullName.trim() || 'TAPZO Contact';
  const parts = name.split(/\s+/);
  const firstName = parts[0] || '';
  const lastName = parts.slice(1).join(' ') || '';

  const lines = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `FN:${escapeVCardField(name)}`,
    `N:${escapeVCardField(lastName)};${escapeVCardField(firstName)};;;`,
  ];

  if (profile.company.trim()) {
    lines.push(`ORG:${escapeVCardField(profile.company.trim())}`);
  }
  if (profile.designation.trim()) {
    lines.push(`TITLE:${escapeVCardField(profile.designation.trim())}`);
  }
  if (profile.phone.trim()) {
    lines.push(`TEL;TYPE=CELL,VOICE:${profile.phone.trim().replace(/[^\d+\- ]/g, '')}`);
  }
  if (profile.whatsapp.trim() && profile.whatsapp.trim() !== profile.phone.trim()) {
    lines.push(`TEL;TYPE=WORK,MSG:${profile.whatsapp.trim().replace(/[^\d+\- ]/g, '')}`);
  }
  if (profile.email.trim() && isValidEmail(profile.email)) {
    lines.push(`EMAIL;TYPE=INTERNET,WORK:${profile.email.trim()}`);
  }
  if (profile.website.trim()) {
    const urlCheck = validateUrl(profile.website, WEB_PROTOCOLS, true);
    if (urlCheck.valid && urlCheck.normalized) {
      lines.push(`URL:${urlCheck.normalized}`);
    }
  }
  if (profile.bio.trim()) {
    lines.push(`NOTE:${escapeVCardField(profile.bio.trim())}`);
  }

  lines.push('END:VCARD');
  return lines.join('\r\n');
}

export function downloadVCard(profile: SmartProfileData, slug: string): void {
  const vcf = generateVCard(profile);
  const blob = new Blob([vcf], { type: 'text/vcard;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  const safeName = (profile.fullName || slug)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  anchor.href = url;
  anchor.download = `${safeName || slug}.vcf`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
