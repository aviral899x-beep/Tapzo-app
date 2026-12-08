import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Image as ImageIcon,
  ImagePlus,
  Lock,
  Palette,
  Printer,
  ShieldCheck,
  Sparkles,
  Upload,
} from 'lucide-react';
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
import { serializeQrStyleJson } from '../services/qrService';
import { downloadQRPng, downloadQRSvg, resolveQRStyle } from '../utils/qrExport';
import {
  getBackdropAdjustedContrast,
  getHexContrastRatio,
  isSafeImageSrc,
} from '../utils/validation';
import { QRCodeGraphic } from './QRCodeGraphic';

interface InteractiveQRPreviewProps {
  resolverUrl: string;
  slug: string;
  defaultCaption?: string;
  customization: QRCustomization;
  onChange: (next: QRCustomization) => void;
  onOpenPrintStudio?: () => void;
}

const FG_PRESETS = ['#0B0F17', '#1D4ED8', '#065F46', '#991B1B', '#FFFFFF'];
const BG_PRESETS = ['#FFFFFF', '#F8FAFC', '#EFF6FF', '#0B0F17'];

const BRAND_PALETTES = [
  { name: 'Royal', fg: '#0B0F17', sec: '#2563EB', eye: '#1D4ED8' },
  { name: 'Indigo', fg: '#1E1B4B', sec: '#4F46E5', eye: '#312E81' },
  { name: 'Emerald', fg: '#064E3B', sec: '#10B981', eye: '#065F46' },
  { name: 'Crimson', fg: '#7F1D1D', sec: '#E11D48', eye: '#991B1B' },
];

const ECC_LEVELS: Array<{ level: ErrorCorrectionLevel; label: string; pct: string }> = [
  { level: 'L', label: 'Low', pct: '7%' },
  { level: 'M', label: 'Medium', pct: '15%' },
  { level: 'Q', label: 'Quartile', pct: '25%' },
  { level: 'H', label: 'High', pct: '30%' },
];

