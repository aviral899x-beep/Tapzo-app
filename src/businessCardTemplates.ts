import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import {
  BuiltInBusinessCardTemplate,
  BuiltInBusinessCardTemplateId,
  BusinessCardFormData,
  BusinessCardShape,
  BusinessCardSide,
  CustomBusinessCardTemplate,
} from '../types/qr';

export const BUILTIN_BUSINESS_CARD_TEMPLATES: BuiltInBusinessCardTemplate[] = [
  {
    id: 'minimal-white',
    name: 'Minimal White',
    niche: 'Corporate & Studio',
    description: 'Clean Swiss-grid white card with crisp hairline rule and royal blue accent.',
    defaultShape: 'standard',
    defaultAccentColor: '#2563EB',
    previewBg: '#FFFFFF',
    previewSecondary: '#F1F5F9',
    previewText: '#0F172A',
    qrFgColor: '#0F172A',
    qrBgColor: '#FFFFFF',
  },
  {
    id: 'dark-luxury',
    name: 'Dark Luxury',
    niche: 'Black & Gold Executive',
    description: 'Obsidian matte backdrop with metallic gold framing and refined serif typography.',
    defaultShape: 'standard',
    defaultAccentColor: '#D4AF37',
    previewBg: '#0A0C10',
    previewSecondary: '#161A23',
    previewText: '#F8FAFC',
    qrFgColor: '#0A0C10',
    qrBgColor: '#FFFFFF',
  },
  {
    id: 'doctor-clinic',
    name: 'Doctor & Medical Clinic',
    niche: 'Healthcare & Practice',
    description: 'Calm clinical teal-and-blue care card with medical emblem and clear contact layout.',
    defaultShape: 'standard',
    defaultAccentColor: '#0F766E',
    previewBg: '#F0FDFA',
    previewSecondary: '#CCFBF1',
    previewText: '#0F172A',
    qrFgColor: '#0F766E',
    qrBgColor: '#FFFFFF',
  },
  {
    id: 'salon-beauty',
    name: 'Salon & Beauty Studio',
    niche: 'Aesthetics & Wellness',
    description: 'Modern blush-rose canvas with deep plum editorial contrast and curved accent.',
    defaultShape: 'standard',
    defaultAccentColor: '#BE185D',
    previewBg: '#FFF1F2',
    previewSecondary: '#FFE4E6',
    previewText: '#4C0519',
    qrFgColor: '#4C0519',
    qrBgColor: '#FFFFFF',
  },
  {
    id: 'real-estate',
    name: 'Real Estate Consultant',
    niche: 'Property & Advisory',
    description: 'Bold dark navy corporate structure with warm bronze architectural roofline motif.',
    defaultShape: 'standard',
    defaultAccentColor: '#D97706',
    previewBg: '#0F172A',
    previewSecondary: '#1E293B',
    previewText: '#F8FAFC',
    qrFgColor: '#0F172A',
    qrBgColor: '#FFFFFF',
  },
  {
    id: 'retail-shop',
    name: 'Retail & Local Shop',
    niche: 'Storefront & Commerce',
    description: 'High-impact deep indigo storefront ribbon with punchy amber-orange highlight.',
    defaultShape: 'standard',
    defaultAccentColor: '#EA580C',
    previewBg: '#1E1B4B',
    previewSecondary: '#312E81',
    previewText: '#FFFFFF',
    qrFgColor: '#1E1B4B',
    qrBgColor: '#FFFFFF',
  },
  {
    id: 'modern-gradient',
    name: 'Modern Gradient',
    niche: 'Tech & Creators',
    description: 'Deep obsidian-to-royal-blue mesh gradient with crisp translucent geometry.',
    defaultShape: 'standard',
    defaultAccentColor: '#38BDF8',
    previewBg: '#0B1228',
    previewSecondary: '#1D4ED8',
    previewText: '#FFFFFF',
    qrFgColor: '#0F172A',
    qrBgColor: '#FFFFFF',
  },
  {
    id: 'square-pvc',
    name: 'Square PVC Smart Card',
    niche: '85×85 mm NFC / QR PVC',
    description: 'Balanced 85×85 mm matte graphite PVC layout with NFC tap mark and centered QR.',
    defaultShape: 'square',
    defaultAccentColor: '#2563EB',
    previewBg: '#111827',
    previewSecondary: '#1E293B',
    previewText: '#F8FAFC',
    qrFgColor: '#0B0F19',
    qrBgColor: '#FFFFFF',
  },
];

export const DEFAULT_BUSINESS_CARD_FORM: BusinessCardFormData = {
  fullName: 'Aarav Mehta',
  designation: 'Founder & Managing Director',
  company: 'Mehta Studio & Advisors',
  phone: '+91 98201 44510',
  email: 'aarav@mehtastudio.in',
  website: 'https://mehtastudio.in',
  address: '402 Skyline Plaza, Bandra West, Mumbai',
  accentColor: '#2563EB',
  logoDataUrl: '',
};

export interface CardDimensionsMm {
  trimWidthMm: number;
  trimHeightMm: number;
  bleedMm: number;
}

export function getCardDimensionsMm(shape: BusinessCardShape): CardDimensionsMm {
  if (shape === 'square') {
    return { trimWidthMm: 85, trimHeightMm: 85, bleedMm: 3 };
  }
  return { trimWidthMm: 89, trimHeightMm: 54, bleedMm: 3 };
}

