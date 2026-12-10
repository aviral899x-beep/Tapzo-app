import React, { useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Palette,
  RotateCcw,
  ShieldCheck,
  Sliders,
  Sparkles,
  Tag,
} from 'lucide-react';
import {
  CardTheme,
  SmartProfileNicheHighlights,
  SmartProfileThemeConfig,
  SmartThemeButtonRadius,
  SmartThemeButtonStyle,
  SmartThemeLayoutMood,
} from '../types/qr';
import {
  createThemeConfigFromPreset,
  getContrastRatio,
  getSmartProfilePresetMeta,
  normalizeCardTheme,
  normalizeHexColor,
  SMART_PROFILE_THEME_PRESETS,
} from '../utils/smartProfileThemes';

interface SmartThemeCustomizerProps {
  cardTheme: CardTheme;
  smartTheme?: SmartProfileThemeConfig;
  nicheHighlights?: SmartProfileNicheHighlights;
  onChange: (next: {
    cardTheme: CardTheme;
    smartTheme: SmartProfileThemeConfig;
    nicheHighlights: SmartProfileNicheHighlights;
  }) => void;
  compact?: boolean;
}

const BUTTON_STYLES: Array<{ value: SmartThemeButtonStyle; label: string }> = [
  { value: 'solid', label: 'Filled' },
  { value: 'outline', label: 'Outline' },
  { value: 'soft', label: 'Soft Tint' },
];

const BUTTON_RADII: Array<{ value: SmartThemeButtonRadius; label: string }> = [
  { value: 'rounded', label: 'Rounded' },
  { value: 'sharp', label: 'Sharp' },
  { value: 'pill', label: 'Pill' },
];

const LAYOUT_MOODS: Array<{ value: SmartThemeLayoutMood; label: string }> = [
  { value: 'sleek', label: 'Sleek' },
  { value: 'bold', label: 'Bold' },
  { value: 'minimal', label: 'Minimal' },
];

