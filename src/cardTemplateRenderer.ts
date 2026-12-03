import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import { CardTemplatePlacement } from '../types/qr';

export interface TemplateImageInfo {
  dataUrl: string;
  fileName: string;
  width: number;
  height: number;
}

export interface DetectedZoneResult {
  detected: boolean;
  xPct: number;
  yPct: number;
  scalePct: number;
}

export interface RenderedCardAsset {
  qrId: string;
  slug: string;
  title: string;
  note?: string;
  resolverUrl: string;
  imageDataUrl: string;
  width: number;
  height: number;
}

const ALLOWED_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const MAX_TEMPLATE_BYTES = 15 * 1024 * 1024;

export const DEFAULT_CARD_PLACEMENT: CardTemplatePlacement = {
  xPct: 50,
  yPct: 50,
  scalePct: 42,
  includeSlugLabel: true,
  includeQuietPad: true,
  slugLabelColor: 'light',
};

export function loadImageFromSrc(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to decode template image.'));
    img.src = src;
  });
}

export async function readAndValidateTemplateFile(file: File): Promise<TemplateImageInfo> {
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  const validExt = ext === 'png' || ext === 'jpg' || ext === 'jpeg' || ext === 'webp';
  if (!ALLOWED_IMAGE_TYPES.has(file.type) && !validExt) {
    throw new Error('Please upload a PNG, JPG, or WEBP card template image.');
  }
  if (file.size > MAX_TEMPLATE_BYTES) {
    throw new Error('Template image must be 15 MB or smaller.');
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Unable to read template file.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read template file.'));
    reader.readAsDataURL(file);
  });

  const img = await loadImageFromSrc(dataUrl);
  if (img.naturalWidth < 120 || img.naturalHeight < 120) {
    throw new Error('Template image is too small. Please upload an image at least 120px wide.');
  }

  return {
    dataUrl,
    fileName: file.name,
    width: img.naturalWidth,
    height: img.naturalHeight,
  };
}

/**
 * Inspects a blank card template image to locate a designated square QR cutout/box
 * (e.g., a uniform white/light placeholder square on a dark card or a contrasting
 * square frame). Falls back cleanly to a centered QR frame if none is found.
 */
