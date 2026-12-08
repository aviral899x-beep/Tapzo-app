import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  ImagePlus,
  Loader2,
  QrCode,
  Save,
  Trash2,
  Type,
  Upload,
  X,
} from 'lucide-react';
import {
  BusinessCardFormData,
  BusinessCardShape,
  BusinessCardSide,
  CustomBusinessCardTemplate,
} from '../types/qr';
import {
  DEFAULT_BUSINESS_CARD_FORM,
  renderBusinessCardToDataUrl,
} from '../utils/businessCardTemplates';
import { readAndOptimizeCardImage } from '../utils/businessCardTemplateStorage';

interface CustomBusinessTemplateModalProps {
  initialTemplate?: CustomBusinessCardTemplate | null;
  previewForm?: BusinessCardFormData;
  onSave: (template: CustomBusinessCardTemplate) => Promise<void>;
  onClose: () => void;
}

function createDraftTemplate(
  initial?: CustomBusinessCardTemplate | null
): CustomBusinessCardTemplate {
  const now = new Date().toISOString();
  if (initial) {
    return { ...initial };
  }
  return {
    id: `biz_tpl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    name: '',
    shape: 'standard',
    frontImageDataUrl: '',
    backImageDataUrl: '',
    qrSide: 'back',
    qrXPct: 50,
    qrYPct: 48,
    qrSizePct: 44,
    qrFgColor: '#0F172A',
    qrBgColor: '#FFFFFF',
    includeQuietPad: true,
    includeSlugLabel: true,
    slugLabelColor: 'light',
    showTextOverlay: false,
    textXPct: 10,
    textYPct: 52,
    textColor: '#FFFFFF',
    textAlign: 'left',
    createdAt: now,
    updatedAt: now,
  };
}

export const CustomBusinessTemplateModal: React.FC<CustomBusinessTemplateModalProps> = ({
  initialTemplate,
  previewForm = DEFAULT_BUSINESS_CARD_FORM,
  onSave,
  onClose,
}) => {
  const [draft, setDraft] = useState<CustomBusinessCardTemplate>(() =>
    createDraftTemplate(initialTemplate)
  );
  const [previewSide, setPreviewSide] = useState<BusinessCardSide>(() =>
    initialTemplate?.qrSide || 'front'
  );
  const [previewDataUrl, setPreviewDataUrl] = useState<string>('');
  const [rendering, setRendering] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadingSide, setUploadingSide] = useState<BusinessCardSide | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setRendering(true);
    renderBusinessCardToDataUrl({
      template: { kind: 'custom', template: draft },
      shape: draft.shape,
      side: previewSide,
      mode: 'single',
      form: previewForm,
      qrValue: 'https://tapzo.in/q/tpz-demo01',
      slugLabel: '/q/tpz-demo01',
      includeSlugLabel: draft.includeSlugLabel,
      dpi: 150,
      includeBleed: false,
    })
      .then((res) => {
        if (active) setPreviewDataUrl(res.dataUrl);
      })
      .catch(() => {
        // Keep last preview frame
      })
      .finally(() => {
        if (active) setRendering(false);
      });

    return () => {
      active = false;
    };
  }, [draft, previewSide, previewForm]);

  const handleImageUpload = async (
    side: BusinessCardSide,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setError(null);
    setUploadingSide(side);
    try {
      const dataUrl = await readAndOptimizeCardImage(file, 1600);
      setDraft((prev) => ({
        ...prev,
        ...(side === 'front'
          ? { frontImageDataUrl: dataUrl }
          : { backImageDataUrl: dataUrl }),
      }));
      setPreviewSide(side);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to process template image.');
    } finally {
      setUploadingSide(null);
    }
  };

  const handleCanvasClickPlace = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const xPct = Math.max(8, Math.min(92, Math.round(((e.clientX - rect.left) / rect.width) * 100)));
    const yPct = Math.max(8, Math.min(92, Math.round(((e.clientY - rect.top) / rect.height) * 100)));

    if (previewSide === draft.qrSide) {
      setDraft((prev) => ({ ...prev, qrXPct: xPct, qrYPct: yPct }));
    } else if (previewSide === 'front' && draft.showTextOverlay) {
      setDraft((prev) => ({ ...prev, textXPct: xPct, textYPct: yPct }));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const cleanName = draft.name.trim();
    if (!cleanName) {
      setError('Enter a Template Name (e.g., "My Custom Gold PVC").');
      return;
    }
    if (!draft.frontImageDataUrl) {
      setError('Upload a Front Background Image (PNG or JPG) before saving.');
      return;
    }

    setSaving(true);
    try {
      await onSave({
        ...draft,
        name: cleanName,
        updatedAt: new Date().toISOString(),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save custom template.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80"
      role="dialog"
      aria-modal="true"
      aria-labelledby="custom-biz-template-title"
    >
      <div className="w-full max-w-5xl max-h-[92vh] bg-[#0B0F19] border border-slate-800 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between gap-4 shrink-0">
          <div>
            <h2
              id="custom-biz-template-title"
              className="text-base font-bold text-white font-display"
            >
              {initialTemplate ? 'Edit Custom Business Card Template' : 'Add Custom Business Card Template'}
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Upload your Canva or Photopea artwork, place your QR & text coordinates, and reuse it in Single or Bulk mode.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close template builder"
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Controls */}
          <div className="lg:col-span-6 space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-200 mb-1.5">
                  Template Name *
                </label>
                <input
                  type="text"
                  value={draft.name}
                  onChange={(e) => {
                    setDraft((prev) => ({ ...prev, name: e.target.value }));
                    if (error) setError(null);
                  }}
                  placeholder="e.g., My Custom Gold PVC"
                  maxLength={80}
                  className="w-full px-3.5 py-2.5 text-sm bg-[#060911] border border-slate-800 rounded-xl text-white placeholder:text-slate-500 focus:outline-none focus:border-[#3B82F6]"
                />
              </div>

              <div className="sm:col-span-2">
                <span className="block text-xs font-medium text-slate-200 mb-1.5">
                  Card Shape & Trim Size
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: 'standard', label: 'Standard 89 × 54 mm' },
                      { id: 'square', label: 'Square PVC 85 × 85 mm' },
                    ] as Array<{ id: BusinessCardShape; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setDraft((prev) => ({ ...prev, shape: opt.id }))}
                      className={`py-2 px-3 rounded-xl border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                        draft.shape === opt.id
                          ? 'bg-[#2563EB] border-[#3B82F6] text-white'
                          : 'bg-[#060911] border-slate-800 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Artwork Uploads */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-2 border-t border-slate-800/80">
              <div>
                <label className="block text-xs font-medium text-slate-200 mb-1.5">
                  Front Background (PNG/JPG) *
                </label>
                <label className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-[#060911] border border-dashed border-slate-700 hover:border-blue-500/60 text-xs font-medium text-slate-200 cursor-pointer">
                  {uploadingSide === 'front' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#60A5FA]" />
                  ) : (
                    <Upload className="w-3.5 h-3.5 text-[#60A5FA]" />
                  )}
                  <span>{draft.frontImageDataUrl ? 'Replace Front Image' : 'Upload Front'}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => handleImageUpload('front', e)}
                    className="hidden"
                  />
                </label>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-slate-200">
                    Back Background (Optional)
                  </label>
                  {draft.backImageDataUrl && (
                    <button
                      type="button"
                      onClick={() => setDraft((prev) => ({ ...prev, backImageDataUrl: '' }))}
                      className="text-[11px] text-rose-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      Clear
                    </button>
                  )}
                </div>
                <label className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-[#060911] border border-dashed border-slate-700 hover:border-blue-500/60 text-xs font-medium text-slate-200 cursor-pointer">
                  {uploadingSide === 'back' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#60A5FA]" />
                  ) : (
                    <ImagePlus className="w-3.5 h-3.5 text-[#60A5FA]" />
                  )}
                  <span>{draft.backImageDataUrl ? 'Replace Back Image' : 'Upload Back'}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => handleImageUpload('back', e)}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            {/* QR Position & Styling */}
            <div className="space-y-3 pt-2 border-t border-slate-800/80">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-white">
                  <QrCode className="w-3.5 h-3.5 text-[#60A5FA]" />
                  QR Code Placement & Colors
                </span>
                <div className="flex items-center gap-1 bg-[#060911] border border-slate-800 rounded-lg p-0.5">
                  {(['front', 'back'] as BusinessCardSide[]).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => {
                        setDraft((prev) => ({ ...prev, qrSide: s }));
                        setPreviewSide(s);
                      }}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold capitalize cursor-pointer ${
                        draft.qrSide === s
                          ? 'bg-[#2563EB] text-white'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      On {s}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <div className="flex justify-between text-[11px] text-slate-400 mb-1">
                    <span>QR X%</span>
                    <span className="font-mono text-white tabular-nums">{draft.qrXPct}%</span>
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={90}
                    value={draft.qrXPct}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, qrXPct: Number(e.target.value) }))
                    }
                    className="w-full accent-[#2563EB]"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[11px] text-slate-400 mb-1">
                    <span>QR Y%</span>
                    <span className="font-mono text-white tabular-nums">{draft.qrYPct}%</span>
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={90}
                    value={draft.qrYPct}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, qrYPct: Number(e.target.value) }))
                    }
                    className="w-full accent-[#2563EB]"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[11px] text-slate-400 mb-1">
                    <span>QR Size</span>
                    <span className="font-mono text-white tabular-nums">{draft.qrSizePct}%</span>
                  </div>
                  <input
                    type="range"
                    min={18}
                    max={68}
                    value={draft.qrSizePct}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, qrSizePct: Number(e.target.value) }))
                    }
                    className="w-full accent-[#2563EB]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 items-center">
                <label className="text-[11px] text-slate-300 flex items-center gap-2">
                  <input
                    type="color"
                    value={draft.qrFgColor}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, qrFgColor: e.target.value }))
                    }
                    className="w-7 h-7 rounded border border-slate-700 bg-transparent cursor-pointer"
                  />
                  <span>QR Ink</span>
                </label>

                <label className="text-[11px] text-slate-300 flex items-center gap-2">
                  <input
                    type="color"
                    value={draft.qrBgColor}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, qrBgColor: e.target.value }))
                    }
                    className="w-7 h-7 rounded border border-slate-700 bg-transparent cursor-pointer"
                  />
                  <span>QR Pad</span>
                </label>

                <label className="text-[11px] text-slate-300 flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.includeQuietPad}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, includeQuietPad: e.target.checked }))
                    }
                    className="rounded accent-[#2563EB]"
                  />
                  <span>Quiet Frame</span>
                </label>

                <label className="text-[11px] text-slate-300 flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.includeSlugLabel}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, includeSlugLabel: e.target.checked }))
                    }
                    className="rounded accent-[#2563EB]"
                  />
                  <span>Slug Label</span>
                </label>
              </div>
            </div>

            {/* Optional Text Overlay Controls */}
            <div className="space-y-3 pt-2 border-t border-slate-800/80">
              <div className="flex items-center justify-between">
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-white cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.showTextOverlay}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setDraft((prev) => ({ ...prev, showTextOverlay: checked }));
                      if (checked) setPreviewSide('front');
                    }}
                    className="rounded accent-[#2563EB]"
                  />
                  <Type className="w-3.5 h-3.5 text-[#60A5FA]" />
                  Overlay Card Details on Front (Name, Role, Company, Phone)
                </label>
              </div>

              {draft.showTextOverlay && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                  <div>
                    <div className="flex justify-between text-[11px] text-slate-400 mb-1">
                      <span>Text X%</span>
                      <span className="font-mono text-white tabular-nums">{draft.textXPct}%</span>
                    </div>
                    <input
                      type="range"
                      min={6}
                      max={94}
                      value={draft.textXPct}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, textXPct: Number(e.target.value) }))
                      }
                      className="w-full accent-[#2563EB]"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px] text-slate-400 mb-1">
                      <span>Text Y%</span>
                      <span className="font-mono text-white tabular-nums">{draft.textYPct}%</span>
                    </div>
                    <input
                      type="range"
                      min={12}
                      max={88}
                      value={draft.textYPct}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, textYPct: Number(e.target.value) }))
                      }
                      className="w-full accent-[#2563EB]"
                    />
                  </div>
                  <label className="text-[11px] text-slate-300 flex items-center gap-2">
                    <input
                      type="color"
                      value={draft.textColor}
                      onChange={(e) =>
                        setDraft((prev) => ({ ...prev, textColor: e.target.value }))
                      }
                      className="w-7 h-7 rounded border border-slate-700 bg-transparent cursor-pointer"
                    />
                    <span>Text Color</span>
                  </label>
                  <select
                    value={draft.textAlign}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        textAlign: e.target.value as 'left' | 'center' | 'right',
                      }))
                    }
                    className="px-2.5 py-1.5 rounded-lg bg-[#060911] border border-slate-800 text-xs text-white"
                  >
                    <option value="left">Align Left</option>
                    <option value="center">Align Center</option>
                    <option value="right">Align Right</option>
                  </select>
                </div>
              )}
            </div>

            {error && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/35 text-rose-300 text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}
          </div>

          {/* Right Live Preview */}
          <div className="lg:col-span-6 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <div className="text-xs font-medium text-slate-300">
                Live Template Preview ({draft.shape === 'square' ? '85 × 85 mm' : '89 × 54 mm'})
              </div>
              <div className="flex items-center gap-1 bg-[#060911] border border-slate-800 rounded-lg p-0.5">
                {(['front', 'back'] as BusinessCardSide[]).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setPreviewSide(s)}
                    className={`px-3 py-1 rounded-md text-xs font-semibold capitalize cursor-pointer ${
                      previewSide === s
                        ? 'bg-[#2563EB] text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {s} Side
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 min-h-[280px] rounded-2xl bg-[#060911] border border-slate-800 p-5 flex flex-col items-center justify-center">
              <div
                onClick={handleCanvasClickPlace}
                title={
                  previewSide === draft.qrSide
                    ? 'Click anywhere to reposition the QR code'
                    : previewSide === 'front' && draft.showTextOverlay
                      ? 'Click anywhere to reposition text overlay'
                      : 'Switch to QR side to reposition QR'
                }
                className={`relative rounded-xl overflow-hidden border border-slate-700/80 shadow-2xl cursor-crosshair ${
                  draft.shape === 'square' ? 'w-72 aspect-square' : 'w-full max-w-[440px] aspect-[89/54]'
                }`}
              >
                {previewDataUrl ? (
                  <img
                    src={previewDataUrl}
                    alt={`${previewSide} preview`}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-xs text-slate-500">
                    Rendering preview...
                  </div>
                )}
                {rendering && (
                  <div className="absolute top-2 right-2 px-2 py-1 rounded bg-black/70 text-[10px] text-blue-200 flex items-center gap-1">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    Updating
                  </div>
                )}
              </div>

              <p className="text-[11px] text-slate-500 mt-3 text-center">
                {previewSide === draft.qrSide
                  ? 'Tip: Click anywhere on the card above to snap the QR code to that spot.'
                  : draft.showTextOverlay && previewSide === 'front'
                    ? 'Tip: Click anywhere on the front card above to move the text block.'
                    : 'Upload your Canva/Photopea PNG or JPG artwork on the left.'}
              </p>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 rounded-xl border border-slate-700 text-xs font-semibold text-slate-300 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold shadow-lg shadow-blue-600/25 cursor-pointer disabled:opacity-60"
              >
                {saving ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Saving Template...
                  </>
                ) : (
                  <>
                    {initialTemplate ? <Check className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
                    Save to My Custom Templates
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
