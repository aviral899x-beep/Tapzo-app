import QRCode from 'qrcode';
import {
  BackdropScrimMode,
  CenterBadgeMode,
  CenterMaskShape,
  CenterRingStyle,
  ErrorCorrectionLevel,
  FullQRThemeMode,
  QRCustomization,
  QREyeShape,
  QRGradientType,
  QRModuleShape,
} from '../types/qr';
import { isSafeImageSrc } from './validation';

export interface ResolvedQRStyle {
  fgColor: string;
  secondaryColor: string;
  eyeColor: string;
  bgColor: string;
  themeMode: FullQRThemeMode;
  gradientType: QRGradientType;
  moduleShape: QRModuleShape;
  eyeShape: QREyeShape;
  backdropImageUrl: string;
  backdropOpacity: number;
  backdropScrim: BackdropScrimMode;
  scrimBaseColor: string;
  contrastBoostHalo: boolean;
  watermarkTag: string;
  centerMode: CenterBadgeMode;
  customLogoUrl: string;
  hasCenterOverlay: boolean;
  effectiveEcc: ErrorCorrectionLevel;
  centerSizePct: number;
  centerShape: CenterMaskShape;
  centerRing: CenterRingStyle;
  ringColor: string;
  showCaption: boolean;
  captionText: string;
  includePermanentSlug: boolean;
}

export interface QRExportOptions {
  slug?: string;
  includeSlug?: boolean;
}

export interface QRFooterLine {
  text: string;
  kind: 'caption' | 'watermark' | 'slug';
  y: number;
  fontSize: number;
}

export interface QRFooterLayout {
  footerUnits: number;
  lines: QRFooterLine[];
}

export function parseQRStyleJson(qrStyleJson?: string | null): Partial<QRCustomization> {
  if (!qrStyleJson || typeof qrStyleJson !== 'string') return {};
  try {
    const parsed = JSON.parse(qrStyleJson) as Partial<QRCustomization>;
    if (!parsed || typeof parsed !== 'object') return {};
    return {
      ...parsed,
      ...(parsed.fullTheme && typeof parsed.fullTheme === 'object' ? parsed.fullTheme : {}),
    };
  } catch {
    return {};
  }
}

export function resolveQRStyle(
  customization: QRCustomization,
  fallbackCaption = '',
  qrStyleJson?: string | null
): ResolvedQRStyle {
  const fromJson = parseQRStyleJson(qrStyleJson);
  const fromFullTheme =
    customization.fullTheme && typeof customization.fullTheme === 'object'
      ? customization.fullTheme
      : {};
  const merged: QRCustomization = {
    ...customization,
    ...fromFullTheme,
    ...fromJson,
  };

  const fgColor = merged.fgColor || '#0B0F17';
  const secondaryColor = merged.secondaryColor || '#2563EB';
  const eyeColor = merged.eyeColor?.trim() || fgColor;
  const bgColor = merged.bgColor || '#FFFFFF';

  const themeMode: FullQRThemeMode = merged.themeMode || 'classic';
  const gradientType: QRGradientType =
    merged.gradientType === 'radial' ? 'radial' : 'linear';
  const rawModuleShape = merged.moduleShape === 'dots' ? 'dot' : merged.moduleShape;
  const moduleShape: QRModuleShape = rawModuleShape || 'square';
  const eyeShape: QREyeShape = merged.eyeShape || 'square';

  const backdropImageUrl =
    merged.backdropImageUrl && isSafeImageSrc(merged.backdropImageUrl)
      ? merged.backdropImageUrl.trim()
      : '';
  const backdropOpacity = Math.max(
    10,
    Math.min(45, Math.round(merged.backdropOpacity ?? 26))
  );
  const backdropScrim: BackdropScrimMode = merged.backdropScrim || 'light';
  const scrimBaseColor = backdropScrim === 'dark' ? '#060911' : '#FFFFFF';
  const contrastBoostHalo = merged.contrastBoostHalo !== false;
  const watermarkTag = (merged.watermarkTag || '').trim();

  const centerMode: CenterBadgeMode =
    merged.centerMode || (merged.showTapzoBadge ? 'tapzo' : 'none');

  const customLogoUrl =
    merged.customLogoUrl && isSafeImageSrc(merged.customLogoUrl)
      ? merged.customLogoUrl.trim()
      : '';

  const hasCenterOverlay =
    centerMode === 'tapzo' || (centerMode === 'custom' && Boolean(customLogoUrl));

  // Enforce ECC Level H whenever center logo/badge OR full-QR shop backdrop is active
  const effectiveEcc: ErrorCorrectionLevel =
    centerMode !== 'none' || themeMode === 'shop_backdrop'
      ? 'H'
      : merged.errorCorrection || 'H';

  const centerSizePct = Math.max(
    16,
    Math.min(24, Math.round(merged.centerSizePct ?? 20))
  );
  const centerShape: CenterMaskShape = merged.centerShape || 'rounded';
  const centerRing: CenterRingStyle = merged.centerRing || 'white';

  const ringColor =
    centerRing === 'white'
      ? '#FFFFFF'
      : centerRing === 'dark'
        ? '#0B0F17'
        : themeMode === 'shop_backdrop'
          ? scrimBaseColor
          : bgColor;

  const showCaption = Boolean(merged.showCaption);
  const captionText = (merged.captionText ?? fallbackCaption).trim();
  const includePermanentSlug = merged.includePermanentSlug !== false;

  return {
    fgColor,
    secondaryColor,
    eyeColor,
    bgColor,
    themeMode,
    gradientType,
    moduleShape,
    eyeShape,
    backdropImageUrl,
    backdropOpacity,
    backdropScrim,
    scrimBaseColor,
    contrastBoostHalo,
    watermarkTag,
    centerMode,
    customLogoUrl,
    hasCenterOverlay,
    effectiveEcc,
    centerSizePct,
    centerShape,
    centerRing,
    ringColor,
    showCaption,
    captionText,
    includePermanentSlug,
  };
}

