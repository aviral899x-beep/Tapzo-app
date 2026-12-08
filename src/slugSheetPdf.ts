import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { isQrUnclaimedOrUnassigned, qrService } from '../services/qrService';
import { AppSettings, DynamicQR, QRMode } from '../types/qr';

const MODE_LABELS: Record<QRMode, string> = {
  SMART_PROFILE: 'Smart Profile',
  REDIRECT_URL: 'Direct Website',
  WHATSAPP: 'WhatsApp',
  UPI_PAYMENT: 'UPI Payment',
};

export interface SlugPdfRowInput {
  qr: DynamicQR;
  noteOverride?: string;
}

export function downloadSlugReferencePdf(
  rows: SlugPdfRowInput[],
  settings: AppSettings
): void {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 12;

  const orgName = (settings.organizationName || 'TAPZO').trim() || 'TAPZO';
  const baseUrl = qrService.getResolverBaseUrl(settings);
  const now = new Date();
  const dateLabel = now.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });

  let unclaimedCount = 0;
  let claimedCount = 0;
  for (const item of rows) {
    if (isQrUnclaimedOrUnassigned(item.qr)) unclaimedCount++;
    else claimedCount++;
  }

  // Executive Dark Header Bar (Black + Royal Blue accent)
  doc.setFillColor(11, 15, 25);
  doc.rect(0, 0, pageWidth, 28, 'F');
  doc.setFillColor(37, 99, 235);
  doc.rect(0, 27, pageWidth, 1.2, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(`${orgName} — Permanent Slug Reference Sheet`, marginX, 12.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(191, 219, 254);
  doc.text(
    `Total: ${rows.length}   |   Unclaimed: ${unclaimedCount}   |   Claimed: ${claimedCount}   |   Generated: ${dateLabel}`,
    marginX,
    19.5
  );

  doc.setFont('courier', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(148, 163, 184);
  doc.text(`${baseUrl}/q/:slug`, pageWidth - marginX, 19.5, { align: 'right' });

  const tableBody = rows.map((item, idx) => {
    const { qr, noteOverride } = item;
    const isUnclaimed = isQrUnclaimedOrUnassigned(qr);
    const statusText = isUnclaimed
      ? qr.status === 'PAUSED'
        ? 'Unclaimed (Paused)'
        : 'Unclaimed'
      : qr.status === 'PAUSED'
        ? 'Claimed (Paused)'
        : 'Claimed';

    const cardLabel = qr.batchName
      ? `${qr.title}\nBatch: ${qr.batchName}`
      : qr.title;

    const noteText = (noteOverride ?? qr.note ?? '').replace(/\s+/g, ' ').trim() || '—';

    return [
      String(idx + 1).padStart(2, '0'),
      qr.slug,
      MODE_LABELS[qr.mode] || qr.mode,
      statusText,
      cardLabel,
      noteText,
    ];
  });

  autoTable(doc, {
    startY: 34,
    margin: { left: marginX, right: marginX, bottom: 16 },
    head: [['#', 'Slug', 'QR Type', 'Status', 'Card / Batch', 'Note']],
    body: tableBody,
    theme: 'grid',
    showHead: 'everyPage',
    styles: {
      font: 'helvetica',
      fontSize: 8.5,
      cellPadding: { top: 2.8, right: 2.5, bottom: 2.8, left: 2.5 },
      textColor: [15, 23, 42],
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
      valign: 'middle',
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8,
      halign: 'left',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: { cellWidth: 10, halign: 'center', font: 'courier', textColor: [100, 116, 139] },
      1: { cellWidth: 28, font: 'courier', fontStyle: 'bold', textColor: [15, 23, 42] },
      2: { cellWidth: 26 },
      3: { cellWidth: 24, fontStyle: 'bold' },
      4: { cellWidth: 44 },
      5: { cellWidth: 54 },
    },
    didParseCell: (data) => {
      if (data.section === 'body' && data.column.index === 3) {
        const text = String(data.cell.raw || '');
        if (text.startsWith('Unclaimed')) {
          data.cell.styles.textColor = [180, 83, 9];
          data.cell.styles.fillColor = [255, 251, 235];
        } else {
          data.cell.styles.textColor = [4, 120, 87];
          data.cell.styles.fillColor = [236, 253, 245];
        }
      }
    },
    didDrawPage: () => {
      const currentPage = doc.getNumberOfPages();
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(`${orgName} Smart Card — Slug Reference Sheet`, marginX, pageHeight - 8);
      doc.text(
        `Page ${currentPage}`,
        pageWidth - marginX,
        pageHeight - 8,
        { align: 'right' }
      );
    },
  });

  const dateSlug = now.toISOString().slice(0, 10);
  doc.save(`tapzo-slug-reference-${dateSlug}.pdf`);
}