export function getCardPixelSize(
  shape: BusinessCardShape,
  dpi = 300,
  includeBleed = false
): { width: number; height: number; bleedPx: number; trimWidth: number; trimHeight: number } {
  const { trimWidthMm, trimHeightMm, bleedMm } = getCardDimensionsMm(shape);
  const pxPerMm = dpi / 25.4;
  const trimWidth = Math.round(trimWidthMm * pxPerMm);
  const trimHeight = Math.round(trimHeightMm * pxPerMm);
  const bleedPx = includeBleed ? Math.round(bleedMm * pxPerMm) : 0;
  return {
    width: trimWidth + bleedPx * 2,
    height: trimHeight + bleedPx * 2,
    bleedPx,
    trimWidth,
    trimHeight,
  };
}

export interface BusinessCardRenderInput {
  template:
    | { kind: 'builtin'; template: BuiltInBusinessCardTemplate }
    | { kind: 'custom'; template: CustomBusinessCardTemplate };
  shape: BusinessCardShape;
  side: BusinessCardSide;
  mode: 'single' | 'bulk-unassigned';
  form: BusinessCardFormData;
  qrValue: string;
  slugLabel?: string;
  includeSlugLabel?: boolean;
  bulkBrandLabel?: string;
  bulkSubLabel?: string;
  dpi?: number;
  includeBleed?: boolean;
}

const imageCache = new Map<string, Promise<HTMLImageElement>>();

function loadCachedImage(src: string): Promise<HTMLImageElement> {
  const existing = imageCache.get(src);
  if (existing) return existing;
  const promise = new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => {
      imageCache.delete(src);
      reject(new Error('Failed to load card graphic.'));
    };
    img.src = src;
  });
  imageCache.set(src, promise);
  return promise;
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  w: number,
  h: number
) {
  const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
  const dw = img.naturalWidth * scale;
  const dh = img.naturalHeight * scale;
  const dx = (w - dw) / 2;
  const dy = (h - dh) / 2;
  ctx.drawImage(img, dx, dy, dw, dh);
}

function drawContainedLogo(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  boxX: number,
  boxY: number,
  boxW: number,
  boxH: number,
  alignRight = false
) {
  const scale = Math.min(boxW / img.naturalWidth, boxH / img.naturalHeight);
  const dw = img.naturalWidth * scale;
  const dh = img.naturalHeight * scale;
  const dx = alignRight ? boxX + (boxW - dw) : boxX;
  const dy = boxY + (boxH - dh) / 2;
  ctx.drawImage(img, dx, dy, dw, dh);
}

function drawNfcWaveIcon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  color: string
) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(2, size * 0.11);
  for (let i = 1; i <= 3; i++) {
    ctx.beginPath();
    ctx.arc(cx - size * 0.25, cy, size * 0.24 * i, -Math.PI * 0.34, Math.PI * 0.34);
    ctx.stroke();
  }
  ctx.restore();
}

function drawMedicalCross(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  color: string
) {
  ctx.save();
  ctx.fillStyle = color;
  const arm = size * 0.34;
  ctx.fillRect(cx - arm / 2, cy - size / 2, arm, size);
  ctx.fillRect(cx - size / 2, cy - arm / 2, size, arm);
  ctx.restore();
}

function drawRoofMark(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  color: string
) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(2, size * 0.12);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - size * 0.55, cy + size * 0.1);
  ctx.lineTo(cx, cy - size * 0.42);
  ctx.lineTo(cx + size * 0.55, cy + size * 0.1);
  ctx.moveTo(cx - size * 0.36, cy + size * 0.05);
  ctx.lineTo(cx - size * 0.36, cy + size * 0.46);
  ctx.lineTo(cx + size * 0.36, cy + size * 0.46);
  ctx.lineTo(cx + size * 0.36, cy + size * 0.05);
  ctx.stroke();
  ctx.restore();
}

function drawTruncatedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number
) {
  if (!text) return;
  let value = text.trim();
  if (ctx.measureText(value).width <= maxWidth) {
    ctx.fillText(value, x, y);
    return;
  }
  while (value.length > 1 && ctx.measureText(`${value}...`).width > maxWidth) {
    value = value.slice(0, -1);
  }
  ctx.fillText(`${value}...`, x, y);
}

async function generateQrCanvas(
  value: string,
  sizePx: number,
  fgColor: string,
  bgColor: string
): Promise<HTMLCanvasElement> {
  const canvas = document.createElement('canvas');
  await QRCode.toCanvas(canvas, value || 'https://tapzo.in', {
    width: Math.max(120, Math.round(sizePx)),
    margin: 2,
    errorCorrectionLevel: 'M',
    color: {
      dark: fgColor || '#0F172A',
      light: bgColor || '#FFFFFF',
    },
  });
  return canvas;
}

interface BuiltInPalette {
  bg: string;
  bgGrad?: string;
  cardText: string;
  mutedText: string;
  accent: string;
  isDark: boolean;
  serif?: boolean;
}