export function computeQRFooterLayout(
  count: number,
  totalWidth: number,
  style: ResolvedQRStyle,
  slug?: string,
  includeSlugOverride?: boolean
): QRFooterLayout {
  const rawLines: Array<{ text: string; kind: 'caption' | 'watermark' | 'slug' }> = [];

  if (style.showCaption && style.captionText) {
    rawLines.push({ text: style.captionText, kind: 'caption' });
  }
  if (style.watermarkTag) {
    rawLines.push({ text: style.watermarkTag, kind: 'watermark' });
  }

  const includeSlug =
    includeSlugOverride !== undefined ? includeSlugOverride : style.includePermanentSlug;
  const cleanSlug = (slug || '').trim();
  if (includeSlug && cleanSlug) {
    rawLines.push({ text: cleanSlug, kind: 'slug' });
  }

  if (rawLines.length === 0) {
    return { footerUnits: 0, lines: [] };
  }

  if (rawLines.length === 1) {
    const item = rawLines[0];
    const isSlugOnly = item.kind === 'slug';
    const footerUnits = isSlugOnly
      ? Math.max(4.8, Math.round(count * 0.15 * 10) / 10)
      : Math.max(5.5, Math.round(count * 0.17 * 10) / 10);
    const fontSize = isSlugOnly
      ? Math.max(1.5, footerUnits * 0.42)
      : Math.max(1.4, footerUnits * 0.36);
    return {
      footerUnits,
      lines: [
        {
          ...item,
          y: totalWidth + footerUnits * (isSlugOnly ? 0.48 : 0.44),
          fontSize,
        },
      ],
    };
  }

  if (rawLines.length === 2) {
    const footerUnits = Math.max(7.6, Math.round(count * 0.23 * 10) / 10);
    return {
      footerUnits,
      lines: [
        {
          ...rawLines[0],
          y: totalWidth + footerUnits * 0.3,
          fontSize: Math.max(1.35, footerUnits * (rawLines[0].kind === 'caption' ? 0.26 : 0.23)),
        },
        {
          ...rawLines[1],
          y: totalWidth + footerUnits * 0.72,
          fontSize: Math.max(1.25, footerUnits * 0.22),
        },
      ],
    };
  }

  const footerUnits = Math.max(10.2, Math.round(count * 0.31 * 10) / 10);
  return {
    footerUnits,
    lines: [
      {
        ...rawLines[0],
        y: totalWidth + footerUnits * 0.22,
        fontSize: Math.max(1.3, footerUnits * 0.2),
      },
      {
        ...rawLines[1],
        y: totalWidth + footerUnits * 0.52,
        fontSize: Math.max(1.1, footerUnits * 0.16),
      },
      {
        ...rawLines[2],
        y: totalWidth + footerUnits * 0.81,
        fontSize: Math.max(1.2, footerUnits * 0.17),
      },
    ],
  };
}

export function isInFinderEye(row: number, col: number, count: number): boolean {
  const topLeft = row < 7 && col < 7;
  const topRight = row < 7 && col >= count - 7;
  const bottomLeft = row >= count - 7 && col < 7;
  return topLeft || topRight || bottomLeft;
}