export async function detectQrPlaceholderZone(
  imageDataUrl: string
): Promise<DetectedZoneResult> {
  try {
    const img = await loadImageFromSrc(imageDataUrl);
    const maxSide = 200;
    const ratio = Math.min(maxSide / img.naturalWidth, maxSide / img.naturalHeight, 1);
    const w = Math.max(40, Math.round(img.naturalWidth * ratio));
    const h = Math.max(40, Math.round(img.naturalHeight * ratio));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      return { detected: false, xPct: 50, yPct: 50, scalePct: 42 };
    }

    ctx.drawImage(img, 0, 0, w, h);
    const { data } = ctx.getImageData(0, 0, w, h);

    // Measure average border luminance to decide whether placeholder cutouts are light or dark
    let borderSum = 0;
    let borderCount = 0;
    for (let x = 0; x < w; x++) {
      for (const y of [1, h - 2]) {
        const idx = (y * w + x) * 4;
        borderSum += 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
        borderCount++;
      }
    }
    const borderLum = borderCount > 0 ? borderSum / borderCount : 128;

    const findCandidateForMask = (predicate: (r: number, g: number, b: number, a: number) => boolean) => {
      const visited = new Uint8Array(w * h);
      const queue = new Int32Array(w * h);
      let bestScore = -1;
      let bestBox: { minX: number; maxX: number; minY: number; maxY: number } | null = null;
      const minSidePx = Math.max(14, Math.round(Math.min(w, h) * 0.15));
      const maxSidePx = Math.round(Math.min(w, h) * 0.72);

      for (let sy = 2; sy < h - 2; sy++) {
        for (let sx = 2; sx < w - 2; sx++) {
          const startIdx = sy * w + sx;
          if (visited[startIdx]) continue;
          const p = startIdx * 4;
          if (!predicate(data[p], data[p + 1], data[p + 2], data[p + 3])) continue;

          let head = 0;
          let tail = 0;
          queue[tail++] = startIdx;
          visited[startIdx] = 1;

          let area = 0;
          let minX = sx;
          let maxX = sx;
          let minY = sy;
          let maxY = sy;

          while (head < tail) {
            const cur = queue[head++];
            const cx = cur % w;
            const cy = Math.floor(cur / w);
            area++;
            if (cx < minX) minX = cx;
            if (cx > maxX) maxX = cx;
            if (cy < minY) minY = cy;
            if (cy > maxY) maxY = cy;

            const neighbors = [
              cx > 0 ? cur - 1 : -1,
              cx < w - 1 ? cur + 1 : -1,
              cy > 0 ? cur - w : -1,
              cy < h - 1 ? cur + w : -1,
            ];
            for (const nIdx of neighbors) {
              if (nIdx < 0 || visited[nIdx]) continue;
              const np = nIdx * 4;
              if (predicate(data[np], data[np + 1], data[np + 2], data[np + 3])) {
                visited[nIdx] = 1;
                queue[tail++] = nIdx;
              }
            }
          }

          const bw = maxX - minX + 1;
          const bh = maxY - minY + 1;
          if (bw < minSidePx || bh < minSidePx || bw > maxSidePx || bh > maxSidePx) {
            continue;
          }
          // Ignore regions glued directly to outer canvas border
          if (minX <= 1 || minY <= 1 || maxX >= w - 2 || maxY >= h - 2) {
            continue;
          }

          const aspect = bw / bh;
          if (aspect < 0.78 || aspect > 1.28) continue;

          const fillRatio = area / (bw * bh);
          if (fillRatio < 0.74) continue;

          const squareness = 1 - Math.abs(1 - aspect);
          const sizeRatio = Math.min(bw, bh) / Math.min(w, h);
          const sizeIdeal = 1 - Math.min(1, Math.abs(sizeRatio - 0.36) * 1.4);
          const score = fillRatio * 0.5 + squareness * 0.35 + sizeIdeal * 0.15;

          if (score > bestScore) {
            bestScore = score;
            bestBox = { minX, maxX, minY, maxY };
          }
        }
      }

      return bestBox ? { ...bestBox, score: bestScore } : null;
    };

    const lightZone =
      borderLum < 218
        ? findCandidateForMask((r, g, b, a) => {
            if (a < 200) return false;
            const lum = 0.299 * r + 0.587 * g + 0.114 * b;
            const spread = Math.max(r, g, b) - Math.min(r, g, b);
            return lum >= 224 && spread <= 24;
          })
        : null;

    const darkZone =
      borderLum >= 165
        ? findCandidateForMask((r, g, b, a) => {
            if (a < 200) return false;
            const lum = 0.299 * r + 0.587 * g + 0.114 * b;
            const spread = Math.max(r, g, b) - Math.min(r, g, b);
            return lum <= 48 && spread <= 26;
          })
        : null;

    const chosen =
      lightZone && darkZone
        ? lightZone.score >= darkZone.score
          ? lightZone
          : darkZone
        : lightZone || darkZone;

    if (chosen) {
      const centerX = (chosen.minX + chosen.maxX + 1) / 2;
      const centerY = (chosen.minY + chosen.maxY + 1) / 2;
      const boxSpan = Math.min(chosen.maxX - chosen.minX + 1, chosen.maxY - chosen.minY + 1);
      const rawScale = Math.round((boxSpan / Math.min(w, h)) * 100);
      return {
        detected: true,
        xPct: Math.max(10, Math.min(90, Math.round((centerX / w) * 100))),
        yPct: Math.max(10, Math.min(90, Math.round((centerY / h) * 100))),
        scalePct: Math.max(18, Math.min(72, rawScale)),
      };
    }

    return { detected: false, xPct: 50, yPct: 50, scalePct: 42 };
  } catch {
    return { detected: false, xPct: 50, yPct: 50, scalePct: 42 };
  }
}