function getBuiltInPalette(
  id: BuiltInBusinessCardTemplateId,
  accentOverride?: string
): BuiltInPalette {
  const tpl =
    BUILTIN_BUSINESS_CARD_TEMPLATES.find((t) => t.id === id) ||
    BUILTIN_BUSINESS_CARD_TEMPLATES[0];
  const accent = (accentOverride || tpl.defaultAccentColor).trim() || tpl.defaultAccentColor;

  switch (id) {
    case 'minimal-white':
      return {
        bg: '#FFFFFF',
        cardText: '#0F172A',
        mutedText: '#475569',
        accent,
        isDark: false,
      };
    case 'dark-luxury':
      return {
        bg: '#0A0C10',
        bgGrad: '#171A23',
        cardText: '#F8FAFC',
        mutedText: '#CBD5E1',
        accent,
        isDark: true,
        serif: true,
      };
    case 'doctor-clinic':
      return {
        bg: '#F0FDFA',
        bgGrad: '#FFFFFF',
        cardText: '#0F172A',
        mutedText: '#334155',
        accent,
        isDark: false,
      };
    case 'salon-beauty':
      return {
        bg: '#FFF1F2',
        bgGrad: '#FFE4E6',
        cardText: '#4C0519',
        mutedText: '#881337',
        accent,
        isDark: false,
        serif: true,
      };
    case 'real-estate':
      return {
        bg: '#0F172A',
        bgGrad: '#1E293B',
        cardText: '#F8FAFC',
        mutedText: '#CBD5E1',
        accent,
        isDark: true,
      };
    case 'retail-shop':
      return {
        bg: '#1E1B4B',
        bgGrad: '#312E81',
        cardText: '#FFFFFF',
        mutedText: '#E0E7FF',
        accent,
        isDark: true,
      };
    case 'modern-gradient':
      return {
        bg: '#080E1E',
        bgGrad: '#1D4ED8',
        cardText: '#FFFFFF',
        mutedText: '#DBEAFE',
        accent,
        isDark: true,
      };
    case 'square-pvc':
      return {
        bg: '#0B0F19',
        bgGrad: '#162038',
        cardText: '#F8FAFC',
        mutedText: '#94A3B8',
        accent,
        isDark: true,
      };
  }
}

