import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Archive,
  Check,
  CreditCard,
  Download,
  Edit3,
  FileDown,
  FileText,
  Image as ImageIcon,
  Layers,
  Link2,
  Loader2,
  Plus,
  QrCode,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { CustomBusinessTemplateModal } from '../components/CustomBusinessTemplateModal';
import { SlugReferenceSheet } from '../components/SlugReferenceSheet';
import { DEFAULT_CUSTOMIZATION, isQrUnclaimedOrUnassigned, qrService } from '../services/qrService';
import {
  AppSettings,
  BuiltInBusinessCardTemplate,
  BuiltInBusinessCardTemplateId,
  BusinessCardFormData,
  BusinessCardShape,
  BusinessCardSide,
  CardBillingType,
  CustomBusinessCardTemplate,
  DynamicQR,
  QRBatch,
  QRCustomization,
  QRMode,
} from '../types/qr';
import {
  BUILTIN_BUSINESS_CARD_TEMPLATES,
  dataUrlToUint8Array,
  DEFAULT_BUSINESS_CARD_FORM,
  exportBulkBusinessCardsPdf,
  exportSingleBusinessCardPdf,
  renderBusinessCardToDataUrl,
} from '../utils/businessCardTemplates';
import {
  deleteCustomBusinessCardTemplate,
  listCustomBusinessCardTemplates,
  readAndOptimizeCardImage,
  saveCustomBusinessCardTemplate,
} from '../utils/businessCardTemplateStorage';
import { downloadSlugReferencePdf } from '../utils/slugSheetPdf';
import { formatWebUrlInput, validateUrl } from '../utils/validation';
import { createZipBlob, triggerBlobDownload } from '../utils/zipExport';

interface BusinessCardStudioViewProps {
  qrs: DynamicQR[];
  settings: AppSettings;
  onGenerateBulkBatch: (params: {
    batchName: string;
    count: number;
    defaultMode: QRMode;
    customization: QRCustomization;
    cardType?: CardBillingType;
    note?: string;
  }) => Promise<{ batch: QRBatch; createdQrs: DynamicQR[] } | null>;
  onUpdateNote: (id: string, note: string) => Promise<void>;
}

const ACCENT_PRESETS = [
  '#2563EB',
  '#D4AF37',
  '#0F766E',
  '#BE185D',
  '#D97706',
  '#EA580C',
  '#38BDF8',
  '#0F172A',
];

const BULK_PRESET_COUNTS = [5, 10, 20, 50];

