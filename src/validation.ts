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

export function isValidRenewalClientUpiId(upiId: string): boolean {
  const trimmed = upiId.trim();
  if (!trimmed) return false;
  return /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z]{2,64}$/.test(trimmed);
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

export async function copyTextToClipboard(text: string): Promise<boolean> {
  const value = text ?? '';
  if (!value || typeof window === 'undefined') return false;

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(value);
      return true;
    } catch {
      // Fall through to textarea + execCommand fallback for iframes / mobile WebViews
    }
  }

  if (typeof document !== 'undefined') {
    try {
      const textarea = document.createElement('textarea');
      textarea.value = value;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.top = '-9999px';
      textarea.style.left = '-9999px';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.focus();
      textarea.select();
      const copied = document.execCommand('copy');
      document.body.removeChild(textarea);
      return copied;
    } catch {
      return false;
    }
  }

  return false;
}

export function computeQrScanPayload(
  qr: {
    mode?: string;
    upi?: {
      upiId?: string;
      payeeName?: string;
      amount?: string;
      note?: string;
      upiMode?: 'direct_upi' | 'tapzo_page_redirect' | string;
    };
    clientName?: string;
    title?: string;
  },
  resolverUrl: string
): string {
  if (
    qr.mode === 'UPI_PAYMENT' &&
    qr.upi?.upiMode === 'direct_upi' &&
    isValidUpiId(qr.upi.upiId || '')
  ) {
    const upiUri = buildUpiUrl(
      qr.upi.upiId || '',
      qr.upi.payeeName || '',
      qr.upi.amount || '',
      qr.upi.note || '',
      qr.clientName || qr.title || ''
    );
    if (upiUri) return upiUri;
  }
  return resolverUrl;
}

export interface InputValidationResult {
  valid: boolean;
  normalized: string;
  error?: string;
}

const SPAM_NAME_TOKENS = new Set([
  'test',
  'testing',
  'tester',
  'demo',
  'sample',
  'asdf',
  'asdfg',
  'asdfgh',
  'qwer',
  'qwert',
  'qwerty',
  'zxcv',
  'zxcvb',
  'zxcvbn',
  'hjkl',
  'abcd',
  'abcde',
  'xyz',
  'none',
  'null',
  'undefined',
  'admin',
  'user',
  'client',
  'name',
  'fake',
  'spam',
  'junk',
  'anonymous',
  'unknown',
  'idk',
  'na',
]);

const KEYBOARD_MASH_SEQUENCES = [
  'qwerty',
  'qwert',
  'asdfgh',
  'asdfg',
  'zxcvbn',
  'zxcvb',
  'qazwsx',
  'poiuy',
  'lkjhg',
  'mnbvc',
];

const DISPOSABLE_OR_FAKE_EMAIL_DOMAINS = new Set([
  'mailinator.com',
  'tempmail.com',
  'temp-mail.org',
  'guerrillamail.com',
  '10minutemail.com',
  'yopmail.com',
  'trashmail.com',
  'throwawaymail.com',
  'fakeinbox.com',
  'sharklasers.com',
  'getnada.com',
  'example.com',
  'example.org',
  'example.net',
  'test.com',
  'invalid.com',
  'localhost.com',
  'mail.test',
  'asdf.com',
  'qwer.com',
  'xyz.com',
  'fake.com',
  'spam.com',
]);