async function renderBuiltInCard(
  ctx: CanvasRenderingContext2D,
  input: BusinessCardRenderInput,
  tpl: BuiltInBusinessCardTemplate,
  dims: ReturnType<typeof getCardPixelSize>
) {
  const { width, height, bleedPx, trimWidth, trimHeight } = dims;
  const tx = bleedPx;
  const ty = bleedPx;
  const u = Math.min(trimWidth, trimHeight);
  const pad = Math.round(u * 0.085);
  const palette = getBuiltInPalette(tpl.id, input.form.accentColor);
  const fontDisplay = palette.serif
    ? 'Georgia, "Times New Roman", serif'
    : '"Plus Jakarta Sans", "DM Sans", system-ui, sans-serif';
  const fontBody = '"DM Sans", "Plus Jakarta Sans", system-ui, sans-serif';
  const fontMono = '"JetBrains Mono", ui-monospace, monospace';

  // Full-bleed base background
  if (palette.bgGrad) {
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, palette.bg);
    grad.addColorStop(1, palette.bgGrad);
    ctx.fillStyle = grad;
  } else {
    ctx.fillStyle = palette.bg;
  }
  ctx.fillRect(0, 0, width, height);

  // Niche geometric accents (full-bleed safe)
  if (tpl.id === 'minimal-white') {
    ctx.fillStyle = palette.accent;
    ctx.fillRect(0, 0, bleedPx + Math.round(trimWidth * 0.024), height);
    ctx.fillStyle = '#E2E8F0';
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 4; col++) {
        ctx.beginPath();
        ctx.arc(
          tx + trimWidth - pad - col * u * 0.045,
          ty + pad + row * u * 0.045,
          u * 0.007,
          0,
          Math.PI * 2
        );
        ctx.fill();
      }
    }
  } else if (tpl.id === 'dark-luxury') {
    ctx.save();
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = Math.max(2, u * 0.006);
    ctx.strokeRect(
      tx + pad * 0.55,
      ty + pad * 0.55,
      trimWidth - pad * 1.1,
      trimHeight - pad * 1.1
    );
    ctx.globalAlpha = 0.25;
    ctx.strokeRect(
      tx + pad * 0.72,
      ty + pad * 0.72,
      trimWidth - pad * 1.44,
      trimHeight - pad * 1.44
    );
    ctx.restore();
  } else if (tpl.id === 'doctor-clinic') {
    ctx.fillStyle = palette.accent;
    ctx.fillRect(0, 0, width, bleedPx + Math.round(trimHeight * 0.14));
    ctx.fillStyle = '#0284C7';
    ctx.fillRect(0, bleedPx + Math.round(trimHeight * 0.14), width, Math.max(3, u * 0.012));
  } else if (tpl.id === 'salon-beauty') {
    ctx.save();
    ctx.fillStyle = palette.accent;
    ctx.globalAlpha = 0.11;
    ctx.beginPath();
    ctx.arc(tx + trimWidth * 0.88, ty + trimHeight * 0.25, u * 0.58, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.08;
    ctx.beginPath();
    ctx.arc(tx + trimWidth * 0.15, ty + trimHeight * 0.92, u * 0.42, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  } else if (tpl.id === 'real-estate') {
    ctx.save();
    ctx.fillStyle = palette.accent;
    ctx.beginPath();
    ctx.moveTo(width - trimWidth * 0.36 - bleedPx, 0);
    ctx.lineTo(width, 0);
    ctx.lineTo(width, height);
    ctx.lineTo(width - trimWidth * 0.16 - bleedPx, height);
    ctx.closePath();
    ctx.globalAlpha = 0.18;
    ctx.fill();
    ctx.restore();
  } else if (tpl.id === 'retail-shop') {
    ctx.fillStyle = palette.accent;
    ctx.fillRect(0, height - bleedPx - Math.round(trimHeight * 0.1), width, bleedPx + Math.round(trimHeight * 0.1));
    ctx.fillStyle = '#FACC15';
    ctx.fillRect(0, height - bleedPx - Math.round(trimHeight * 0.115), width, Math.max(3, u * 0.015));
  } else if (tpl.id === 'modern-gradient') {
    ctx.save();
    const glow = ctx.createRadialGradient(
      tx + trimWidth * 0.85,
      ty + trimHeight * 0.2,
      u * 0.05,
      tx + trimWidth * 0.85,
      ty + trimHeight * 0.2,
      u * 0.85
    );
    glow.addColorStop(0, 'rgba(56, 189, 248, 0.35)');
    glow.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  } else if (tpl.id === 'square-pvc') {
    ctx.save();
    ctx.strokeStyle = palette.accent;
    ctx.globalAlpha = 0.35;
    ctx.lineWidth = Math.max(2, u * 0.005);
    drawRoundedRectPath(
      ctx,
      tx + pad * 0.5,
      ty + pad * 0.5,
      trimWidth - pad,
      trimHeight - pad,
      u * 0.04
    );
    ctx.stroke();
    ctx.restore();
  }

  let logoImg: HTMLImageElement | null = null;
  if (input.form.logoDataUrl) {
    try {
      logoImg = await loadCachedImage(input.form.logoDataUrl);
    } catch {
      logoImg = null;
    }
  }

  if (input.side === 'front') {
    const contentX =
      tpl.id === 'minimal-white' ? tx + pad + Math.round(trimWidth * 0.025) : tx + pad;
    const contentMaxW = trimWidth - (contentX - tx) - pad;

    if (input.mode === 'bulk-unassigned') {
      // Clean brand-only / unassigned physical smart card front
      const brandTitle =
        (input.bulkBrandLabel || '').trim() || 'TAPZO SMART CARD';
      const subLabel =
        (input.bulkSubLabel || '').trim() || 'Tap or Scan QR on Back to Activate';

      if (tpl.id === 'doctor-clinic') {
        drawMedicalCross(ctx, tx + pad + u * 0.06, ty + trimHeight * 0.07, u * 0.07, '#FFFFFF');
      } else if (tpl.id === 'real-estate') {
        drawRoofMark(ctx, tx + pad + u * 0.07, ty + pad + u * 0.07, u * 0.12, palette.accent);
      }

      drawNfcWaveIcon(
        ctx,
        tx + trimWidth - pad - u * 0.04,
        ty + pad + u * 0.06,
        u * 0.11,
        tpl.id === 'doctor-clinic' ? '#FFFFFF' : palette.accent
      );

      if (logoImg) {
        drawContainedLogo(
          ctx,
          logoImg,
          tx + (trimWidth - u * 0.24) / 2,
          ty + trimHeight * 0.24,
          u * 0.24,
          u * 0.24,
          false
        );
      } else {
        ctx.save();
        ctx.fillStyle = palette.accent;
        drawRoundedRectPath(
          ctx,
          tx + (trimWidth - u * 0.17) / 2,
          ty + trimHeight * 0.24,
          u * 0.17,
          u * 0.17,
          u * 0.036
        );
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.font = `800 ${Math.round(u * 0.095)}px ${fontDisplay}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(brandTitle.charAt(0).toUpperCase() || 'T', tx + trimWidth / 2, ty + trimHeight * 0.24 + u * 0.088);
        ctx.restore();
      }

      ctx.save();
      ctx.fillStyle = palette.cardText;
      ctx.font = `700 ${Math.round(u * 0.088)}px ${fontDisplay}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      drawTruncatedText(ctx, brandTitle, tx + trimWidth / 2, ty + trimHeight * 0.62, trimWidth - pad * 2);

      ctx.fillStyle = palette.mutedText;
      ctx.font = `500 ${Math.round(u * 0.046)}px ${fontBody}`;
      drawTruncatedText(ctx, subLabel, tx + trimWidth / 2, ty + trimHeight * 0.72, trimWidth - pad * 2);

      if (input.includeSlugLabel && input.slugLabel) {
        ctx.fillStyle = palette.accent;
        ctx.font = `600 ${Math.round(u * 0.038)}px ${fontMono}`;
        ctx.fillText(input.slugLabel, tx + trimWidth / 2, ty + trimHeight - pad * 0.9);
      }
      ctx.restore();
      return;
    }

    // Single Custom Business Card Front
    const isDoctor = tpl.id === 'doctor-clinic';
    const topContentY = isDoctor ? ty + Math.round(trimHeight * 0.22) : ty + pad;

    if (isDoctor) {
      drawMedicalCross(ctx, tx + pad + u * 0.04, ty + trimHeight * 0.07, u * 0.065, '#FFFFFF');
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `700 ${Math.round(u * 0.052)}px ${fontDisplay}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      drawTruncatedText(
        ctx,
        input.form.company || 'Medical & Care Clinic',
        tx + pad + u * 0.11,
        ty + trimHeight * 0.07,
        trimWidth - pad * 2.4
      );
    }

    if (logoImg) {
      drawContainedLogo(
        ctx,
        logoImg,
        tx + trimWidth - pad - u * 0.2,
        isDoctor ? topContentY : ty + pad,
        u * 0.2,
        u * 0.16,
        true
      );
    } else if (tpl.id === 'real-estate') {
      drawRoofMark(
        ctx,
        tx + trimWidth - pad - u * 0.08,
        ty + pad + u * 0.07,
        u * 0.12,
        palette.accent
      );
    } else {
      drawNfcWaveIcon(
        ctx,
        tx + trimWidth - pad - u * 0.03,
        isDoctor ? topContentY + u * 0.04 : ty + pad + u * 0.05,
        u * 0.095,
        palette.accent
      );
    }

    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';

    if (!isDoctor && input.form.company.trim()) {
      ctx.fillStyle = palette.accent;
      ctx.font = `700 ${Math.round(u * 0.046)}px ${fontDisplay}`;
      drawTruncatedText(
        ctx,
        input.form.company.trim().toUpperCase(),
        contentX,
        topContentY + u * 0.05,
        contentMaxW - u * 0.22
      );
    }

    const nameY = isDoctor ? topContentY + u * 0.13 : topContentY + u * 0.19;
    ctx.fillStyle = palette.cardText;
    ctx.font = `700 ${Math.round(u * 0.092)}px ${fontDisplay}`;
    drawTruncatedText(
      ctx,
      input.form.fullName.trim() || 'Your Full Name',
      contentX,
      nameY,
      contentMaxW - (logoImg ? u * 0.16 : 0)
    );

    if (input.form.designation.trim()) {
      ctx.fillStyle = palette.mutedText;
      ctx.font = `500 ${Math.round(u * 0.048)}px ${fontBody}`;
      drawTruncatedText(
        ctx,
        input.form.designation.trim(),
        contentX,
        nameY + u * 0.068,
        contentMaxW
      );
    }

    // Divider line
    const dividerY =
      input.shape === 'square' ? ty + trimHeight * 0.5 : ty + trimHeight * 0.56;
    ctx.fillStyle = palette.accent;
    ctx.fillRect(contentX, dividerY, Math.round(u * 0.18), Math.max(2, Math.round(u * 0.008)));

    // Contact lines
    const details = [
      input.form.phone.trim(),
      input.form.email.trim(),
      input.form.website.trim(),
      input.form.address.trim(),
    ].filter(Boolean);

    const lineStart = dividerY + u * 0.075;
    const lineStep = input.shape === 'square' ? u * 0.072 : u * 0.068;
    ctx.fillStyle = palette.cardText;
    ctx.font = `400 ${Math.round(u * 0.041)}px ${fontBody}`;
    details.slice(0, 4).forEach((line, idx) => {
      drawTruncatedText(ctx, line, contentX, lineStart + idx * lineStep, contentMaxW);
    });
    return;
  }

  // BACK SIDE (QR Code Prominent)
  const qrSize = Math.round(
    u * (input.shape === 'square' ? 0.44 : 0.52)
  );
  const qrCanvas = await generateQrCanvas(
    input.qrValue,
    qrSize,
    tpl.qrFgColor,
    tpl.qrBgColor
  );

  const isHorizontalBack = input.shape === 'standard' && input.mode === 'single';
  if (isHorizontalBack) {
    const qrX = tx + pad * 1.1;
    const qrY = ty + (trimHeight - qrSize) / 2 - (input.includeSlugLabel ? u * 0.025 : 0);

    // Crisp quiet-zone frame
    ctx.save();
    ctx.fillStyle = '#FFFFFF';
    drawRoundedRectPath(
      ctx,
      qrX - u * 0.025,
      qrY - u * 0.025,
      qrSize + u * 0.05,
      qrSize + u * 0.05,
      u * 0.03
    );
    ctx.fill();
    if (!palette.isDark) {
      ctx.strokeStyle = '#CBD5E1';
      ctx.lineWidth = Math.max(1.5, u * 0.004);
      ctx.stroke();
    }
    ctx.restore();

    ctx.drawImage(qrCanvas, qrX, qrY, qrSize, qrSize);

    if (input.includeSlugLabel && input.slugLabel) {
      ctx.fillStyle = palette.mutedText;
      ctx.font = `600 ${Math.round(u * 0.036)}px ${fontMono}`;
      ctx.textAlign = 'center';
      ctx.fillText(input.slugLabel, qrX + qrSize / 2, qrY + qrSize + u * 0.068);
    }

    const rightX = qrX + qrSize + pad * 0.9;
    const rightMaxW = tx + trimWidth - pad - rightX;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';

    if (logoImg) {
      drawContainedLogo(ctx, logoImg, rightX, ty + pad * 1.1, u * 0.24, u * 0.14, false);
    }

    const brandLine = input.form.company.trim() || input.form.fullName.trim() || 'TAPZO Smart Card';
    ctx.fillStyle = palette.cardText;
    ctx.font = `700 ${Math.round(u * 0.072)}px ${fontDisplay}`;
    drawTruncatedText(
      ctx,
      brandLine,
      rightX,
      ty + trimHeight * (logoImg ? 0.52 : 0.42),
      rightMaxW
    );

    ctx.fillStyle = palette.accent;
    ctx.font = `600 ${Math.round(u * 0.043)}px ${fontBody}`;
    drawTruncatedText(
      ctx,
      'Scan QR to Save Contact',
      rightX,
      ty + trimHeight * (logoImg ? 0.64 : 0.54),
      rightMaxW
    );

    ctx.fillStyle = palette.mutedText;
    ctx.font = `400 ${Math.round(u * 0.037)}px ${fontBody}`;
    drawTruncatedText(
      ctx,
      input.form.website.trim() || input.form.phone.trim() || 'Instant NFC & QR Digital Card',
      rightX,
      ty + trimHeight * (logoImg ? 0.75 : 0.65),
      rightMaxW
    );
  } else {
    // Centered Back QR (Square PVC or Bulk Unassigned Back)
    const centerQrSize = Math.round(
      u * (input.shape === 'square' ? 0.44 : 0.54)
    );
    const centeredQr = await generateQrCanvas(
      input.qrValue,
      centerQrSize,
      tpl.qrFgColor,
      tpl.qrBgColor
    );
    const qrX = tx + (trimWidth - centerQrSize) / 2;
    const qrY =
      ty +
      (trimHeight - centerQrSize) / 2 -
      u * (input.includeSlugLabel ? 0.045 : 0.02);

    ctx.save();
    ctx.fillStyle = '#FFFFFF';
    drawRoundedRectPath(
      ctx,
      qrX - u * 0.03,
      qrY - u * 0.03,
      centerQrSize + u * 0.06,
      centerQrSize + u * 0.06,
      u * 0.035
    );
    ctx.fill();
    if (!palette.isDark) {
      ctx.strokeStyle = '#CBD5E1';
      ctx.lineWidth = Math.max(1.5, u * 0.004);
      ctx.stroke();
    }
    ctx.restore();

    ctx.drawImage(centeredQr, qrX, qrY, centerQrSize, centerQrSize);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';

    if (input.includeSlugLabel && input.slugLabel) {
      ctx.fillStyle = palette.cardText;
      ctx.font = `600 ${Math.round(u * 0.04)}px ${fontMono}`;
      ctx.fillText(input.slugLabel, tx + trimWidth / 2, qrY + centerQrSize + u * 0.085);
    }

    const footerPrompt =
      input.mode === 'bulk-unassigned'
        ? 'Scan to Activate Smart Business Card'
        : input.form.company.trim() || 'Scan to Connect Instantly';
    ctx.fillStyle = palette.mutedText;
    ctx.font = `500 ${Math.round(u * 0.04)}px ${fontBody}`;
    drawTruncatedText(
      ctx,
      footerPrompt,
      tx + trimWidth / 2,
      ty + trimHeight - pad * 0.72,
      trimWidth - pad * 2
    );
  }
}

async function renderCustomCard(
  ctx: CanvasRenderingContext2D,
  input: BusinessCardRenderInput,
  tpl: CustomBusinessCardTemplate,
  dims: ReturnType<typeof getCardPixelSize>
) {
  const { width, height, bleedPx, trimWidth, trimHeight } = dims;
  const tx = bleedPx;
  const ty = bleedPx;
  const u = Math.min(trimWidth, trimHeight);

  const bgSrc =
    input.side === 'front'
      ? tpl.frontImageDataUrl
      : tpl.backImageDataUrl || tpl.frontImageDataUrl;

  if (bgSrc) {
    try {
      const bgImg = await loadCachedImage(bgSrc);
      drawCoverImage(ctx, bgImg, width, height);
    } catch {
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(0, 0, width, height);
    }
  } else {
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(0, 0, width, height);
  }

  // Optional Text Overlay on Front (or when showTextOverlay is enabled)
  if (tpl.showTextOverlay && input.side === 'front') {
    const textX = tx + Math.round((tpl.textXPct / 100) * trimWidth);
    const textY = ty + Math.round((tpl.textYPct / 100) * trimHeight);
    const maxTextW = Math.round(trimWidth * 0.78);

    ctx.save();
    ctx.fillStyle = tpl.textColor || '#FFFFFF';
    ctx.textAlign = tpl.textAlign || 'left';
    ctx.textBaseline = 'middle';

    if (input.mode === 'bulk-unassigned') {
      const brandLabel = (input.bulkBrandLabel || '').trim();
      if (brandLabel) {
        ctx.font = `700 ${Math.round(u * 0.078)}px "Plus Jakarta Sans", sans-serif`;
        drawTruncatedText(ctx, brandLabel, textX, textY, maxTextW);
      }
    } else {
      const lines = [
        {
          text: input.form.fullName.trim(),
          font: `700 ${Math.round(u * 0.082)}px "Plus Jakarta Sans", sans-serif`,
          step: u * 0.082,
        },
        {
          text: input.form.designation.trim(),
          font: `500 ${Math.round(u * 0.048)}px "DM Sans", sans-serif`,
          step: u * 0.058,
        },
        {
          text: input.form.company.trim(),
          font: `600 ${Math.round(u * 0.046)}px "Plus Jakarta Sans", sans-serif`,
          step: u * 0.056,
        },
        {
          text: input.form.phone.trim(),
          font: `500 ${Math.round(u * 0.042)}px "DM Sans", sans-serif`,
          step: u * 0.052,
        },
      ].filter((l) => Boolean(l.text));

      let curY = textY - ((lines.length - 1) * u * 0.06) / 2;
      for (const l of lines) {
        ctx.font = l.font;
        drawTruncatedText(ctx, l.text, textX, curY, maxTextW);
        curY += l.step;
      }
    }
    ctx.restore();
  }

  // Render QR on configured side
  if (input.side === tpl.qrSide) {
    const qrPx = Math.max(80, Math.round((tpl.qrSizePct / 100) * u));
    const cx = tx + Math.round((tpl.qrXPct / 100) * trimWidth);
    const cy = ty + Math.round((tpl.qrYPct / 100) * trimHeight);
    const qrX = Math.round(cx - qrPx / 2);
    const qrY = Math.round(cy - qrPx / 2);

    const qrCanvas = await generateQrCanvas(
      input.qrValue,
      qrPx,
      tpl.qrFgColor || '#0F172A',
      tpl.qrBgColor || '#FFFFFF'
    );

    if (tpl.includeQuietPad) {
      const padPx = Math.max(6, Math.round(qrPx * 0.07));
      ctx.save();
      ctx.fillStyle = tpl.qrBgColor || '#FFFFFF';
      drawRoundedRectPath(
        ctx,
        qrX - padPx,
        qrY - padPx,
        qrPx + padPx * 2,
        qrPx + padPx * 2,
        Math.round(qrPx * 0.06)
      );
      ctx.fill();
      ctx.restore();
    }

    ctx.drawImage(qrCanvas, qrX, qrY, qrPx, qrPx);

    const showSlug = input.includeSlugLabel ?? tpl.includeSlugLabel;
    if (showSlug && input.slugLabel) {
      const padPx = tpl.includeQuietPad ? Math.max(6, Math.round(qrPx * 0.07)) : 0;
      ctx.save();
      ctx.fillStyle = tpl.slugLabelColor === 'dark' ? '#0F172A' : '#F8FAFC';
      ctx.font = `600 ${Math.max(12, Math.round(u * 0.036))}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(input.slugLabel, cx, qrY + qrPx + padPx + Math.round(u * 0.018));
      ctx.restore();
    }
  }
}

export async function renderBusinessCardToDataUrl(
  input: BusinessCardRenderInput
): Promise<{ dataUrl: string; width: number; height: number }> {
  const dpi = input.dpi ?? 300;
  const includeBleed = Boolean(input.includeBleed);
  const dims = getCardPixelSize(input.shape, dpi, includeBleed);
  const canvas = document.createElement('canvas');
  canvas.width = dims.width;
  canvas.height = dims.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Unable to initialize canvas renderer.');
  }

  if (input.template.kind === 'builtin') {
    await renderBuiltInCard(ctx, input, input.template.template, dims);
  } else {
    await renderCustomCard(ctx, input, input.template.template, dims);
  }

  return {
    dataUrl: canvas.toDataURL('image/png'),
    width: dims.width,
    height: dims.height,
  };
}

function drawCropMarksOnPdfPage(
  doc: jsPDF,
  trimWidthMm: number,
  trimHeightMm: number,
  bleedMm: number,
  marginMm: number,
  footerCaption: string
) {
  const trimLeft = marginMm + bleedMm;
  const trimTop = marginMm + bleedMm;
  const trimRight = trimLeft + trimWidthMm;
  const trimBottom = trimTop + trimHeightMm;
  const bleedLeft = marginMm;
  const bleedTop = marginMm;
  const bleedRight = marginMm + trimWidthMm + bleedMm * 2;
  const bleedBottom = marginMm + trimHeightMm + bleedMm * 2;

  const markLen = 4.5;
  const gapOut = 1.2;

  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.25);

  // Top-left trim corner
  doc.line(trimLeft, bleedTop - gapOut - markLen, trimLeft, bleedTop - gapOut);
  doc.line(bleedLeft - gapOut - markLen, trimTop, bleedLeft - gapOut, trimTop);

  // Top-right trim corner
  doc.line(trimRight, bleedTop - gapOut - markLen, trimRight, bleedTop - gapOut);
  doc.line(bleedRight + gapOut, trimTop, bleedRight + gapOut + markLen, trimTop);

  // Bottom-left trim corner
  doc.line(trimLeft, bleedBottom + gapOut, trimLeft, bleedBottom + gapOut + markLen);
  doc.line(bleedLeft - gapOut - markLen, trimBottom, bleedLeft - gapOut, trimBottom);

  // Bottom-right trim corner
  doc.line(trimRight, bleedBottom + gapOut, trimRight, bleedBottom + gapOut + markLen);
  doc.line(bleedRight + gapOut, trimBottom, bleedRight + gapOut + markLen, trimBottom);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(100, 116, 139);
  doc.text(footerCaption, trimLeft, bleedBottom + gapOut + markLen + 2.2);
}