export function buildModulePath(x: number, y: number, shape: QRModuleShape): string {
  if (shape === 'dot' || shape === 'dots') {
    const cx = x + 0.5;
    const cy = y + 0.5;
    const r = 0.34;
    return `M${cx - r},${cy}a${r},${r} 0 1,0 ${r * 2},0a${r},${r} 0 1,0 -${r * 2},0z`;
  }
  if (shape === 'circle') {
    const cx = x + 0.5;
    const cy = y + 0.5;
    const r = 0.45;
    return `M${cx - r},${cy}a${r},${r} 0 1,0 ${r * 2},0a${r},${r} 0 1,0 -${r * 2},0z`;
  }
  if (shape === 'rounded') {
    const pad = 0.06;
    const s = 0.88;
    const r = 0.24;
    const x0 = x + pad;
    const y0 = y + pad;
    return `M${x0 + r},${y0}h${s - 2 * r}a${r},${r} 0 0 1 ${r},${r}v${s - 2 * r}a${r},${r} 0 0 1 -${r},${r}h-${s - 2 * r}a${r},${r} 0 0 1 -${r},-${r}v-${s - 2 * r}a${r},${r} 0 0 1 ${r},-${r}z`;
  }
  if (shape === 'classy') {
    const pad = 0.04;
    const s = 0.92;
    const r = 0.4;
    const x0 = x + pad;
    const y0 = y + pad;
    // Top-left & bottom-right rounded, top-right & bottom-left crisp
    return `M${x0 + r},${y0}H${x0 + s}V${y0 + s - r}a${r},${r} 0 0 1 -${r},${r}H${x0}V${y0 + r}a${r},${r} 0 0 1 ${r},-${r}z`;
  }
  return `M${x},${y}h1v1h-1z`;
}

export function buildFinderEyePath(ox: number, oy: number, shape: QREyeShape): string {
  if (shape === 'circle') {
    const cx = ox + 3.5;
    const cy = oy + 3.5;
    // Outer ring (r=3.5 outer, r=2.5 inner) using evenodd + solid core (r=1.5)
    return [
      `M${cx - 3.5},${cy}a3.5,3.5 0 1,0 7,0a3.5,3.5 0 1,0 -7,0z`,
      `M${cx - 2.45},${cy}a2.45,2.45 0 1,0 4.9,0a2.45,2.45 0 1,0 -4.9,0z`,
      `M${cx - 1.5},${cy}a1.5,1.5 0 1,0 3,0a1.5,1.5 0 1,0 -3,0z`,
    ].join('');
  }
  if (shape === 'rounded') {
    const rO = 1.45;
    const rI = 0.95;
    const rC = 0.7;
    const outer = `M${ox + rO},${oy}h${7 - 2 * rO}a${rO},${rO} 0 0 1 ${rO},${rO}v${7 - 2 * rO}a${rO},${rO} 0 0 1 -${rO},${rO}h-${7 - 2 * rO}a${rO},${rO} 0 0 1 -${rO},-${rO}v-${7 - 2 * rO}a${rO},${rO} 0 0 1 ${rO},-${rO}z`;
    const ix = ox + 1;
    const iy = oy + 1;
    const innerHole = `M${ix + rI},${iy}h${5 - 2 * rI}a${rI},${rI} 0 0 1 ${rI},${rI}v${5 - 2 * rI}a${rI},${rI} 0 0 1 -${rI},${rI}h-${5 - 2 * rI}a${rI},${rI} 0 0 1 -${rI},-${rI}v-${5 - 2 * rI}a${rI},${rI} 0 0 1 ${rI},-${rI}z`;
    const cx = ox + 2;
    const cy = oy + 2;
    const core = `M${cx + rC},${cy}h${3 - 2 * rC}a${rC},${rC} 0 0 1 ${rC},${rC}v${3 - 2 * rC}a${rC},${rC} 0 0 1 -${rC},${rC}h-${3 - 2 * rC}a${rC},${rC} 0 0 1 -${rC},-${rC}v-${3 - 2 * rC}a${rC},${rC} 0 0 1 ${rC},-${rC}z`;
    return `${outer}${innerHole}${core}`;
  }
  if (shape === 'classy') {
    const rO = 1.8;
    const rI = 1.1;
    const rC = 0.9;
    const outer = `M${ox + rO},${oy}H${ox + 7}V${oy + 7 - rO}a${rO},${rO} 0 0 1 -${rO},${rO}H${ox}V${oy + rO}a${rO},${rO} 0 0 1 ${rO},-${rO}z`;
    const ix = ox + 1;
    const iy = oy + 1;
    const innerHole = `M${ix + rI},${iy}H${ix + 5}V${iy + 5 - rI}a${rI},${rI} 0 0 1 -${rI},${rI}H${ix}V${iy + rI}a${rI},${rI} 0 0 1 ${rI},-${rI}z`;
    const cx = ox + 2;
    const cy = oy + 2;
    const core = `M${cx + rC},${cy}H${cx + 3}V${cy + 3 - rC}a${rC},${rC} 0 0 1 -${rC},${rC}H${cx}V${cy + rC}a${rC},${rC} 0 0 1 ${rC},-${rC}z`;
    return `${outer}${innerHole}${core}`;
  }
  // Square
  return `M${ox},${oy}h7v7h-7zM${ox + 1},${oy + 1}v5h5v-5zM${ox + 2},${oy + 2}h3v3h-3z`;
}