export const SmartThemeCustomizer: React.FC<SmartThemeCustomizerProps> = ({
  cardTheme,
  smartTheme,
  nicheHighlights,
  onChange,
  compact = false,
}) => {
  const activePresetId = normalizeCardTheme(smartTheme?.presetId || cardTheme || 'obsidian');
  const activePreset = useMemo(() => getSmartProfilePresetMeta(activePresetId), [activePresetId]);

  const resolvedConfig: SmartProfileThemeConfig = useMemo(() => {
    const base = createThemeConfigFromPreset(activePresetId);
    return {
      ...base,
      ...(smartTheme || {}),
      presetId: activePresetId,
      primaryAccent: normalizeHexColor(smartTheme?.primaryAccent, base.primaryAccent || '#2563EB'),
      pageBackground: normalizeHexColor(
        smartTheme?.pageBackground,
        base.pageBackground || '#060911'
      ),
      cardSurface: normalizeHexColor(smartTheme?.cardSurface, base.cardSurface || '#111827'),
      headerStart: normalizeHexColor(smartTheme?.headerStart, base.headerStart || '#060911'),
      headerEnd: normalizeHexColor(smartTheme?.headerEnd, base.headerEnd || '#1D4ED8'),
      textColor: normalizeHexColor(smartTheme?.textColor, base.textColor || '#F8FAFC'),
      buttonStyle: smartTheme?.buttonStyle || base.buttonStyle || 'solid',
      buttonRadius: smartTheme?.buttonRadius || base.buttonRadius || 'rounded',
      layoutMood: smartTheme?.layoutMood || base.layoutMood || 'sleek',
    };
  }, [activePresetId, smartTheme]);

  const currentHighlights: SmartProfileNicheHighlights = nicheHighlights || {};
  const hasAnyHighlight = Boolean(
    currentHighlights.tagline ||
      currentHighlights.categories ||
      currentHighlights.offerOrHighlight ||
      currentHighlights.timings ||
      currentHighlights.ctaLabel
  );

  const [showColorStudio, setShowColorStudio] = useState(
    () => activePresetId === 'custom' || Boolean(smartTheme?.customMode)
  );
  const [showNicheFields, setShowNicheFields] = useState(
    () => activePresetId !== 'obsidian' || hasAnyHighlight
  );

  const selectablePresets = useMemo(
    () => SMART_PROFILE_THEME_PRESETS.filter((preset) => preset.isSelectablePreset),
    []
  );

  const contrastRatio = useMemo(
    () =>
      getContrastRatio(
        resolvedConfig.cardSurface || '#111827',
        resolvedConfig.textColor || '#F8FAFC'
      ),
    [resolvedConfig.cardSurface, resolvedConfig.textColor]
  );

  const handleSelectPreset = (presetId: CardTheme) => {
    const nextConfig = createThemeConfigFromPreset(
      presetId,
      presetId === 'custom' ? resolvedConfig : undefined
    );
    if (presetId === 'custom') {
      setShowColorStudio(true);
    }
    if (presetId !== 'obsidian' && presetId !== 'royal-blue') {
      setShowNicheFields(true);
    }
    onChange({
      cardTheme: presetId,
      smartTheme: nextConfig,
      nicheHighlights: currentHighlights,
    });
  };

  const updateThemeField = <K extends keyof SmartProfileThemeConfig>(
    key: K,
    value: SmartProfileThemeConfig[K]
  ) => {
    const nextConfig: SmartProfileThemeConfig = {
      ...resolvedConfig,
      [key]: value,
      customMode: true,
    };
    onChange({
      cardTheme: activePresetId,
      smartTheme: nextConfig,
      nicheHighlights: currentHighlights,
    });
  };

  const updateHighlightField = (key: keyof SmartProfileNicheHighlights, value: string) => {
    onChange({
      cardTheme: activePresetId,
      smartTheme: resolvedConfig,
      nicheHighlights: {
        ...currentHighlights,
        [key]: value,
      },
    });
  };

  const handleFillSampleHighlights = () => {
    const sample = activePreset.sampleHighlights;
    onChange({
      cardTheme: activePresetId,
      smartTheme: resolvedConfig,
      nicheHighlights: {
        tagline: sample.tagline || '',
        categories: sample.categories || '',
        offerOrHighlight: sample.offerOrHighlight || '',
        timings: sample.timings || '',
        ctaLabel: currentHighlights.ctaLabel || '',
      },
    });
    setShowNicheFields(true);
  };

  const handleClearHighlights = () => {
    onChange({
      cardTheme: activePresetId,
      smartTheme: resolvedConfig,
      nicheHighlights: {},
    });
  };

  const handleResetPresetColors = () => {
    const fresh = createThemeConfigFromPreset(activePresetId);
    onChange({
      cardTheme: activePresetId,
      smartTheme: fresh,
      nicheHighlights: currentHighlights,
    });
  };

  return (
    <div className="rounded-2xl border border-slate-800 bg-[#080C16] p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-[#2563EB]/20 border border-blue-500/35 text-[#60A5FA] flex items-center justify-center shrink-0">
            <Palette className="w-3.5 h-3.5" />
          </div>
          <div>
            <div className="text-xs font-semibold text-white font-display">
              Smart Profile Theme & Niche Look
            </div>
            <div className="text-[11px] text-slate-400">
              Active: <span className="text-slate-200 font-medium">{activePreset.name}</span>
              {resolvedConfig.customMode && activePresetId !== 'custom' ? ' (Customized)' : ''}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowColorStudio((prev) => !prev)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-700 hover:border-blue-500/50 bg-[#0B0F19] text-[11px] font-medium text-slate-200 cursor-pointer"
        >
          <Sliders className="w-3.5 h-3.5 text-[#60A5FA]" />
          {showColorStudio ? 'Hide Custom Colors' : 'Customize Colors & Style'}
          {showColorStudio ? (
            <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
          )}
        </button>
      </div>

      {/* Niche Preset Swatches */}
      <div
        className={`grid gap-2 ${
          compact ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-5'
        }`}
      >
        {selectablePresets.map((preset) => {
          const selected = activePresetId === preset.id;
          const d = preset.defaults;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => handleSelectPreset(preset.id)}
              className={`group relative text-left rounded-xl p-2.5 border transition-all cursor-pointer min-h-[68px] flex flex-col justify-between ${
                selected
                  ? 'border-[#3B82F6] bg-[#111827] ring-1 ring-blue-500/40 shadow-md shadow-blue-950/40'
                  : 'border-slate-800 bg-[#0B0F19] hover:border-slate-600'
              }`}
            >
              <div className="flex items-center justify-between gap-1.5 w-full mb-2">
                <div
                  className="h-3.5 flex-1 rounded-md border border-white/15 overflow-hidden flex items-center"
                  style={{
                    background: `linear-gradient(135deg, ${d.headerStart}, ${d.headerEnd})`,
                  }}
                >
                  <span
                    className="w-2.5 h-full shrink-0"
                    style={{ backgroundColor: d.primaryAccent }}
                  />
                  <span
                    className="w-2.5 h-full shrink-0 ml-auto border-l border-white/10"
                    style={{ backgroundColor: d.cardSurface }}
                  />
                </div>
                {selected && (
                  <span className="w-4 h-4 rounded-full bg-[#2563EB] text-white flex items-center justify-center shrink-0">
                    <Check className="w-2.5 h-2.5" />
                  </span>
                )}
              </div>

              <div>
                <div className="text-[11px] font-semibold text-white leading-tight line-clamp-1">
                  {preset.name}
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5 line-clamp-1">
                  {preset.nicheLabel}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Custom Colors, Button Style & Layout Mood */}
      {showColorStudio && (
        <div className="pt-3 border-t border-slate-800 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-200">
              <ShieldCheck
                className={`w-3.5 h-3.5 ${
                  contrastRatio >= 4.5 ? 'text-emerald-400' : 'text-amber-400'
                }`}
              />
              <span>
                Contrast Check:{' '}
                <strong className="font-mono text-white">{contrastRatio.toFixed(1)}:1</strong>
              </span>
              {contrastRatio < 4.5 && (
                <span className="text-[11px] text-amber-300">
                  (Auto-contrast keeps card text readable)
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={handleResetPresetColors}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-[#60A5FA] hover:text-white cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              Reset to Preset Defaults
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {(
              [
                ['primaryAccent', 'Accent Color'],
                ['pageBackground', 'Page Background'],
                ['cardSurface', 'Card Surface'],
                ['headerStart', 'Header Start'],
                ['headerEnd', 'Header End'],
                ['textColor', 'Text Color'],
              ] as const
            ).map(([fieldKey, label]) => {
              const colorVal = resolvedConfig[fieldKey] || '#2563EB';
              return (
                <div
                  key={fieldKey}
                  className="p-2 rounded-xl border border-slate-800 bg-[#060911] space-y-1.5"
                >
                  <div className="text-[11px] text-slate-400 font-medium">{label}</div>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      aria-label={label}
                      value={normalizeHexColor(colorVal, '#2563EB')}
                      onChange={(e) => updateThemeField(fieldKey, e.target.value.toUpperCase())}
                      className="w-8 h-8 rounded-lg border border-slate-700 bg-transparent cursor-pointer shrink-0 p-0"
                    />
                    <input
                      type="text"
                      value={colorVal}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (/^#[0-9a-fA-F]{0,6}$/.test(val) || val === '') {
                          updateThemeField(fieldKey, val.toUpperCase());
                        }
                      }}
                      onBlur={() =>
                        updateThemeField(
                          fieldKey,
                          normalizeHexColor(
                            resolvedConfig[fieldKey],
                            activePreset.defaults[fieldKey] || '#2563EB'
                          )
                        )
                      }
                      maxLength={7}
                      className="w-full min-w-0 px-2 py-1 text-xs font-mono bg-[#0B0F19] border border-slate-800 rounded-lg text-white focus:outline-none focus:border-[#3B82F6]"
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <div className="text-[11px] font-medium text-slate-400 mb-1.5">Button Style</div>
              <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#060911] border border-slate-800">
                {BUTTON_STYLES.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => updateThemeField('buttonStyle', opt.value)}
                    className={`py-1.5 px-2 text-[11px] font-medium rounded-lg transition-colors cursor-pointer ${
                      resolvedConfig.buttonStyle === opt.value
                        ? 'bg-[#2563EB] text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="text-[11px] font-medium text-slate-400 mb-1.5">Button Shape</div>
              <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#060911] border border-slate-800">
                {BUTTON_RADII.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => updateThemeField('buttonRadius', opt.value)}
                    className={`py-1.5 px-2 text-[11px] font-medium rounded-lg transition-colors cursor-pointer ${
                      resolvedConfig.buttonRadius === opt.value
                        ? 'bg-[#2563EB] text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="text-[11px] font-medium text-slate-400 mb-1.5">Layout Mood</div>
              <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#060911] border border-slate-800">
                {LAYOUT_MOODS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => updateThemeField('layoutMood', opt.value)}
                    className={`py-1.5 px-2 text-[11px] font-medium rounded-lg transition-colors cursor-pointer ${
                      resolvedConfig.layoutMood === opt.value
                        ? 'bg-[#2563EB] text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Optional Niche Storefront / Clinic / Business Highlights */}
      <div className="pt-3 border-t border-slate-800 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setShowNicheFields((prev) => !prev)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-200 hover:text-white cursor-pointer"
          >
            <Tag className="w-3.5 h-3.5 text-[#60A5FA]" />
            Niche Store / Business Highlights
            <span className="text-[11px] text-slate-500 font-normal">(Optional)</span>
            {showNicheFields ? (
              <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
            )}
          </button>

          <div className="flex items-center gap-2">
            {hasAnyHighlight && (
              <button
                type="button"
                onClick={handleClearHighlights}
                className="text-[11px] text-slate-400 hover:text-rose-300 cursor-pointer"
              >
                Clear
              </button>
            )}
            <button
              type="button"
              onClick={handleFillSampleHighlights}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#2563EB]/15 hover:bg-[#2563EB]/25 border border-blue-500/30 text-[11px] font-medium text-[#60A5FA] cursor-pointer"
            >
              <Sparkles className="w-3 h-3" />
              Use {activePreset.nicheLabel} Sample
            </button>
          </div>
        </div>

        {showNicheFields && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-300 mb-1">
                Tagline / Subtitle
              </label>
              <input
                type="text"
                value={currentHighlights.tagline || ''}
                onChange={(e) => updateHighlightField('tagline', e.target.value)}
                placeholder={activePreset.sampleHighlights.taglinePlaceholder}
                maxLength={120}
                className="w-full px-3 py-2 text-xs bg-[#060911] border border-slate-800 rounded-xl text-white placeholder:text-slate-500 focus:outline-none focus:border-[#3B82F6]"
              />
            </div>

            <div>
              <label className="flex items-center gap-1 text-[11px] font-medium text-slate-300 mb-1">
                <Clock className="w-3 h-3 text-[#60A5FA]" />
                Shop / Clinic Timings
              </label>
              <input
                type="text"
                value={currentHighlights.timings || ''}
                onChange={(e) => updateHighlightField('timings', e.target.value)}
                placeholder={activePreset.sampleHighlights.timingsPlaceholder}
                maxLength={120}
                className="w-full px-3 py-2 text-xs bg-[#060911] border border-slate-800 rounded-xl text-white placeholder:text-slate-500 focus:outline-none focus:border-[#3B82F6]"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-[11px] font-medium text-slate-300 mb-1">
                {activePreset.sampleHighlights.sectionHeading} (comma-separated)
              </label>
              <input
                type="text"
                value={currentHighlights.categories || ''}
                onChange={(e) => updateHighlightField('categories', e.target.value)}
                placeholder={activePreset.sampleHighlights.categoriesPlaceholder}
                maxLength={220}
                className="w-full px-3 py-2 text-xs bg-[#060911] border border-slate-800 rounded-xl text-white placeholder:text-slate-500 focus:outline-none focus:border-[#3B82F6]"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-[11px] font-medium text-slate-300 mb-1">
                Featured Offer / New Arrivals / Notice
              </label>
              <input
                type="text"
                value={currentHighlights.offerOrHighlight || ''}
                onChange={(e) => updateHighlightField('offerOrHighlight', e.target.value)}
                placeholder={activePreset.sampleHighlights.offerPlaceholder}
                maxLength={160}
                className="w-full px-3 py-2 text-xs bg-[#060911] border border-slate-800 rounded-xl text-white placeholder:text-slate-500 focus:outline-none focus:border-[#3B82F6]"
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