export async function exportSingleBusinessCardPdf(params: {
  template: BusinessCardRenderInput['template'];
  shape: BusinessCardShape;
  form: BusinessCardFormData;
  qrValue: string;
  slugLabel?: string;
  includeSlugLabel?: boolean;
  fileName: string;
}): Promise<void> {
  const { trimWidthMm, trimHeightMm, bleedMm } = getCardDimensionsMm(params.shape);
  const marginMm = 9;
  const bleedWidthMm = trimWidthMm + bleedMm * 2;
  const bleedHeightMm = trimHeightMm + bleedMm * 2;
  const pageWidthMm = bleedWidthMm + marginMm * 2;
  const pageHeightMm = bleedHeightMm + marginMm * 2;

  const front = await renderBusinessCardToDataUrl({
    template: params.template,
    shape: params.shape,
    side: 'front',
    mode: 'single',
    form: params.form,
    qrValue: params.qrValue,
    slugLabel: params.slugLabel,
    includeSlugLabel: params.includeSlugLabel,
    dpi: 300,
    includeBleed: true,
  });

  const back = await renderBusinessCardToDataUrl({
    template: params.template,
    shape: params.shape,
    side: 'back',
    mode: 'single',
    form: params.form,
    qrValue: params.qrValue,
    slugLabel: params.slugLabel,
    includeSlugLabel: params.includeSlugLabel,
    dpi: 300,
    includeBleed: true,
  });

  const doc = new jsPDF({
    orientation: pageWidthMm >= pageHeightMm ? 'landscape' : 'portrait',
    unit: 'mm',
    format: [pageWidthMm, pageHeightMm],
    compress: true,
  });

  doc.addImage(front.dataUrl, 'PNG', marginMm, marginMm, bleedWidthMm, bleedHeightMm, undefined, 'FAST');
  drawCropMarksOnPdfPage(
    doc,
    trimWidthMm,
    trimHeightMm,
    bleedMm,
    marginMm,
    `FRONT · Trim ${trimWidthMm}x${trimHeightMm}mm · 3mm Bleed · 300 DPI`
  );

  doc.addPage([pageWidthMm, pageHeightMm], pageWidthMm >= pageHeightMm ? 'landscape' : 'portrait');
  doc.addImage(back.dataUrl, 'PNG', marginMm, marginMm, bleedWidthMm, bleedHeightMm, undefined, 'FAST');
  drawCropMarksOnPdfPage(
    doc,
    trimWidthMm,
    trimHeightMm,
    bleedMm,
    marginMm,
    `BACK · Trim ${trimWidthMm}x${trimHeightMm}mm · 3mm Bleed · 300 DPI`
  );

  doc.save(params.fileName);
}