function escapeXmlText(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeXmlAttr(str: string): string {
  return str.replace(/[^#a-zA-Z0-9(),.% -]/g, '');
}

export function buildQRSvgString(
  value: string,
  customization: QRCustomization,
  pixelSize = 1024,
  fallbackCaption = '',
  qrStyleJson?: string | null,
  options?: QRExportOptions
): string {
  const style = resolveQRStyle(customization, fallbackCaption, qrStyleJson);
  const qr = QRCode.create(value || 'https://tapzo.in', {
    errorCorrectionLevel: style.effectiveEcc,
  });

  const modules = qr.modules;
  const count = modules.size;
  const margin = 4;
  const totalWidth = count + margin * 2;
  const footerLayout = computeQRFooterLayout(
    count,
    totalWidth,
    style,
    options?.slug,
    options?.includeSlug
  );
  const captionUnits = footerLayout.footerUnits;
  const totalHeight = totalWidth + captionUnits;

  const fg = escapeXmlAttr(style.fgColor);
  const sec = escapeXmlAttr(style.secondaryColor);
  const eyeCol = escapeXmlAttr(style.eyeColor);
  const bg = escapeXmlAttr(style.themeMode === 'shop_backdrop' ? style.scrimBaseColor : style.bgColor);
  const ringCol = escapeXmlAttr(style.ringColor);

  const overlayUnits = style.hasCenterOverlay ? (count * style.centerSizePct) / 100 : 0;
  const halfOverlay = overlayUnits / 2;
  const centerCoord = count / 2;
  const cutoutMin = Math.floor(centerCoord - halfOverlay);
  const cutoutMax = Math.ceil(centerCoord + halfOverlay);

  let dataPath = '';
  for (let row = 0; row < count; row++) {
    for (let col = 0; col < count; col++) {
      if (isInFinderEye(row, col, count)) continue;
      if (modules.get(row, col)) {
        if (
          style.hasCenterOverlay &&
          row >= cutoutMin &&
          row < cutoutMax &&
          col >= cutoutMin &&
          col < cutoutMax
        ) {
          continue;
        }
        dataPath += buildModulePath(col + margin, row + margin, style.moduleShape);
      }
    }
  }

  const eyeOrigins: Array<[number, number]> = [
    [margin, margin],
    [count - 7 + margin, margin],
    [margin, count - 7 + margin],
  ];
  const eyesPath = eyeOrigins
    .map(([ox, oy]) => buildFinderEyePath(ox, oy, style.eyeShape))
    .join('');

  const uid = Math.random().toString(36).slice(2, 8);
  const gradId = `tpz_grad_${uid}`;
  const bgGradId = `tpz_bggrad_${uid}`;
  const clipId = `tpz_clip_${uid}`;
  const backdropClipId = `tpz_bdclip_${uid}`;

  const defsParts: string[] = [];
  const gradientTag = (id: string) =>
    style.gradientType === 'radial'
      ? `<radialGradient id="${id}" cx="50%" cy="50%" r="68%" fx="50%" fy="50%"><stop offset="0%" stop-color="${fg}" /><stop offset="100%" stop-color="${sec}" /></radialGradient>`
      : `<linearGradient id="${id}" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="${fg}" /><stop offset="100%" stop-color="${sec}" /></linearGradient>`;

  if (style.themeMode === 'brand_gradient') {
    defsParts.push(gradientTag(gradId));
  }
  if (style.themeMode === 'shop_backdrop') {
    defsParts.push(
      `<clipPath id="${backdropClipId}"><rect x="${margin - 0.5}" y="${margin - 0.5}" width="${count + 1}" height="${count + 1}" rx="1.2" /></clipPath>`
    );
    if (!style.backdropImageUrl) {
      defsParts.push(gradientTag(bgGradId));
    }
  }

  let centerMarkup = '';
  if (style.hasCenterOverlay) {
    const bx = cutoutMin + margin;
    const by = cutoutMin + margin;
    const bSize = cutoutMax - cutoutMin;
    const pad = bSize * 0.1;
    const innerX = bx + pad;
    const innerY = by + pad;
    const innerSize = bSize - pad * 2;
    const cx = bx + bSize / 2;
    const cy = by + bSize / 2;

    if (style.centerMode === 'custom' && style.customLogoUrl) {
      if (style.centerShape === 'circle') {
        defsParts.push(
          `<clipPath id="${clipId}"><circle cx="${cx}" cy="${cy}" r="${innerSize / 2}" /></clipPath>`
        );
        centerMarkup = `
          <circle cx="${cx}" cy="${cy}" r="${bSize / 2}" fill="${ringCol}" />
          <image href="${escapeXmlText(style.customLogoUrl)}" x="${innerX}" y="${innerY}" width="${innerSize}" height="${innerSize}" preserveAspectRatio="xMidYMid slice" clip-path="url(#${clipId})" />
        `;
      } else {
        const rx = bSize * 0.22;
        const innerRx = rx * 0.78;
        defsParts.push(
          `<clipPath id="${clipId}"><rect x="${innerX}" y="${innerY}" width="${innerSize}" height="${innerSize}" rx="${innerRx}" /></clipPath>`
        );
        centerMarkup = `
          <rect x="${bx}" y="${by}" width="${bSize}" height="${bSize}" rx="${rx}" fill="${ringCol}" />
          <image href="${escapeXmlText(style.customLogoUrl)}" x="${innerX}" y="${innerY}" width="${innerSize}" height="${innerSize}" preserveAspectRatio="xMidYMid slice" clip-path="url(#${clipId})" />
        `;
      }
    } else if (style.centerMode === 'tapzo') {
      const rx = bSize * 0.22;
      if (style.centerShape === 'circle') {
        centerMarkup = `
          <circle cx="${cx}" cy="${cy}" r="${bSize / 2}" fill="${ringCol}" />
          <circle cx="${cx}" cy="${cy}" r="${innerSize / 2}" fill="${fg}" />
          <text x="${cx}" y="${cy + innerSize * 0.06}" text-anchor="middle" dominant-baseline="middle" fill="${ringCol}" font-family="'Plus Jakarta Sans', system-ui, sans-serif" font-weight="800" font-size="${innerSize * 0.24}" letter-spacing="0.06em">TAPZO</text>
        `;
      } else {
        centerMarkup = `
          <rect x="${bx}" y="${by}" width="${bSize}" height="${bSize}" rx="${rx}" fill="${ringCol}" />
          <rect x="${innerX}" y="${innerY}" width="${innerSize}" height="${innerSize}" rx="${rx * 0.78}" fill="${fg}" />
          <text x="${cx}" y="${cy + innerSize * 0.06}" text-anchor="middle" dominant-baseline="middle" fill="${ringCol}" font-family="'Plus Jakarta Sans', system-ui, sans-serif" font-weight="800" font-size="${innerSize * 0.24}" letter-spacing="0.06em">TAPZO</text>
        `;
      }
    }
  }

  let backdropMarkup = '';
  let haloMarkup = '';
  if (style.themeMode === 'shop_backdrop') {
    const op = (style.backdropOpacity / 100).toFixed(2);
    if (style.backdropImageUrl) {
      backdropMarkup = `<image href="${escapeXmlText(style.backdropImageUrl)}" x="${margin - 0.5}" y="${margin - 0.5}" width="${count + 1}" height="${count + 1}" preserveAspectRatio="xMidYMid slice" opacity="${op}" clip-path="url(#${backdropClipId})" />`;
    } else {
      backdropMarkup = `<rect x="${margin - 0.5}" y="${margin - 0.5}" width="${count + 1}" height="${count + 1}" rx="1.2" fill="url(#${bgGradId})" opacity="${op}" />`;
    }

    if (style.contrastBoostHalo) {
      haloMarkup = eyeOrigins
        .map(
          ([ox, oy]) =>
            `<rect x="${ox - 0.6}" y="${oy - 0.6}" width="8.2" height="8.2" rx="1.4" fill="${bg}" opacity="0.88" />`
        )
        .join('');
    }
  }

  let footerMarkup = '';
  if (footerLayout.lines.length > 0) {
    footerMarkup = footerLayout.lines
      .map((line) => {
        if (line.kind === 'caption') {
          return `<text x="${totalWidth / 2}" y="${line.y}" text-anchor="middle" dominant-baseline="middle" fill="${fg}" font-family="'Plus Jakarta Sans', system-ui, sans-serif" font-weight="700" font-size="${line.fontSize}">${escapeXmlText(line.text)}</text>`;
        }
        if (line.kind === 'watermark') {
          return `<text x="${totalWidth / 2}" y="${line.y}" text-anchor="middle" dominant-baseline="middle" fill="${eyeCol}" opacity="0.72" font-family="'JetBrains Mono', monospace" font-weight="600" font-size="${line.fontSize}" letter-spacing="0.06em">${escapeXmlText(line.text)}</text>`;
        }
        return `<text x="${totalWidth / 2}" y="${line.y}" text-anchor="middle" dominant-baseline="middle" fill="${fg}" opacity="0.9" font-family="'JetBrains Mono', monospace" font-weight="700" font-size="${line.fontSize}" letter-spacing="0.06em">${escapeXmlText(line.text)}</text>`;
      })
      .join('');
  }

  const moduleFill = style.themeMode === 'brand_gradient' ? `url(#${gradId})` : fg;
  const outHeight = Math.round((pixelSize * totalHeight) / totalWidth);
  const defsMarkup = defsParts.length > 0 ? `<defs>${defsParts.join('')}</defs>` : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalWidth} ${totalHeight}" width="${pixelSize}" height="${outHeight}" shape-rendering="geometricPrecision" role="img" aria-label="TAPZO Dynamic QR Code">
  ${defsMarkup}
  <rect width="${totalWidth}" height="${totalHeight}" fill="${bg}" />
  ${backdropMarkup}
  ${haloMarkup}
  <path d="${dataPath}" fill="${moduleFill}" />
  <path d="${eyesPath}" fill="${eyeCol}" fill-rule="evenodd" />
  ${centerMarkup}
  ${footerMarkup}
</svg>`;
}

export function downloadQRSvg(
  value: string,
  customization: QRCustomization,
  slug: string,
  fallbackCaption = '',
  qrStyleJson?: string | null,
  options?: { includeSlug?: boolean }
): void {
  const svgString = buildQRSvgString(value, customization, 1024, fallbackCaption, qrStyleJson, {
    slug,
    includeSlug: options?.includeSlug,
  });
  const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `tapzo-${slug}.svg`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (/^https?:\/\//i.test(src)) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });
}

function drawCanvasRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function drawCanvasModule(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  unit: number,
  shape: QRModuleShape
) {
  if (shape === 'dot' || shape === 'dots') {
    ctx.beginPath();
    ctx.arc(x + unit * 0.5, y + unit * 0.5, unit * 0.34, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  if (shape === 'circle') {
    ctx.beginPath();
    ctx.arc(x + unit * 0.5, y + unit * 0.5, unit * 0.45, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  if (shape === 'rounded') {
    const pad = unit * 0.06;
    const s = unit * 0.88;
    drawCanvasRoundedRect(ctx, x + pad, y + pad, s, s, unit * 0.24);
    ctx.fill();
    return;
  }
  if (shape === 'classy') {
    const pad = unit * 0.04;
    const s = unit * 0.92;
    const r = unit * 0.4;
    ctx.beginPath();
    ctx.roundRect(x + pad, y + pad, s, s, [r, 0, r, 0]);
    ctx.fill();
    return;
  }
  const rx = Math.floor(x);
  const ry = Math.floor(y);
  const rw = Math.ceil(x + unit) - rx;
  const rh = Math.ceil(y + unit) - ry;
  ctx.fillRect(rx, ry, rw, rh);
}

function drawCanvasFinderEye(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  unit: number,
  shape: QREyeShape,
  color: string
) {
  ctx.fillStyle = color;
  const x = ox * unit;
  const y = oy * unit;
  const s7 = 7 * unit;
  const s5 = 5 * unit;
  const s3 = 3 * unit;

  ctx.beginPath();
  if (shape === 'circle') {
    const cx = x + s7 / 2;
    const cy = y + s7 / 2;
    ctx.arc(cx, cy, 3.5 * unit, 0, Math.PI * 2, false);
    ctx.arc(cx, cy, 2.45 * unit, 0, Math.PI * 2, true);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx, cy, 1.5 * unit, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  if (shape === 'rounded') {
    ctx.roundRect(x, y, s7, s7, 1.45 * unit);
    ctx.roundRect(x + unit, y + unit, s5, s5, 0.95 * unit);
    ctx.fill('evenodd');
    ctx.beginPath();
    ctx.roundRect(x + 2 * unit, y + 2 * unit, s3, s3, 0.7 * unit);
    ctx.fill();
    return;
  }

  if (shape === 'classy') {
    ctx.roundRect(x, y, s7, s7, [1.8 * unit, 0, 1.8 * unit, 0]);
    ctx.roundRect(x + unit, y + unit, s5, s5, [1.1 * unit, 0, 1.1 * unit, 0]);
    ctx.fill('evenodd');
    ctx.beginPath();
    ctx.roundRect(x + 2 * unit, y + 2 * unit, s3, s3, [0.9 * unit, 0, 0.9 * unit, 0]);
    ctx.fill();
    return;
  }

  // Square
  ctx.rect(x, y, s7, s7);
  ctx.rect(x + unit, y + unit, s5, s5);
  ctx.fill('evenodd');
  ctx.fillRect(x + 2 * unit, y + 2 * unit, s3, s3);
}

export async function buildQRPngBlob(
  value: string,
  customization: QRCustomization,
  resolution = 1600,
  fallbackCaption = '',
  qrStyleJson?: string | null,
  options?: QRExportOptions
): Promise<Blob | null> {
  const style = resolveQRStyle(customization, fallbackCaption, qrStyleJson);
  const qr = QRCode.create(value || 'https://tapzo.in', {
    errorCorrectionLevel: style.effectiveEcc,
  });

  const modules = qr.modules;
  const count = modules.size;
  const margin = 4;
  const totalWidth = count + margin * 2;
  const footerLayout = computeQRFooterLayout(
    count,
    totalWidth,
    style,
    options?.slug,
    options?.includeSlug
  );
  const captionUnits = footerLayout.footerUnits;
  const totalHeight = totalWidth + captionUnits;

  const canvas = document.createElement('canvas');
  canvas.width = resolution;
  canvas.height = Math.round((resolution * totalHeight) / totalWidth);
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const unitSize = resolution / totalWidth;
  const baseBg = style.themeMode === 'shop_backdrop' ? style.scrimBaseColor : style.bgColor;

  ctx.fillStyle = baseBg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Full-QR Shop Backdrop
  if (style.themeMode === 'shop_backdrop') {
    const bx = (margin - 0.5) * unitSize;
    const by = (margin - 0.5) * unitSize;
    const bw = (count + 1) * unitSize;

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, bw, 1.2 * unitSize);
    ctx.clip();
    ctx.globalAlpha = style.backdropOpacity / 100;

    const buildCanvasGradient = (gx: number, gy: number, gw: number) => {
      const grad =
        style.gradientType === 'radial'
          ? ctx.createRadialGradient(
              gx + gw / 2,
              gy + gw / 2,
              0,
              gx + gw / 2,
              gy + gw / 2,
              gw * 0.68
            )
          : ctx.createLinearGradient(gx, gy, gx + gw, gy + gw);
      grad.addColorStop(0, style.fgColor);
      grad.addColorStop(1, style.secondaryColor);
      return grad;
    };

    if (style.backdropImageUrl) {
      try {
        const bgImg = await loadImageElement(style.backdropImageUrl);
        const scale = Math.max(bw / bgImg.width, bw / bgImg.height);
        const dw = bgImg.width * scale;
        const dh = bgImg.height * scale;
        ctx.drawImage(bgImg, bx + (bw - dw) / 2, by + (bw - dh) / 2, dw, dh);
      } catch {
        ctx.fillStyle = buildCanvasGradient(bx, by, bw);
        ctx.fillRect(bx, by, bw, bw);
      }
    } else {
      ctx.fillStyle = buildCanvasGradient(bx, by, bw);
      ctx.fillRect(bx, by, bw, bw);
    }
    ctx.restore();

    if (style.contrastBoostHalo) {
      const eyeOrigins: Array<[number, number]> = [
        [margin, margin],
        [count - 7 + margin, margin],
        [margin, count - 7 + margin],
      ];
      ctx.save();
      ctx.globalAlpha = 0.88;
      ctx.fillStyle = baseBg;
      for (const [ox, oy] of eyeOrigins) {
        ctx.beginPath();
        ctx.roundRect(
          (ox - 0.6) * unitSize,
          (oy - 0.6) * unitSize,
          8.2 * unitSize,
          8.2 * unitSize,
          1.4 * unitSize
        );
        ctx.fill();
      }
      ctx.restore();
    }
  }

  // Data modules fill
  if (style.themeMode === 'brand_gradient') {
    const mx = margin * unitSize;
    const mw = count * unitSize;
    const grad =
      style.gradientType === 'radial'
        ? ctx.createRadialGradient(
            mx + mw / 2,
            mx + mw / 2,
            0,
            mx + mw / 2,
            mx + mw / 2,
            mw * 0.68
          )
        : ctx.createLinearGradient(mx, mx, mx + mw, mx + mw);
    grad.addColorStop(0, style.fgColor);
    grad.addColorStop(1, style.secondaryColor);
    ctx.fillStyle = grad;
  } else {
    ctx.fillStyle = style.fgColor;
  }

  const overlayUnits = style.hasCenterOverlay ? (count * style.centerSizePct) / 100 : 0;
  const halfOverlay = overlayUnits / 2;
  const centerCoord = count / 2;
  const cutoutMin = Math.floor(centerCoord - halfOverlay);
  const cutoutMax = Math.ceil(centerCoord + halfOverlay);

  for (let row = 0; row < count; row++) {
    for (let col = 0; col < count; col++) {
      if (isInFinderEye(row, col, count)) continue;
      if (modules.get(row, col)) {
        if (
          style.hasCenterOverlay &&
          row >= cutoutMin &&
          row < cutoutMax &&
          col >= cutoutMin &&
          col < cutoutMax
        ) {
          continue;
        }
        drawCanvasModule(
          ctx,
          (col + margin) * unitSize,
          (row + margin) * unitSize,
          unitSize,
          style.moduleShape
        );
      }
    }
  }

  // 3 Finder Eyes
  drawCanvasFinderEye(ctx, margin, margin, unitSize, style.eyeShape, style.eyeColor);
  drawCanvasFinderEye(ctx, count - 7 + margin, margin, unitSize, style.eyeShape, style.eyeColor);
  drawCanvasFinderEye(ctx, margin, count - 7 + margin, unitSize, style.eyeShape, style.eyeColor);

  // Center Overlay (Custom Logo or TAPZO Badge)
  if (style.hasCenterOverlay) {
    const cs = (cutoutMin + margin) * unitSize;
    const ce = (cutoutMax + margin) * unitSize;
    const badgeSize = ce - cs;
    const pad = badgeSize * 0.1;
    const innerX = cs + pad;
    const innerY = cs + pad;
    const innerSize = badgeSize - pad * 2;
    const cx = cs + badgeSize / 2;
    const cy = cs + badgeSize / 2;

    ctx.fillStyle = style.ringColor;
    if (style.centerShape === 'circle') {
      ctx.beginPath();
      ctx.arc(cx, cy, badgeSize / 2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.roundRect(cs, cs, badgeSize, badgeSize, badgeSize * 0.22);
      ctx.fill();
    }

    if (style.centerMode === 'custom' && style.customLogoUrl) {
      try {
        const img = await loadImageElement(style.customLogoUrl);
        ctx.save();
        ctx.beginPath();
        if (style.centerShape === 'circle') {
          ctx.arc(cx, cy, innerSize / 2, 0, Math.PI * 2);
        } else {
          ctx.roundRect(innerX, innerY, innerSize, innerSize, badgeSize * 0.17);
        }
        ctx.clip();

        const scale = Math.max(innerSize / img.width, innerSize / img.height);
        const drawW = img.width * scale;
        const drawH = img.height * scale;
        ctx.drawImage(img, cx - drawW / 2, cy - drawH / 2, drawW, drawH);
        ctx.restore();
      } catch {
        ctx.fillStyle = style.fgColor;
        ctx.beginPath();
        ctx.roundRect(innerX, innerY, innerSize, innerSize, badgeSize * 0.17);
        ctx.fill();
      }
    } else if (style.centerMode === 'tapzo') {
      ctx.fillStyle = style.fgColor;
      ctx.beginPath();
      if (style.centerShape === 'circle') {
        ctx.arc(cx, cy, innerSize / 2, 0, Math.PI * 2);
      } else {
        ctx.roundRect(innerX, innerY, innerSize, innerSize, badgeSize * 0.17);
      }
      ctx.fill();

      ctx.fillStyle = style.ringColor;
      ctx.font = `800 ${Math.round(innerSize * 0.24)}px "Plus Jakarta Sans", system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('TAPZO', cx, cy + innerSize * 0.02);
    }
  }

  // Caption, Watermark & Permanent Slug Footer (strictly outside 4-module quiet zone)
  if (footerLayout.lines.length > 0) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (const line of footerLayout.lines) {
      const pxFontSize = Math.max(20, Math.round(line.fontSize * unitSize));
      const yPx = line.y * unitSize;
      ctx.save();
      if (line.kind === 'caption') {
        ctx.fillStyle = style.fgColor;
        ctx.font = `700 ${pxFontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
      } else if (line.kind === 'watermark') {
        ctx.globalAlpha = 0.72;
        ctx.fillStyle = style.eyeColor;
        ctx.font = `600 ${pxFontSize}px "JetBrains Mono", monospace`;
      } else {
        ctx.globalAlpha = 0.9;
        ctx.fillStyle = style.fgColor;
        ctx.font = `700 ${pxFontSize}px "JetBrains Mono", monospace`;
      }
      ctx.fillText(line.text, canvas.width / 2, yPx);
      ctx.restore();
    }
  }

  return new Promise<Blob | null>((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/png', 1.0);
  });
}

export async function downloadQRPng(
  value: string,
  customization: QRCustomization,
  slug: string,
  resolution = 1600,
  fallbackCaption = '',
  qrStyleJson?: string | null,
  options?: { includeSlug?: boolean }
): Promise<void> {
  const blob = await buildQRPngBlob(
    value,
    customization,
    resolution,
    fallbackCaption,
    qrStyleJson,
    { slug, includeSlug: options?.includeSlug }
  );
  if (!blob) return;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `tapzo-${slug}-print.png`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