export function renderCardToCanvas(params: {
  canvas: HTMLCanvasElement;
  templateImg: HTMLImageElement;
  resolverUrl: string;
  slug: string;
  placement: CardTemplatePlacement;
  maxOutputWidth?: number;
}): { width: number; height: number } {
  const { canvas, templateImg, resolverUrl, slug, placement, maxOutputWidth = 1400 } = params;
  const natW = templateImg.naturalWidth || templateImg.width || 1050;
  const natH = templateImg.naturalHeight || templateImg.height || 600;
  const scale = Math.min(1, maxOutputWidth / Math.max(natW, natH));
  const width = Math.max(1, Math.round(natW * scale));
  const height = Math.max(1, Math.round(natH * scale));

  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) return { width, height };

  ctx.clearRect(0, 0, width, height);
  ctx.drawImage(templateImg, 0, 0, width, height);

  const qr = QRCode.create(resolverUrl || `https://tapzo.in/q/${slug}`, {
    errorCorrectionLevel: 'H',
  });
  const modules = qr.modules;
  const count = modules.size;

  const shortSide = Math.min(width, height);
  const qrPlateSize = Math.max(48, shortSide * (placement.scalePct / 100));
  const cx = (placement.xPct / 100) * width;
  const cy = (placement.yPct / 100) * height;
  const plateX = cx - qrPlateSize / 2;
  const plateY = cy - qrPlateSize / 2;

  const quietModules = placement.includeQuietPad ? 3.5 : 1.5;
  const totalModules = count + quietModules * 2;
  const unit = qrPlateSize / totalModules;

  if (placement.includeQuietPad) {
    ctx.save();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.roundRect(plateX, plateY, qrPlateSize, qrPlateSize, Math.max(4, qrPlateSize * 0.06));
    ctx.fill();
    ctx.restore();
  }

  const qrStartX = plateX + quietModules * unit;
  const qrStartY = plateY + quietModules * unit;

  ctx.save();
  ctx.fillStyle = '#0B0F17';
  for (let row = 0; row < count; row++) {
    for (let col = 0; col < count; col++) {
      if (modules.get(row, col)) {
        const mx = Math.floor(qrStartX + col * unit);
        const my = Math.floor(qrStartY + row * unit);
        const mw = Math.ceil(qrStartX + (col + 1) * unit) - mx;
        const mh = Math.ceil(qrStartY + (row + 1) * unit) - my;
        ctx.fillRect(mx, my, mw, mh);
      }
    }
  }
  ctx.restore();

  // Optional permanent slug rendered cleanly below the QR quiet zone
  const cleanSlug = (slug || '').trim();
  if (placement.includeSlugLabel && cleanSlug) {
    const fontSize = Math.max(11, Math.round(qrPlateSize * 0.1));
    const labelGap = Math.max(6, Math.round(qrPlateSize * 0.08));
    const labelY = Math.min(
      height - Math.max(8, fontSize * 0.75),
      plateY + qrPlateSize + labelGap + fontSize * 0.4
    );

    ctx.save();
    ctx.font = `700 ${fontSize}px "JetBrains Mono", ui-monospace, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = placement.slugLabelColor === 'dark' ? '#0B0F17' : '#F8FAFC';
    ctx.fillText(cleanSlug, cx, labelY);
    ctx.restore();
  }

  return { width, height };
}

export async function renderCardsBatch(params: {
  templateDataUrl: string;
  cards: Array<{ qrId: string; slug: string; title: string; note?: string; resolverUrl: string }>;
  placement: CardTemplatePlacement;
  maxOutputWidth?: number;
}): Promise<RenderedCardAsset[]> {
  const templateImg = await loadImageFromSrc(params.templateDataUrl);
  const canvas = document.createElement('canvas');
  const results: RenderedCardAsset[] = [];

  for (let i = 0; i < params.cards.length; i++) {
    const item = params.cards[i];
    const { width, height } = renderCardToCanvas({
      canvas,
      templateImg,
      resolverUrl: item.resolverUrl,
      slug: item.slug,
      placement: params.placement,
      maxOutputWidth: params.maxOutputWidth ?? 1200,
    });
    const imageDataUrl = canvas.toDataURL('image/png', 0.96);
    results.push({
      ...item,
      imageDataUrl,
      width,
      height,
    });

    // Yield periodically to keep UI responsive during large batches
    if (i > 0 && i % 8 === 0) {
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  return results;
}

export function downloadGeneratedCardsPdf(params: {
  cards: RenderedCardAsset[];
  batchName: string;
}): void {
  const { cards, batchName } = params;
  if (cards.length === 0) return;

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 12;
  const marginBottom = 14;
  const headerHeight = 24;
  const colGap = 8;
  const rowGap = 8;

  const sample = cards[0];
  const aspect = sample.height / Math.max(1, sample.width);
  const cols = aspect < 0.45 ? 1 : 2;
  const cardWidthMm =
    cols === 1
      ? pageWidth - marginX * 2
      : (pageWidth - marginX * 2 - colGap) / 2;
  const maxCardHeightMm = aspect * cardWidthMm;
  const captionSpaceMm = 5;
  const slotHeightMm = maxCardHeightMm + captionSpaceMm;

  const now = new Date();
  const dateLabel = now.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });

  const drawPageHeader = (pageIndex: number) => {
    doc.setFillColor(11, 15, 25);
    doc.rect(0, 0, pageWidth, headerHeight, 'F');
    doc.setFillColor(37, 99, 235);
    doc.rect(0, headerHeight - 1.1, pageWidth, 1.1, 'F');

    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12.5);
    doc.text(`TAPZO Card Studio — ${batchName || 'Generated Deck'}`, marginX, 10.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(191, 219, 254);
    doc.text(
      `${cards.length} Unclaimed Card${cards.length === 1 ? '' : 's'}  |  ${dateLabel}`,
      marginX,
      17.5
    );

    if (pageIndex > 1) {
      doc.setTextColor(148, 163, 184);
      doc.text(`Continued`, pageWidth - marginX, 17.5, { align: 'right' });
    }
  };

  drawPageHeader(1);

  let currentPage = 1;
  let cursorY = headerHeight + 8;
  let colIndex = 0;

  for (let i = 0; i < cards.length; i++) {
    if (colIndex === 0 && cursorY + slotHeightMm > pageHeight - marginBottom) {
      doc.addPage();
      currentPage++;
      drawPageHeader(currentPage);
      cursorY = headerHeight + 8;
    }

    const card = cards[i];
    const x = marginX + colIndex * (cardWidthMm + colGap);
    const y = cursorY;

    doc.addImage(card.imageDataUrl, 'PNG', x, y, cardWidthMm, maxCardHeightMm, undefined, 'FAST');

    // Subtle hairline border around card edge for clean print trimming
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.2);
    doc.rect(x, y, cardWidthMm, maxCardHeightMm);

    // Compact slug label underneath trim frame
    doc.setFont('courier', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(51, 65, 85);
    doc.text(card.slug, x, y + maxCardHeightMm + 3.6);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(`#${String(i + 1).padStart(2, '0')} · Unclaimed`, x + cardWidthMm, y + maxCardHeightMm + 3.6, {
      align: 'right',
    });

    colIndex++;
    if (colIndex >= cols) {
      colIndex = 0;
      cursorY += slotHeightMm + rowGap;
    }
  }

  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text('TAPZO Card Studio — Print Ready Deck', marginX, pageHeight - 6);
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - marginX, pageHeight - 6, {
      align: 'right',
    });
  }

  const dateSlug = now.toISOString().slice(0, 10);
  doc.save(`tapzo-cards-${dateSlug}.pdf`);
}