export async function exportBulkBusinessCardsPdf(params: {
  template: BusinessCardRenderInput['template'];
  shape: BusinessCardShape;
  cards: Array<{ slug: string; resolverUrl: string; label?: string }>;
  form: BusinessCardFormData;
  includeSlugLabel: boolean;
  bulkBrandLabel?: string;
  bulkSubLabel?: string;
  fileName: string;
  onProgress?: (completed: number, total: number) => void;
}): Promise<void> {
  const { trimWidthMm, trimHeightMm, bleedMm } = getCardDimensionsMm(params.shape);
  const marginMm = 9;
  const bleedWidthMm = trimWidthMm + bleedMm * 2;
  const bleedHeightMm = trimHeightMm + bleedMm * 2;
  const pageWidthMm = bleedWidthMm + marginMm * 2;
  const pageHeightMm = bleedHeightMm + marginMm * 2;
  const orientation = pageWidthMm >= pageHeightMm ? 'landscape' : 'portrait';

  const doc = new jsPDF({
    orientation,
    unit: 'mm',
    format: [pageWidthMm, pageHeightMm],
    compress: true,
  });

  for (let i = 0; i < params.cards.length; i++) {
    const card = params.cards[i];
    if (i > 0) {
      doc.addPage([pageWidthMm, pageHeightMm], orientation);
    }

    const front = await renderBusinessCardToDataUrl({
      template: params.template,
      shape: params.shape,
      side: 'front',
      mode: 'bulk-unassigned',
      form: params.form,
      qrValue: card.resolverUrl,
      slugLabel: `/q/${card.slug}`,
      includeSlugLabel: params.includeSlugLabel,
      bulkBrandLabel: params.bulkBrandLabel,
      bulkSubLabel: params.bulkSubLabel,
      dpi: 300,
      includeBleed: true,
    });

    doc.addImage(front.dataUrl, 'PNG', marginMm, marginMm, bleedWidthMm, bleedHeightMm, undefined, 'FAST');
    drawCropMarksOnPdfPage(
      doc,
      trimWidthMm,
      trimHeightMm,
      bleedMm,
      marginMm,
      `Card ${String(i + 1).padStart(2, '0')} FRONT · /q/${card.slug} · ${trimWidthMm}x${trimHeightMm}mm + 3mm Bleed`
    );

    doc.addPage([pageWidthMm, pageHeightMm], orientation);
    const back = await renderBusinessCardToDataUrl({
      template: params.template,
      shape: params.shape,
      side: 'back',
      mode: 'bulk-unassigned',
      form: params.form,
      qrValue: card.resolverUrl,
      slugLabel: `/q/${card.slug}`,
      includeSlugLabel: params.includeSlugLabel,
      bulkBrandLabel: params.bulkBrandLabel,
      bulkSubLabel: params.bulkSubLabel,
      dpi: 300,
      includeBleed: true,
    });

    doc.addImage(back.dataUrl, 'PNG', marginMm, marginMm, bleedWidthMm, bleedHeightMm, undefined, 'FAST');
    drawCropMarksOnPdfPage(
      doc,
      trimWidthMm,
      trimHeightMm,
      bleedMm,
      marginMm,
      `Card ${String(i + 1).padStart(2, '0')} BACK · /q/${card.slug} · ${trimWidthMm}x${trimHeightMm}mm + 3mm Bleed`
    );

    params.onProgress?.(i + 1, params.cards.length);
  }

  doc.save(params.fileName);
}

export function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(',')[1] || '';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}