export const BusinessCardStudioView: React.FC<BusinessCardStudioViewProps> = ({
  qrs,
  settings,
  onGenerateBulkBatch,
  onUpdateNote,
}) => {
  const [studioMode, setStudioMode] = useState<'single' | 'bulk'>('single');
  const [templateTab, setTemplateTab] = useState<'builtin' | 'custom'>('builtin');
  const [selectedBuiltInId, setSelectedBuiltInId] =
    useState<BuiltInBusinessCardTemplateId>('minimal-white');
  const [customTemplates, setCustomTemplates] = useState<CustomBusinessCardTemplate[]>([]);
  const [selectedCustomId, setSelectedCustomId] = useState<string | null>(null);

  const [shape, setShape] = useState<BusinessCardShape>('standard');
  const [previewSide, setPreviewSide] = useState<BusinessCardSide>('front');

  const [templateModalOpen, setTemplateModalOpen] = useState(false);
  const [editingCustomTemplate, setEditingCustomTemplate] =
    useState<CustomBusinessCardTemplate | null>(null);

  // Mode A: Single Card Form & QR Link
  const [form, setForm] = useState<BusinessCardFormData>(() => ({
    ...DEFAULT_BUSINESS_CARD_FORM,
  }));
  const [qrSourceType, setQrSourceType] = useState<'slug' | 'custom'>(() =>
    qrs.length > 0 ? 'slug' : 'custom'
  );
  const [selectedQrId, setSelectedQrId] = useState<string>(() => qrs[0]?.id || '');
  const [slugSearch, setSlugSearch] = useState('');
  const [customQrUrl, setCustomQrUrl] = useState('https://tapzo.in');
  const [includeSlugLabelSingle, setIncludeSlugLabelSingle] = useState(true);

  // Single Live Canvas Previews
  const [frontPreviewUrl, setFrontPreviewUrl] = useState('');
  const [backPreviewUrl, setBackPreviewUrl] = useState('');
  const [isRenderingSingle, setIsRenderingSingle] = useState(false);
  const [exportingAction, setExportingAction] = useState<string | null>(null);
  const [singleNotice, setSingleNotice] = useState<string | null>(null);
  const [singleError, setSingleError] = useState<string | null>(null);

  // Mode B: Bulk Unassigned Business Cards State
  const [bulkBatchName, setBulkBatchName] = useState('');
  const [bulkNote, setBulkNote] = useState('');
  const [bulkBrandLabel, setBulkBrandLabel] = useState(
    () => settings.organizationName || 'TAPZO SMART CARD'
  );
  const [bulkCount, setBulkCount] = useState(10);
  const [bulkCardType, setBulkCardType] = useState<CardBillingType>('SUBSCRIPTION');
  const [bulkDefaultMode, setBulkDefaultMode] = useState<QRMode>('SMART_PROFILE');
  const [bulkIncludeSlugLabel, setBulkIncludeSlugLabel] = useState(true);
  const [isGeneratingBulk, setIsGeneratingBulk] = useState(false);
  const [bulkError, setBulkError] = useState<string | null>(null);
  const [generatedBatchName, setGeneratedBatchName] = useState('');
  const [generatedBulkQrs, setGeneratedBulkQrs] = useState<DynamicQR[]>([]);
  const [bulkPreviews, setBulkPreviews] = useState<
    Record<string, { front: string; back: string }>
  >({});
  const [bulkProgress, setBulkProgress] = useState<{ done: number; total: number } | null>(
    null
  );
  const [showBulkSlugSheet, setShowBulkSlugSheet] = useState(false);

  useEffect(() => {
    listCustomBusinessCardTemplates()
      .then((items) => {
        setCustomTemplates(items);
      })
      .catch(() => {
        // Ignore storage read fallback errors
      });
  }, []);

  useEffect(() => {
    if (qrSourceType === 'slug' && !selectedQrId && qrs.length > 0) {
      setSelectedQrId(qrs[0].id);
    }
  }, [qrs, qrSourceType, selectedQrId]);

  const activeCustomTemplate = useMemo(
    () =>
      templateTab === 'custom' && selectedCustomId
        ? customTemplates.find((t) => t.id === selectedCustomId) || null
        : null,
    [templateTab, selectedCustomId, customTemplates]
  );

  const activeBuiltInTemplate: BuiltInBusinessCardTemplate = useMemo(
    () =>
      BUILTIN_BUSINESS_CARD_TEMPLATES.find((t) => t.id === selectedBuiltInId) ||
      BUILTIN_BUSINESS_CARD_TEMPLATES[0],
    [selectedBuiltInId]
  );

  const activeRenderTemplate = useMemo(
    () =>
      activeCustomTemplate
        ? ({ kind: 'custom', template: activeCustomTemplate } as const)
        : ({ kind: 'builtin', template: activeBuiltInTemplate } as const),
    [activeCustomTemplate, activeBuiltInTemplate]
  );

  const filteredSlugQrs = useMemo(() => {
    const q = slugSearch.trim().toLowerCase();
    if (!q) return qrs.slice(0, 50);
    return qrs
      .filter((item) =>
        [item.slug, item.title, item.clientName, item.note || '']
          .join(' ')
          .toLowerCase()
          .includes(q)
      )
      .slice(0, 50);
  }, [qrs, slugSearch]);

  const selectedLinkedQr = useMemo(
    () => qrs.find((q) => q.id === selectedQrId) || null,
    [qrs, selectedQrId]
  );

  const resolvedSingleQrValue = useMemo(() => {
    if (qrSourceType === 'slug' && selectedLinkedQr) {
      return qrService.getResolverUrl(selectedLinkedQr.slug, settings);
    }
    const formatted = formatWebUrlInput(customQrUrl);
    const check = validateUrl(formatted, ['https:', 'http:'], true);
    return check.valid && check.normalized ? check.normalized : 'https://tapzo.in';
  }, [qrSourceType, selectedLinkedQr, customQrUrl, settings]);

  const resolvedSingleSlugLabel = useMemo(() => {
    if (qrSourceType === 'slug' && selectedLinkedQr) {
      return `/q/${selectedLinkedQr.slug}`;
    }
    return undefined;
  }, [qrSourceType, selectedLinkedQr]);

  // Render live Front & Back previews in Single Mode
  useEffect(() => {
    if (studioMode !== 'single') return;
    let active = true;
    setIsRenderingSingle(true);

    Promise.all([
      renderBusinessCardToDataUrl({
        template: activeRenderTemplate,
        shape,
        side: 'front',
        mode: 'single',
        form,
        qrValue: resolvedSingleQrValue,
        slugLabel: resolvedSingleSlugLabel,
        includeSlugLabel: includeSlugLabelSingle,
        dpi: 160,
        includeBleed: false,
      }),
      renderBusinessCardToDataUrl({
        template: activeRenderTemplate,
        shape,
        side: 'back',
        mode: 'single',
        form,
        qrValue: resolvedSingleQrValue,
        slugLabel: resolvedSingleSlugLabel,
        includeSlugLabel: includeSlugLabelSingle,
        dpi: 160,
        includeBleed: false,
      }),
    ])
      .then(([frontRes, backRes]) => {
        if (!active) return;
        setFrontPreviewUrl(frontRes.dataUrl);
        setBackPreviewUrl(backRes.dataUrl);
      })
      .catch(() => {
        // Keep last valid preview
      })
      .finally(() => {
        if (active) setIsRenderingSingle(false);
      });

    return () => {
      active = false;
    };
  }, [
    studioMode,
    activeRenderTemplate,
    shape,
    form,
    resolvedSingleQrValue,
    resolvedSingleSlugLabel,
    includeSlugLabelSingle,
  ]);

  // Render live previews for Generated Bulk Batch (first 12 cards for instant visual check)
  useEffect(() => {
    if (studioMode !== 'bulk' || generatedBulkQrs.length === 0) {
      setBulkPreviews({});
      return;
    }
    let active = true;
    const sample = generatedBulkQrs.slice(0, 12);

    (async () => {
      const next: Record<string, { front: string; back: string }> = {};
      for (const card of sample) {
        if (!active) return;
        const resolverUrl = qrService.getResolverUrl(card.slug, settings);
        const [frontRes, backRes] = await Promise.all([
          renderBusinessCardToDataUrl({
            template: activeRenderTemplate,
            shape,
            side: 'front',
            mode: 'bulk-unassigned',
            form,
            qrValue: resolverUrl,
            slugLabel: `/q/${card.slug}`,
            includeSlugLabel: bulkIncludeSlugLabel,
            bulkBrandLabel,
            dpi: 140,
            includeBleed: false,
          }),
          renderBusinessCardToDataUrl({
            template: activeRenderTemplate,
            shape,
            side: 'back',
            mode: 'bulk-unassigned',
            form,
            qrValue: resolverUrl,
            slugLabel: `/q/${card.slug}`,
            includeSlugLabel: bulkIncludeSlugLabel,
            bulkBrandLabel,
            dpi: 140,
            includeBleed: false,
          }),
        ]);
        next[card.id] = { front: frontRes.dataUrl, back: backRes.dataUrl };
      }
      if (active) setBulkPreviews(next);
    })();

    return () => {
      active = false;
    };
  }, [
    studioMode,
    generatedBulkQrs,
    activeRenderTemplate,
    shape,
    form,
    bulkIncludeSlugLabel,
    bulkBrandLabel,
    settings,
  ]);

  const handleSelectBuiltIn = (tpl: BuiltInBusinessCardTemplate) => {
    setTemplateTab('builtin');
    setSelectedBuiltInId(tpl.id);
    setSelectedCustomId(null);
    setShape(tpl.defaultShape);
    setForm((prev) => ({ ...prev, accentColor: tpl.defaultAccentColor }));
  };

  const handleSelectCustom = (tpl: CustomBusinessCardTemplate) => {
    setTemplateTab('custom');
    setSelectedCustomId(tpl.id);
    setShape(tpl.shape);
    setPreviewSide(tpl.qrSide);
  };

  const handleSaveCustomTemplate = async (tpl: CustomBusinessCardTemplate) => {
    const updatedList = await saveCustomBusinessCardTemplate(tpl);
    setCustomTemplates(updatedList);
    setTemplateTab('custom');
    setSelectedCustomId(tpl.id);
    setShape(tpl.shape);
    setPreviewSide(tpl.qrSide);
  };

  const handleDeleteCustomTemplate = async (id: string) => {
    const updatedList = await deleteCustomBusinessCardTemplate(id);
    setCustomTemplates(updatedList);
    if (selectedCustomId === id) {
      if (updatedList.length > 0) {
        setSelectedCustomId(updatedList[0].id);
      } else {
        setSelectedCustomId(null);
        setTemplateTab('builtin');
      }
    }
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setSingleError(null);
    try {
      const optimized = await readAndOptimizeCardImage(file, 800);
      setForm((prev) => ({ ...prev, logoDataUrl: optimized }));
    } catch (err) {
      setSingleError(err instanceof Error ? err.message : 'Unable to load logo image.');
    }
  };

  const handleDownloadSinglePng = async (side: BusinessCardSide) => {
    setSingleError(null);
    setSingleNotice(null);
    setExportingAction(`png-${side}`);
    try {
      const rendered = await renderBusinessCardToDataUrl({
        template: activeRenderTemplate,
        shape,
        side,
        mode: 'single',
        form,
        qrValue: resolvedSingleQrValue,
        slugLabel: resolvedSingleSlugLabel,
        includeSlugLabel: includeSlugLabelSingle,
        dpi: 300,
        includeBleed: false,
      });
      const baseSlug =
        (selectedLinkedQr && qrSourceType === 'slug' ? selectedLinkedQr.slug : '') ||
        form.fullName
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '') ||
        'tapzo-card';
      const a = document.createElement('a');
      a.href = rendered.dataUrl;
      a.download = `${baseSlug}-${shape}-${side}-300dpi.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setSingleNotice(
        `Downloaded ${side === 'front' ? 'Front' : 'Back'} PNG (${rendered.width}×${rendered.height}px @ 300 DPI).`
      );
    } catch (err) {
      setSingleError(err instanceof Error ? err.message : 'Failed to export PNG.');
    } finally {
      setExportingAction(null);
    }
  };

  const handleDownloadSinglePdf = async () => {
    setSingleError(null);
    setSingleNotice(null);
    setExportingAction('single-pdf');
    try {
      const baseSlug =
        (selectedLinkedQr && qrSourceType === 'slug' ? selectedLinkedQr.slug : '') ||
        form.fullName
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '') ||
        'tapzo-business-card';

      await exportSingleBusinessCardPdf({
        template: activeRenderTemplate,
        shape,
        form,
        qrValue: resolvedSingleQrValue,
        slugLabel: resolvedSingleSlugLabel,
        includeSlugLabel: includeSlugLabelSingle,
        fileName: `${baseSlug}-${shape}-print-300dpi.pdf`,
      });
      setSingleNotice('Downloaded Print-Ready Front & Back PDF (300 DPI with 3mm bleed & crop marks).');
    } catch (err) {
      setSingleError(err instanceof Error ? err.message : 'Failed to generate Print-Ready PDF.');
    } finally {
      setExportingAction(null);
    }
  };

  const handleGenerateBulkCards = async () => {
    if (isGeneratingBulk) return;
    setBulkError(null);

    const safeCount = Math.max(1, Math.min(100, Math.round(Number(bulkCount) || 1)));
    const batchTitle =
      bulkBatchName.trim() ||
      `${activeCustomTemplate ? activeCustomTemplate.name : activeBuiltInTemplate.name} — ${safeCount} Cards`;

    setIsGeneratingBulk(true);
    try {
      const result = await onGenerateBulkBatch({
        batchName: batchTitle,
        count: safeCount,
        defaultMode: bulkDefaultMode,
        cardType: bulkCardType,
        note: bulkNote.trim() || undefined,
        customization: {
          ...DEFAULT_CUSTOMIZATION,
          fgColor: activeCustomTemplate
            ? activeCustomTemplate.qrFgColor
            : activeBuiltInTemplate.qrFgColor,
          bgColor: activeCustomTemplate
            ? activeCustomTemplate.qrBgColor
            : activeBuiltInTemplate.qrBgColor,
          includePermanentSlug: bulkIncludeSlugLabel,
        },
      });
      if (!result) {
        setBulkError('Unable to create unassigned QR batch in Supabase. Please check connection.');
        return;
      }
      setGeneratedBatchName(result.batch.name);
      setGeneratedBulkQrs(result.createdQrs);
      setShowBulkSlugSheet(false);
    } catch (err) {
      setBulkError(
        err instanceof Error ? err.message : 'Failed to generate bulk business cards.'
      );
    } finally {
      setIsGeneratingBulk(false);
    }
  };

  const handleDownloadBulkPdf = async () => {
    if (generatedBulkQrs.length === 0) return;
    setBulkError(null);
    setExportingAction('bulk-pdf');
    setBulkProgress({ done: 0, total: generatedBulkQrs.length });
    try {
      const safeName =
        generatedBatchName
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '') || 'tapzo-bulk-cards';

      await exportBulkBusinessCardsPdf({
        template: activeRenderTemplate,
        shape,
        cards: generatedBulkQrs.map((q) => ({
          slug: q.slug,
          resolverUrl: qrService.getResolverUrl(q.slug, settings),
          label: q.title,
        })),
        form,
        includeSlugLabel: bulkIncludeSlugLabel,
        bulkBrandLabel,
        fileName: `${safeName}-${shape}-print-300dpi.pdf`,
        onProgress: (done, total) => setBulkProgress({ done, total }),
      });
    } catch (err) {
      setBulkError(err instanceof Error ? err.message : 'Failed to build bulk print PDF.');
    } finally {
      setExportingAction(null);
      setBulkProgress(null);
    }
  };

  const handleDownloadBulkZip = async () => {
    if (generatedBulkQrs.length === 0) return;
    setBulkError(null);
    setExportingAction('bulk-zip');
    setBulkProgress({ done: 0, total: generatedBulkQrs.length });
    try {
      const entries: Array<{ name: string; data: Uint8Array }> = [];
      for (let i = 0; i < generatedBulkQrs.length; i++) {
        const card = generatedBulkQrs[i];
        const resolverUrl = qrService.getResolverUrl(card.slug, settings);
        const prefix = `card-${String(i + 1).padStart(2, '0')}-${card.slug}`;

        const [frontRes, backRes] = await Promise.all([
          renderBusinessCardToDataUrl({
            template: activeRenderTemplate,
            shape,
            side: 'front',
            mode: 'bulk-unassigned',
            form,
            qrValue: resolverUrl,
            slugLabel: `/q/${card.slug}`,
            includeSlugLabel: bulkIncludeSlugLabel,
            bulkBrandLabel,
            dpi: 300,
            includeBleed: false,
          }),
          renderBusinessCardToDataUrl({
            template: activeRenderTemplate,
            shape,
            side: 'back',
            mode: 'bulk-unassigned',
            form,
            qrValue: resolverUrl,
            slugLabel: `/q/${card.slug}`,
            includeSlugLabel: bulkIncludeSlugLabel,
            bulkBrandLabel,
            dpi: 300,
            includeBleed: false,
          }),
        ]);

        entries.push({
          name: `${prefix}-front.png`,
          data: dataUrlToUint8Array(frontRes.dataUrl),
        });
        entries.push({
          name: `${prefix}-back.png`,
          data: dataUrlToUint8Array(backRes.dataUrl),
        });
        setBulkProgress({ done: i + 1, total: generatedBulkQrs.length });
      }

      const zipBlob = createZipBlob(entries);
      const safeName =
        generatedBatchName
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '') || 'tapzo-bulk-cards';
      triggerBlobDownload(zipBlob, `${safeName}-png-300dpi.zip`);
    } catch (err) {
      setBulkError(err instanceof Error ? err.message : 'Failed to create PNG ZIP archive.');
    } finally {
      setExportingAction(null);
      setBulkProgress(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Studio Header & Mode Switcher */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-slate-800">
        <div>
          <h1 className="text-2xl font-bold text-white font-display tracking-tight">
            Business Card Studio
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Design 300 DPI smart visiting & square PVC cards, upload Canva/Photopea templates, or mint bulk unassigned cards linked to Supabase.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <div className="inline-flex items-center p-1 rounded-xl bg-[#0B0F19] border border-slate-800">
            <button
              type="button"
              onClick={() => setStudioMode('single')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                studioMode === 'single'
                  ? 'bg-[#2563EB] text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <CreditCard className="w-3.5 h-3.5" />
              Single Card Editor
            </button>
            <button
              type="button"
              onClick={() => setStudioMode('bulk')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                studioMode === 'bulk'
                  ? 'bg-[#2563EB] text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              Bulk Unassigned Cards
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setEditingCustomTemplate(null);
              setTemplateModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#111827] hover:bg-[#1E293B] border border-blue-500/40 text-xs font-semibold text-white transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4 text-[#60A5FA]" />
            Add Custom Template
          </button>
        </div>
      </div>

      {/* Template Selector Section (Built-in vs My Custom Templates) */}
      <section className="bg-[#0B0F19] border border-slate-800 rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <div className="inline-flex items-center p-1 rounded-xl bg-[#060911] border border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setTemplateTab('builtin');
                  setSelectedCustomId(null);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  templateTab === 'builtin'
                    ? 'bg-[#2563EB] text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Built-in Templates ({BUILTIN_BUSINESS_CARD_TEMPLATES.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setTemplateTab('custom');
                  if (!selectedCustomId && customTemplates.length > 0) {
                    handleSelectCustom(customTemplates[0]);
                  }
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  templateTab === 'custom'
                    ? 'bg-[#2563EB] text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                My Custom Templates ({customTemplates.length})
              </button>
            </div>
          </div>

          {/* Shape & Trim Size Toggle */}
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#060911] border border-slate-800">
            <button
              type="button"
              onClick={() => setShape('standard')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                shape === 'standard'
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Standard 89 × 54 mm
            </button>
            <button
              type="button"
              onClick={() => setShape('square')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                shape === 'square'
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Square PVC 85 × 85 mm
            </button>
          </div>
        </div>

        {templateTab === 'builtin' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {BUILTIN_BUSINESS_CARD_TEMPLATES.map((tpl) => {
              const selected = templateTab === 'builtin' && selectedBuiltInId === tpl.id;
              return (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => handleSelectBuiltIn(tpl)}
                  className={`text-left p-3.5 rounded-xl border transition-colors cursor-pointer flex flex-col gap-2.5 ${
                    selected
                      ? 'bg-[#111827] border-[#3B82F6] ring-1 ring-[#3B82F6]/40'
                      : 'bg-[#060911] border-slate-800 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div
                      className="w-12 h-8 rounded-md border border-slate-700/80 flex items-center justify-end p-1 shrink-0"
                      style={{
                        background: `linear-gradient(135deg, ${tpl.previewBg} 0%, ${tpl.previewSecondary} 100%)`,
                      }}
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-sm"
                        style={{ backgroundColor: tpl.defaultAccentColor }}
                      />
                    </div>
                    {selected && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#60A5FA]">
                        <Check className="w-3.5 h-3.5" />
                        Selected
                      </span>
                    )}
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-white truncate">{tpl.name}</div>
                    <div className="text-[11px] text-slate-400 mt-0.5 truncate">
                      {tpl.niche} · {tpl.defaultShape === 'square' ? '85×85 mm' : '89×54 mm'}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        ) : customTemplates.length === 0 ? (
          <div className="rounded-xl bg-[#060911] border border-dashed border-slate-800 p-8 text-center space-y-3">
            <ImageIcon className="w-8 h-8 text-[#60A5FA] mx-auto" />
            <div>
              <h3 className="text-sm font-semibold text-white">No Custom Templates Saved Yet</h3>
              <p className="text-xs text-slate-400 mt-1 max-w-md mx-auto">
                Upload your Canva or Photopea card artwork (Front & Back), set QR and text coordinates once, and reuse it for single or bulk cards.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setEditingCustomTemplate(null);
                setTemplateModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-xs font-semibold text-white cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Custom Template
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {customTemplates.map((tpl) => {
              const selected = templateTab === 'custom' && selectedCustomId === tpl.id;
              return (
                <div
                  key={tpl.id}
                  className={`rounded-xl border p-3.5 flex flex-col gap-3 transition-colors ${
                    selected
                      ? 'bg-[#111827] border-[#3B82F6] ring-1 ring-[#3B82F6]/40'
                      : 'bg-[#060911] border-slate-800'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleSelectCustom(tpl)}
                    className="flex items-center gap-3 text-left cursor-pointer"
                  >
                    <img
                      src={tpl.frontImageDataUrl}
                      alt={tpl.name}
                      className="w-16 h-11 rounded-lg object-cover border border-slate-700 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold text-white truncate">{tpl.name}</div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        {tpl.shape === 'square' ? '85×85 mm' : '89×54 mm'} · QR on {tpl.qrSide}
                      </div>
                    </div>
                  </button>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800/80">
                    <button
                      type="button"
                      onClick={() => handleSelectCustom(tpl)}
                      className={`text-xs font-semibold cursor-pointer ${
                        selected ? 'text-[#60A5FA]' : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {selected ? 'Active Template' : 'Use Template'}
                    </button>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingCustomTemplate(tpl);
                          setTemplateModalOpen(true);
                        }}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                        aria-label={`Edit ${tpl.name}`}
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteCustomTemplate(tpl.id)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                        aria-label={`Delete ${tpl.name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {studioMode === 'single' ? (
        /* MODE A: SINGLE CUSTOM BUSINESS CARD EDITOR */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Inputs */}
          <div className="lg:col-span-6 bg-[#0B0F19] border border-slate-800 rounded-2xl p-5 space-y-5">
            <h2 className="text-base font-bold text-white font-display">
              Card Details & Destination Link
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Full Name
                </label>
                <input
                  type="text"
                  value={form.fullName}
                  onChange={(e) => setForm((p) => ({ ...p, fullName: e.target.value }))}
                  placeholder="Aarav Mehta"
                  maxLength={80}
                  className="w-full px-3.5 py-2 text-sm bg-[#060911] border border-slate-800 rounded-xl text-white focus:outline-none focus:border-[#3B82F6]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Designation / Role
                </label>
                <input
                  type="text"
                  value={form.designation}
                  onChange={(e) => setForm((p) => ({ ...p, designation: e.target.value }))}
                  placeholder="Founder & Director"
                  maxLength={80}
                  className="w-full px-3.5 py-2 text-sm bg-[#060911] border border-slate-800 rounded-xl text-white focus:outline-none focus:border-[#3B82F6]"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Business / Shop Name
                </label>
                <input
                  type="text"
                  value={form.company}
                  onChange={(e) => setForm((p) => ({ ...p, company: e.target.value }))}
                  placeholder="Mehta Studio & Advisors"
                  maxLength={90}
                  className="w-full px-3.5 py-2 text-sm bg-[#060911] border border-slate-800 rounded-xl text-white focus:outline-none focus:border-[#3B82F6]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Phone / WhatsApp
                </label>
                <input
                  type="text"
                  value={form.phone}
                  onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                  placeholder="+91 98201 44510"
                  maxLength={40}
                  className="w-full px-3.5 py-2 text-sm bg-[#060911] border border-slate-800 rounded-xl text-white font-mono focus:outline-none focus:border-[#3B82F6]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Email
                </label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                  placeholder="name@company.com"
                  maxLength={100}
                  className="w-full px-3.5 py-2 text-sm bg-[#060911] border border-slate-800 rounded-xl text-white focus:outline-none focus:border-[#3B82F6]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Website / Instagram
                </label>
                <input
                  type="text"
                  value={form.website}
                  onChange={(e) => setForm((p) => ({ ...p, website: e.target.value }))}
                  placeholder="https://mehtastudio.in"
                  maxLength={140}
                  className="w-full px-3.5 py-2 text-sm bg-[#060911] border border-slate-800 rounded-xl text-white focus:outline-none focus:border-[#3B82F6]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Address
                </label>
                <input
                  type="text"
                  value={form.address}
                  onChange={(e) => setForm((p) => ({ ...p, address: e.target.value }))}
                  placeholder="City, Street, Office No."
                  maxLength={140}
                  className="w-full px-3.5 py-2 text-sm bg-[#060911] border border-slate-800 rounded-xl text-white focus:outline-none focus:border-[#3B82F6]"
                />
              </div>
            </div>

            {/* Brand Accent Color & Logo Upload */}
            <div className="pt-3 border-t border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
              <div>
                <span className="block text-xs font-medium text-slate-300 mb-2">
                  Brand Accent Color
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="color"
                    value={form.accentColor}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, accentColor: e.target.value }))
                    }
                    className="w-8 h-8 rounded-lg border border-slate-700 bg-transparent cursor-pointer"
                  />
                  {ACCENT_PRESETS.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setForm((p) => ({ ...p, accentColor: hex }))}
                      aria-label={`Select accent color ${hex}`}
                      className={`w-6 h-6 rounded-md border cursor-pointer ${
                        form.accentColor.toLowerCase() === hex.toLowerCase()
                          ? 'border-white scale-110'
                          : 'border-slate-700'
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-medium text-slate-300">
                    Optional Brand Logo
                  </span>
                  {form.logoDataUrl && (
                    <button
                      type="button"
                      onClick={() => setForm((p) => ({ ...p, logoDataUrl: '' }))}
                      className="text-[11px] text-rose-400 hover:underline cursor-pointer"
                    >
                      Remove
                    </button>
                  )}
                </div>
                <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#060911] border border-slate-800 hover:border-blue-500/50 text-xs font-medium text-slate-200 cursor-pointer">
                  <Upload className="w-3.5 h-3.5 text-[#60A5FA]" />
                  <span>{form.logoDataUrl ? 'Change Logo' : 'Upload Logo (PNG/JPG)'}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleLogoUpload}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            {/* QR Destination Linker */}
            <div className="pt-3 border-t border-slate-800 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-white">
                  <Link2 className="w-3.5 h-3.5 text-[#60A5FA]" />
                  QR Code Destination
                </span>

                <div className="inline-flex p-0.5 rounded-lg bg-[#060911] border border-slate-800">
                  <button
                    type="button"
                    onClick={() => setQrSourceType('slug')}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                      qrSourceType === 'slug'
                        ? 'bg-[#2563EB] text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    TAPZO Slug (/q/:slug)
                  </button>
                  <button
                    type="button"
                    onClick={() => setQrSourceType('custom')}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                      qrSourceType === 'custom'
                        ? 'bg-[#2563EB] text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Custom URL
                  </button>
                </div>
              </div>

              {qrSourceType === 'slug' ? (
                <div className="space-y-2.5">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={slugSearch}
                      onChange={(e) => setSlugSearch(e.target.value)}
                      placeholder="Filter existing TAPZO cards by slug, title, or note..."
                      className="w-full pl-9 pr-3 py-2 text-xs bg-[#060911] border border-slate-800 rounded-xl text-white placeholder:text-slate-500 focus:outline-none focus:border-[#3B82F6]"
                    />
                  </div>

                  <select
                    value={selectedQrId}
                    onChange={(e) => setSelectedQrId(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-xs bg-[#060911] border border-slate-800 rounded-xl text-white font-mono focus:outline-none focus:border-[#3B82F6]"
                  >
                    {filteredSlugQrs.length === 0 ? (
                      <option value="">No matching TAPZO QR cards found</option>
                    ) : (
                      filteredSlugQrs.map((item) => (
                        <option key={item.id} value={item.id}>
                          /q/{item.slug} — {item.title} ({isQrUnclaimedOrUnassigned(item) ? 'Unclaimed' : 'Active'})
                        </option>
                      ))
                    )}
                  </select>

                  <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeSlugLabelSingle}
                      onChange={(e) => setIncludeSlugLabelSingle(e.target.checked)}
                      className="rounded accent-[#2563EB]"
                    />
                    <span>Show permanent slug label (`/q/:slug`) below QR code</span>
                  </label>
                </div>
              ) : (
                <div>
                  <input
                    type="text"
                    value={customQrUrl}
                    onChange={(e) => setCustomQrUrl(e.target.value)}
                    placeholder="https://yourwebsite.com"
                    className="w-full px-3.5 py-2.5 text-sm bg-[#060911] border border-slate-800 rounded-xl text-white font-mono focus:outline-none focus:border-[#3B82F6]"
                  />
                </div>
              )}

              <div className="text-[11px] text-slate-400 font-mono truncate">
                Encoded QR URL: <span className="text-[#60A5FA]">{resolvedSingleQrValue}</span>
              </div>
            </div>
          </div>

          {/* Right Column: Live Front/Back Preview & 300 DPI Exports */}
          <div className="lg:col-span-6 bg-[#0B0F19] border border-slate-800 rounded-2xl p-5 space-y-5 lg:sticky lg:top-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-white font-display">
                  Live Card Preview
                </h2>
                <p className="text-xs text-slate-400">
                  {shape === 'square'
                    ? 'Square PVC · 85 × 85 mm (1004 × 1004 px @ 300 DPI)'
                    : 'Standard Visiting Card · 89 × 54 mm (1051 × 638 px @ 300 DPI)'}
                </p>
              </div>

              <div className="inline-flex items-center p-1 rounded-xl bg-[#060911] border border-slate-800">
                {(['front', 'back'] as BusinessCardSide[]).map((side) => (
                  <button
                    key={side}
                    type="button"
                    onClick={() => setPreviewSide(side)}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold capitalize transition-colors cursor-pointer ${
                      previewSide === side
                        ? 'bg-[#2563EB] text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {side} Side
                  </button>
                ))}
              </div>
            </div>

            {/* Main Selected Side Preview */}
            <div className="rounded-2xl bg-[#060911] border border-slate-800 p-6 flex flex-col items-center justify-center min-h-[260px]">
              <div
                className={`relative rounded-xl overflow-hidden shadow-2xl border border-slate-700/70 ${
                  shape === 'square' ? 'w-72 aspect-square' : 'w-full max-w-[440px] aspect-[89/54]'
                }`}
              >
                {(previewSide === 'front' ? frontPreviewUrl : backPreviewUrl) ? (
                  <img
                    src={previewSide === 'front' ? frontPreviewUrl : backPreviewUrl}
                    alt={`Business card ${previewSide} preview`}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-xs text-slate-500">
                    Rendering card...
                  </div>
                )}
                {isRenderingSingle && (
                  <div className="absolute top-2.5 right-2.5 px-2 py-1 rounded bg-black/75 text-[10px] text-blue-200 flex items-center gap-1">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    Updating
                  </div>
                )}
              </div>

              {/* Miniature Front + Back Thumbnail Switcher */}
              <div className="grid grid-cols-2 gap-3 mt-5 w-full max-w-[400px]">
                {(['front', 'back'] as BusinessCardSide[]).map((side) => {
                  const thumb = side === 'front' ? frontPreviewUrl : backPreviewUrl;
                  return (
                    <button
                      key={side}
                      type="button"
                      onClick={() => setPreviewSide(side)}
                      className={`p-2 rounded-xl border text-left transition-colors cursor-pointer ${
                        previewSide === side
                          ? 'bg-[#111827] border-[#3B82F6]'
                          : 'bg-[#0B0F19] border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      <div className="text-[11px] font-semibold text-slate-300 capitalize mb-1.5">
                        {side} Side
                      </div>
                      <div
                        className={`rounded-lg overflow-hidden border border-slate-800 bg-[#060911] ${
                          shape === 'square' ? 'w-20 aspect-square mx-auto' : 'w-full aspect-[89/54]'
                        }`}
                      >
                        {thumb && (
                          <img src={thumb} alt={`${side} thumbnail`} className="w-full h-full object-cover" />
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {singleNotice && (
              <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-200 text-xs flex items-center gap-2">
                <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{singleNotice}</span>
              </div>
            )}

            {singleError && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/35 text-rose-300 text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>{singleError}</span>
              </div>
            )}

            {/* Export Action Buttons */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                disabled={Boolean(exportingAction)}
                onClick={() => void handleDownloadSinglePng('front')}
                className="inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-[#111827] hover:bg-[#1E293B] border border-slate-700 text-xs font-semibold text-white transition-colors cursor-pointer disabled:opacity-60"
              >
                {exportingAction === 'png-front' ? (
                  <Loader2 className="w-4 h-4 animate-spin text-[#60A5FA]" />
                ) : (
                  <Download className="w-4 h-4 text-[#60A5FA]" />
                )}
                Download Front PNG
              </button>

              <button
                type="button"
                disabled={Boolean(exportingAction)}
                onClick={() => void handleDownloadSinglePng('back')}
                className="inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-[#111827] hover:bg-[#1E293B] border border-slate-700 text-xs font-semibold text-white transition-colors cursor-pointer disabled:opacity-60"
              >
                {exportingAction === 'png-back' ? (
                  <Loader2 className="w-4 h-4 animate-spin text-[#60A5FA]" />
                ) : (
                  <Download className="w-4 h-4 text-[#60A5FA]" />
                )}
                Download Back PNG
              </button>

              <button
                type="button"
                disabled={Boolean(exportingAction)}
                onClick={() => void handleDownloadSinglePdf()}
                className="sm:col-span-2 inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-xs font-semibold text-white shadow-lg shadow-blue-600/25 transition-colors cursor-pointer disabled:opacity-60"
              >
                {exportingAction === 'single-pdf' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <FileDown className="w-4 h-4" />
                )}
                Download Print-Ready PDF (Front & Back · 300 DPI + Bleed/Crop Marks)
              </button>
            </div>
          </div>
        </div>
      ) : (
        /* MODE B: BULK UNASSIGNED BUSINESS CARDS GENERATOR */
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Bulk Batch Controls */}
            <div className="lg:col-span-5 bg-[#0B0F19] border border-slate-800 rounded-2xl p-5 space-y-4">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#60A5FA]" />
                <h2 className="text-base font-bold text-white font-display">
                  Mint Bulk Unassigned Business Cards
                </h2>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                Generates new unassigned QR records in Supabase with unique permanent <span className="font-mono text-slate-200">/q/:slug</span> URLs. Every physical card scans into the standard Sign-In → 4-digit PIN → Activate flow.
              </p>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Batch Quantity (1 – 100 Cards)
                </label>
                <div className="flex items-center gap-2 mb-2">
                  {BULK_PRESET_COUNTS.map((qty) => (
                    <button
                      key={qty}
                      type="button"
                      onClick={() => setBulkCount(qty)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold tabular-nums border cursor-pointer ${
                        bulkCount === qty
                          ? 'bg-[#2563EB] border-[#3B82F6] text-white'
                          : 'bg-[#060911] border-slate-800 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      {qty}
                    </button>
                  ))}
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={bulkCount}
                    onChange={(e) =>
                      setBulkCount(Math.max(1, Math.min(100, Number(e.target.value) || 1)))
                    }
                    className="w-24 px-3 py-1.5 rounded-lg bg-[#060911] border border-slate-800 text-xs text-white font-mono tabular-nums focus:outline-none focus:border-[#3B82F6]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Card Billing Type
                  </label>
                  <select
                    value={bulkCardType}
                    onChange={(e) => setBulkCardType(e.target.value as CardBillingType)}
                    className="w-full px-3 py-2 text-xs bg-[#060911] border border-slate-800 rounded-xl text-white focus:outline-none focus:border-[#3B82F6]"
                  >
                    <option value="SUBSCRIPTION">6-Month Subscription (Default)</option>
                    <option value="NON_SUBSCRIPTION">Non-Subscription (Permanent)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Default Activation Type
                  </label>
                  <select
                    value={bulkDefaultMode}
                    onChange={(e) => setBulkDefaultMode(e.target.value as QRMode)}
                    className="w-full px-3 py-2 text-xs bg-[#060911] border border-slate-800 rounded-xl text-white focus:outline-none focus:border-[#3B82F6]"
                  >
                    <option value="SMART_PROFILE">Smart Profile</option>
                    <option value="REDIRECT_URL">Direct Website URL</option>
                    <option value="WHATSAPP">WhatsApp Direct</option>
                    <option value="UPI_PAYMENT">UPI Payment</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Batch Name <span className="text-slate-500 font-normal">(Optional)</span>
                </label>
                <input
                  type="text"
                  value={bulkBatchName}
                  onChange={(e) => setBulkBatchName(e.target.value)}
                  placeholder="e.g., Luxury Gold PVC Deck — Dec"
                  maxLength={90}
                  className="w-full px-3.5 py-2 text-sm bg-[#060911] border border-slate-800 rounded-xl text-white placeholder:text-slate-500 focus:outline-none focus:border-[#3B82F6]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Card Front Brand Title{' '}
                  <span className="text-slate-500 font-normal">(For unassigned front layout)</span>
                </label>
                <input
                  type="text"
                  value={bulkBrandLabel}
                  onChange={(e) => setBulkBrandLabel(e.target.value)}
                  placeholder="TAPZO SMART CARD"
                  maxLength={60}
                  className="w-full px-3.5 py-2 text-sm bg-[#060911] border border-slate-800 rounded-xl text-white placeholder:text-slate-500 focus:outline-none focus:border-[#3B82F6]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Shop / Batch Note <span className="text-slate-500 font-normal">(Optional)</span>
                </label>
                <input
                  type="text"
                  value={bulkNote}
                  onChange={(e) => setBulkNote(e.target.value)}
                  placeholder="e.g., Printed for Bandra Retail Counter"
                  maxLength={200}
                  className="w-full px-3.5 py-2 text-sm bg-[#060911] border border-slate-800 rounded-xl text-white placeholder:text-slate-500 focus:outline-none focus:border-[#3B82F6]"
                />
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={bulkIncludeSlugLabel}
                  onChange={(e) => setBulkIncludeSlugLabel(e.target.checked)}
                  className="rounded accent-[#2563EB]"
                />
                <span>Print permanent slug (`/q/:slug`) cleanly below each QR code</span>
              </label>

              {bulkError && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/35 text-rose-300 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <span>{bulkError}</span>
                </div>
              )}

              <button
                type="button"
                disabled={isGeneratingBulk}
                onClick={() => void handleGenerateBulkCards()}
                className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-semibold shadow-lg shadow-blue-600/25 transition-colors cursor-pointer disabled:opacity-60"
              >
                {isGeneratingBulk ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Minting {bulkCount} Cards in Supabase...
                  </>
                ) : (
                  <>
                    <QrCode className="w-4 h-4" />
                    Generate Bulk Business Cards ({bulkCount})
                  </>
                )}
              </button>
            </div>

            {/* Bulk Output & Export Panel */}
            <div className="lg:col-span-7 bg-[#0B0F19] border border-slate-800 rounded-2xl p-5 space-y-5">
              {generatedBulkQrs.length === 0 ? (
                <div className="py-16 px-6 text-center space-y-3">
                  <CreditCard className="w-9 h-9 text-[#60A5FA] mx-auto" />
                  <h3 className="text-base font-bold text-white font-display">
                    Ready to Generate Your Bulk Card Deck
                  </h3>
                  <p className="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
                    Select any built-in niche template or your saved custom template above, set quantity & billing type on the left, and click{' '}
                    <strong className="text-white">Generate Bulk Business Cards</strong>.
                  </p>
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-800">
                    <div>
                      <h3 className="text-base font-bold text-white font-display">
                        {generatedBatchName}
                      </h3>
                      <p className="text-xs text-slate-400 mt-0.5 tabular-nums">
                        {generatedBulkQrs.length} unassigned cards minted in Supabase ·{' '}
                        {shape === 'square' ? 'Square 85×85 mm' : 'Standard 89×54 mm'}
                      </p>
                    </div>

                    <div className="inline-flex items-center p-1 rounded-xl bg-[#060911] border border-slate-800">
                      {(['front', 'back'] as BusinessCardSide[]).map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => setPreviewSide(s)}
                          className={`px-3 py-1 rounded-lg text-xs font-semibold capitalize cursor-pointer ${
                            previewSide === s
                              ? 'bg-[#2563EB] text-white'
                              : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          {s} Preview
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Export Buttons */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      disabled={Boolean(exportingAction)}
                      onClick={() => void handleDownloadBulkPdf()}
                      className="inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-xs font-semibold text-white shadow-lg shadow-blue-600/20 cursor-pointer disabled:opacity-60"
                    >
                      {exportingAction === 'bulk-pdf' ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <FileDown className="w-4 h-4" />
                      )}
                      {exportingAction === 'bulk-pdf' && bulkProgress
                        ? `Building PDF (${bulkProgress.done}/${bulkProgress.total})...`
                        : 'Download Bulk Print PDF (300 DPI + Bleed)'}
                    </button>

                    <button
                      type="button"
                      disabled={Boolean(exportingAction)}
                      onClick={() => void handleDownloadBulkZip()}
                      className="inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-[#111827] hover:bg-[#1E293B] border border-slate-700 text-xs font-semibold text-white cursor-pointer disabled:opacity-60"
                    >
                      {exportingAction === 'bulk-zip' ? (
                        <Loader2 className="w-4 h-4 animate-spin text-[#60A5FA]" />
                      ) : (
                        <Archive className="w-4 h-4 text-[#60A5FA]" />
                      )}
                      {exportingAction === 'bulk-zip' && bulkProgress
                        ? `Packing ZIP (${bulkProgress.done}/${bulkProgress.total})...`
                        : 'Download PNGs ZIP (Front & Back)'}
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowBulkSlugSheet((prev) => !prev)}
                      className="inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border border-slate-700 hover:border-blue-500/45 text-xs font-semibold text-slate-200 hover:text-white cursor-pointer"
                    >
                      <FileText className="w-4 h-4 text-[#60A5FA]" />
                      {showBulkSlugSheet ? 'Hide Slug Reference Sheet' : 'Open Slug Reference Sheet'}
                    </button>

                    <button
                      type="button"
                      onClick={() => downloadSlugReferencePdf(generatedBulkQrs.map((qr) => ({ qr })), settings)}
                      className="inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border border-slate-700 hover:border-blue-500/45 text-xs font-semibold text-slate-200 hover:text-white cursor-pointer"
                    >
                      <FileDown className="w-4 h-4 text-[#60A5FA]" />
                      Download Slug Sheet PDF
                    </button>
                  </div>

                  {/* Card Sample Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3.5 max-h-[440px] overflow-y-auto pr-1">
                    {generatedBulkQrs.slice(0, 12).map((card, idx) => {
                      const img = bulkPreviews[card.id]?.[previewSide];
                      return (
                        <div
                          key={card.id}
                          className="rounded-xl bg-[#060911] border border-slate-800 p-2.5 space-y-2"
                        >
                          <div
                            className={`rounded-lg overflow-hidden border border-slate-800 bg-[#0B0F19] ${
                              shape === 'square' ? 'aspect-square' : 'aspect-[89/54]'
                            }`}
                          >
                            {img ? (
                              <img
                                src={img}
                                alt={`Card #${idx + 1} ${previewSide}`}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-[11px] text-slate-500">
                                Rendering...
                              </div>
                            )}
                          </div>
                          <div className="flex items-center justify-between text-[11px] px-0.5">
                            <span className="font-mono text-[#60A5FA] font-semibold">
                              /q/{card.slug}
                            </span>
                            <span className="text-slate-400 tabular-nums">
                              #{String(idx + 1).padStart(2, '0')}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  {generatedBulkQrs.length > 12 && (
                    <p className="text-[11px] text-slate-400">
                      Showing first 12 card previews above. All {generatedBulkQrs.length} cards are included in PDF, ZIP, and Slug Reference exports.
                    </p>
                  )}
                </>
              )}
            </div>
          </div>

          {showBulkSlugSheet && generatedBulkQrs.length > 0 && (
            <SlugReferenceSheet
              qrs={generatedBulkQrs}
              settings={settings}
              onUpdateNote={onUpdateNote}
              title={`Slug Reference Sheet — ${generatedBatchName}`}
              subtitle="Track every unassigned business card slug minted in this batch."
            />
          )}
        </div>
      )}

      {templateModalOpen && (
        <CustomBusinessTemplateModal
          initialTemplate={editingCustomTemplate}
          previewForm={form}
          onSave={handleSaveCustomTemplate}
          onClose={() => {
            setTemplateModalOpen(false);
            setEditingCustomTemplate(null);
          }}
        />
      )}
    </div>
  );
};