export const InteractiveQRPreview: React.FC<InteractiveQRPreviewProps> = ({
  resolverUrl,
  slug,
  defaultCaption = '',
  customization,
  onChange,
  onOpenPrintStudio,
}) => {
  const [surfacePreset, setSurfacePreset] = useState<'paper' | 'obsidian_card' | 'royal_card'>(
    'paper'
  );
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [logoError, setLogoError] = useState<string | null>(null);
  const [backdropError, setBackdropError] = useState<string | null>(null);

  const liveQrStyleJson = useMemo(
    () => serializeQrStyleJson(customization),
    [customization]
  );

  const style = useMemo(
    () => resolveQRStyle(customization, defaultCaption, liveQrStyleJson),
    [customization, defaultCaption, liveQrStyleJson]
  );

  const primaryContrast = useMemo(
    () =>
      getBackdropAdjustedContrast(style.fgColor, style.bgColor, {
        themeMode: style.themeMode,
        backdropOpacity: style.backdropOpacity,
        backdropScrim: style.backdropScrim,
      }),
    [style.fgColor, style.bgColor, style.themeMode, style.backdropOpacity, style.backdropScrim]
  );

  const secondaryContrast = useMemo(() => {
    if (style.themeMode !== 'brand_gradient') return primaryContrast;
    return getBackdropAdjustedContrast(style.secondaryColor, style.bgColor, {
      themeMode: style.themeMode,
      backdropOpacity: style.backdropOpacity,
      backdropScrim: style.backdropScrim,
    });
  }, [
    primaryContrast,
    style.themeMode,
    style.secondaryColor,
    style.bgColor,
    style.backdropOpacity,
    style.backdropScrim,
  ]);

  const eyeContrast = useMemo(() => {
    const baseBg = style.themeMode === 'shop_backdrop' ? style.scrimBaseColor : style.bgColor;
    return getHexContrastRatio(style.eyeColor, baseBg);
  }, [style.eyeColor, style.bgColor, style.themeMode, style.scrimBaseColor]);

  const effectiveContrast = Math.min(primaryContrast, secondaryContrast, eyeContrast);
  const isContrastGood = effectiveContrast >= 4.5;
  const isDarkPreviewSurface =
    (style.themeMode === 'shop_backdrop' && style.backdropScrim === 'dark') ||
    (style.themeMode !== 'shop_backdrop' &&
      getHexContrastRatio(style.bgColor, '#0B0F17') < 2.2);
  const isEccLocked = style.centerMode !== 'none' || style.themeMode === 'shop_backdrop';

  const update = (patch: Partial<QRCustomization>) => {
    const next: QRCustomization = { ...customization, ...patch };
    const nextCenterMode = next.centerMode || (next.showTapzoBadge ? 'tapzo' : 'none');
    const nextThemeMode = next.themeMode || 'classic';
    if (nextCenterMode !== 'none' || nextThemeMode === 'shop_backdrop') {
      next.errorCorrection = 'H';
    }
    next.showTapzoBadge = nextCenterMode === 'tapzo';
    next.fullTheme = {
      themeMode: nextThemeMode,
      gradientType: next.gradientType === 'radial' ? 'radial' : 'linear',
      secondaryColor: next.secondaryColor || '#2563EB',
      eyeColor: next.eyeColor || '',
      moduleShape: next.moduleShape || 'square',
      eyeShape: next.eyeShape || 'square',
      backdropImageUrl: next.backdropImageUrl || '',
      backdropOpacity: next.backdropOpacity ?? 26,
      backdropScrim: next.backdropScrim || 'light',
      contrastBoostHalo: next.contrastBoostHalo !== false,
      watermarkTag: next.watermarkTag || '',
    };
    onChange(next);
  };

  const handleThemeModeChange = (mode: FullQRThemeMode) => {
    if (mode === 'shop_backdrop') {
      update({
        themeMode: mode,
        errorCorrection: 'H',
        contrastBoostHalo: customization.contrastBoostHalo ?? true,
        backdropOpacity: customization.backdropOpacity ?? 26,
        backdropScrim: customization.backdropScrim || 'light',
      });
    } else {
      update({ themeMode: mode });
    }
  };

  const handleScrimChange = (scrim: BackdropScrimMode) => {
    // Auto-suggest high-contrast ink when switching light/dark scrim if current contrast would fail
    const targetContrast = getBackdropAdjustedContrast(style.fgColor, style.bgColor, {
      themeMode: 'shop_backdrop',
      backdropOpacity: style.backdropOpacity,
      backdropScrim: scrim,
    });
    if (targetContrast < 4.5) {
      update({
        backdropScrim: scrim,
        fgColor: scrim === 'dark' ? '#FFFFFF' : '#0B0F17',
        eyeColor: scrim === 'dark' ? '#60A5FA' : '#0B0F17',
      });
    } else {
      update({ backdropScrim: scrim });
    }
  };

  const handleAutoFixContrast = () => {
    if (style.themeMode === 'shop_backdrop') {
      const darkScrim = style.backdropScrim === 'dark';
      update({
        fgColor: darkScrim ? '#FFFFFF' : '#0B0F17',
        eyeColor: darkScrim ? '#60A5FA' : '#0B0F17',
        contrastBoostHalo: true,
        backdropOpacity: Math.min(style.backdropOpacity, 30),
      });
    } else {
      update({
        fgColor: '#0B0F17',
        secondaryColor: '#1D4ED8',
        eyeColor: '#0B0F17',
        bgColor: '#FFFFFF',
      });
    }
  };

  const handleCenterModeChange = (mode: CenterBadgeMode) => {
    update({
      centerMode: mode,
      showTapzoBadge: mode === 'tapzo',
      errorCorrection:
        mode !== 'none' || style.themeMode === 'shop_backdrop'
          ? 'H'
          : customization.errorCorrection || 'H',
    });
  };

  const processImageUpload = (
    file: File,
    maxDim: number,
    onDone: (dataUrl: string) => void,
    onErr: (msg: string) => void
  ) => {
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      onErr('Only PNG, JPEG, or WebP images are supported.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const mime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
        onDone(canvas.toDataURL(mime, 0.9));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    processImageUpload(
      file,
      320,
      (dataUrl) => {
        setLogoError(null);
        update({ centerMode: 'custom', customLogoUrl: dataUrl, errorCorrection: 'H' });
      },
      setLogoError
    );
  };

  const handleBackdropUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    processImageUpload(
      file,
      640,
      (dataUrl) => {
        setBackdropError(null);
        update({
          themeMode: 'shop_backdrop',
          backdropImageUrl: dataUrl,
          errorCorrection: 'H',
        });
      },
      setBackdropError
    );
  };

  const handleCopy = () => {
    navigator.clipboard?.writeText(resolverUrl);
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 1800);
  };

  return (
    <div className="space-y-5">
      {/* Simulated Physical Print Surface */}
      <div className="rounded-xl border border-slate-800 bg-[#060911] p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-slate-400">Print Surface Preview</span>
          <div className="inline-flex items-center p-0.5 bg-[#0B0F19] border border-slate-800 rounded-lg">
            {(
              [
                { id: 'paper', label: 'Sticker' },
                { id: 'obsidian_card', label: 'Metal Black' },
                { id: 'royal_card', label: 'Royal Blue' },
              ] as const
            ).map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSurfacePreset(s.id)}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer ${
                  surfacePreset === s.id
                    ? 'bg-[#2563EB] text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>

        <div
          className={`rounded-2xl p-6 flex flex-col items-center justify-center transition-colors ${
            surfacePreset === 'paper'
              ? 'bg-slate-100 border border-slate-200'
              : surfacePreset === 'obsidian_card'
                ? 'bg-gradient-to-br from-[#060911] via-[#0F172A] to-[#0B0F19] border border-slate-700'
                : 'bg-gradient-to-br from-[#1E3A8A] via-[#1D4ED8] to-[#0B0F19] border border-blue-400/30'
          }`}
        >
          <div
            className={`p-2.5 rounded-2xl shadow-lg border ${
              isDarkPreviewSurface
                ? 'bg-[#060911] border-white/15'
                : 'bg-white/95 border-black/5'
            }`}
          >
            <QRCodeGraphic
              value={resolverUrl}
              customization={customization}
              qrStyleJson={liveQrStyleJson}
              size={212}
              fallbackCaption={defaultCaption}
              slug={slug}
              includeSlug={style.includePermanentSlug}
            />
          </div>

          <div
            className={`mt-3 flex items-center gap-2 text-[11px] font-mono ${
              surfacePreset === 'paper' ? 'text-slate-600' : 'text-slate-300'
            }`}
          >
            <span>{style.includePermanentSlug ? 'With Slug' : 'Without Slug'}</span>
            <span aria-hidden="true">·</span>
            <span>ECC {style.effectiveEcc}</span>
            <span aria-hidden="true">·</span>
            <span>{effectiveContrast}:1 contrast</span>
          </div>
        </div>

        {/* Scan Test / Contrast Warning Banner */}
        <div
          className={`px-3.5 py-2.5 rounded-lg border text-xs flex items-center justify-between gap-2 ${
            isContrastGood
              ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
              : 'bg-amber-500/10 border-amber-500/30 text-amber-300'
          }`}
        >
          <span className="inline-flex items-center gap-2">
            {isContrastGood ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0 text-amber-400" />
            )}
            <span>
              {isContrastGood
                ? `Scan Test Passed (${effectiveContrast}:1) · ECC ${style.effectiveEcc}`
                : `Contrast Warning (${effectiveContrast}:1): May be slow to scan in print.`}
            </span>
          </span>

          {!isContrastGood && (
            <button
              type="button"
              onClick={handleAutoFixContrast}
              className="px-2.5 py-1 rounded-md bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 font-semibold text-[11px] shrink-0 cursor-pointer"
            >
              Auto-Fix
            </button>
          )}
        </div>

        {/* Resolver Link + Direct Export */}
        <div className="p-3 rounded-lg bg-[#0B0F19] border border-slate-800 space-y-1.5">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-slate-400">Encoded Permanent Resolver URL</span>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1 text-[#60A5FA] hover:text-blue-300 cursor-pointer"
            >
              {copiedUrl ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
              {copiedUrl ? 'Copied' : 'Copy'}
            </button>
          </div>
          <div className="font-mono text-xs text-slate-200 break-all">{resolverUrl}</div>
        </div>

        {/* Include Permanent Slug Toggle for Preview & Export */}
        <div className="p-3 rounded-lg bg-[#0B0F19] border border-slate-800 flex flex-wrap items-center justify-between gap-2.5">
          <div>
            <div className="text-xs font-medium text-slate-200">Include Permanent Slug</div>
            <div className="text-[11px] text-slate-500">
              {style.includePermanentSlug
                ? `Renders "${slug}" outside QR quiet zone`
                : 'Exports QR cleanly without slug label'}
            </div>
          </div>
          <div className="inline-flex items-center p-0.5 bg-[#060911] border border-slate-800 rounded-lg">
            <button
              type="button"
              onClick={() => update({ includePermanentSlug: true })}
              className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer ${
                style.includePermanentSlug
                  ? 'bg-[#2563EB] text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              With Slug
            </button>
            <button
              type="button"
              onClick={() => update({ includePermanentSlug: false })}
              className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer ${
                !style.includePermanentSlug
                  ? 'bg-[#2563EB] text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Without Slug
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() =>
              downloadQRSvg(resolverUrl, customization, slug, defaultCaption, liveQrStyleJson, {
                includeSlug: style.includePermanentSlug,
              })
            }
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-700 bg-[#0B0F19] hover:border-blue-500/50 text-slate-200 transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-[#60A5FA]" />
            Download SVG
          </button>
          <button
            type="button"
            onClick={() =>
              downloadQRPng(
                resolverUrl,
                customization,
                slug,
                1600,
                defaultCaption,
                liveQrStyleJson,
                { includeSlug: style.includePermanentSlug }
              )
            }
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            High-DPI PNG
          </button>
        </div>

        {onOpenPrintStudio && (
          <button
            type="button"
            onClick={onOpenPrintStudio}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium rounded-lg border border-blue-500/30 bg-blue-500/10 hover:bg-blue-500/20 text-[#60A5FA] transition-colors cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Open in Print & Card Sheet Studio
          </button>
        )}
      </div>

      {/* SECTION A: Full-QR Theme */}
      <div className="rounded-xl border border-slate-800 bg-[#0B0F19] p-4 space-y-4">
        <div className="text-xs font-semibold text-slate-200 flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5">
            <Palette className="w-3.5 h-3.5 text-[#60A5FA]" />
            Full-QR Theme
          </span>
          <span className="font-mono text-[11px] text-[#60A5FA]">
            {style.themeMode === 'classic'
              ? 'Classic'
              : style.themeMode === 'brand_gradient'
                ? `${style.gradientType === 'radial' ? 'Radial' : 'Linear'} Gradient`
                : 'Shop Backdrop'}
          </span>
        </div>

        {/* Full-QR Theme Mode Selector */}
        <div className="grid grid-cols-3 gap-1.5 p-1 bg-[#060911] border border-slate-800 rounded-lg">
          {(
            [
              { id: 'classic', label: 'Classic Ink' },
              { id: 'brand_gradient', label: 'Brand Gradient' },
              { id: 'shop_backdrop', label: 'Shop Backdrop' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => handleThemeModeChange(opt.id)}
              className={`px-2 py-1.5 text-[11px] font-medium rounded-md transition-colors cursor-pointer ${
                style.themeMode === opt.id
                  ? 'bg-[#2563EB] text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {/* Brand Gradient Controls (Linear vs Radial) */}
        {(style.themeMode === 'brand_gradient' ||
          (style.themeMode === 'shop_backdrop' && !style.backdropImageUrl)) && (
          <div className="p-3 rounded-lg bg-[#060911] border border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-slate-300">Brand Gradient Type</span>
              <div className="grid grid-cols-2 gap-1 p-0.5 bg-[#0B0F19] border border-slate-800 rounded-lg">
                {(
                  [
                    { id: 'linear', label: 'Linear' },
                    { id: 'radial', label: 'Radial' },
                  ] as Array<{ id: QRGradientType; label: string }>
                ).map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => update({ gradientType: g.id })}
                    className={`px-3 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer ${
                      style.gradientType === g.id
                        ? 'bg-[#2563EB] text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {g.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Brand Palette Quick Presets */}
        <div>
          <div className="text-[11px] text-slate-400 mb-1.5">Brand Palette Presets</div>
          <div className="grid grid-cols-4 gap-1.5">
            {BRAND_PALETTES.map((pal) => (
              <button
                key={pal.name}
                type="button"
                onClick={() =>
                  update({
                    fgColor: pal.fg,
                    secondaryColor: pal.sec,
                    eyeColor: pal.eye,
                  })
                }
                className="px-2 py-1.5 rounded-lg border border-slate-800 bg-[#060911] hover:border-blue-500/40 flex items-center gap-1.5 cursor-pointer"
              >
                <span
                  className="w-3.5 h-3.5 rounded-full shrink-0 border border-white/20"
                  style={{
                    background: `linear-gradient(135deg, ${pal.fg}, ${pal.sec})`,
                  }}
                />
                <span className="text-[11px] text-slate-300 truncate">{pal.name}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Full-QR Shop Backdrop Controls */}
        {style.themeMode === 'shop_backdrop' && (
          <div className="p-3 rounded-lg bg-[#060911] border border-slate-800 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-300 inline-flex items-center gap-1.5">
                <ImageIcon className="w-3.5 h-3.5 text-[#60A5FA]" />
                Shop Backdrop Image
              </span>
              <div className="flex items-center gap-1.5">
                {style.backdropImageUrl && (
                  <button
                    type="button"
                    onClick={() => update({ backdropImageUrl: '' })}
                    className="px-2 py-1 text-[11px] text-slate-400 hover:text-white cursor-pointer"
                  >
                    Use Gradient
                  </button>
                )}
                <label className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md bg-[#2563EB] hover:bg-[#1D4ED8] text-white cursor-pointer">
                  <Upload className="w-3 h-3" />
                  Upload Photo
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleBackdropUpload}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            <input
              type="text"
              value={customization.backdropImageUrl || ''}
              onChange={(e) => {
                const val = e.target.value;
                if (val.trim() && !isSafeImageSrc(val)) {
                  setBackdropError('Enter a safe https:// or http:// image URL.');
                } else {
                  setBackdropError(null);
                }
                update({ backdropImageUrl: val, themeMode: 'shop_backdrop' });
              }}
              placeholder="Or paste shop/brand backdrop image URL (https://...)"
              className="w-full px-3 py-1.5 text-xs bg-[#0B0F19] border border-slate-800 rounded-lg text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-[#3B82F6]"
            />
            {backdropError && <p className="text-[11px] text-rose-400">{backdropError}</p>}

            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="text-slate-400">Backdrop Opacity / Fade</span>
                <span className="font-mono text-[#60A5FA] tabular-nums">
                  {style.backdropOpacity}%
                </span>
              </div>
              <input
                type="range"
                min={10}
                max={45}
                step={1}
                value={style.backdropOpacity}
                onChange={(e) => update({ backdropOpacity: Number(e.target.value) })}
                className="w-full accent-[#2563EB] cursor-pointer"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <div className="text-[11px] text-slate-400 mb-1.5">Scrim Overlay</div>
                <div className="grid grid-cols-2 gap-1 p-0.5 bg-[#0B0F19] border border-slate-800 rounded-lg">
                  {(['light', 'dark'] as BackdropScrimMode[]).map((scrim) => (
                    <button
                      key={scrim}
                      type="button"
                      onClick={() => handleScrimChange(scrim)}
                      className={`py-1 text-[11px] font-medium rounded-md capitalize cursor-pointer ${
                        style.backdropScrim === scrim
                          ? 'bg-[#2563EB] text-white'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {scrim}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-[11px] text-slate-400 mb-1.5">Finder Contrast Halo</div>
                <button
                  type="button"
                  onClick={() => update({ contrastBoostHalo: !style.contrastBoostHalo })}
                  className={`w-full py-1.5 text-[11px] font-medium rounded-lg border cursor-pointer ${
                    style.contrastBoostHalo
                      ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                      : 'bg-[#0B0F19] border-slate-800 text-slate-400'
                  }`}
                >
                  {style.contrastBoostHalo ? 'Boost Halo On' : 'Halo Off'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Module & Finder Eye Shapes */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <div className="text-[11px] text-slate-400 mb-1.5">Data Module Shape</div>
            <div className="grid grid-cols-3 gap-1 p-0.5 bg-[#060911] border border-slate-800 rounded-lg">
              {(
                [
                  { id: 'dot', label: 'Dot' },
                  { id: 'circle', label: 'Circle' },
                  { id: 'rounded', label: 'Rounded' },
                  { id: 'square', label: 'Square' },
                  { id: 'classy', label: 'Classy' },
                ] as Array<{ id: QRModuleShape; label: string }>
              ).map((shape) => (
                <button
                  key={shape.id}
                  type="button"
                  onClick={() => update({ moduleShape: shape.id })}
                  className={`py-1 text-[11px] font-medium rounded-md cursor-pointer ${
                    style.moduleShape === shape.id
                      ? 'bg-[#2563EB] text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {shape.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="text-[11px] text-slate-400 mb-1.5">Finder Eye Shape</div>
            <div className="grid grid-cols-2 gap-1 p-0.5 bg-[#060911] border border-slate-800 rounded-lg">
              {(['square', 'rounded', 'circle', 'classy'] as QREyeShape[]).map((shape) => (
                <button
                  key={shape}
                  type="button"
                  onClick={() => update({ eyeShape: shape })}
                  className={`py-1 text-[11px] font-medium rounded-md capitalize cursor-pointer ${
                    style.eyeShape === shape
                      ? 'bg-[#2563EB] text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {shape}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Custom Colors: Primary, Gradient Secondary, Eye / Finder Color */}
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="text-[11px] text-slate-400 mb-1.5">Primary Ink Color</div>
              <div className="flex items-center gap-1.5">
                {FG_PRESETS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => update({ fgColor: hex })}
                    className={`w-5 h-5 rounded border cursor-pointer ${
                      style.fgColor.toUpperCase() === hex
                        ? 'ring-2 ring-[#3B82F6] border-white'
                        : 'border-slate-700'
                    }`}
                    style={{ backgroundColor: hex }}
                    aria-label={`Foreground ${hex}`}
                  />
                ))}
                <input
                  type="color"
                  value={style.fgColor}
                  onChange={(e) => update({ fgColor: e.target.value })}
                  className="w-6 h-6 rounded border border-slate-700 bg-transparent cursor-pointer"
                  aria-label="Custom primary color"
                />
              </div>
            </div>

            {style.themeMode !== 'classic' && (
              <div>
                <div className="text-[11px] text-slate-400 mb-1.5">Gradient Accent Color</div>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={style.secondaryColor}
                    onChange={(e) => update({ secondaryColor: e.target.value })}
                    className="w-6 h-6 rounded border border-slate-700 bg-transparent cursor-pointer"
                    aria-label="Gradient secondary color"
                  />
                  <span className="font-mono text-[11px] text-slate-300 uppercase">
                    {style.secondaryColor}
                  </span>
                </div>
              </div>
            )}
          </div>

          <div>
            <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1.5">
              <span>Eye / Finder Color</span>
              {customization.eyeColor &&
                customization.eyeColor.toUpperCase() !== style.fgColor.toUpperCase() && (
                  <button
                    type="button"
                    onClick={() => update({ eyeColor: style.fgColor })}
                    className="text-[11px] text-[#60A5FA] hover:underline cursor-pointer"
                  >
                    Match Primary
                  </button>
                )}
            </div>
            <div className="flex items-center gap-1.5">
              {FG_PRESETS.map((hex) => (
                <button
                  key={`eye_${hex}`}
                  type="button"
                  onClick={() => update({ eyeColor: hex })}
                  className={`w-5 h-5 rounded border cursor-pointer ${
                    style.eyeColor.toUpperCase() === hex
                      ? 'ring-2 ring-[#3B82F6] border-white'
                      : 'border-slate-700'
                  }`}
                  style={{ backgroundColor: hex }}
                  aria-label={`Eye finder color ${hex}`}
                />
              ))}
              <input
                type="color"
                value={style.eyeColor}
                onChange={(e) => update({ eyeColor: e.target.value })}
                className="w-6 h-6 rounded border border-slate-700 bg-transparent cursor-pointer"
                aria-label="Custom eye finder color"
              />
              <span className="font-mono text-[11px] text-slate-400 uppercase ml-1">
                {style.eyeColor}
              </span>
            </div>
          </div>
        </div>

        {style.themeMode !== 'shop_backdrop' && (
          <div>
            <div className="text-[11px] text-slate-400 mb-1.5">QR Background Surface</div>
            <div className="flex items-center gap-1.5">
              {BG_PRESETS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => update({ bgColor: hex })}
                  className={`w-6 h-6 rounded-md border cursor-pointer ${
                    style.bgColor.toUpperCase() === hex
                      ? 'ring-2 ring-[#3B82F6] border-slate-400'
                      : 'border-slate-700'
                  }`}
                  style={{ backgroundColor: hex }}
                  aria-label={`Background ${hex}`}
                />
              ))}
              <input
                type="color"
                value={style.bgColor}
                onChange={(e) => update({ bgColor: e.target.value })}
                className="w-6 h-6 rounded border border-slate-700 bg-transparent cursor-pointer"
                aria-label="Custom background color"
              />
            </div>
          </div>
        )}
      </div>

      {/* SECTION B: Center Emblem, ECC & Print Tag */}
      <div className="rounded-xl border border-slate-800 bg-[#0B0F19] p-4 space-y-4">
        <div className="text-xs font-semibold text-slate-200 flex items-center justify-between">
          <span>Center Emblem & Error Correction</span>
          <span className="font-mono text-[11px] text-[#60A5FA]">
            ECC {style.effectiveEcc}
          </span>
        </div>

        <div className="grid grid-cols-3 gap-1.5 p-1 bg-[#060911] border border-slate-800 rounded-lg">
          {(
            [
              { id: 'none', label: 'No Logo' },
              { id: 'tapzo', label: 'TAPZO Logo' },
              { id: 'custom', label: 'Shop / Brand' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => handleCenterModeChange(opt.id)}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                style.centerMode === opt.id
                  ? 'bg-[#2563EB] text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {style.centerMode === 'custom' && (
          <div className="p-3 rounded-lg bg-[#060911] border border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-300 inline-flex items-center gap-1.5">
                <ImagePlus className="w-3.5 h-3.5 text-[#60A5FA]" />
                Center Shop / Brand Logo
              </span>
              <label className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded-md bg-[#2563EB] hover:bg-[#1D4ED8] text-white cursor-pointer">
                <Upload className="w-3 h-3" />
                Upload Logo
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleLogoUpload}
                  className="hidden"
                />
              </label>
            </div>
            <input
              type="text"
              value={customization.customLogoUrl || ''}
              onChange={(e) => {
                const val = e.target.value;
                if (val.trim() && !isSafeImageSrc(val)) {
                  setLogoError('Enter a safe https:// or http:// image URL.');
                } else {
                  setLogoError(null);
                }
                update({ customLogoUrl: val, centerMode: 'custom', errorCorrection: 'H' });
              }}
              placeholder="Or paste https://... image URL"
              className="w-full px-3 py-1.5 text-xs bg-[#0B0F19] border border-slate-800 rounded-lg text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-[#3B82F6]"
            />
            {logoError && <p className="text-[11px] text-rose-400">{logoError}</p>}
          </div>
        )}

        {style.centerMode !== 'none' && (
          <div className="space-y-3">
            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="text-slate-400">Center Image Size</span>
                <span className="font-mono text-[#60A5FA] tabular-nums">
                  {style.centerSizePct}%
                </span>
              </div>
              <input
                type="range"
                min={16}
                max={24}
                step={1}
                value={style.centerSizePct}
                onChange={(e) => update({ centerSizePct: Number(e.target.value) })}
                className="w-full accent-[#2563EB] cursor-pointer"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <div className="text-[11px] text-slate-400 mb-1.5">Mask Shape</div>
                <div className="grid grid-cols-2 gap-1 p-0.5 bg-[#060911] border border-slate-800 rounded-lg">
                  {(['rounded', 'circle'] as CenterMaskShape[]).map((shape) => (
                    <button
                      key={shape}
                      type="button"
                      onClick={() => update({ centerShape: shape })}
                      className={`py-1 text-[11px] font-medium rounded-md capitalize cursor-pointer ${
                        style.centerShape === shape
                          ? 'bg-[#2563EB] text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {shape}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-[11px] text-slate-400 mb-1.5">Padding Ring</div>
                <div className="grid grid-cols-3 gap-1 p-0.5 bg-[#060911] border border-slate-800 rounded-lg">
                  {(
                    [
                      { id: 'white', label: 'White' },
                      { id: 'dark', label: 'Dark' },
                      { id: 'match', label: 'Match' },
                    ] as Array<{ id: CenterRingStyle; label: string }>
                  ).map((ring) => (
                    <button
                      key={ring.id}
                      type="button"
                      onClick={() => update({ centerRing: ring.id })}
                      className={`py-1 text-[11px] font-medium rounded-md cursor-pointer ${
                        style.centerRing === ring.id
                          ? 'bg-[#2563EB] text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {ring.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Dynamic Error Correction Selector */}
        <div>
          <div className="flex items-center justify-between text-[11px] mb-1.5">
            <span className="text-slate-400 inline-flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5 text-[#60A5FA]" />
              Error Correction Level
            </span>
            {isEccLocked && (
              <span className="inline-flex items-center gap-1 text-emerald-400">
                <Lock className="w-3 h-3" />
                Locked at H (30%)
              </span>
            )}
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {ECC_LEVELS.map((item) => {
              const selected = style.effectiveEcc === item.level;
              const disabled = isEccLocked && item.level !== 'H';
              return (
                <button
                  key={item.level}
                  type="button"
                  disabled={disabled}
                  onClick={() => update({ errorCorrection: item.level })}
                  className={`px-2 py-1.5 rounded-lg border text-center transition-colors ${
                    selected
                      ? 'border-[#3B82F6] bg-[#2563EB]/20 text-white'
                      : disabled
                        ? 'border-slate-800 bg-[#060911] text-slate-600 cursor-not-allowed'
                        : 'border-slate-800 bg-[#060911] text-slate-300 hover:border-slate-700 cursor-pointer'
                  }`}
                >
                  <div className="font-mono text-xs font-bold">{item.level}</div>
                  <div className="text-[10px] opacity-75">{item.pct}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Caption & Shop Watermark Tag */}
        <div className="pt-2 border-t border-slate-800 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-300 inline-flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[#60A5FA]" />
              Caption & Brand Watermark
            </span>
            <button
              type="button"
              onClick={() => update({ showCaption: !style.showCaption })}
              className={`px-2.5 py-1 text-[11px] font-medium rounded-md border cursor-pointer ${
                style.showCaption
                  ? 'bg-[#2563EB] text-white border-[#2563EB]'
                  : 'bg-[#060911] text-slate-400 border-slate-800'
              }`}
            >
              {style.showCaption ? 'Caption On' : 'Caption Off'}
            </button>
          </div>
          {style.showCaption && (
            <input
              type="text"
              value={customization.captionText ?? ''}
              onChange={(e) => update({ captionText: e.target.value })}
              placeholder={defaultCaption || slug}
              className="w-full px-3 py-1.5 text-xs bg-[#060911] border border-slate-800 rounded-lg text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-[#3B82F6]"
            />
          )}
          <input
            type="text"
            value={customization.watermarkTag ?? ''}
            onChange={(e) => update({ watermarkTag: e.target.value })}
            placeholder="Optional Shop Watermark Tag (e.g., LUXE BREW · MUMBAI)"
            className="w-full px-3 py-1.5 text-xs font-mono bg-[#060911] border border-slate-800 rounded-lg text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-[#3B82F6]"
          />
        </div>
      </div>
    </div>
  );
};
