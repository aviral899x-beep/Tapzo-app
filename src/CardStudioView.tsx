import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookmarkPlus,
  Check,
  Crosshair,
  Download,
  FileDown,
  FolderOpen,
  ImagePlus,
  Loader2,
  Printer,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { generateId, qrService } from '../services/qrService';
import {
  AppSettings,
  CardTemplatePlacement,
  DynamicQR,
  QRMode,
  SavedCardTemplate,
} from '../types/qr';
import {
  DEFAULT_CARD_PLACEMENT,
  detectQrPlaceholderZone,
  downloadGeneratedCardsPdf,
  loadImageFromSrc,
  readAndValidateTemplateFile,
  renderCardsBatch,
  renderCardToCanvas,
  RenderedCardAsset,
  TemplateImageInfo,
} from '../utils/cardTemplateRenderer';
import {
  deleteCardTemplateRecord,
  listSavedCardTemplates,
  saveCardTemplateRecord,
} from '../utils/cardTemplateStorage';

interface CardStudioViewProps {
  qrs: DynamicQR[];
  settings: AppSettings;
  template: TemplateImageInfo | null;
  placement: CardTemplatePlacement;
  activeSavedTemplateId: string | null;
  generatedQrIds: string[];
  generatedBatchName: string;
  onTemplateChange: (next: TemplateImageInfo | null) => void;
  onPlacementChange: (next: CardTemplatePlacement) => void;
  onActiveSavedTemplateIdChange: (nextId: string | null) => void;
  onGeneratedDeckChange: (qrIds: string[], batchName: string) => void;
  onGenerateCardBatch: (params: {
    batchName: string;
    count: number;
    defaultMode: QRMode;
    note?: string;
    includeSlugLabel: boolean;
  }) => Promise<{ batchName: string; createdQrs: DynamicQR[] } | null>;
}

const PRESET_COUNTS = [5, 10, 25, 50] as const;

const MODE_OPTIONS: Array<{ value: QRMode; label: string }> = [
  { value: 'SMART_PROFILE', label: 'Smart Profile (Full Setup)' },
  { value: 'REDIRECT_URL', label: 'Direct Website URL' },
  { value: 'WHATSAPP', label: 'WhatsApp Direct' },
  { value: 'UPI_PAYMENT', label: 'UPI Payment' },
];

function suggestTemplateNameFromFile(fileName: string): string {
  const base = fileName.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').trim();
  return base ? base.slice(0, 60) : 'Custom Card Template';
}