export function validateRenewalClientName(raw: string): InputValidationResult {
  const cleaned = raw.trim().replace(/\s+/g, ' ');
  if (!cleaned) {
    return { valid: false, normalized: '', error: 'Please enter your full name.' };
  }

  if (cleaned.length < 2 || cleaned.length > 80) {
    return {
      valid: false,
      normalized: cleaned,
      error: 'Enter your real name (2–80 characters).',
    };
  }

  if (/^\d+$/.test(cleaned.replace(/[\s.'-]+/g, '')) || /\d/.test(cleaned)) {
    return {
      valid: false,
      normalized: cleaned,
      error: 'Enter a valid name using letters (numbers are not allowed).',
    };
  }

  if (!/^[\p{L}][\p{L}\s.'-]{0,78}[\p{L}.']$/u.test(cleaned)) {
    return {
      valid: false,
      normalized: cleaned,
      error: 'Enter a valid name without special symbols.',
    };
  }

  const lettersOnly = cleaned.replace(/[^\p{L}]/gu, '');
  if (lettersOnly.length < 2) {
    return {
      valid: false,
      normalized: cleaned,
      error: 'Enter your real name (at least 2 letters).',
    };
  }

  const lowerFull = cleaned.toLowerCase();
  const lowerLetters = lettersOnly.toLowerCase();

  // Reject identical repeated characters like "aa", "xxx", "aaaa"
  if (new Set(lowerLetters).size <= 1) {
    return {
      valid: false,
      normalized: cleaned,
      error: 'Please enter your real name instead of repeated characters.',
    };
  }
  if (/(.)\1{2,}/i.test(lowerLetters)) {
    return {
      valid: false,
      normalized: cleaned,
      error: 'Please enter a valid name without repeated character spam.',
    };
  }

  // Reject keyboard mash patterns
  if (KEYBOARD_MASH_SEQUENCES.some((seq) => lowerLetters.includes(seq))) {
    return {
      valid: false,
      normalized: cleaned,
      error: 'Please enter your real name.',
    };
  }

  // Reject placeholder words
  const tokens = lowerFull.split(/[\s.'-]+/).filter(Boolean);
  if (SPAM_NAME_TOKENS.has(lowerLetters) || tokens.some((t) => SPAM_NAME_TOKENS.has(t))) {
    return {
      valid: false,
      normalized: cleaned,
      error: 'Please enter your actual full name (placeholder words are not allowed).',
    };
  }

  // Balanced vowel/consonant check for ASCII words >= 4 chars (short names like Om, Ali, Raj, Li pass)
  for (const token of tokens) {
    const asciiToken = token.replace(/[^a-z]/g, '');
    if (asciiToken.length >= 4 && !/[aeiouy]/.test(asciiToken)) {
      return {
        valid: false,
        normalized: cleaned,
        error: 'Please enter a recognizable real name.',
      };
    }
    if (/[bcdfghjklmnpqrstvwxz]{6,}/.test(asciiToken)) {
      return {
        valid: false,
        normalized: cleaned,
        error: 'Please enter a recognizable real name.',
      };
    }
  }

  return { valid: true, normalized: cleaned };
}

export function validateRenewalClientEmail(raw: string): InputValidationResult {
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned) {
    return { valid: true, normalized: '' };
  }

  if (
    cleaned.length > 160 ||
    /\s/.test(cleaned) ||
    cleaned.includes('..') ||
    !/^[a-zA-Z0-9._%+-]{1,64}@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)*\.[a-zA-Z]{2,24}$/.test(
      cleaned
    )
  ) {
    return {
      valid: false,
      normalized: cleaned,
      error: 'Enter a valid email address (e.g., name@domain.com).',
    };
  }

  const [localPart, domain] = cleaned.split('@');
  if (!localPart || !domain || localPart.startsWith('.') || localPart.endsWith('.')) {
    return {
      valid: false,
      normalized: cleaned,
      error: 'Enter a valid email address.',
    };
  }

  if (DISPOSABLE_OR_FAKE_EMAIL_DOMAINS.has(domain)) {
    return {
      valid: false,
      normalized: cleaned,
      error: 'Please use your real email address (disposable or example domains are not allowed).',
    };
  }

  const localAlphaNum = localPart.replace(/[^a-z0-9]/g, '');
  if (localAlphaNum.length < 2 || new Set(localAlphaNum).size <= 1) {
    return {
      valid: false,
      normalized: cleaned,
      error: 'Please enter a valid personal or business email address.',
    };
  }

  if (
    /(.)\1{4,}/.test(localAlphaNum) ||
    KEYBOARD_MASH_SEQUENCES.some((seq) => localAlphaNum.includes(seq)) ||
    SPAM_NAME_TOKENS.has(localAlphaNum)
  ) {
    return {
      valid: false,
      normalized: cleaned,
      error: 'Please enter a genuine email address.',
    };
  }

  const primaryDomainLabel = domain.split('.')[0] || '';
  if (
    primaryDomainLabel.length < 2 ||
    new Set(primaryDomainLabel).size <= 1 ||
    KEYBOARD_MASH_SEQUENCES.some((seq) => primaryDomainLabel.includes(seq)) ||
    (primaryDomainLabel.length >= 5 &&
      /^[a-z]+$/.test(primaryDomainLabel) &&
      !/[aeiouy]/.test(primaryDomainLabel))
  ) {
    return {
      valid: false,
      normalized: cleaned,
      error: 'Enter an email address with a valid domain name.',
    };
  }

  return { valid: true, normalized: cleaned };
}

const SPAM_TRANSACTION_REFS = new Set([
  '123456',
  '1234567',
  '12345678',
  '123456789',
  '1234567890',
  '012345',
  '0123456789',
  '987654',
  '987654321',
  'abcdef',
  'abcdefg',
  'abcdefgh',
  'qwerty',
  'qwerty123',
  'asdfgh',
  'asdf123',
  'test123',
  'testing',
  'sample',
  'sample1',
  'dummy1',
  'fakeutr',
  'utr123',
  'ref123',
  'txn123',
  'xxxxxx',
  'aaaaaa',
  '000000',
  '111111',
]);

export function validateRenewalTransactionRef(
  raw: string,
  paymentMethod: 'national_upi' | 'international' = 'national_upi'
): InputValidationResult {
  const cleaned = raw.trim();
  const label =
    paymentMethod === 'international' ? 'Transaction Reference ID' : 'UTR / Transaction Reference ID';

  if (!cleaned) {
    return {
      valid: false,
      normalized: '',
      error: `Please enter your ${label}.`,
    };
  }

  if (!/^[a-zA-Z0-9_-]{6,48}$/.test(cleaned)) {
    return {
      valid: false,
      normalized: cleaned,
      error: `Enter a valid ${label} (6–48 letters or digits, no spaces).`,
    };
  }

  const alnum = cleaned.replace(/[^a-zA-Z0-9]/g, '');
  const lowerAlnum = alnum.toLowerCase();
  if (alnum.length < 6) {
    return {
      valid: false,
      normalized: cleaned,
      error: `Enter a valid ${label} with at least 6 letters or digits.`,
    };
  }

  if (new Set(lowerAlnum).size <= 1) {
    return {
      valid: false,
      normalized: cleaned,
      error: `Enter a valid ${label} (repeated single characters are not accepted).`,
    };
  }

  if (
    SPAM_TRANSACTION_REFS.has(lowerAlnum) ||
    KEYBOARD_MASH_SEQUENCES.some((seq) => lowerAlnum.startsWith(seq)) ||
    (/(.)\1{7,}/.test(lowerAlnum) && new Set(lowerAlnum).size <= 2)
  ) {
    return {
      valid: false,
      normalized: cleaned,
      error: `Enter a genuine ${label} from your payment receipt.`,
    };
  }

  return { valid: true, normalized: cleaned };
}

export interface InternationalGatewayClassification {
  configured: boolean;
  isUrl: boolean;
  value: string;
  safeUrl: string;
}

export function classifyInternationalPaymentGateway(
  raw?: string | null
): InternationalGatewayClassification {
  const value = (raw || '').trim();
  if (!value) {
    return { configured: false, isUrl: false, value: '', safeUrl: '' };
  }

  if (/^https?:\/\//i.test(value)) {
    const check = validateUrl(value, WEB_PROTOCOLS, false);
    if (check.valid && check.normalized) {
      return { configured: true, isUrl: true, value, safeUrl: check.normalized };
    }
    return { configured: true, isUrl: false, value, safeUrl: '' };
  }

  if (!value.includes('@') && !/\s/.test(value) && value.includes('.')) {
    const check = validateUrl(value, WEB_PROTOCOLS, true);
    if (check.valid && check.normalized) {
      return { configured: true, isUrl: true, value, safeUrl: check.normalized };
    }
  }

  return { configured: true, isUrl: false, value, safeUrl: '' };
}


