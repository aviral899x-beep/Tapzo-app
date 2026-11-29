import React, { useId, useMemo } from 'react';
import QRCode from 'qrcode';
import { QRCustomization } from '../types/qr';
import {
  buildFinderEyePath,
  buildModulePath,
  isInFinderEye,
  resolveQRStyle,
} from '../utils/qrExport';

interface QRCodeGraphicProps {
  value: string;
  customization: QRCustomization;
  qrStyleJson?: string;
  size?: number;
  fallbackCaption?: string;
  className?: string;
}

export const QRCodeGraphic: React.FC<QRCodeGraphicProps> = ({
  value,
  customization,
  qrStyleJson,
  size = 200,
  fallbackCaption = '',
  className = '',
}) => {
  const uid = useId().replace(/:/g, '');
  const style = useMemo(
    () => resolveQRStyle(customization, fallbackCaption, qrStyleJson),
    [customization, fallbackCaption, qrStyleJson]
  );

  const {
    count,
    margin,
    totalWidth,
    totalHeight,
    captionUnits,
    dataPath,
    eyesPath,
    eyeOrigins,
    bx,
    by,
    bSize,
  } = useMemo(() => {
    const qr = QRCode.create(value || 'https://tapzo.in', {
      errorCorrectionLevel: style.effectiveEcc,
    });
    const modules = qr.modules;
    const modCount = modules.size;
    const qMargin = 4;
    const tWidth = modCount + qMargin * 2;
    const hasFooter =
      (style.showCaption && Boolean(style.captionText)) || Boolean(style.watermarkTag);
    const capUnits = hasFooter ? Math.max(5.5, Math.round(modCount * 0.17)) : 0;
    const tHeight = tWidth + capUnits;

    const overlayUnits = style.hasCenterOverlay ? (modCount * style.centerSizePct) / 100 : 0;
    const halfOverlay = overlayUnits / 2;
    const centerCoord = modCount / 2;
    const cutoutMin = Math.floor(centerCoord - halfOverlay);
    const cutoutMax = Math.ceil(centerCoord + halfOverlay);

    let d = '';
    for (let row = 0; row < modCount; row++) {
      for (let col = 0; col < modCount; col++) {
        if (isInFinderEye(row, col, modCount)) continue;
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
          d += buildModulePath(col + qMargin, row + qMargin, style.moduleShape);
        }
      }
    }

    const origins: Array<[number, number]> = [
      [qMargin, qMargin],
      [modCount - 7 + qMargin, qMargin],
      [qMargin, modCount - 7 + qMargin],
    ];
    const ePath = origins
      .map(([ox, oy]) => buildFinderEyePath(ox, oy, style.eyeShape))
      .join('');

    return {
      count: modCount,
      margin: qMargin,
      totalWidth: tWidth,
      totalHeight: tHeight,
      captionUnits: capUnits,
      dataPath: d,
      eyesPath: ePath,
      eyeOrigins: origins,
      bx: cutoutMin + qMargin,
      by: cutoutMin + qMargin,
      bSize: cutoutMax - cutoutMin,
    };
  }, [
    value,
    style.effectiveEcc,
    style.moduleShape,
    style.eyeShape,
    style.hasCenterOverlay,
    style.centerSizePct,
    style.showCaption,
    style.captionText,
    style.watermarkTag,
  ]);

  const pad = bSize * 0.1;
  const innerX = bx + pad;
  const innerY = by + pad;
  const innerSize = bSize - pad * 2;
  const cx = bx + bSize / 2;
  const cy = by + bSize / 2;
  const rx = bSize * 0.22;
  const innerRx = rx * 0.78;
  const outHeight = Math.round((size * totalHeight) / totalWidth);

  const gradId = `qr_grad_${uid}`;
  const bgGradId = `qr_bggrad_${uid}`;
  const clipId = `qr_clip_${uid}`;
  const bdClipId = `qr_bdclip_${uid}`;

  const baseBg = style.themeMode === 'shop_backdrop' ? style.scrimBaseColor : style.bgColor;
  const moduleFill = style.themeMode === 'brand_gradient' ? `url(#${gradId})` : style.fgColor;

  const mainFooterText =
    style.showCaption && style.captionText ? style.captionText : style.watermarkTag;
  const subFooterTag =
    style.showCaption && style.captionText && style.watermarkTag ? style.watermarkTag : '';
  const footerFontSize = Math.max(1.4, captionUnits * 0.36);

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 ${totalWidth} ${totalHeight}`}
      width={size}
      height={outHeight}
      shapeRendering="geometricPrecision"
      role="img"
      aria-label={`Dynamic QR Code for ${value}`}
      className={className}
    >
      <defs>
        {style.themeMode === 'brand_gradient' &&
          (style.gradientType === 'radial' ? (
            <radialGradient id={gradId} cx="50%" cy="50%" r="68%" fx="50%" fy="50%">
              <stop offset="0%" stopColor={style.fgColor} />
              <stop offset="100%" stopColor={style.secondaryColor} />
            </radialGradient>
          ) : (
            <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={style.fgColor} />
              <stop offset="100%" stopColor={style.secondaryColor} />
            </linearGradient>
          ))}
        {style.themeMode === 'shop_backdrop' && (
          <>
            <clipPath id={bdClipId}>
              <rect
                x={margin - 0.5}
                y={margin - 0.5}
                width={count + 1}
                height={count + 1}
                rx={1.2}
              />
            </clipPath>
            {!style.backdropImageUrl &&
              (style.gradientType === 'radial' ? (
                <radialGradient id={bgGradId} cx="50%" cy="50%" r="68%" fx="50%" fy="50%">
                  <stop offset="0%" stopColor={style.fgColor} />
                  <stop offset="100%" stopColor={style.secondaryColor} />
                </radialGradient>
              ) : (
                <linearGradient id={bgGradId} x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor={style.fgColor} />
                  <stop offset="100%" stopColor={style.secondaryColor} />
                </linearGradient>
              ))}
          </>
        )}
        {style.centerMode === 'custom' && style.customLogoUrl && (
          <clipPath id={clipId}>
            {style.centerShape === 'circle' ? (
              <circle cx={cx} cy={cy} r={innerSize / 2} />
            ) : (
              <rect x={innerX} y={innerY} width={innerSize} height={innerSize} rx={innerRx} />
            )}
          </clipPath>
        )}
      </defs>

      <rect width={totalWidth} height={totalHeight} fill={baseBg} />

      {/* Full-QR Shop / Brand Backdrop */}
      {style.themeMode === 'shop_backdrop' && (
        <>
          {style.backdropImageUrl ? (
            <image
              href={style.backdropImageUrl}
              x={margin - 0.5}
              y={margin - 0.5}
              width={count + 1}
              height={count + 1}
              preserveAspectRatio="xMidYMid slice"
              opacity={style.backdropOpacity / 100}
              clipPath={`url(#${bdClipId})`}
            />
          ) : (
            <rect
              x={margin - 0.5}
              y={margin - 0.5}
              width={count + 1}
              height={count + 1}
              rx={1.2}
              fill={`url(#${bgGradId})`}
              opacity={style.backdropOpacity / 100}
            />
          )}

          {style.contrastBoostHalo &&
            eyeOrigins.map(([ox, oy], idx) => (
              <rect
                key={idx}
                x={ox - 0.6}
                y={oy - 0.6}
                width={8.2}
                height={8.2}
                rx={1.4}
                fill={baseBg}
                opacity={0.88}
              />
            ))}
        </>
      )}

      {/* Data Modules & 3 Finder Eyes */}
      <path d={dataPath} fill={moduleFill} />
      <path d={eyesPath} fill={style.eyeColor} fillRule="evenodd" />

      {/* Center Overlay (TAPZO Logo or Custom Brand/Shop Logo) */}
      {style.hasCenterOverlay && (
        <g>
          {style.centerShape === 'circle' ? (
            <circle cx={cx} cy={cy} r={bSize / 2} fill={style.ringColor} />
          ) : (
            <rect x={bx} y={by} width={bSize} height={bSize} rx={rx} fill={style.ringColor} />
          )}

          {style.centerMode === 'custom' && style.customLogoUrl ? (
            <image
              href={style.customLogoUrl}
              x={innerX}
              y={innerY}
              width={innerSize}
              height={innerSize}
              preserveAspectRatio="xMidYMid slice"
              clipPath={`url(#${clipId})`}
            />
          ) : (
            <>
              {style.centerShape === 'circle' ? (
                <circle cx={cx} cy={cy} r={innerSize / 2} fill={style.fgColor} />
              ) : (
                <rect
                  x={innerX}
                  y={innerY}
                  width={innerSize}
                  height={innerSize}
                  rx={innerRx}
                  fill={style.fgColor}
                />
              )}
              <text
                x={cx}
                y={cy + innerSize * 0.06}
                textAnchor="middle"
                dominantBaseline="middle"
                fill={style.ringColor}
                fontFamily="'Plus Jakarta Sans', system-ui, sans-serif"
                fontWeight={800}
                fontSize={innerSize * 0.24}
                letterSpacing="0.06em"
              >
                TAPZO
              </text>
            </>
          )}
        </g>
      )}

      {/* Optional Caption & Shop Watermark Tag */}
      {captionUnits > 0 && mainFooterText && (
        <>
          <text
            x={totalWidth / 2}
            y={subFooterTag ? totalWidth + captionUnits * 0.26 : totalWidth + captionUnits * 0.42}
            textAnchor="middle"
            dominantBaseline="middle"
            fill={style.fgColor}
            fontFamily="'Plus Jakarta Sans', system-ui, sans-serif"
            fontWeight={700}
            fontSize={footerFontSize}
          >
            {mainFooterText}
          </text>
          {subFooterTag && (
            <text
              x={totalWidth / 2}
              y={totalWidth + captionUnits * 0.68}
              textAnchor="middle"
              dominantBaseline="middle"
              fill={style.eyeColor}
              opacity={0.72}
              fontFamily="'JetBrains Mono', monospace"
              fontWeight={600}
              fontSize={footerFontSize * 0.68}
              letterSpacing="0.06em"
            >
              {subFooterTag}
            </text>
          )}
        </>
      )}
    </svg>
  );
};