export const CardStudioView: React.FC<CardStudioViewProps> = ({
  qrs,
  settings,
  template,
  placement,
  activeSavedTemplateId,
  generatedQrIds,
  generatedBatchName,
  onTemplateChange,
  onPlacementChange,
  onActiveSavedTemplateIdChange,
  onGeneratedDeckChange,
  onGenerateCardBatch,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const loadedTemplateImgRef = useRef<HTMLImageElement | null>(null);
  const isDraggingQrRef = useRef(false);

  const [savedTemplates, setSavedTemplates] = useState<SavedCardTemplate[]>([]);
  const [isLoadingTemplates, setIsLoadingTemplates] = useState(true);
  const [templateNameInput, setTemplateNameInput] = useState<string>('');
  const [isSavingTemplate, setIsSavingTemplate] = useState(false);
  const [templateSaveFeedback, setTemplateSaveFeedback] = useState<string | null>(null);
  const [templateLibraryError, setTemplateLibraryError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [isAnalyzingZone, setIsAnalyzingZone] = useState(false);
  const [zoneDetectionNote, setZoneDetectionNote] = useState<string>(
    'Upload a blank card template (PNG, JPG, or WEBP) or select a saved template.'
  );
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  // Batch generation inputs
  const [batchCount, setBatchCount] = useState<number>(10);
  const [defaultMode, setDefaultMode] = useState<QRMode>('SMART_PROFILE');
  const [batchName, setBatchName] = useState<string>(
    () =>
      generatedBatchName ||
      `Card Deck — ${new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`
  );
  const [batchNote, setBatchNote] = useState<string>('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [generateError, setGenerateError] = useState<string | null>(null);

  // Composited card images for the active generated batch
  const [renderedCards, setRenderedCards] = useState<RenderedCardAsset[]>([]);
  const [isRenderingCards, setIsRenderingCards] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  // Load saved templates on mount
  useEffect(() => {
    let active = true;
    listSavedCardTemplates()
      .then((items) => {
        if (!active) return;
        setSavedTemplates(items);
        if (activeSavedTemplateId) {
          const found = items.find((t) => t.id === activeSavedTemplateId);
          if (found) {
            setTemplateNameInput((prev) => prev || found.name);
          }
        }
      })
      .catch(() => {
        if (active) {
          setTemplateLibraryError('Unable to read saved card templates from browser storage.');
        }
      })
      .finally(() => {
        if (active) setIsLoadingTemplates(false);
      });

    return () => {
      active = false;
    };
  }, [activeSavedTemplateId]);

  // Keep templateNameInput populated only when restoring a session template on mount
  const initializedTemplateRef = useRef(false);
  useEffect(() => {
    if (initializedTemplateRef.current || !template) return;
    if (activeSavedTemplateId) {
      const match = savedTemplates.find((t) => t.id === activeSavedTemplateId);
      if (match) {
        setTemplateNameInput(match.name);
        initializedTemplateRef.current = true;
      }
    } else {
      setTemplateNameInput(suggestTemplateNameFromFile(template.fileName));
      initializedTemplateRef.current = true;
    }
  }, [template, activeSavedTemplateId, savedTemplates]);

  const activeSavedTemplate = useMemo(
    () =>
      activeSavedTemplateId
        ? savedTemplates.find((t) => t.id === activeSavedTemplateId) || null
        : null,
    [activeSavedTemplateId, savedTemplates]
  );

  const generatedQrs = useMemo(() => {
    if (generatedQrIds.length === 0) return [];
    const byId = new Map<string, DynamicQR>(qrs.map((q) => [q.id, q]));
    return generatedQrIds
      .map((id) => byId.get(id))
      .filter((item): item is DynamicQR => Boolean(item));
  }, [generatedQrIds, qrs]);

  const previewQr = generatedQrs[0];
  const previewSlug = previewQr?.slug || 'tpz-sample';
  const previewResolverUrl = previewQr
    ? qrService.getQrPayload(previewQr, settings)
    : qrService.getResolverUrl(previewSlug, settings);

  // Load template HTMLImageElement whenever template changes
  useEffect(() => {
    let cancelled = false;
    if (!template) {
      loadedTemplateImgRef.current = null;
      return;
    }

    loadImageFromSrc(template.dataUrl)
      .then((img) => {
        if (cancelled) return;
        loadedTemplateImgRef.current = img;
        if (previewCanvasRef.current) {
          renderCardToCanvas({
            canvas: previewCanvasRef.current,
            templateImg: img,
            resolverUrl: previewResolverUrl,
            slug: previewSlug,
            placement,
            maxOutputWidth: 1400,
          });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setUploadError('Unable to decode the selected template image.');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [template]);

  // Re-render live preview canvas whenever placement or sample QR updates
  useEffect(() => {
    const canvas = previewCanvasRef.current;
    const img = loadedTemplateImgRef.current;
    if (!canvas || !img) return;
    renderCardToCanvas({
      canvas,
      templateImg: img,
      resolverUrl: previewResolverUrl,
      slug: previewSlug,
      placement,
      maxOutputWidth: 1400,
    });
  }, [placement, previewResolverUrl, previewSlug, template]);

  // Re-composite generated digital card images cleanly whenever QRs, template, or placement change
  useEffect(() => {
    if (!template || generatedQrs.length === 0) {
      setRenderedCards([]);
      setIsRenderingCards(false);
      return;
    }

    let cancelled = false;
    setIsRenderingCards(true);

    const timer = window.setTimeout(() => {
      const cardInputs = generatedQrs.map((qr) => ({
        qrId: qr.id,
        slug: qr.slug,
        title: qr.title,
        note: qr.note,
        resolverUrl: qrService.getQrPayload(qr, settings),
      }));

      renderCardsBatch({
        templateDataUrl: template.dataUrl,
        cards: cardInputs,
        placement,
        maxOutputWidth: 1100,
      })
        .then((assets) => {
          if (!cancelled) {
            setRenderedCards(assets);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setGenerateError('Unable to composite card images on this template.');
          }
        })
        .finally(() => {
          if (!cancelled) {
            setIsRenderingCards(false);
          }
        });
    }, 120);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [template, generatedQrs, placement, settings]);

  const handleSelectSavedTemplate = (saved: SavedCardTemplate) => {
    setUploadError(null);
    setTemplateLibraryError(null);
    setTemplateSaveFeedback(null);
    setGenerateError(null);
    setConfirmDeleteId(null);

    onTemplateChange({
      dataUrl: saved.imageDataUrl,
      fileName: saved.fileName,
      width: saved.width,
      height: saved.height,
    });
    onPlacementChange({ ...saved.placement });
    onActiveSavedTemplateIdChange(saved.id);
    setTemplateNameInput(saved.name);
    if (saved.defaultMode) {
      setDefaultMode(saved.defaultMode);
    }
    setZoneDetectionNote(
      `Loaded saved template "${saved.name}" · X ${saved.placement.xPct}% · Y ${saved.placement.yPct}% · Scale ${saved.placement.scalePct}%`
    );
  };

  const handleSaveTemplate = async (mode: 'update' | 'new') => {
    if (!template) return;
    const cleanName = templateNameInput.trim();
    if (!cleanName) {
      setTemplateLibraryError('Please enter a name before saving this template.');
      return;
    }

    setTemplateLibraryError(null);
    setTemplateSaveFeedback(null);
    setIsSavingTemplate(true);

    try {
      const now = new Date().toISOString();
      const targetExisting = mode === 'update' ? activeSavedTemplate : null;
      const record: SavedCardTemplate = {
        id: targetExisting ? targetExisting.id : generateId('tpl'),
        name: cleanName.slice(0, 60),
        imageDataUrl: template.dataUrl,
        fileName: template.fileName,
        width: template.width,
        height: template.height,
        placement: { ...placement },
        defaultMode,
        createdAt: targetExisting ? targetExisting.createdAt : now,
        updatedAt: now,
      };

      const updatedList = await saveCardTemplateRecord(record);
      setSavedTemplates(updatedList);
      onActiveSavedTemplateIdChange(record.id);
      setTemplateNameInput(record.name);
      setTemplateSaveFeedback(
        targetExisting
          ? `Updated saved template "${record.name}".`
          : `Saved "${record.name}" to your template library.`
      );
    } catch (err) {
      setTemplateLibraryError(
        err instanceof Error ? err.message : 'Unable to save card template.'
      );
    } finally {
      setIsSavingTemplate(false);
    }
  };

  const handleDeleteSavedTemplate = async (id: string) => {
    setTemplateLibraryError(null);
    setTemplateSaveFeedback(null);
    try {
      const updatedList = await deleteCardTemplateRecord(id);
      setSavedTemplates(updatedList);
      setConfirmDeleteId(null);
      if (activeSavedTemplateId === id) {
        onActiveSavedTemplateIdChange(null);
      }
    } catch (err) {
      setTemplateLibraryError(
        err instanceof Error ? err.message : 'Unable to delete saved template.'
      );
    }
  };

  const processTemplateFile = async (file: File) => {
    setUploadError(null);
    setTemplateLibraryError(null);
    setTemplateSaveFeedback(null);
    setIsAnalyzingZone(true);
    try {
      const info = await readAndValidateTemplateFile(file);
      onTemplateChange(info);
      onActiveSavedTemplateIdChange(null);
      setTemplateNameInput(suggestTemplateNameFromFile(info.fileName));

      const detected = await detectQrPlaceholderZone(info.dataUrl);
      onPlacementChange({
        ...placement,
        xPct: detected.xPct,
        yPct: detected.yPct,
        scalePct: detected.scalePct,
      });

      setZoneDetectionNote(
        detected.detected
          ? `Detected QR placeholder zone · X ${detected.xPct}% · Y ${detected.yPct}% · Scale ${detected.scalePct}%`
          : `No cutout detected — centered QR frame applied · Drag or adjust sliders`
      );
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Failed to load template image.');
    } finally {
      setIsAnalyzingZone(false);
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void processTemplateFile(file);
    }
    e.target.value = '';
  };

  const handleAutoDetectZone = async () => {
    if (!template) return;
    setIsAnalyzingZone(true);
    try {
      const detected = await detectQrPlaceholderZone(template.dataUrl);
      onPlacementChange({
        ...placement,
        xPct: detected.xPct,
        yPct: detected.yPct,
        scalePct: detected.scalePct,
      });
      setZoneDetectionNote(
        detected.detected
          ? `Detected QR placeholder zone · X ${detected.xPct}% · Y ${detected.yPct}% · Scale ${detected.scalePct}%`
          : `No distinct cutout detected — centered QR frame at 50%, 50%`
      );
    } finally {
      setIsAnalyzingZone(false);
    }
  };

  const handleCenterQr = () => {
    onPlacementChange({
      ...placement,
      xPct: 50,
      yPct: 50,
      scalePct: DEFAULT_CARD_PLACEMENT.scalePct,
    });
    setZoneDetectionNote('Centered QR frame · X 50% · Y 50%');
  };

  const updatePointerPlacement = (clientX: number, clientY: number) => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const rawX = ((clientX - rect.left) / rect.width) * 100;
    const rawY = ((clientY - rect.top) / rect.height) * 100;
    const xPct = Math.max(8, Math.min(92, Math.round(rawX)));
    const yPct = Math.max(8, Math.min(92, Math.round(rawY)));

    onPlacementChange({
      ...placement,
      xPct,
      yPct,
    });
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!template) return;
    isDraggingQrRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    updatePointerPlacement(e.clientX, e.clientY);
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDraggingQrRef.current) return;
    updatePointerPlacement(e.clientX, e.clientY);
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDraggingQrRef.current) return;
    isDraggingQrRef.current = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!template) {
      setGenerateError(
        'Select a saved template or upload a blank card template image before generating cards.'
      );
      return;
    }

    const safeCount = Math.max(1, Math.min(100, Math.round(batchCount || 1)));
    setBatchCount(safeCount);
    setGenerateError(null);
    setIsGenerating(true);

    try {
      const defaultBatchLabel = activeSavedTemplate
        ? `${activeSavedTemplate.name} — ${new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`
        : `Card Deck — ${new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;

      const result = await onGenerateCardBatch({
        batchName: batchName.trim() || defaultBatchLabel,
        count: safeCount,
        defaultMode,
        note: batchNote.trim() || undefined,
        includeSlugLabel: placement.includeSlugLabel,
      });

      if (!result) {
        setGenerateError('Unable to create unassigned QRs in Supabase. Please try again.');
        return;
      }

      onGeneratedDeckChange(
        result.createdQrs.map((q) => q.id),
        result.batchName
      );
    } catch (err) {
      setGenerateError(
        err instanceof Error ? err.message : 'Failed to generate unassigned card batch.'
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const handlePrintCards = () => {
    if (renderedCards.length === 0) return;
    window.print();
  };

  const handleDownloadCardsPdf = () => {
    if (renderedCards.length === 0) return;
    setIsExportingPdf(true);
    try {
      downloadGeneratedCardsPdf({
        cards: renderedCards,
        batchName: generatedBatchName || batchName,
      });
    } finally {
      window.setTimeout(() => setIsExportingPdf(false), 300);
    }
  };

  const handleDownloadSingleCardPng = (card: RenderedCardAsset) => {
    const a = document.createElement('a');
    a.href = card.imageDataUrl;
    a.download = `tapzo-card-${card.slug}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  return (
    <div className="space-y-6">
      {/* Interactive Studio Workspace (Hidden during browser print) */}
      <div className="space-y-6 no-print">
        {/* Page Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="font-display font-bold text-2xl tracking-tight text-white">
              Card Studio
            </h1>
            <p className="text-sm text-slate-400 mt-1">
              Save reusable card templates with QR alignment, pick any saved template, and mint bulk unclaimed cards synced to Supabase.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-700 hover:border-blue-500/45 bg-[#111827] text-slate-200 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5 text-[#60A5FA]" />
              {template ? 'Upload New Template' : 'Upload Template'}
            </button>
            {template && (
              <button
                type="button"
                onClick={() => {
                  onTemplateChange(null);
                  onActiveSavedTemplateIdChange(null);
                  onGeneratedDeckChange([], '');
                  setTemplateNameInput('');
                  setTemplateSaveFeedback(null);
                  setRenderedCards([]);
                  setZoneDetectionNote(
                    'Upload a blank card template (PNG, JPG, or WEBP) or select a saved template.'
                  );
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-800 hover:border-rose-500/40 bg-[#111827] text-slate-400 hover:text-rose-300 cursor-pointer whitespace-nowrap shrink-0"
                title="Clear canvas template"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Clear
              </button>
            )}
          </div>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={handleFileInputChange}
          className="hidden"
        />

        {/* Saved Templates Library */}
        <section className="tapzo-card rounded-xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-800">
            <div>
              <h2 className="font-display font-semibold text-sm text-white flex items-center gap-2">
                <FolderOpen className="w-4 h-4 text-[#60A5FA]" />
                Saved Card Templates
              </h2>
              <p className="text-xs text-slate-400 mt-0.5 tabular-nums">
                {isLoadingTemplates
                  ? 'Loading saved templates...'
                  : savedTemplates.length === 0
                    ? 'Save a configured template below to reuse its artwork and QR placement anytime.'
                    : `${savedTemplates.length} saved template${savedTemplates.length === 1 ? '' : 's'} · Click a template to load alignment and generate cards`}
              </p>
            </div>
          </div>

          {templateLibraryError && (
            <div className="flex items-start gap-2 p-3 rounded-lg bg-rose-500/10 border border-rose-500/35 text-xs text-rose-300">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{templateLibraryError}</span>
            </div>
          )}

          {!isLoadingTemplates && savedTemplates.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
              {savedTemplates.map((tpl) => {
                const isSelected = activeSavedTemplateId === tpl.id;
                const isConfirmingDelete = confirmDeleteId === tpl.id;
                return (
                  <div
                    key={tpl.id}
                    className={`rounded-xl bg-[#0B0F19] border transition-colors p-3 flex flex-col gap-2.5 ${
                      isSelected
                        ? 'border-[#3B82F6] ring-1 ring-[#3B82F6]/35'
                        : 'border-slate-800 hover:border-slate-600'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleSelectSavedTemplate(tpl)}
                      className="w-full text-left space-y-2.5 cursor-pointer group"
                    >
                      <div className="aspect-[16/10] w-full rounded-lg overflow-hidden bg-[#060911] border border-slate-800/80 flex items-center justify-center">
                        <img
                          src={tpl.imageDataUrl}
                          alt={tpl.name}
                          className="w-full h-full object-contain block"
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-white truncate group-hover:text-[#93C5FD] transition-colors">
                            {tpl.name}
                          </span>
                          {isSelected && (
                            <span className="text-[11px] font-medium text-[#60A5FA] shrink-0">
                              Active
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] font-mono text-slate-400 mt-0.5 truncate tabular-nums">
                          X {tpl.placement.xPct}% · Y {tpl.placement.yPct}% · Scale {tpl.placement.scalePct}%
                        </p>
                      </div>
                    </button>

                    <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => handleSelectSavedTemplate(tpl)}
                        className="text-[11px] font-medium text-[#60A5FA] hover:text-white cursor-pointer whitespace-nowrap"
                      >
                        {isSelected ? 'Selected' : 'Use Template'}
                      </button>

                      {isConfirmingDelete ? (
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleDeleteSavedTemplate(tpl.id)}
                            className="text-[11px] font-semibold text-rose-400 hover:text-rose-300 cursor-pointer"
                          >
                            Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="text-[11px] text-slate-400 hover:text-white cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(tpl.id)}
                          className="p-1 rounded-md text-slate-500 hover:text-rose-400 hover:bg-slate-800/60 cursor-pointer shrink-0"
                          title={`Delete ${tpl.name}`}
                          aria-label={`Delete saved template ${tpl.name}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Main 2-Column Studio Grid */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Left Column: Placement Controls + Bulk Unassigned Card Generator */}
          <div className="xl:col-span-5 space-y-6">
            {/* Step 1: Template & QR Placement */}
            <section className="tapzo-card rounded-xl p-5 space-y-5">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-800">
                <div>
                  <h2 className="font-display font-semibold text-sm text-white">
                    1. Template & QR Placement
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {template
                      ? `${template.fileName} · ${template.width}×${template.height}px`
                      : 'PNG, JPG, or WEBP blank card design'}
                  </p>
                </div>
                {template && (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={handleAutoDetectZone}
                      disabled={isAnalyzingZone}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded-lg border border-blue-500/35 bg-[#2563EB]/15 hover:bg-[#2563EB]/25 text-[#93C5FD] cursor-pointer whitespace-nowrap"
                    >
                      {isAnalyzingZone ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Sparkles className="w-3 h-3" />
                      )}
                      Auto-Detect Zone
                    </button>
                    <button
                      type="button"
                      onClick={handleCenterQr}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded-lg border border-slate-700 hover:border-slate-500 text-slate-300 cursor-pointer whitespace-nowrap"
                    >
                      <Crosshair className="w-3 h-3" />
                      Center
                    </button>
                  </div>
                )}
              </div>

              {uploadError && (
                <div className="flex items-start gap-2 p-3 rounded-lg bg-rose-500/10 border border-rose-500/35 text-xs text-rose-300">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{uploadError}</span>
                </div>
              )}

              {!template ? (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDraggingFile(true);
                  }}
                  onDragLeave={() => setIsDraggingFile(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDraggingFile(false);
                    const file = e.dataTransfer.files?.[0];
                    if (file) void processTemplateFile(file);
                  }}
                  className={`w-full py-10 px-4 rounded-xl border border-dashed transition-colors flex flex-col items-center justify-center text-center cursor-pointer ${
                    isDraggingFile
                      ? 'border-[#3B82F6] bg-[#2563EB]/10'
                      : 'border-slate-700 hover:border-blue-500/60 bg-[#0B0F19]'
                  }`}
                >
                  <div className="w-11 h-11 rounded-xl bg-[#2563EB]/15 border border-blue-500/30 text-[#60A5FA] flex items-center justify-center mb-3">
                    <ImagePlus className="w-5 h-5" />
                  </div>
                  <span className="text-sm font-semibold text-white">
                    Upload Blank Card Template
                  </span>
                  <span className="text-xs text-slate-400 mt-1">
                    Click to browse or drag & drop PNG, JPG, or WEBP (max 15 MB)
                  </span>
                </button>
              ) : (
                <div className="space-y-4">
                  <p className="text-[11px] font-mono text-slate-400 tabular-nums">
                    {zoneDetectionNote}
                  </p>

                  {/* X Position */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <label htmlFor="card-x-pos" className="font-medium text-slate-300">
                        X Position (%)
                      </label>
                      <input
                        type="number"
                        min={5}
                        max={95}
                        value={placement.xPct}
                        onChange={(e) =>
                          onPlacementChange({
                            ...placement,
                            xPct: Math.max(5, Math.min(95, Number(e.target.value) || 50)),
                          })
                        }
                        className="w-16 px-2 py-1 text-right font-mono text-xs rounded-md bg-[#0B0F19] border border-slate-700 text-white tabular-nums"
                      />
                    </div>
                    <input
                      id="card-x-pos"
                      type="range"
                      min={5}
                      max={95}
                      value={placement.xPct}
                      onChange={(e) =>
                        onPlacementChange({
                          ...placement,
                          xPct: Number(e.target.value),
                        })
                      }
                      className="w-full accent-[#2563EB] cursor-pointer"
                    />
                  </div>

                  {/* Y Position */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <label htmlFor="card-y-pos" className="font-medium text-slate-300">
                        Y Position (%)
                      </label>
                      <input
                        type="number"
                        min={5}
                        max={95}
                        value={placement.yPct}
                        onChange={(e) =>
                          onPlacementChange({
                            ...placement,
                            yPct: Math.max(5, Math.min(95, Number(e.target.value) || 50)),
                          })
                        }
                        className="w-16 px-2 py-1 text-right font-mono text-xs rounded-md bg-[#0B0F19] border border-slate-700 text-white tabular-nums"
                      />
                    </div>
                    <input
                      id="card-y-pos"
                      type="range"
                      min={5}
                      max={95}
                      value={placement.yPct}
                      onChange={(e) =>
                        onPlacementChange({
                          ...placement,
                          yPct: Number(e.target.value),
                        })
                      }
                      className="w-full accent-[#2563EB] cursor-pointer"
                    />
                  </div>

                  {/* QR Scale */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <label htmlFor="card-qr-scale" className="font-medium text-slate-300">
                        QR Scale (% of short side)
                      </label>
                      <input
                        type="number"
                        min={16}
                        max={80}
                        value={placement.scalePct}
                        onChange={(e) =>
                          onPlacementChange({
                            ...placement,
                            scalePct: Math.max(16, Math.min(80, Number(e.target.value) || 42)),
                          })
                        }
                        className="w-16 px-2 py-1 text-right font-mono text-xs rounded-md bg-[#0B0F19] border border-slate-700 text-white tabular-nums"
                      />
                    </div>
                    <input
                      id="card-qr-scale"
                      type="range"
                      min={16}
                      max={80}
                      value={placement.scalePct}
                      onChange={(e) =>
                        onPlacementChange({
                          ...placement,
                          scalePct: Number(e.target.value),
                        })
                      }
                      className="w-full accent-[#2563EB] cursor-pointer"
                    />
                  </div>

                  {/* Slug Label & Quiet Zone Options */}
                  <div className="pt-2 border-t border-slate-800 space-y-3">
                    <label className="flex items-center justify-between gap-3 cursor-pointer">
                      <span className="text-xs font-medium text-slate-200">
                        Include Permanent Slug Label
                      </span>
                      <input
                        type="checkbox"
                        checked={placement.includeSlugLabel}
                        onChange={(e) =>
                          onPlacementChange({
                            ...placement,
                            includeSlugLabel: e.target.checked,
                          })
                        }
                        className="w-4 h-4 accent-[#2563EB] rounded cursor-pointer"
                      />
                    </label>

                    {placement.includeSlugLabel && (
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-xs text-slate-400">Slug Label Contrast</span>
                        <div className="inline-flex rounded-lg bg-[#0B0F19] border border-slate-800 p-0.5">
                          <button
                            type="button"
                            onClick={() =>
                              onPlacementChange({ ...placement, slugLabelColor: 'light' })
                            }
                            className={`px-2.5 py-1 text-[11px] font-medium rounded-md cursor-pointer ${
                              placement.slugLabelColor === 'light'
                                ? 'bg-[#2563EB] text-white'
                                : 'text-slate-400 hover:text-white'
                            }`}
                          >
                            Light Text
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onPlacementChange({ ...placement, slugLabelColor: 'dark' })
                            }
                            className={`px-2.5 py-1 text-[11px] font-medium rounded-md cursor-pointer ${
                              placement.slugLabelColor === 'dark'
                                ? 'bg-[#2563EB] text-white'
                                : 'text-slate-400 hover:text-white'
                            }`}
                          >
                            Dark Text
                          </button>
                        </div>
                      </div>
                    )}

                    <label className="flex items-center justify-between gap-3 cursor-pointer">
                      <span className="text-xs font-medium text-slate-200">
                        White Quiet-Zone Frame
                      </span>
                      <input
                        type="checkbox"
                        checked={placement.includeQuietPad}
                        onChange={(e) =>
                          onPlacementChange({
                            ...placement,
                            includeQuietPad: e.target.checked,
                          })
                        }
                        className="w-4 h-4 accent-[#2563EB] rounded cursor-pointer"
                      />
                    </label>
                  </div>

                  {/* Save Template for Reuse */}
                  <div className="pt-3 border-t border-slate-800 space-y-2.5">
                    <label
                      htmlFor="card-template-save-name"
                      className="block text-xs font-medium text-slate-300"
                    >
                      Save Template for Future Batches
                    </label>
                    <input
                      id="card-template-save-name"
                      type="text"
                      value={templateNameInput}
                      onChange={(e) => {
                        setTemplateNameInput(e.target.value);
                        setTemplateSaveFeedback(null);
                      }}
                      placeholder="e.g. Black Gold VIP Card"
                      maxLength={60}
                      className="w-full px-3 py-2 text-xs rounded-lg bg-[#0B0F19] border border-slate-700 focus:border-[#3B82F6] focus:outline-none text-white placeholder:text-slate-500"
                    />

                    <div className="flex flex-wrap items-center gap-2">
                      {activeSavedTemplate ? (
                        <>
                          <button
                            type="button"
                            onClick={() => handleSaveTemplate('update')}
                            disabled={isSavingTemplate}
                            className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-blue-500/45 bg-[#2563EB]/20 hover:bg-[#2563EB]/30 text-white cursor-pointer whitespace-nowrap"
                          >
                            {isSavingTemplate ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Save className="w-3.5 h-3.5 text-[#60A5FA]" />
                            )}
                            Save Changes
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSaveTemplate('new')}
                            disabled={isSavingTemplate}
                            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-700 hover:border-slate-500 bg-[#0B0F19] text-slate-200 cursor-pointer whitespace-nowrap"
                          >
                            <BookmarkPlus className="w-3.5 h-3.5 text-[#60A5FA]" />
                            Save as New
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleSaveTemplate('new')}
                          disabled={isSavingTemplate}
                          className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-blue-500/45 bg-[#2563EB]/20 hover:bg-[#2563EB]/30 text-white cursor-pointer whitespace-nowrap"
                        >
                          {isSavingTemplate ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <BookmarkPlus className="w-3.5 h-3.5 text-[#60A5FA]" />
                          )}
                          Save Template
                        </button>
                      )}
                    </div>

                    {templateSaveFeedback && (
                      <p className="flex items-center gap-1.5 text-[11px] text-emerald-400">
                        <Check className="w-3.5 h-3.5 shrink-0" />
                        <span>{templateSaveFeedback}</span>
                      </p>
                    )}
                  </div>
                </div>
              )}
            </section>

            {/* Step 2: Bulk Unassigned QR & Card Generation */}
            <section className="tapzo-card rounded-xl p-5">
              <div className="pb-3 border-b border-slate-800 mb-4">
                <h2 className="font-display font-semibold text-sm text-white">
                  2. Bulk Unassigned QR & Card Generation
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Generates unique Unclaimed QR codes in Supabase directly onto your selected template.
                </p>
              </div>

              <form onSubmit={handleGenerate} className="space-y-4">
                {savedTemplates.length > 0 && (
                  <div>
                    <label
                      htmlFor="card-studio-saved-select"
                      className="block text-xs font-medium text-slate-300 mb-1.5"
                    >
                      Card Template
                    </label>
                    <select
                      id="card-studio-saved-select"
                      value={activeSavedTemplateId || '__current__'}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === '__current__') return;
                        const found = savedTemplates.find((t) => t.id === val);
                        if (found) handleSelectSavedTemplate(found);
                      }}
                      className="w-full px-3 py-2 text-sm rounded-lg bg-[#0B0F19] border border-slate-700 focus:border-[#3B82F6] focus:outline-none text-white"
                    >
                      {!activeSavedTemplateId && template && (
                        <option value="__current__">
                          Current Uploaded Template ({template.fileName})
                        </option>
                      )}
                      {!activeSavedTemplateId && !template && (
                        <option value="__current__">Select a saved template...</option>
                      )}
                      {savedTemplates.map((tpl) => (
                        <option key={tpl.id} value={tpl.id}>
                          {tpl.name} ({tpl.placement.xPct}%, {tpl.placement.yPct}% · {tpl.placement.scalePct}%)
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Batch Quantity (1–100)
                  </label>
                  <div className="grid grid-cols-5 gap-2">
                    {PRESET_COUNTS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setBatchCount(preset)}
                        className={`py-2 text-xs font-semibold rounded-lg border tabular-nums cursor-pointer transition-colors ${
                          batchCount === preset
                            ? 'bg-[#2563EB] border-[#2563EB] text-white'
                            : 'bg-[#0B0F19] border-slate-800 text-slate-300 hover:border-blue-500/40'
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={batchCount}
                      onChange={(e) =>
                        setBatchCount(
                          Math.max(1, Math.min(100, Number(e.target.value) || 1))
                        )
                      }
                      aria-label="Custom batch quantity"
                      className="px-2 py-2 text-center font-mono text-xs rounded-lg bg-[#0B0F19] border border-slate-700 text-white tabular-nums"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="card-studio-batch-name"
                    className="block text-xs font-medium text-slate-300 mb-1.5"
                  >
                    Batch Name
                  </label>
                  <input
                    id="card-studio-batch-name"
                    type="text"
                    value={batchName}
                    onChange={(e) => setBatchName(e.target.value)}
                    placeholder="e.g. Retail Counter Deck — Dec"
                    maxLength={80}
                    className="w-full px-3 py-2 text-sm rounded-lg bg-[#0B0F19] border border-slate-700 focus:border-[#3B82F6] focus:outline-none text-white placeholder:text-slate-500"
                  />
                </div>

                <div>
                  <label
                    htmlFor="card-studio-mode"
                    className="block text-xs font-medium text-slate-300 mb-1.5"
                  >
                    Client Self-Setup Mode (when scanned)
                  </label>
                  <select
                    id="card-studio-mode"
                    value={defaultMode}
                    onChange={(e) => setDefaultMode(e.target.value as QRMode)}
                    className="w-full px-3 py-2 text-sm rounded-lg bg-[#0B0F19] border border-slate-700 focus:border-[#3B82F6] focus:outline-none text-white"
                  >
                    {MODE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="card-studio-note"
                    className="block text-xs font-medium text-slate-300 mb-1.5"
                  >
                    Shop / Batch Note (Optional)
                  </label>
                  <input
                    id="card-studio-note"
                    type="text"
                    value={batchNote}
                    onChange={(e) => setBatchNote(e.target.value)}
                    placeholder="e.g. Koramangala Cafe Pack · Batch A"
                    maxLength={240}
                    className="w-full px-3 py-2 text-sm rounded-lg bg-[#0B0F19] border border-slate-700 focus:border-[#3B82F6] focus:outline-none text-white placeholder:text-slate-500"
                  />
                </div>

                {generateError && (
                  <div className="flex items-start gap-2 p-3 rounded-lg bg-rose-500/10 border border-rose-500/35 text-xs text-rose-300">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{generateError}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={!template || isGenerating}
                  className="w-full py-2.5 px-4 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] disabled:bg-slate-800 disabled:text-slate-500 text-white text-sm font-semibold transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
                >
                  {isGenerating ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Minting Unclaimed Cards...
                    </>
                  ) : (
                    <>
                      Generate {batchCount} Unassigned Card{batchCount === 1 ? '' : 's'}
                    </>
                  )}
                </button>
              </form>
            </section>
          </div>

          {/* Right Column: Interactive High-Res Canvas Preview */}
          <div className="xl:col-span-7 space-y-6">
            <section className="tapzo-card rounded-xl p-5">
              <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-800 mb-4">
                <div>
                  <h2 className="font-display font-semibold text-sm text-white">
                    Live High-Res Card Preview
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {template
                      ? `Drag directly on the card to reposition the QR · Sample slug ${previewSlug}`
                      : 'Select a saved template or upload a blank card template to preview QR alignment'}
                  </p>
                </div>
                {template && (
                  <button
                    type="button"
                    onClick={() => onPlacementChange({ ...DEFAULT_CARD_PLACEMENT })}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-700 hover:border-slate-500 text-slate-300 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Reset Frame
                  </button>
                )}
              </div>

              <div className="rounded-xl bg-[#060911] border border-slate-800/90 p-4 sm:p-6 flex items-center justify-center min-h-[320px]">
                {template ? (
                  <canvas
                    ref={previewCanvasRef}
                    onPointerDown={handleCanvasPointerDown}
                    onPointerMove={handleCanvasPointerMove}
                    onPointerUp={handleCanvasPointerUp}
                    onPointerCancel={handleCanvasPointerUp}
                    className="max-w-full max-h-[460px] w-auto h-auto rounded-lg shadow-2xl cursor-crosshair touch-none select-none"
                    aria-label="Interactive card template preview canvas"
                  />
                ) : (
                  <div className="text-center max-w-sm py-8">
                    <p className="text-sm font-medium text-slate-300">
                      No template loaded yet
                    </p>
                    <p className="text-xs text-slate-500 mt-1">
                      Select a saved template above or upload a blank card template on the left to inspect QR placement at full resolution.
                    </p>
                  </div>
                )}
              </div>

              {template && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-400 tabular-nums">
                  <span>
                    Center: X {placement.xPct}% · Y {placement.yPct}% · Scale {placement.scalePct}%
                  </span>
                  <span>
                    Slug label: {placement.includeSlugLabel ? 'On' : 'Off'} · Quiet zone:{' '}
                    {placement.includeQuietPad ? 'White Pad' : 'Transparent'}
                  </span>
                </div>
              )}
            </section>
          </div>
        </div>

        {/* Generated Digital Card Deck + Strictly Separate Print & Download as PDF Buttons */}
        {generatedQrs.length > 0 && template && (
          <section className="tapzo-card rounded-xl p-5 space-y-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-800">
              <div>
                <h2 className="font-display font-bold text-lg text-white">
                  {generatedBatchName || 'Generated Card Deck'}
                </h2>
                <p className="text-xs text-slate-400 mt-0.5 tabular-nums">
                  {generatedQrs.length} Card{generatedQrs.length === 1 ? '' : 's'} · Unclaimed · Saved to Supabase
                  {generatedQrs[0]?.note ? ` · Note: ${generatedQrs[0].note}` : ''}
                </p>
              </div>

              {/* Strictly Separate, Individual Print and Download as PDF Buttons */}
              <div className="flex flex-wrap items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={handlePrintCards}
                  disabled={isRenderingCards || renderedCards.length === 0}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg border border-slate-700 hover:border-blue-500/50 bg-[#0B0F19] text-white transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
                >
                  <Printer className="w-4 h-4 text-[#60A5FA]" />
                  Print
                </button>

                <button
                  type="button"
                  onClick={handleDownloadCardsPdf}
                  disabled={isRenderingCards || isExportingPdf || renderedCards.length === 0}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white transition-colors shadow-lg shadow-blue-600/25 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
                >
                  {isExportingPdf ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <FileDown className="w-4 h-4" />
                  )}
                  Download as PDF
                </button>
              </div>
            </div>

            {isRenderingCards ? (
              <div className="py-12 flex flex-col items-center justify-center text-slate-400 text-sm gap-2">
                <Loader2 className="w-5 h-5 animate-spin text-[#60A5FA]" />
                <span>Compositing {generatedQrs.length} high-resolution digital cards...</span>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                {renderedCards.map((card, index) => (
                  <div
                    key={card.qrId}
                    className="rounded-xl bg-[#0B0F19] border border-slate-800/90 p-3 flex flex-col gap-2.5"
                  >
                    <div className="rounded-lg overflow-hidden bg-[#060911] border border-slate-800/70 flex items-center justify-center">
                      <img
                        src={card.imageDataUrl}
                        alt={`TAPZO card ${card.slug}`}
                        className="w-full h-auto object-contain block"
                      />
                    </div>
                    <div className="flex items-center justify-between gap-2 px-0.5">
                      <div className="min-w-0">
                        <div className="text-xs font-mono font-semibold text-white truncate tabular-nums">
                          #{String(index + 1).padStart(2, '0')} · {card.slug}
                        </div>
                        <div className="text-[11px] text-slate-400 truncate">
                          Unclaimed{card.note ? ` · ${card.note}` : ''}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDownloadSingleCardPng(card)}
                        className="p-1.5 rounded-lg border border-slate-800 hover:border-blue-500/45 text-slate-400 hover:text-white cursor-pointer shrink-0"
                        title={`Download ${card.slug} PNG`}
                        aria-label={`Download ${card.slug} PNG`}
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      </div>

      {/* Dedicated Print Output Sheet (Shown only during window.print()) */}
      {renderedCards.length > 0 && (
        <div className="hidden print:block bg-white text-slate-900">
          <div className="pb-3 mb-4 border-b border-slate-300 flex items-baseline justify-between">
            <div>
              <h1 className="font-display font-bold text-base text-slate-950">
                TAPZO Card Studio — {generatedBatchName || 'Generated Deck'}
              </h1>
              <p className="text-xs text-slate-600 mt-0.5 tabular-nums">
                {renderedCards.length} Unclaimed Card{renderedCards.length === 1 ? '' : 's'}
                {generatedQrs[0]?.note ? ` · ${generatedQrs[0].note}` : ''}
              </p>
            </div>
            <span className="text-xs font-mono text-slate-500">
              {new Date().toLocaleDateString()}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-4">
            {renderedCards.map((card, index) => (
              <div
                key={card.qrId}
                className="break-inside-avoid flex flex-col gap-1"
              >
                <div className="border border-slate-300 overflow-hidden">
                  <img
                    src={card.imageDataUrl}
                    alt={`Card ${card.slug}`}
                    className="w-full h-auto block"
                  />
                </div>
                <div className="flex items-center justify-between text-[10px] font-mono text-slate-600 tabular-nums">
                  <span>{card.slug}</span>
                  <span>#{String(index + 1).padStart(2, '0')} · Unclaimed</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
