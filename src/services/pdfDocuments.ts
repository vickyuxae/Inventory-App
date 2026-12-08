import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  Category,
  InventoryExportColumnKey,
  Material,
  PdfGenerationResult,
  PurchaseOrder,
  ReportFilterState,
  StockTransaction,
  UnitOfMeasurement,
  WorkshopBrandingAsset,
  WorkshopSettings,
} from '../types/inventory';
import {
  formatCurrencyWithSettings,
  formatDateTimeWithSettings,
  formatDateWithSettings,
  formatWorkshopFullAddress,
} from './formatting';
import {
  ALL_INVENTORY_EXPORT_COLUMNS,
  computeInventoryPeriodRows,
  createDefaultFilterState,
  DashboardReportData,
  DEFAULT_INVENTORY_EXPORT_COLUMNS,
  InventoryPeriodRow,
  InventoryPeriodTotals,
} from './reportAnalytics';
import { TRANSACTION_LABELS } from './transactions';

export interface PdfGenerationContext {
  settings: WorkshopSettings;
  branding: WorkshopBrandingAsset;
  materials: Material[];
  categories: Category[];
  units: UnitOfMeasurement[];
  transactions: StockTransaction[];
}

export interface PurchaseOrderLineItem {
  materialCode: string;
  materialName: string;
  quantity: number;
  receivedQuantity?: number;
  pendingQuantity?: number;
  unitCode: string;
  unitPrice: number;
}

export interface PurchaseOrderPayload {
  documentNumber: string;
  supplierName: string;
  supplierContact?: string;
  orderDate: string;
  expectedDeliveryDate?: string;
  status?: string;
  notes?: string;
  preparedBy?: string;
  approvedBy?: string;
  items: PurchaseOrderLineItem[];
}

type RgbTuple = [number, number, number];

function hexToRgb(hex: string, fallback: RgbTuple): RgbTuple {
  const clean = (hex || '').trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  }
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    return [
      parseInt(clean[0] + clean[0], 16),
      parseInt(clean[1] + clean[1], 16),
      parseInt(clean[2] + clean[2], 16),
    ];
  }
  return fallback;
}

function getLogoFormat(mimeType: string): 'PNG' | 'JPEG' | 'WEBP' {
  const lower = (mimeType || '').toLowerCase();
  if (lower.includes('jpeg') || lower.includes('jpg')) return 'JPEG';
  if (lower.includes('webp')) return 'WEBP';
  return 'PNG';
}

function sanitizeFilename(raw: string): string {
  return (
    raw
      .trim()
      .replace(/[^a-zA-Z0-9._-]+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '') || 'workshop-document'
  );
}

function formatQty(val: number): string {
  return Number.isInteger(val) ? String(val) : String(Math.round(val * 100) / 100);
}

function drawWatermarkIfConfigured(doc: jsPDF, watermarkText: string): void {
  const text = watermarkText.trim();
  if (!text) return;
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  doc.saveGraphicsState();
  doc.setTextColor(210, 206, 200);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(38);
  doc.text(text.toUpperCase(), pageWidth / 2, pageHeight / 2, {
    align: 'center',
    angle: 32,
  });
  doc.restoreGraphicsState();
}

function createBrandedDocument(
  ctx: PdfGenerationContext,
  options: {
    reportTitle: string;
    documentNumber: string;
    subtitle?: string;
    orientation?: 'portrait' | 'landscape';
    watermarkOverride?: string;
  }
): { doc: jsPDF; contentStartY: number } {
  const { settings, branding } = ctx;
  const { profile, pdfBranding, general } = settings;
  const doc = new jsPDF({
    orientation: options.orientation ?? 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 14;
  const usableWidth = pageWidth - marginX * 2;
  const headerBg = hexToRgb(pdfBranding.headerBackground, [28, 27, 25]);
  const headerFg = hexToRgb(pdfBranding.headerTextColor, [255, 255, 255]);
  const accentRgb = hexToRgb(pdfBranding.accentColor, [154, 91, 37]);

  const fullAddress = pdfBranding.showAddress ? formatWorkshopFullAddress(profile) : '';
  const contactLine = pdfBranding.showContactInfo
    ? [
        profile.primaryPhone ? `Tel: ${profile.primaryPhone}` : '',
        profile.email ? `Email: ${profile.email}` : '',
        profile.website ? profile.website : '',
      ]
        .filter(Boolean)
        .join('   |   ')
    : '';
  const taxLine = pdfBranding.showTaxNumber
    ? [
        profile.registrationNumber ? `Reg No: ${profile.registrationNumber}` : '',
        profile.taxNumber ? `Tax ID: ${profile.taxNumber}` : '',
      ]
        .filter(Boolean)
        .join('   |   ')
    : '';

  const showLogo = Boolean(pdfBranding.showLogo && branding.logoDataUrl);
  const logoMaxW = 22;
  const logoMaxH = 18;
  let logoW = 18;
  let logoH = 18;
  if (branding.logoWidth > 0 && branding.logoHeight > 0) {
    const scale = Math.min(logoMaxW / branding.logoWidth, logoMaxH / branding.logoHeight);
    logoW = Math.max(8, branding.logoWidth * scale);
    logoH = Math.max(8, branding.logoHeight * scale);
  }

  const namePt = Math.max(12, Math.min(22, pdfBranding.workshopNameFontSize || 17));
  const isCentered = pdfBranding.logoPosition === 'center';
  const isRight = pdfBranding.logoPosition === 'right';

  let detailLinesCount = 0;
  if (profile.businessDisplayName && profile.businessDisplayName !== profile.workshopName) {
    detailLinesCount += 1;
  }
  if (fullAddress) detailLinesCount += 1;
  if (contactLine) detailLinesCount += 1;
  if (taxLine) detailLinesCount += 1;

  const baseHeaderHeight = isCentered
    ? (showLogo ? logoH + 5 : 4) + 10 + detailLinesCount * 4 + 6
    : Math.max(showLogo ? logoH + 10 : 20, 14 + detailLinesCount * 4 + 6);
  const headerHeight = Math.max(24, baseHeaderHeight);

  doc.setFillColor(...headerBg);
  doc.rect(0, 0, pageWidth, headerHeight, 'F');

  doc.setFillColor(...accentRgb);
  doc.rect(0, headerHeight, pageWidth, 1.0, 'F');

  doc.setTextColor(...headerFg);

  if (isCentered) {
    let cursorY = 5.5;
    if (showLogo) {
      try {
        doc.addImage(
          branding.logoDataUrl,
          getLogoFormat(branding.logoMimeType),
          (pageWidth - logoW) / 2,
          cursorY,
          logoW,
          logoH
        );
      } catch {
        // Ignore broken image gracefully
      }
      cursorY += logoH + 4.5;
    } else {
      cursorY += 4.5;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(namePt);
    doc.text(profile.workshopName || 'Workshop Name', pageWidth / 2, cursorY, {
      align: 'center',
      maxWidth: usableWidth,
    });
    cursorY += 4.8;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    if (profile.businessDisplayName && profile.businessDisplayName !== profile.workshopName) {
      doc.text(profile.businessDisplayName, pageWidth / 2, cursorY, {
        align: 'center',
        maxWidth: usableWidth,
      });
      cursorY += 3.9;
    }
    if (fullAddress) {
      doc.text(fullAddress, pageWidth / 2, cursorY, {
        align: 'center',
        maxWidth: usableWidth,
      });
      cursorY += 3.9;
    }
    if (contactLine) {
      doc.text(contactLine, pageWidth / 2, cursorY, {
        align: 'center',
        maxWidth: usableWidth,
      });
      cursorY += 3.9;
    }
    if (taxLine) {
      doc.setFontSize(7.8);
      doc.text(taxLine, pageWidth / 2, cursorY, {
        align: 'center',
        maxWidth: usableWidth,
      });
    }
  } else {
    const logoX = isRight ? pageWidth - marginX - logoW : marginX;
    const textX = showLogo && !isRight ? marginX + logoW + 5 : marginX;
    const textMaxWidth = showLogo ? usableWidth - logoW - 6 : usableWidth;

    if (showLogo) {
      try {
        doc.addImage(
          branding.logoDataUrl,
          getLogoFormat(branding.logoMimeType),
          logoX,
          (headerHeight - logoH) / 2,
          logoW,
          logoH
        );
      } catch {
        // Ignore broken image gracefully
      }
    }

    let cursorY = 9.5;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(namePt);
    doc.text(profile.workshopName || 'Workshop Name', textX, cursorY, {
      maxWidth: textMaxWidth,
    });
    cursorY += 4.8;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    if (profile.businessDisplayName && profile.businessDisplayName !== profile.workshopName) {
      doc.text(profile.businessDisplayName, textX, cursorY, { maxWidth: textMaxWidth });
      cursorY += 3.9;
    }
    if (fullAddress) {
      doc.text(fullAddress, textX, cursorY, { maxWidth: textMaxWidth });
      cursorY += 3.9;
    }
    if (contactLine) {
      doc.text(contactLine, textX, cursorY, { maxWidth: textMaxWidth });
      cursorY += 3.9;
    }
    if (taxLine) {
      doc.setFontSize(7.8);
      doc.text(taxLine, textX, cursorY, { maxWidth: textMaxWidth });
    }
  }

  drawWatermarkIfConfigured(doc, options.watermarkOverride ?? pdfBranding.watermarkText);

  const titleBarY = headerHeight + 8;
  doc.setTextColor(28, 27, 25);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.text(options.reportTitle, marginX, titleBarY, { maxWidth: usableWidth - 52 });

  doc.setTextColor(105, 100, 94);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  const generatedLabel = `Generated ${formatDateTimeWithSettings(new Date().toISOString(), general)}`;
  if (options.subtitle) {
    doc.text(options.subtitle, marginX, titleBarY + 4.8, { maxWidth: usableWidth - 52 });
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...accentRgb);
  doc.text(options.documentNumber, pageWidth - marginX, titleBarY, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(115, 110, 104);
  doc.text(generatedLabel, pageWidth - marginX, titleBarY + 4.8, { align: 'right' });

  doc.setDrawColor(226, 222, 216);
  doc.setLineWidth(0.25);
  doc.line(marginX, titleBarY + 7.5, pageWidth - marginX, titleBarY + 7.5);

  return { doc, contentStartY: titleBarY + 12 };
}

function finalizeDocumentWithSignaturesAndFooters(
  doc: jsPDF,
  ctx: PdfGenerationContext,
  options: {
    preparedBy?: string;
    approvedBy?: string;
    documentNumber: string;
    lastContentY: number;
    filename: string;
    preview?: boolean;
    watermarkOverride?: string;
  }
): PdfGenerationResult {
  const { profile, pdfBranding } = ctx.settings;
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 14;

  let sigY = Math.max(options.lastContentY + 10, pageHeight - 38);
  if (options.lastContentY + 30 > pageHeight - 16) {
    doc.addPage();
    drawWatermarkIfConfigured(doc, options.watermarkOverride ?? pdfBranding.watermarkText);
    sigY = 26;
  }

  const sigWidth = (pageWidth - marginX * 2 - 28) / 2;
  doc.setDrawColor(175, 170, 164);
  doc.setLineWidth(0.25);
  doc.line(marginX, sigY + 9, marginX + sigWidth, sigY + 9);
  doc.line(pageWidth - marginX - sigWidth, sigY + 9, pageWidth - marginX, sigY + 9);

  const prepName = options.preparedBy?.trim() || profile.contactPerson || 'Workshop Operator';
  const apprName = options.approvedBy?.trim() || profile.managerName || 'Workshop Manager';

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(115, 110, 104);
  doc.text(pdfBranding.preparedByLabel || 'Prepared By', marginX, sigY + 13);
  doc.text(pdfBranding.approvedByLabel || 'Approved By', pageWidth - marginX - sigWidth, sigY + 13);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(40, 38, 35);
  doc.text(prepName, marginX, sigY + 17);
  doc.text(apprName, pageWidth - marginX - sigWidth, sigY + 17);

  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    const footerY = pageHeight - 10;
    doc.setDrawColor(230, 226, 220);
    doc.setLineWidth(0.2);
    doc.line(marginX, footerY - 4, pageWidth - marginX, footerY - 4);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(120, 115, 109);
    const footerCopy = pdfBranding.footerText || 'Official Workshop Record';
    doc.text(`${footerCopy}  ·  ${options.documentNumber}`, marginX, footerY, {
      maxWidth: pageWidth - marginX * 2 - 36,
    });
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - marginX, footerY, { align: 'right' });
  }

  const finalFilename = `${sanitizeFilename(options.filename)}.pdf`;
  if (!options.preview) {
    doc.save(finalFilename);
  }

  let blobUrl = '';
  let dataUri = '';
  try {
    if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      const blob = doc.output('blob');
      blobUrl = URL.createObjectURL(blob);
    }
    dataUri = doc.output('datauristring');
  } catch {
    // Headless fallback
  }

  return {
    filename: finalFilename,
    blobUrl,
    dataUri,
  };
}

function drawSectionHeading(doc: jsPDF, y: number, title: string, accentHex: string): number {
  const pageHeight = doc.internal.pageSize.getHeight();
  const pageWidth = doc.internal.pageSize.getWidth();
  let cursorY = y;
  if (cursorY + 24 > pageHeight - 16) {
    doc.addPage();
    cursorY = 20;
  }
  const accentRgb = hexToRgb(accentHex, [154, 91, 37]);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(28, 27, 25);
  doc.text(title, 14, cursorY);
  doc.setDrawColor(...accentRgb);
  doc.setLineWidth(0.35);
  doc.line(14, cursorY + 1.6, 36, cursorY + 1.6);
  doc.setDrawColor(232, 228, 222);
  doc.setLineWidth(0.2);
  doc.line(36, cursorY + 1.6, pageWidth - 14, cursorY + 1.6);
  return cursorY + 4.8;
}

function drawKeyValueBox(
  doc: jsPDF,
  startY: number,
  rows: Array<[string, string]>,
  _accentHex: string
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 14;
  const innerWidth = pageWidth - marginX * 2;
  const cols = rows.length >= 6 ? 3 : 2;
  const colW = innerWidth / cols;
  const rowCount = Math.ceil(rows.length / cols);
  const rowHeight = 11;
  const boxHeight = rowCount * rowHeight + 4;

  doc.setFillColor(249, 248, 246);
  doc.setDrawColor(230, 226, 220);
  doc.setLineWidth(0.25);
  doc.rect(marginX, startY, innerWidth, boxHeight, 'FD');

  rows.forEach(([label, value], idx) => {
    const rowIdx = Math.floor(idx / cols);
    const colIdx = idx % cols;
    const cellX = marginX + colIdx * colW + 3.5;
    const cellY = startY + 5 + rowIdx * rowHeight;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(115, 110, 104);
    doc.text(label, cellX, cellY, { maxWidth: colW - 6 });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.8);
    doc.setTextColor(28, 27, 25);
    doc.text(value || '—', cellX, cellY + 4.2, { maxWidth: colW - 6 });
  });

  return startY + boxHeight + 6;
}

function drawIncomingUsageChart(
  doc: jsPDF,
  startY: number,
  series: DashboardReportData['incomingVsUsageSeries'],
  accentHex: string
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const chartHeight = 52;
  let cursorY = startY;

  if (cursorY + chartHeight + 18 > pageHeight - 16) {
    doc.addPage();
    cursorY = 20;
  }

  cursorY = drawSectionHeading(doc, cursorY, 'Incoming Stock vs Material Consumption Chart', accentHex);

  const marginX = 14;
  const boxW = pageWidth - marginX * 2;
  doc.setFillColor(250, 249, 247);
  doc.setDrawColor(230, 226, 220);
  doc.setLineWidth(0.25);
  doc.rect(marginX, cursorY, boxW, chartHeight, 'FD');

  const accentRgb = hexToRgb(accentHex, [154, 91, 37]);
  const incomingRgb: RgbTuple = [31, 122, 82];

  // Legend
  doc.setFillColor(...incomingRgb);
  doc.rect(marginX + boxW - 58, cursorY + 4, 3.5, 3.5, 'F');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(55, 52, 48);
  doc.text('Incoming Qty', marginX + boxW - 53, cursorY + 7);

  doc.setFillColor(...accentRgb);
  doc.rect(marginX + boxW - 28, cursorY + 4, 3.5, 3.5, 'F');
  doc.text('Usage Qty', marginX + boxW - 23, cursorY + 7);

  const plotX = marginX + 12;
  const plotY = cursorY + 11;
  const plotW = boxW - 18;
  const plotH = chartHeight - 21;

  const maxVal = Math.max(
    1,
    ...series.flatMap((s) => [s.incomingQty, s.usageQty])
  );

  // Horizontal gridlines
  doc.setDrawColor(228, 224, 218);
  doc.setLineWidth(0.2);
  for (let i = 0; i <= 3; i++) {
    const lineY = plotY + (plotH * i) / 3;
    doc.line(plotX, lineY, plotX + plotW, lineY);
    const tickVal = Math.round(((3 - i) * maxVal) / 3);
    doc.setFontSize(6.5);
    doc.setTextColor(125, 120, 114);
    doc.text(String(tickVal), plotX - 2, lineY + 1.5, { align: 'right' });
  }

  const slotCount = Math.max(1, series.length);
  const slotW = plotW / slotCount;
  const barW = Math.min(7, Math.max(2.5, slotW * 0.28));

  series.forEach((pt, idx) => {
    const centerX = plotX + slotW * idx + slotW / 2;
    const inH = (pt.incomingQty / maxVal) * plotH;
    const useH = (pt.usageQty / maxVal) * plotH;

    if (inH > 0) {
      doc.setFillColor(...incomingRgb);
      doc.rect(centerX - barW - 0.6, plotY + plotH - inH, barW, inH, 'F');
    }
    if (useH > 0) {
      doc.setFillColor(...accentRgb);
      doc.rect(centerX + 0.6, plotY + plotH - useH, barW, useH, 'F');
    }

    doc.setFontSize(6.5);
    doc.setTextColor(90, 86, 80);
    doc.text(pt.date.slice(5), centerX, plotY + plotH + 4.5, { align: 'center' });
  });

  return cursorY + chartHeight + 7;
}

function getLastTableY(doc: jsPDF, fallbackY: number): number {
  const internal = doc as unknown as { lastAutoTable?: { finalY?: number } };
  return internal.lastAutoTable?.finalY ?? fallbackY;
}

// 0. Dashboard PDF Report (A4 Portrait)
export function generateDashboardPdf(
  ctx: PdfGenerationContext,
  data: DashboardReportData,
  options?: { documentNumber?: string; preview?: boolean }
): PdfGenerationResult {
  const general = ctx.settings.general;
  const accentRgb = hexToRgb(ctx.settings.pdfBranding.accentColor, [154, 91, 37]);
  const documentNumber = options?.documentNumber || `DASH-${data.todayDate.replace(/-/g, '')}`;
  const unitMap = new Map(ctx.units.map((u) => [u.id, u.code]));
  const catMap = new Map(ctx.categories.map((c) => [c.id, c.name]));
  const matMap = new Map(ctx.materials.map((m) => [m.id, m]));

  const { doc, contentStartY } = createBrandedDocument(ctx, {
    reportTitle: 'Workshop Inventory Dashboard',
    documentNumber,
    subtitle: `Reporting Period: ${data.dateRangeLabel}`,
    orientation: 'portrait',
  });

  let cursorY = drawKeyValueBox(
    doc,
    contentStartY,
    [
      ['Total Active Materials', String(data.totalMaterials)],
      ['Total Inventory Qty', formatQty(data.totalStockQty)],
      ['Total Inventory Value', formatCurrencyWithSettings(data.totalInventoryValue, general)],
      ["Today's Incoming Stock", `${formatQty(data.todayIncomingQty)} (${formatCurrencyWithSettings(data.todayIncomingValue, general)})`],
      ["Today's Material Usage", `${formatQty(data.todayUsageQty)} (${formatCurrencyWithSettings(data.todayUsageValue, general)})`],
      ["Today's Wastage", `${formatQty(data.todayWastageQty)} (${formatCurrencyWithSettings(data.todayWastageValue, general)})`],
      ['Low Stock Items', String(data.lowStockItems.length)],
      ['Out of Stock Items', String(data.outOfStockItems.length)],
    ],
    ctx.settings.pdfBranding.accentColor
  );

  // Incoming vs Usage Vector Chart
  cursorY = drawIncomingUsageChart(
    doc,
    cursorY,
    data.incomingVsUsageSeries,
    ctx.settings.pdfBranding.accentColor
  );

  // Low & Out of Stock Alerts
  const alertRows = [
    ...data.outOfStockItems.map((m) => [
      'Out of Stock',
      m.materialCode,
      m.materialName,
      catMap.get(m.categoryId) ?? 'Uncategorized',
      `${formatQty(m.currentStock)} ${unitMap.get(m.unitId) ?? ''}`.trim(),
      String(m.minimumStock),
    ]),
    ...data.lowStockItems.map((m) => [
      'Low Stock',
      m.materialCode,
      m.materialName,
      catMap.get(m.categoryId) ?? 'Uncategorized',
      `${formatQty(m.currentStock)} ${unitMap.get(m.unitId) ?? ''}`.trim(),
      String(m.minimumStock),
    ]),
  ];

  cursorY = drawSectionHeading(
    doc,
    cursorY,
    `Low Stock & Out of Stock Items (${alertRows.length})`,
    ctx.settings.pdfBranding.accentColor
  );
  autoTable(doc, {
    startY: cursorY,
    showHead: 'everyPage',
    head: [['Severity', 'Code', 'Material Name', 'Category', 'Available', 'Minimum']],
    body:
      alertRows.length > 0
        ? alertRows
        : [['Healthy', '—', 'All active workshop materials are above minimum stock', '—', '—', '—']],
    columnStyles: {
      4: { halign: 'right' },
      5: { halign: 'right' },
    },
    styles: { fontSize: 7.8, cellPadding: 2.2, lineColor: [232, 228, 222], lineWidth: 0.15 },
    headStyles: { fillColor: accentRgb, textColor: [255, 255, 255], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [250, 249, 247] },
    margin: { left: 14, right: 14 },
  });
  cursorY = getLastTableY(doc, cursorY + 18) + 6;

  // Material Category Summary
  cursorY = drawSectionHeading(
    doc,
    cursorY,
    'Material Category Summary',
    ctx.settings.pdfBranding.accentColor
  );
  autoTable(doc, {
    startY: cursorY,
    showHead: 'everyPage',
    head: [['Category', 'Materials', 'Stock Quantity', 'Inventory Value']],
    body: data.categorySummaries.map((c) => [
      c.categoryName,
      String(c.materialCount),
      formatQty(c.stockQty),
      formatCurrencyWithSettings(c.totalValue, general),
    ]),
    foot: [
      [
        'TOTAL',
        String(data.totalMaterials),
        formatQty(data.totalStockQty),
        formatCurrencyWithSettings(data.totalInventoryValue, general),
      ],
    ],
    columnStyles: {
      1: { halign: 'right' },
      2: { halign: 'right' },
      3: { halign: 'right', fontStyle: 'bold' },
    },
    styles: { fontSize: 8, cellPadding: 2.2, lineColor: [232, 228, 222], lineWidth: 0.15 },
    headStyles: { fillColor: accentRgb, textColor: [255, 255, 255], fontStyle: 'bold' },
    footStyles: { fillColor: [244, 241, 237], textColor: [28, 27, 25], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [250, 249, 247] },
    margin: { left: 14, right: 14 },
  });
  cursorY = getLastTableY(doc, cursorY + 18) + 6;

  // Monthly Inventory Summary
  cursorY = drawSectionHeading(
    doc,
    cursorY,
    'Monthly Inventory Summary',
    ctx.settings.pdfBranding.accentColor
  );
  autoTable(doc, {
    startY: cursorY,
    showHead: 'everyPage',
    head: [['Month', 'Incoming Qty', 'Incoming Value', 'Usage Qty', 'Usage Value', 'Wastage Value']],
    body: data.monthlySummary.map((m) => [
      m.monthKey,
      formatQty(m.incomingQty),
      formatCurrencyWithSettings(m.incomingValue, general),
      formatQty(m.usageQty),
      formatCurrencyWithSettings(m.usageValue, general),
      formatCurrencyWithSettings(m.wastageValue, general),
    ]),
    columnStyles: {
      1: { halign: 'right' },
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right' },
    },
    styles: { fontSize: 7.8, cellPadding: 2.2, lineColor: [232, 228, 222], lineWidth: 0.15 },
    headStyles: { fillColor: accentRgb, textColor: [255, 255, 255], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [250, 249, 247] },
    margin: { left: 14, right: 14 },
  });
  cursorY = getLastTableY(doc, cursorY + 18) + 6;

  // Recent Inventory Transactions
  cursorY = drawSectionHeading(
    doc,
    cursorY,
    'Recent Inventory Transactions',
    ctx.settings.pdfBranding.accentColor
  );
  autoTable(doc, {
    startY: cursorY,
    showHead: 'everyPage',
    head: [['Date', 'Doc Ref', 'Operation', 'Material', 'Delta', 'Value']],
    body:
      data.recentTransactions.length > 0
        ? data.recentTransactions.map((t) => {
            const mat = matMap.get(t.materialId);
            const uCode = mat ? unitMap.get(mat.unitId) ?? '' : '';
            return [
              formatDateWithSettings(t.transactionDate, general),
              t.documentNumber || t.id,
              TRANSACTION_LABELS[t.type],
              mat ? `${mat.materialCode} — ${mat.materialName}` : t.materialId,
              `${t.stockDelta > 0 ? '+' : ''}${formatQty(t.stockDelta)} ${uCode}`.trim(),
              formatCurrencyWithSettings(t.totalValue, general),
            ];
          })
        : [['—', '—', 'No transactions in selected date range', '—', '—', '—']],
    columnStyles: {
      4: { halign: 'right' },
      5: { halign: 'right', fontStyle: 'bold' },
    },
    styles: { fontSize: 7.6, cellPadding: 2.2, lineColor: [232, 228, 222], lineWidth: 0.15 },
    headStyles: { fillColor: accentRgb, textColor: [255, 255, 255], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [250, 249, 247] },
    margin: { left: 14, right: 14 },
  });

  return finalizeDocumentWithSignaturesAndFooters(doc, ctx, {
    documentNumber,
    lastContentY: getLastTableY(doc, cursorY + 18),
    filename: `Workshop-Dashboard-${documentNumber}`,
    preview: options?.preview,
  });
}

// 1. Inventory Report PDF (Complete / Selected / Category-Wise / Low Stock / Out of Stock)
function renderInventoryCell(
  row: InventoryPeriodRow,
  key: InventoryExportColumnKey,
  general: WorkshopSettings['general']
): string {
  switch (key) {
    case 'serial':
      return String(row.serial);
    case 'materialCode':
      return row.materialCode;
    case 'materialName':
      return row.materialName;
    case 'category':
      return row.categoryName;
    case 'unit':
      return row.unitCode;
    case 'openingStock':
      return formatQty(row.openingStock);
    case 'totalIncoming':
      return formatQty(row.incomingQty);
    case 'totalReturns':
      return formatQty(row.returnQty);
    case 'totalUsage':
      return formatQty(row.usageQty);
    case 'totalWastage':
      return formatQty(row.wastageQty);
    case 'adjustments':
      return (row.adjustmentQty > 0 ? '+' : '') + formatQty(row.adjustmentQty);
    case 'availableStock':
      return formatQty(row.availableStock);
    case 'unitCost':
      return formatCurrencyWithSettings(row.unitCost, general);
    case 'totalStockValue':
      return formatCurrencyWithSettings(row.totalStockValue, general);
    case 'stockStatus':
      return row.stockStatus;
  }
}

function renderInventoryTotalCell(
  totals: InventoryPeriodTotals,
  key: InventoryExportColumnKey,
  idx: number,
  general: WorkshopSettings['general']
): string {
  if (idx === 0) return 'TOTAL';
  switch (key) {
    case 'openingStock':
      return formatQty(totals.openingStock);
    case 'totalIncoming':
      return formatQty(totals.incomingQty);
    case 'totalReturns':
      return formatQty(totals.returnQty);
    case 'totalUsage':
      return formatQty(totals.usageQty);
    case 'totalWastage':
      return formatQty(totals.wastageQty);
    case 'adjustments':
      return (totals.adjustmentQty > 0 ? '+' : '') + formatQty(totals.adjustmentQty);
    case 'availableStock':
      return formatQty(totals.availableStock);
    case 'totalStockValue':
      return formatCurrencyWithSettings(totals.totalStockValue, general);
    default:
      return '';
  }
}

export function generateInventoryReportPdf(
  ctx: PdfGenerationContext,
  options: {
    documentNumber: string;
    materialsSubset?: Material[];
    title?: string;
    selectedColumns?: InventoryExportColumnKey[];
    filters?: ReportFilterState;
    reportKind?: 'complete' | 'selected' | 'category' | 'low_stock' | 'out_of_stock';
    preview?: boolean;
  }
): PdfGenerationResult {
  const items = options.materialsSubset ?? ctx.materials;
  const filters = options.filters ?? createDefaultFilterState('all');
  const cols =
    options.selectedColumns && options.selectedColumns.length > 0
      ? options.selectedColumns
      : DEFAULT_INVENTORY_EXPORT_COLUMNS;
  const labelMap = new Map(ALL_INVENTORY_EXPORT_COLUMNS.map((c) => [c.key, c.label]));
  const general = ctx.settings.general;
  const accentRgb = hexToRgb(ctx.settings.pdfBranding.accentColor, [154, 91, 37]);

  const { rows, totals, dateRangeLabel } = computeInventoryPeriodRows(
    items,
    ctx.categories,
    ctx.units,
    ctx.transactions,
    filters
  );

  const defaultTitle =
    options.reportKind === 'selected'
      ? 'Selected Materials Inventory Report'
      : options.reportKind === 'category'
      ? 'Category-Wise Inventory Report'
      : options.reportKind === 'low_stock'
      ? 'Low Stock Alert Report'
      : options.reportKind === 'out_of_stock'
      ? 'Out-of-Stock Materials Report'
      : 'Workshop Inventory Valuation Report';

  const { doc, contentStartY } = createBrandedDocument(ctx, {
    reportTitle: options.title ?? defaultTitle,
    documentNumber: options.documentNumber,
    subtitle: `${rows.length} material record(s) · Period: ${dateRangeLabel}`,
    orientation: cols.length > 8 ? 'landscape' : 'portrait',
  });

  const lowOrOutCount = items.filter(
    (m) => m.currentStock <= m.minimumStock && m.status === 'Active'
  ).length;

  const afterBoxY = drawKeyValueBox(
    doc,
    contentStartY,
    [
      ['Materials Included', String(rows.length)],
      ['Total Closing Value', formatCurrencyWithSettings(totals.totalStockValue, general)],
      ['Available Units Sum', formatQty(totals.availableStock)],
      ['Low / Out of Stock', String(lowOrOutCount)],
    ],
    ctx.settings.pdfBranding.accentColor
  );

  let lastY = afterBoxY;

  const numericInvKeys = new Set<InventoryExportColumnKey>([
    'openingStock',
    'totalIncoming',
    'totalReturns',
    'totalUsage',
    'totalWastage',
    'adjustments',
    'availableStock',
    'unitCost',
    'totalStockValue',
  ]);
  const invColumnStyles: Record<number, { halign?: 'right'; fontStyle?: 'bold'; cellWidth?: number }> = {};
  cols.forEach((k, idx) => {
    if (k === 'serial') {
      invColumnStyles[idx] = { cellWidth: 9 };
    } else if (numericInvKeys.has(k)) {
      invColumnStyles[idx] =
        k === 'totalStockValue' ? { halign: 'right', fontStyle: 'bold' } : { halign: 'right' };
    }
  });

  if (options.reportKind === 'category') {
    const groups = new Map<string, InventoryPeriodRow[]>();
    for (const row of rows) {
      const list = groups.get(row.categoryName);
      if (list) list.push(row);
      else groups.set(row.categoryName, [row]);
    }
    const entries = Array.from(groups.entries()).sort((a, b) => a[0].localeCompare(b[0]));
    if (entries.length === 0) {
      autoTable(doc, {
        startY: lastY,
        showHead: 'everyPage',
        head: [cols.map((k) => labelMap.get(k) ?? k)],
        body: [['No matching materials found for selected filters', ...cols.slice(1).map(() => '')]],
        columnStyles: invColumnStyles,
        styles: { fontSize: 7.5, cellPadding: 2.2, lineColor: [232, 228, 222], lineWidth: 0.15 },
        headStyles: { fillColor: accentRgb, textColor: [255, 255, 255], fontStyle: 'bold' },
        margin: { left: 14, right: 14 },
      });
      lastY = getLastTableY(doc, lastY + 20);
    } else {
      for (const [catName, groupRows] of entries) {
        const groupTotalVal = groupRows.reduce((s, r) => s + r.totalStockValue, 0);
        lastY = drawSectionHeading(
          doc,
          lastY,
          `${catName} (${groupRows.length} items · ${formatCurrencyWithSettings(groupTotalVal, general)})`,
          ctx.settings.pdfBranding.accentColor
        );
        autoTable(doc, {
          startY: lastY,
          showHead: 'everyPage',
          head: [cols.map((k) => labelMap.get(k) ?? k)],
          body: groupRows.map((row) => cols.map((k) => renderInventoryCell(row, k, general))),
          columnStyles: invColumnStyles,
          styles: { fontSize: 7.2, cellPadding: 2, lineColor: [232, 228, 222], lineWidth: 0.15 },
          headStyles: { fillColor: accentRgb, textColor: [255, 255, 255], fontStyle: 'bold' },
          alternateRowStyles: { fillColor: [250, 249, 247] },
          margin: { left: 14, right: 14 },
        });
        lastY = getLastTableY(doc, lastY + 16) + 5;
      }
    }
  } else {
    autoTable(doc, {
      startY: lastY,
      showHead: 'everyPage',
      head: [cols.map((k) => labelMap.get(k) ?? k)],
      body:
        rows.length > 0
          ? rows.map((row) => cols.map((k) => renderInventoryCell(row, k, general)))
          : [['No matching materials found for selected filters', ...cols.slice(1).map(() => '')]],
      foot:
        rows.length > 0
          ? [cols.map((k, idx) => renderInventoryTotalCell(totals, k, idx, general))]
          : undefined,
      columnStyles: invColumnStyles,
      styles: { fontSize: cols.length > 10 ? 6.8 : 7.8, cellPadding: 2, lineColor: [232, 228, 222], lineWidth: 0.15 },
      headStyles: { fillColor: accentRgb, textColor: [255, 255, 255], fontStyle: 'bold' },
      footStyles: { fillColor: [244, 241, 237], textColor: [28, 27, 25], fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [250, 249, 247] },
      margin: { left: 14, right: 14 },
    });
    lastY = getLastTableY(doc, lastY + 20);
  }

  return finalizeDocumentWithSignaturesAndFooters(doc, ctx, {
    documentNumber: options.documentNumber,
    lastContentY: lastY,
    filename: `Inventory-Report-${options.documentNumber}`,
    preview: options.preview,
  });
}

// 2. Individual Material PDF
export function generateIndividualMaterialPdf(
  ctx: PdfGenerationContext,
  options: { material: Material; documentNumber: string; preview?: boolean }
): PdfGenerationResult {
  const { material, documentNumber } = options;
  const general = ctx.settings.general;
  const accentRgb = hexToRgb(ctx.settings.pdfBranding.accentColor, [154, 91, 37]);
  const catName = ctx.categories.find((c) => c.id === material.categoryId)?.name ?? 'Uncategorized';
  const unitCode = ctx.units.find((u) => u.id === material.unitId)?.code ?? '';

  const { doc, contentStartY } = createBrandedDocument(ctx, {
    reportTitle: `Material Specification & Ledger: ${material.materialCode}`,
    documentNumber,
    subtitle: material.materialName,
  });

  const afterBoxY = drawKeyValueBox(
    doc,
    contentStartY,
    [
      ['Material Code', material.materialCode],
      ['Material Name', material.materialName],
      ['Category', [catName, material.subcategory].filter(Boolean).join(' / ')],
      ['Brand / Grade', [material.brand, material.materialGrade].filter(Boolean).join(' · ') || '—'],
      ['Dimensions', [material.thickness, material.length, material.width].filter(Boolean).join(' × ') || '—'],
      ['Color / Finish', material.color || '—'],
      ['Current Stock', `${material.currentStock} ${unitCode}`.trim()],
      ['Min / Max Stock', `${material.minimumStock} / ${material.maximumStock} ${unitCode}`.trim()],
      ['Purchase Price', formatCurrencyWithSettings(material.purchasePrice, general)],
      ['Stock Valuation', formatCurrencyWithSettings(material.currentStock * material.purchasePrice, general)],
      ['Storage Location', material.storageLocation || '—'],
      ['Primary Supplier', material.supplier || '—'],
    ],
    ctx.settings.pdfBranding.accentColor
  );

  const matTx = ctx.transactions.filter((t) => t.materialId === material.id);

  autoTable(doc, {
    startY: afterBoxY,
    showHead: 'everyPage',
    head: [['Date', 'Doc Ref', 'Operation', 'Reference / Job', 'Delta', 'Balance', 'Value']],
    body:
      matTx.length > 0
        ? matTx.slice(0, 60).map((t) => [
            formatDateWithSettings(t.transactionDate, general),
            t.documentNumber || t.id,
            TRANSACTION_LABELS[t.type],
            [t.reference, t.reasonOrDepartment].filter(Boolean).join(' · ') || '—',
            `${t.stockDelta > 0 ? '+' : ''}${t.stockDelta} ${unitCode}`.trim(),
            `${t.newStock} ${unitCode}`.trim(),
            formatCurrencyWithSettings(t.totalValue, general),
          ])
        : [['—', '—', 'No stock transactions recorded yet', '—', '0', `${material.currentStock}`, '—']],
    columnStyles: {
      4: { halign: 'right' },
      5: { halign: 'right' },
      6: { halign: 'right', fontStyle: 'bold' },
    },
    styles: { fontSize: 8, cellPadding: 2.3, lineColor: [232, 228, 222], lineWidth: 0.15 },
    headStyles: { fillColor: accentRgb, textColor: [255, 255, 255], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [250, 249, 247] },
    margin: { left: 14, right: 14 },
  });

  return finalizeDocumentWithSignaturesAndFooters(doc, ctx, {
    documentNumber,
    lastContentY: getLastTableY(doc, afterBoxY + 20),
    filename: `Material-${material.materialCode}-${documentNumber}`,
    preview: options.preview,
  });
}

// Shared Transaction Voucher / Receipt Generator
function generateTransactionCollectionPdf(
  ctx: PdfGenerationContext,
  options: {
    reportTitle: string;
    documentNumber: string;
    transactions: StockTransaction[];
    subtitle: string;
    counterpartyHeader: string;
    reasonHeader: string;
    filenamePrefix: string;
    preview?: boolean;
  }
): PdfGenerationResult {
  const general = ctx.settings.general;
  const accentRgb = hexToRgb(ctx.settings.pdfBranding.accentColor, [154, 91, 37]);
  const matMap = new Map(ctx.materials.map((m) => [m.id, m]));
  const unitMap = new Map(ctx.units.map((u) => [u.id, u.code]));

  const { doc, contentStartY } = createBrandedDocument(ctx, {
    reportTitle: options.reportTitle,
    documentNumber: options.documentNumber,
    subtitle: options.subtitle,
  });

  const totalUnits = options.transactions.reduce((sum, t) => sum + t.quantity, 0);
  const totalValue = options.transactions.reduce((sum, t) => sum + t.totalValue, 0);
  const singleTx = options.transactions.length === 1 ? options.transactions[0] : null;

  const boxRows: Array<[string, string]> = singleTx
    ? [
        ['Document Date', formatDateWithSettings(singleTx.transactionDate, general)],
        ['Ledger ID', singleTx.id],
        [options.counterpartyHeader, singleTx.counterparty || '—'],
        [options.reasonHeader, singleTx.reasonOrDepartment || '—'],
        ['External Ref', singleTx.reference || '—'],
        ['Total Value', formatCurrencyWithSettings(singleTx.totalValue, general)],
      ]
    : [
        ['Entries Included', String(options.transactions.length)],
        ['Total Units Moved', formatQty(totalUnits)],
        ['Total Valuation', formatCurrencyWithSettings(totalValue, general)],
        ['Currency', general.currencyCode],
      ];

  const afterBoxY = drawKeyValueBox(
    doc,
    contentStartY,
    boxRows,
    ctx.settings.pdfBranding.accentColor
  );

  autoTable(doc, {
    startY: afterBoxY,
    showHead: 'everyPage',
    head: [
      [
        'Date',
        'Doc / TXN Ref',
        'Material',
        options.counterpartyHeader,
        'Qty',
        'Unit Cost',
        'Total Value',
      ],
    ],
    body:
      options.transactions.length > 0
        ? options.transactions.map((tx) => {
            const mat = matMap.get(tx.materialId);
            const unitCode = mat ? unitMap.get(mat.unitId) ?? '' : '';
            return [
              formatDateWithSettings(tx.transactionDate, general),
              tx.documentNumber || tx.id,
              mat ? `${mat.materialCode} — ${mat.materialName}` : tx.materialId,
              [tx.counterparty, tx.reasonOrDepartment].filter(Boolean).join(' / ') || '—',
              `${formatQty(tx.quantity)} ${unitCode}`.trim(),
              formatCurrencyWithSettings(tx.unitCost, general),
              formatCurrencyWithSettings(tx.totalValue, general),
            ];
          })
        : [['—', '—', 'No matching transactions found', '—', '0', '—', '—']],
    foot:
      options.transactions.length > 0
        ? [['TOTAL', '', `${options.transactions.length} line(s)`, '', formatQty(totalUnits), '', formatCurrencyWithSettings(totalValue, general)]]
        : undefined,
    columnStyles: {
      4: { halign: 'right' },
      5: { halign: 'right' },
      6: { halign: 'right', fontStyle: 'bold' },
    },
    styles: { fontSize: 8, cellPadding: 2.4, lineColor: [232, 228, 222], lineWidth: 0.15 },
    headStyles: { fillColor: accentRgb, textColor: [255, 255, 255], fontStyle: 'bold' },
    footStyles: { fillColor: [244, 241, 237], textColor: [28, 27, 25], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [250, 249, 247] },
    margin: { left: 14, right: 14 },
  });

  return finalizeDocumentWithSignaturesAndFooters(doc, ctx, {
    documentNumber: options.documentNumber,
    preparedBy: singleTx?.performedBy,
    approvedBy: singleTx?.approvedBy,
    lastContentY: getLastTableY(doc, afterBoxY + 25),
    filename: `${options.filenamePrefix}-${options.documentNumber}`,
    preview: options.preview,
  });
}

// 3. Incoming Stock Receipt & Register PDFs
export function generateIncomingReceiptPdf(
  ctx: PdfGenerationContext,
  options: { transactions: StockTransaction[]; documentNumber: string; preview?: boolean }
): PdfGenerationResult {
  return generateTransactionCollectionPdf(ctx, {
    reportTitle: 'Incoming Stock Receipt',
    documentNumber: options.documentNumber,
    transactions: options.transactions,
    subtitle: `${options.transactions.length} incoming stock receipt(s)`,
    counterpartyHeader: 'Supplier',
    reasonHeader: 'Receiving Bay / Ref',
    filenamePrefix: 'Incoming-Receipt',
    preview: options.preview,
  });
}

export function generateIncomingRegisterPdf(
  ctx: PdfGenerationContext,
  options: {
    transactions: StockTransaction[];
    documentNumber: string;
    dateRangeLabel?: string;
    preview?: boolean;
  }
): PdfGenerationResult {
  const general = ctx.settings.general;
  const accentRgb = hexToRgb(ctx.settings.pdfBranding.accentColor, [154, 91, 37]);
  const matMap = new Map(ctx.materials.map((m) => [m.id, m]));
  const unitMap = new Map(ctx.units.map((u) => [u.id, u.code]));

  const totalQty = options.transactions.reduce((s, t) => s + t.quantity, 0);
  const totalValue = options.transactions.reduce((s, t) => s + t.totalValue, 0);

  const { doc, contentStartY } = createBrandedDocument(ctx, {
    reportTitle: 'Incoming Stock Register & Delivery Report',
    documentNumber: options.documentNumber,
    subtitle: `${options.transactions.length} delivery record(s) · Period: ${options.dateRangeLabel || 'All Dates'}`,
    orientation: 'landscape',
  });

  const afterBoxY = drawKeyValueBox(
    doc,
    contentStartY,
    [
      ['Total Deliveries', String(options.transactions.length)],
      ['Total Received Qty', formatQty(totalQty)],
      ['Total Received Value', formatCurrencyWithSettings(totalValue, general)],
      ['Period Scope', options.dateRangeLabel || 'All Dates'],
    ],
    ctx.settings.pdfBranding.accentColor
  );

  autoTable(doc, {
    startY: afterBoxY,
    showHead: 'everyPage',
    head: [['Date', 'GRN / Doc Ref', 'PO / Delivery Ref', 'Supplier', 'Material Code', 'Material Name', 'Qty Received', 'Unit Cost', 'Total Value', 'Storage Bay', 'Received By']],
    body:
      options.transactions.length > 0
        ? options.transactions.map((t) => {
            const mat = matMap.get(t.materialId);
            const uCode = mat ? unitMap.get(mat.unitId) ?? '' : '';
            return [
              formatDateWithSettings(t.transactionDate, general),
              t.documentNumber || t.id,
              t.reference || '—',
              t.counterparty || '—',
              mat?.materialCode ?? t.materialId,
              mat?.materialName ?? '—',
              `${formatQty(t.quantity)} ${uCode}`.trim(),
              formatCurrencyWithSettings(t.unitCost, general),
              formatCurrencyWithSettings(t.totalValue, general),
              t.reasonOrDepartment || '—',
              t.performedBy || '—',
            ];
          })
        : [['—', '—', '—', '—', '—', 'No incoming deliveries found', '0', '—', '—', '—', '—']],
    foot:
      options.transactions.length > 0
        ? [['TOTAL', '', '', '', '', '', formatQty(totalQty), '', formatCurrencyWithSettings(totalValue, general), '', '']]
        : undefined,
    columnStyles: {
      6: { halign: 'right' },
      7: { halign: 'right' },
      8: { halign: 'right', fontStyle: 'bold' },
    },
    styles: { fontSize: 7.4, cellPadding: 2.1, lineColor: [232, 228, 222], lineWidth: 0.15 },
    headStyles: { fillColor: accentRgb, textColor: [255, 255, 255], fontStyle: 'bold' },
    footStyles: { fillColor: [244, 241, 237], textColor: [28, 27, 25], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [250, 249, 247] },
    margin: { left: 14, right: 14 },
  });

  return finalizeDocumentWithSignaturesAndFooters(doc, ctx, {
    documentNumber: options.documentNumber,
    lastContentY: getLastTableY(doc, afterBoxY + 25),
    filename: `Incoming-Stock-Register-${options.documentNumber}`,
    preview: options.preview,
  });
}

// 4. Goods Received Note (GRN) PDF
export function generateGrnPdf(
  ctx: PdfGenerationContext,
  options: { transactions: StockTransaction[]; documentNumber: string; preview?: boolean }
): PdfGenerationResult {
  return generateTransactionCollectionPdf(ctx, {
    reportTitle: 'Goods Received Note (GRN)',
    documentNumber: options.documentNumber,
    transactions: options.transactions,
    subtitle: `${options.transactions.length} verified goods delivery line(s)`,
    counterpartyHeader: 'Vendor / Supplier',
    reasonHeader: 'Inspection / Storage Bay',
    filenamePrefix: 'GRN',
    preview: options.preview,
  });
}

// 5. Daily Usage Voucher & Daily Usage Report PDFs (Full 19-Column Support)
export function generateUsageVoucherPdf(
  ctx: PdfGenerationContext,
  options: { transactions: StockTransaction[]; documentNumber: string; preview?: boolean }
): PdfGenerationResult {
  const general = ctx.settings.general;
  const accentRgb = hexToRgb(ctx.settings.pdfBranding.accentColor, [154, 91, 37]);
  const matMap = new Map(ctx.materials.map((m) => [m.id, m]));
  const unitMap = new Map(ctx.units.map((u) => [u.id, u.code]));
  const singleTx = options.transactions.length === 1 ? options.transactions[0] : null;
  const isBatch = options.transactions.length > 1;

  const { doc, contentStartY } = createBrandedDocument(ctx, {
    reportTitle: singleTx ? 'Material Usage Voucher' : 'Daily Material Usage Report',
    documentNumber: options.documentNumber,
    subtitle: singleTx
      ? `Work Order: ${singleTx.reference || '—'} · ${singleTx.reasonOrDepartment || 'Workshop'}`
      : `${options.transactions.length} material consumption entry(ies)`,
    orientation: isBatch ? 'landscape' : 'portrait',
  });

  const totalIssued = options.transactions.reduce((s, t) => s + (t.issuedQuantity ?? t.quantity), 0);
  const totalUsed = options.transactions.reduce((s, t) => s + t.quantity, 0);
  const totalReturned = options.transactions.reduce((s, t) => s + (t.returnedQuantity ?? 0), 0);
  const totalWastage = options.transactions.reduce((s, t) => s + (t.wastageQuantity ?? 0), 0);
  const totalCost = options.transactions.reduce((s, t) => s + t.totalValue, 0);

  const singleMat = singleTx ? matMap.get(singleTx.materialId) : undefined;
  const singleUnit = singleMat ? unitMap.get(singleMat.unitId) ?? '' : '';

  const boxRows: Array<[string, string]> = singleTx
    ? [
        ['Usage Voucher No', singleTx.documentNumber || singleTx.id],
        ['Date', formatDateWithSettings(singleTx.transactionDate, general)],
        ['Department', singleTx.reasonOrDepartment || '—'],
        ['Project Name', singleTx.projectName || '—'],
        ['Work Order No', singleTx.reference || '—'],
        ['Employee / Issued To', singleTx.counterparty || '—'],
        ['Material', singleMat ? `${singleMat.materialCode} — ${singleMat.materialName}` : singleTx.materialId],
        ['Issued / Used', `${formatQty(singleTx.issuedQuantity ?? singleTx.quantity)} / ${formatQty(singleTx.quantity)} ${singleUnit}`.trim()],
        ['Returned / Wastage', `${formatQty(singleTx.returnedQuantity ?? 0)} / ${formatQty(singleTx.wastageQuantity ?? 0)} ${singleUnit}`.trim()],
        ['Total Cost', formatCurrencyWithSettings(singleTx.totalValue, general)],
        ['Prepared By', singleTx.performedBy || '—'],
        ['Approved By', singleTx.approvedBy || ctx.settings.profile.managerName || '—'],
      ]
    : [
        ['Usage Entries', String(options.transactions.length)],
        ['Total Issued Qty', formatQty(totalIssued)],
        ['Total Actually Used', formatQty(totalUsed)],
        ['Returned / Wastage', `${formatQty(totalReturned)} / ${formatQty(totalWastage)}`],
        ['Total Consumption Cost', formatCurrencyWithSettings(totalCost, general)],
        ['Currency', general.currencyCode],
      ];

  const afterBoxY = drawKeyValueBox(
    doc,
    contentStartY,
    boxRows,
    ctx.settings.pdfBranding.accentColor
  );

  autoTable(doc, {
    startY: afterBoxY,
    showHead: 'everyPage',
    head: [
      isBatch
        ? [
            'Voucher No',
            'Date',
            'Department',
            'Project',
            'Work Order',
            'Issued To',
            'Code',
            'Material',
            'Issued',
            'Used',
            'Ret',
            'Waste',
            'Unit',
            'Unit Cost',
            'Total Cost',
            'Remarks',
          ]
        : ['Voucher No', 'Material', 'Issued', 'Used', 'Returned', 'Wastage', 'Unit Cost', 'Total Cost'],
    ],
    body:
      options.transactions.length > 0
        ? options.transactions.map((tx) => {
            const mat = matMap.get(tx.materialId);
            const uCode = mat ? unitMap.get(mat.unitId) ?? '' : '';
            const issued = tx.issuedQuantity ?? tx.quantity;
            const returned = tx.returnedQuantity ?? 0;
            const wastage = tx.wastageQuantity ?? 0;
            if (isBatch) {
              return [
                tx.documentNumber || tx.id,
                formatDateWithSettings(tx.transactionDate, general),
                tx.reasonOrDepartment || '—',
                tx.projectName || '—',
                tx.reference || '—',
                tx.counterparty || '—',
                mat?.materialCode ?? tx.materialId,
                mat?.materialName ?? '',
                formatQty(issued),
                formatQty(tx.quantity),
                formatQty(returned),
                formatQty(wastage),
                uCode,
                formatCurrencyWithSettings(tx.unitCost, general),
                formatCurrencyWithSettings(tx.totalValue, general),
                tx.notes || '—',
              ];
            }
            return [
              tx.documentNumber || tx.id,
              mat ? `${mat.materialCode} — ${mat.materialName}` : tx.materialId,
              `${formatQty(issued)} ${uCode}`.trim(),
              `${formatQty(tx.quantity)} ${uCode}`.trim(),
              `${formatQty(returned)} ${uCode}`.trim(),
              `${formatQty(wastage)} ${uCode}`.trim(),
              formatCurrencyWithSettings(tx.unitCost, general),
              formatCurrencyWithSettings(tx.totalValue, general),
            ];
          })
        : [
            isBatch
              ? ['—', '—', '—', '—', '—', '—', '—', 'No usage records found', '0', '0', '0', '0', '', '—', '—', '—']
              : ['—', 'No usage records found', '0', '0', '0', '0', '—', '—'],
          ],
    foot:
      options.transactions.length > 0
        ? [
            isBatch
              ? [
                  'TOTAL',
                  '',
                  '',
                  '',
                  '',
                  '',
                  '',
                  `${options.transactions.length} entries`,
                  formatQty(totalIssued),
                  formatQty(totalUsed),
                  formatQty(totalReturned),
                  formatQty(totalWastage),
                  '',
                  '',
                  formatCurrencyWithSettings(totalCost, general),
                  '',
                ]
              : [
                  'TOTAL',
                  '',
                  formatQty(totalIssued),
                  formatQty(totalUsed),
                  formatQty(totalReturned),
                  formatQty(totalWastage),
                  '',
                  formatCurrencyWithSettings(totalCost, general),
                ],
          ]
        : undefined,
    columnStyles: isBatch
      ? {
          8: { halign: 'right' },
          9: { halign: 'right' },
          10: { halign: 'right' },
          11: { halign: 'right' },
          13: { halign: 'right' },
          14: { halign: 'right', fontStyle: 'bold' },
        }
      : {
          2: { halign: 'right' },
          3: { halign: 'right' },
          4: { halign: 'right' },
          5: { halign: 'right' },
          6: { halign: 'right' },
          7: { halign: 'right', fontStyle: 'bold' },
        },
    styles: { fontSize: isBatch ? 6.5 : 8, cellPadding: isBatch ? 1.6 : 2.3, lineColor: [232, 228, 222], lineWidth: 0.15 },
    headStyles: { fillColor: accentRgb, textColor: [255, 255, 255], fontStyle: 'bold' },
    footStyles: { fillColor: [244, 241, 237], textColor: [28, 27, 25], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [250, 249, 247] },
    margin: { left: 14, right: 14 },
  });

  return finalizeDocumentWithSignaturesAndFooters(doc, ctx, {
    documentNumber: options.documentNumber,
    preparedBy: singleTx?.performedBy,
    approvedBy: singleTx?.approvedBy,
    lastContentY: getLastTableY(doc, afterBoxY + 25),
    filename: singleTx
      ? `Usage-Voucher-${options.documentNumber}`
      : `Daily-Usage-Report-${options.documentNumber}`,
    preview: options.preview,
  });
}

export function generateUsageSummaryPdf(
  ctx: PdfGenerationContext,
  options: {
    transactions: StockTransaction[];
    documentNumber: string;
    dateRangeLabel?: string;
    preview?: boolean;
  }
): PdfGenerationResult {
  const general = ctx.settings.general;
  const accentRgb = hexToRgb(ctx.settings.pdfBranding.accentColor, [154, 91, 37]);
  const matMap = new Map(ctx.materials.map((m) => [m.id, m]));
  const unitMap = new Map(ctx.units.map((u) => [u.id, u.code]));

  const { doc, contentStartY } = createBrandedDocument(ctx, {
    reportTitle: 'Material Usage Summary Report',
    documentNumber: options.documentNumber,
    subtitle: `Aggregated Consumption Summary · ${options.dateRangeLabel || 'All Dates'}`,
    orientation: 'landscape',
  });

  const byMaterial = new Map<
    string,
    { code: string; name: string; unit: string; issued: number; used: number; returned: number; wastage: number; totalCost: number; entries: number }
  >();
  for (const tx of options.transactions) {
    const mat = matMap.get(tx.materialId);
    const uCode = mat ? unitMap.get(mat.unitId) ?? '' : '';
    const existing = byMaterial.get(tx.materialId) ?? {
      code: mat?.materialCode ?? tx.materialId,
      name: mat?.materialName ?? 'Unknown Material',
      unit: uCode,
      issued: 0,
      used: 0,
      returned: 0,
      wastage: 0,
      totalCost: 0,
      entries: 0,
    };
    existing.issued += tx.issuedQuantity ?? tx.quantity;
    existing.used += tx.quantity;
    existing.returned += tx.returnedQuantity ?? 0;
    existing.wastage += tx.wastageQuantity ?? 0;
    existing.totalCost += tx.totalValue;
    existing.entries += 1;
    byMaterial.set(tx.materialId, existing);
  }

  const matRows = Array.from(byMaterial.values()).sort((a, b) => b.totalCost - a.totalCost);
  const totalCost = matRows.reduce((s, r) => s + r.totalCost, 0);
  const totalUsed = matRows.reduce((s, r) => s + r.used, 0);

  const afterBoxY = drawKeyValueBox(
    doc,
    contentStartY,
    [
      ['Usage Transactions', String(options.transactions.length)],
      ['Unique Materials Used', String(matRows.length)],
      ['Total Used Units', formatQty(totalUsed)],
      ['Total Consumption Cost', formatCurrencyWithSettings(totalCost, general)],
    ],
    ctx.settings.pdfBranding.accentColor
  );

  autoTable(doc, {
    startY: afterBoxY,
    showHead: 'everyPage',
    head: [['Material Code', 'Material Name', 'Unit', 'Vouchers', 'Issued Qty', 'Actually Used', 'Returned', 'Wastage', 'Total Consumption Cost']],
    body:
      matRows.length > 0
        ? matRows.map((r) => [
            r.code,
            r.name,
            r.unit || '—',
            String(r.entries),
            formatQty(r.issued),
            formatQty(r.used),
            formatQty(r.returned),
            formatQty(r.wastage),
            formatCurrencyWithSettings(r.totalCost, general),
          ])
        : [['—', 'No usage records found for selected period', '—', '0', '0', '0', '0', '0', '—']],
    foot:
      matRows.length > 0
        ? [
            [
              'TOTAL',
              `${matRows.length} materials`,
              '',
              String(options.transactions.length),
              formatQty(matRows.reduce((s, r) => s + r.issued, 0)),
              formatQty(totalUsed),
              formatQty(matRows.reduce((s, r) => s + r.returned, 0)),
              formatQty(matRows.reduce((s, r) => s + r.wastage, 0)),
              formatCurrencyWithSettings(totalCost, general),
            ],
          ]
        : undefined,
    columnStyles: {
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right' },
      6: { halign: 'right' },
      7: { halign: 'right' },
      8: { halign: 'right', fontStyle: 'bold' },
    },
    styles: { fontSize: 8, cellPadding: 2.3, lineColor: [232, 228, 222], lineWidth: 0.15 },
    headStyles: { fillColor: accentRgb, textColor: [255, 255, 255], fontStyle: 'bold' },
    footStyles: { fillColor: [244, 241, 237], textColor: [28, 27, 25], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [250, 249, 247] },
    margin: { left: 14, right: 14 },
  });

  return finalizeDocumentWithSignaturesAndFooters(doc, ctx, {
    documentNumber: options.documentNumber,
    lastContentY: getLastTableY(doc, afterBoxY + 25),
    filename: `Usage-Summary-${options.documentNumber}`,
    preview: options.preview,
  });
}

// 6. Material Return Voucher PDF
export function generateReturnVoucherPdf(
  ctx: PdfGenerationContext,
  options: { transactions: StockTransaction[]; documentNumber: string; preview?: boolean }
): PdfGenerationResult {
  return generateTransactionCollectionPdf(ctx, {
    reportTitle: 'Material Return Voucher',
    documentNumber: options.documentNumber,
    transactions: options.transactions,
    subtitle: `${options.transactions.length} stock/supplier return entry(ies)`,
    counterpartyHeader: 'Returned By / Vendor',
    reasonHeader: 'Return Reason',
    filenamePrefix: 'Return-Voucher',
    preview: options.preview,
  });
}

// 7. Wastage Report PDF
export function generateWastageReportPdf(
  ctx: PdfGenerationContext,
  options: { transactions: StockTransaction[]; documentNumber: string; preview?: boolean }
): PdfGenerationResult {
  return generateTransactionCollectionPdf(ctx, {
    reportTitle: 'Workshop Wastage Report',
    documentNumber: options.documentNumber,
    transactions: options.transactions,
    subtitle: `${options.transactions.length} wastage & scrap record(s)`,
    counterpartyHeader: 'Operator',
    reasonHeader: 'Wastage Cause',
    filenamePrefix: 'Wastage-Report',
    preview: options.preview,
  });
}

// 8. Stock Adjustment Voucher PDF
export function generateAdjustmentVoucherPdf(
  ctx: PdfGenerationContext,
  options: { transactions: StockTransaction[]; documentNumber: string; preview?: boolean }
): PdfGenerationResult {
  return generateTransactionCollectionPdf(ctx, {
    reportTitle: 'Stock Adjustment Voucher',
    documentNumber: options.documentNumber,
    transactions: options.transactions,
    subtitle: `${options.transactions.length} physical audit adjustment(s)`,
    counterpartyHeader: 'Auditor / Supervisor',
    reasonHeader: 'Variance Reason',
    filenamePrefix: 'Adjustment-Voucher',
    preview: options.preview,
  });
}

// 9. Purchase Management PDFs (Individual PO, Supplier Copy, Purchase List, Purchase Details)
export function generatePurchaseOrderPdf(
  ctx: PdfGenerationContext,
  payload: PurchaseOrderPayload,
  options?: { supplierCopy?: boolean; showFulfillmentColumns?: boolean; preview?: boolean }
): PdfGenerationResult {
  const general = ctx.settings.general;
  const accentRgb = hexToRgb(ctx.settings.pdfBranding.accentColor, [154, 91, 37]);
  const isSupplierCopy = Boolean(options?.supplierCopy);
  const showFulfillment = Boolean(
    options?.showFulfillmentColumns ||
      payload.items.some((i) => i.receivedQuantity !== undefined && i.receivedQuantity > 0)
  );

  const { doc, contentStartY } = createBrandedDocument(ctx, {
    reportTitle: isSupplierCopy ? 'Purchase Order (Supplier Copy)' : 'Purchase Order',
    documentNumber: payload.documentNumber,
    subtitle: `Supplier: ${payload.supplierName}${payload.status ? ` · Status: ${payload.status}` : ''}`,
    watermarkOverride: isSupplierCopy ? 'SUPPLIER COPY' : undefined,
  });

  const grandTotal = payload.items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0);

  const afterBoxY = drawKeyValueBox(
    doc,
    contentStartY,
    [
      ['PO Number', payload.documentNumber],
      ['Order Date', formatDateWithSettings(payload.orderDate, general)],
      ['Supplier', payload.supplierName],
      ['Supplier Contact', payload.supplierContact || '—'],
      [
        'Expected Delivery',
        payload.expectedDeliveryDate
          ? formatDateWithSettings(payload.expectedDeliveryDate, general)
          : '—',
      ],
      ['Order Total', formatCurrencyWithSettings(grandTotal, general)],
    ],
    ctx.settings.pdfBranding.accentColor
  );

  autoTable(doc, {
    startY: afterBoxY,
    showHead: 'everyPage',
    head: [
      showFulfillment && !isSupplierCopy
        ? ['#', 'Code', 'Description', 'Ordered', 'Received', 'Pending', 'Unit', 'Unit Price', 'Line Total']
        : ['#', 'Material Code', 'Description', 'Qty', 'Unit', 'Unit Price', 'Line Total'],
    ],
    body: payload.items.map((item, idx) => {
      if (showFulfillment && !isSupplierCopy) {
        const rec = item.receivedQuantity ?? 0;
        const pend = item.pendingQuantity ?? Math.max(0, item.quantity - rec);
        return [
          String(idx + 1),
          item.materialCode,
          item.materialName,
          formatQty(item.quantity),
          formatQty(rec),
          formatQty(pend),
          item.unitCode,
          formatCurrencyWithSettings(item.unitPrice, general),
          formatCurrencyWithSettings(item.quantity * item.unitPrice, general),
        ];
      }
      return [
        String(idx + 1),
        item.materialCode,
        item.materialName,
        formatQty(item.quantity),
        item.unitCode,
        formatCurrencyWithSettings(item.unitPrice, general),
        formatCurrencyWithSettings(item.quantity * item.unitPrice, general),
      ];
    }),
    foot: [
      showFulfillment && !isSupplierCopy
        ? [
            '',
            '',
            'GRAND TOTAL',
            formatQty(payload.items.reduce((s, i) => s + i.quantity, 0)),
            formatQty(payload.items.reduce((s, i) => s + (i.receivedQuantity ?? 0), 0)),
            formatQty(payload.items.reduce((s, i) => s + (i.pendingQuantity ?? i.quantity), 0)),
            '',
            '',
            formatCurrencyWithSettings(grandTotal, general),
          ]
        : ['', '', '', '', '', 'Grand Total', formatCurrencyWithSettings(grandTotal, general)],
    ],
    columnStyles:
      showFulfillment && !isSupplierCopy
        ? {
            0: { cellWidth: 8 },
            3: { halign: 'right' },
            4: { halign: 'right' },
            5: { halign: 'right' },
            7: { halign: 'right' },
            8: { halign: 'right', fontStyle: 'bold' },
          }
        : {
            0: { cellWidth: 8 },
            3: { halign: 'right' },
            5: { halign: 'right' },
            6: { halign: 'right', fontStyle: 'bold' },
          },
    styles: { fontSize: 8.2, cellPadding: 2.5, lineColor: [232, 228, 222], lineWidth: 0.15 },
    headStyles: { fillColor: accentRgb, textColor: [255, 255, 255], fontStyle: 'bold' },
    footStyles: { fillColor: [244, 241, 237], textColor: [28, 27, 25], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [250, 249, 247] },
    margin: { left: 14, right: 14 },
  });

  let finalY = getLastTableY(doc, afterBoxY + 25);
  if (payload.notes?.trim() || isSupplierCopy) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(60, 56, 52);
    doc.text(
      isSupplierCopy ? 'Supplier Fulfillment Instructions & Notes:' : 'Order Terms & Notes:',
      14,
      finalY + 8
    );
    doc.setFont('helvetica', 'normal');
    const noteBody = [
      payload.notes?.trim() || '',
      isSupplierCopy
        ? 'Please quote the PO Number above on all delivery challans and tax invoices.'
        : '',
    ]
      .filter(Boolean)
      .join(' ');
    doc.text(noteBody, 14, finalY + 13, { maxWidth: 180 });
    finalY += 20;
  }

  return finalizeDocumentWithSignaturesAndFooters(doc, ctx, {
    documentNumber: payload.documentNumber,
    preparedBy: payload.preparedBy,
    approvedBy: payload.approvedBy,
    lastContentY: finalY,
    filename: isSupplierCopy
      ? `Purchase-Order-SupplierCopy-${payload.documentNumber}`
      : `Purchase-Order-${payload.documentNumber}`,
    preview: options?.preview,
    watermarkOverride: isSupplierCopy ? 'SUPPLIER COPY' : undefined,
  });
}

export function generatePurchaseListPdf(
  ctx: PdfGenerationContext,
  orders: PurchaseOrder[],
  options?: { documentNumber?: string; dateRangeLabel?: string; preview?: boolean }
): PdfGenerationResult {
  const general = ctx.settings.general;
  const accentRgb = hexToRgb(ctx.settings.pdfBranding.accentColor, [154, 91, 37]);
  const documentNumber = options?.documentNumber || `POLIST-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}`;

  const { doc, contentStartY } = createBrandedDocument(ctx, {
    reportTitle: 'Purchase Orders Register',
    documentNumber,
    subtitle: `${orders.length} purchase order(s) · Period: ${options?.dateRangeLabel || 'All Dates'}`,
    orientation: 'landscape',
  });

  const totalOrdered = orders.reduce((s, o) => s + o.totalOrderedQty, 0);
  const totalReceived = orders.reduce((s, o) => s + o.totalReceivedQty, 0);
  const totalPending = orders.reduce((s, o) => s + o.totalPendingQty, 0);
  const totalAmount = orders.reduce((s, o) => s + o.totalAmount, 0);

  const afterBoxY = drawKeyValueBox(
    doc,
    contentStartY,
    [
      ['Total Purchase Orders', String(orders.length)],
      ['Total Spend', formatCurrencyWithSettings(totalAmount, general)],
      ['Ordered / Received Qty', `${formatQty(totalOrdered)} / ${formatQty(totalReceived)}`],
      ['Pending Delivery Qty', formatQty(totalPending)],
    ],
    ctx.settings.pdfBranding.accentColor
  );

  // Flatten PO items alongside PO headers so every required field (PO#, Date, Supplier, Material Name, Code, Ordered, Received, Pending, Unit Price, Total, Status) appears clearly
  const rows = orders.flatMap((po) =>
    po.items.map((item) => [
      po.poNumber,
      formatDateWithSettings(po.orderDate, general),
      po.supplierName,
      item.materialCode,
      item.materialName,
      formatQty(item.orderedQuantity),
      formatQty(item.receivedQuantity),
      formatQty(item.pendingQuantity),
      formatCurrencyWithSettings(item.unitPrice, general),
      formatCurrencyWithSettings(item.lineTotal, general),
      po.status,
    ])
  );

  autoTable(doc, {
    startY: afterBoxY,
    showHead: 'everyPage',
    head: [
      [
        'PO Number',
        'Purchase Date',
        'Supplier',
        'Code',
        'Material Name',
        'Ordered',
        'Received',
        'Pending',
        'Unit Price',
        'Total Amount',
        'Status',
      ],
    ],
    body:
      rows.length > 0
        ? rows
        : [['—', '—', '—', '—', 'No purchase orders match selected filters', '0', '0', '0', '—', '—', '—']],
    foot:
      rows.length > 0
        ? [
            [
              'TOTAL',
              '',
              `${orders.length} PO(s)`,
              '',
              '',
              formatQty(totalOrdered),
              formatQty(totalReceived),
              formatQty(totalPending),
              '',
              formatCurrencyWithSettings(totalAmount, general),
              '',
            ],
          ]
        : undefined,
    columnStyles: {
      5: { halign: 'right' },
      6: { halign: 'right' },
      7: { halign: 'right' },
      8: { halign: 'right' },
      9: { halign: 'right', fontStyle: 'bold' },
    },
    styles: { fontSize: 7.4, cellPadding: 2, lineColor: [232, 228, 222], lineWidth: 0.15 },
    headStyles: { fillColor: accentRgb, textColor: [255, 255, 255], fontStyle: 'bold' },
    footStyles: { fillColor: [244, 241, 237], textColor: [28, 27, 25], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [250, 249, 247] },
    margin: { left: 14, right: 14 },
  });

  return finalizeDocumentWithSignaturesAndFooters(doc, ctx, {
    documentNumber,
    lastContentY: getLastTableY(doc, afterBoxY + 25),
    filename: `Purchase-List-${documentNumber}`,
    preview: options?.preview,
  });
}

export function generatePurchaseDetailsPdf(
  ctx: PdfGenerationContext,
  orders: PurchaseOrder[],
  options?: { documentNumber?: string; dateRangeLabel?: string; preview?: boolean }
): PdfGenerationResult {
  const general = ctx.settings.general;
  const accentRgb = hexToRgb(ctx.settings.pdfBranding.accentColor, [154, 91, 37]);
  const documentNumber = options?.documentNumber || `PODET-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}`;

  const { doc, contentStartY } = createBrandedDocument(ctx, {
    reportTitle: 'Detailed Purchase Orders Breakdown',
    documentNumber,
    subtitle: `${orders.length} order(s) with fulfillment breakdown · ${options?.dateRangeLabel || 'All Dates'}`,
    orientation: 'portrait',
  });

  let cursorY = contentStartY;

  if (orders.length === 0) {
    autoTable(doc, {
      startY: cursorY,
      showHead: 'everyPage',
      head: [['PO Number', 'Supplier', 'Items', 'Total Amount', 'Status']],
      body: [['—', 'No matching purchase orders found', '0', '—', '—']],
      styles: { fontSize: 8.5, cellPadding: 2.5, lineColor: [232, 228, 222], lineWidth: 0.15 },
      headStyles: { fillColor: accentRgb, textColor: [255, 255, 255], fontStyle: 'bold' },
      margin: { left: 14, right: 14 },
    });
    cursorY = getLastTableY(doc, cursorY + 20);
  } else {
    for (const po of orders) {
      cursorY = drawSectionHeading(
        doc,
        cursorY,
        `${po.poNumber} · ${po.supplierName} · ${po.status} (${formatDateWithSettings(po.orderDate, general)})`,
        ctx.settings.pdfBranding.accentColor
      );
      autoTable(doc, {
        startY: cursorY,
        showHead: 'everyPage',
        head: [['Code', 'Material', 'Unit', 'Ordered', 'Received', 'Pending', 'Unit Price', 'Line Total']],
        body: po.items.map((item) => [
          item.materialCode,
          item.materialName,
          item.unitCode,
          formatQty(item.orderedQuantity),
          formatQty(item.receivedQuantity),
          formatQty(item.pendingQuantity),
          formatCurrencyWithSettings(item.unitPrice, general),
          formatCurrencyWithSettings(item.lineTotal, general),
        ]),
        foot: [
          [
            '',
            'PO Total',
            '',
            formatQty(po.totalOrderedQty),
            formatQty(po.totalReceivedQty),
            formatQty(po.totalPendingQty),
            '',
            formatCurrencyWithSettings(po.totalAmount, general),
          ],
        ],
        columnStyles: {
          3: { halign: 'right' },
          4: { halign: 'right' },
          5: { halign: 'right' },
          6: { halign: 'right' },
          7: { halign: 'right', fontStyle: 'bold' },
        },
        styles: { fontSize: 7.5, cellPadding: 2, lineColor: [232, 228, 222], lineWidth: 0.15 },
        headStyles: { fillColor: accentRgb, textColor: [255, 255, 255], fontStyle: 'bold' },
        footStyles: { fillColor: [244, 241, 237], textColor: [28, 27, 25], fontStyle: 'bold' },
        alternateRowStyles: { fillColor: [250, 249, 247] },
        margin: { left: 14, right: 14 },
      });
      cursorY = getLastTableY(doc, cursorY + 18) + 6;
    }
  }

  return finalizeDocumentWithSignaturesAndFooters(doc, ctx, {
    documentNumber,
    lastContentY: cursorY,
    filename: `Purchase-Details-${documentNumber}`,
    preview: options?.preview,
  });
}

// 10. Supplier Statement PDF
export function generateSupplierStatementPdf(
  ctx: PdfGenerationContext,
  options: { supplierName: string; documentNumber: string; preview?: boolean }
): PdfGenerationResult {
  const { supplierName, documentNumber } = options;
  const general = ctx.settings.general;
  const accentRgb = hexToRgb(ctx.settings.pdfBranding.accentColor, [154, 91, 37]);
  const unitMap = new Map(ctx.units.map((u) => [u.id, u.code]));
  const matMap = new Map(ctx.materials.map((m) => [m.id, m]));

  const normalizedSupplier = supplierName.trim().toLowerCase();
  const suppliedMaterials = ctx.materials.filter(
    (m) => m.supplier.trim().toLowerCase() === normalizedSupplier
  );
  const suppliedIds = new Set(suppliedMaterials.map((m) => m.id));
  const supplierTxs = ctx.transactions.filter(
    (t) =>
      t.counterparty.trim().toLowerCase() === normalizedSupplier ||
      (suppliedIds.has(t.materialId) &&
        (t.type === 'incoming' || t.type === 'return_to_supplier'))
  );

  const totalIncomingValue = supplierTxs
    .filter((t) => t.type === 'incoming')
    .reduce((sum, t) => sum + t.totalValue, 0);
  const totalReturnedValue = supplierTxs
    .filter((t) => t.type === 'return_to_supplier')
    .reduce((sum, t) => sum + t.totalValue, 0);

  const { doc, contentStartY } = createBrandedDocument(ctx, {
    reportTitle: `Supplier Account Statement: ${supplierName}`,
    documentNumber,
    subtitle: `${suppliedMaterials.length} catalog materials · ${supplierTxs.length} supply movements`,
  });

  const afterBoxY = drawKeyValueBox(
    doc,
    contentStartY,
    [
      ['Supplier Name', supplierName],
      ['Catalog Materials', String(suppliedMaterials.length)],
      ['Total Deliveries Value', formatCurrencyWithSettings(totalIncomingValue, general)],
      ['Returns to Supplier', formatCurrencyWithSettings(totalReturnedValue, general)],
      ['Net Supply Spend', formatCurrencyWithSettings(totalIncomingValue - totalReturnedValue, general)],
      ['Statement Ref', documentNumber],
    ],
    ctx.settings.pdfBranding.accentColor
  );

  autoTable(doc, {
    startY: afterBoxY,
    showHead: 'everyPage',
    head: [['Date', 'Doc / TXN Ref', 'Type', 'Material', 'Qty', 'Unit Cost', 'Total']],
    body:
      supplierTxs.length > 0
        ? supplierTxs.map((t) => {
            const mat = matMap.get(t.materialId);
            const unitCode = mat ? unitMap.get(mat.unitId) ?? '' : '';
            return [
              formatDateWithSettings(t.transactionDate, general),
              t.documentNumber || t.id,
              TRANSACTION_LABELS[t.type],
              mat ? `${mat.materialCode} — ${mat.materialName}` : t.materialId,
              `${t.quantity} ${unitCode}`.trim(),
              formatCurrencyWithSettings(t.unitCost, general),
              formatCurrencyWithSettings(t.totalValue, general),
            ];
          })
        : [['—', '—', 'No recorded deliveries or returns for this supplier', '—', '0', '—', '—']],
    columnStyles: {
      4: { halign: 'right' },
      5: { halign: 'right' },
      6: { halign: 'right', fontStyle: 'bold' },
    },
    styles: { fontSize: 8, cellPadding: 2.3, lineColor: [232, 228, 222], lineWidth: 0.15 },
    headStyles: { fillColor: accentRgb, textColor: [255, 255, 255], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [250, 249, 247] },
    margin: { left: 14, right: 14 },
  });

  return finalizeDocumentWithSignaturesAndFooters(doc, ctx, {
    documentNumber,
    lastContentY: getLastTableY(doc, afterBoxY + 25),
    filename: `Supplier-Statement-${supplierName}-${documentNumber}`,
    preview: options.preview,
  });
}

// 11. Daily Stock Register PDF
export function generateDailyStockRegisterPdf(
  ctx: PdfGenerationContext,
  options: { targetDate: string; documentNumber: string; preview?: boolean }
): PdfGenerationResult {
  const { targetDate, documentNumber } = options;
  const general = ctx.settings.general;
  const accentRgb = hexToRgb(ctx.settings.pdfBranding.accentColor, [154, 91, 37]);
  const matMap = new Map(ctx.materials.map((m) => [m.id, m]));
  const unitMap = new Map(ctx.units.map((u) => [u.id, u.code]));

  const dayTxs = ctx.transactions.filter((t) => t.transactionDate === targetDate);
  const totalIn = dayTxs
    .filter((t) => t.stockDelta > 0)
    .reduce((sum, t) => sum + t.stockDelta, 0);
  const totalOut = dayTxs
    .filter((t) => t.stockDelta < 0)
    .reduce((sum, t) => sum + Math.abs(t.stockDelta), 0);

  const { doc, contentStartY } = createBrandedDocument(ctx, {
    reportTitle: 'Daily Stock Register',
    documentNumber,
    subtitle: `Register Date: ${formatDateWithSettings(targetDate, general)}`,
    orientation: 'landscape',
  });

  const afterBoxY = drawKeyValueBox(
    doc,
    contentStartY,
    [
      ['Register Date', formatDateWithSettings(targetDate, general)],
      ['Total Movements', String(dayTxs.length)],
      ['Total Units In (+)', formatQty(totalIn)],
      ['Total Units Out (-)', formatQty(totalOut)],
    ],
    ctx.settings.pdfBranding.accentColor
  );

  autoTable(doc, {
    startY: afterBoxY,
    showHead: 'everyPage',
    head: [['Doc Ref', 'Material', 'Operation', 'Opening', 'Change', 'Closing', 'Value', 'Operator']],
    body:
      dayTxs.length > 0
        ? dayTxs.map((t) => {
            const mat = matMap.get(t.materialId);
            const unitCode = mat ? unitMap.get(mat.unitId) ?? '' : '';
            return [
              t.documentNumber || t.id,
              mat ? `${mat.materialCode} — ${mat.materialName}` : t.materialId,
              TRANSACTION_LABELS[t.type],
              `${t.previousStock} ${unitCode}`.trim(),
              `${t.stockDelta > 0 ? '+' : ''}${t.stockDelta} ${unitCode}`.trim(),
              `${t.newStock} ${unitCode}`.trim(),
              formatCurrencyWithSettings(t.totalValue, general),
              t.performedBy || '—',
            ];
          })
        : [['—', 'No stock movements recorded on this date', '—', '—', '—', '—', '—', '—']],
    columnStyles: {
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right' },
      6: { halign: 'right', fontStyle: 'bold' },
    },
    styles: { fontSize: 8, cellPadding: 2.3, lineColor: [232, 228, 222], lineWidth: 0.15 },
    headStyles: { fillColor: accentRgb, textColor: [255, 255, 255], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [250, 249, 247] },
    margin: { left: 14, right: 14 },
  });

  return finalizeDocumentWithSignaturesAndFooters(doc, ctx, {
    documentNumber,
    lastContentY: getLastTableY(doc, afterBoxY + 25),
    filename: `Daily-Stock-Register-${targetDate}`,
    preview: options.preview,
  });
}

// 12. Monthly Inventory Report PDF
export function generateMonthlyInventoryReportPdf(
  ctx: PdfGenerationContext,
  options: { monthKey: string; documentNumber: string; preview?: boolean }
): PdfGenerationResult {
  const { monthKey, documentNumber } = options;
  const general = ctx.settings.general;
  const accentRgb = hexToRgb(ctx.settings.pdfBranding.accentColor, [154, 91, 37]);
  const matMap = new Map(ctx.materials.map((m) => [m.id, m]));
  const unitMap = new Map(ctx.units.map((u) => [u.id, u.code]));

  const monthTxs = ctx.transactions.filter((t) => t.transactionDate.startsWith(monthKey));
  const incomingVal = monthTxs
    .filter((t) => t.type === 'incoming')
    .reduce((sum, t) => sum + t.totalValue, 0);
  const usageVal = monthTxs
    .filter((t) => t.type === 'usage')
    .reduce((sum, t) => sum + t.totalValue, 0);
  const wastageVal = monthTxs
    .filter((t) => t.type === 'wastage')
    .reduce((sum, t) => sum + t.totalValue, 0);
  const closingValuation = ctx.materials.reduce(
    (sum, m) => sum + m.currentStock * m.purchasePrice,
    0
  );

  const { doc, contentStartY } = createBrandedDocument(ctx, {
    reportTitle: `Monthly Inventory Report (${monthKey})`,
    documentNumber,
    subtitle: `${monthTxs.length} stock movement(s) in ${monthKey}`,
    orientation: 'landscape',
  });

  const afterBoxY = drawKeyValueBox(
    doc,
    contentStartY,
    [
      ['Reporting Month', monthKey],
      ['Current Closing Valuation', formatCurrencyWithSettings(closingValuation, general)],
      ['Incoming Purchases', formatCurrencyWithSettings(incomingVal, general)],
      ['Workshop Consumption', formatCurrencyWithSettings(usageVal, general)],
      ['Wastage Cost', formatCurrencyWithSettings(wastageVal, general)],
      ['Transactions Logged', String(monthTxs.length)],
    ],
    ctx.settings.pdfBranding.accentColor
  );

  autoTable(doc, {
    startY: afterBoxY,
    showHead: 'everyPage',
    head: [['Date', 'Doc Ref', 'Material', 'Operation', 'Reference', 'Qty Delta', 'Value']],
    body:
      monthTxs.length > 0
        ? monthTxs.map((t) => {
            const mat = matMap.get(t.materialId);
            const unitCode = mat ? unitMap.get(mat.unitId) ?? '' : '';
            return [
              formatDateWithSettings(t.transactionDate, general),
              t.documentNumber || t.id,
              mat ? `${mat.materialCode} — ${mat.materialName}` : t.materialId,
              TRANSACTION_LABELS[t.type],
              t.reference || t.reasonOrDepartment || '—',
              `${t.stockDelta > 0 ? '+' : ''}${t.stockDelta} ${unitCode}`.trim(),
              formatCurrencyWithSettings(t.totalValue, general),
            ];
          })
        : [['—', '—', `No transactions recorded in ${monthKey}`, '—', '—', '—', '—']],
    columnStyles: {
      5: { halign: 'right' },
      6: { halign: 'right', fontStyle: 'bold' },
    },
    styles: { fontSize: 8, cellPadding: 2.3, lineColor: [232, 228, 222], lineWidth: 0.15 },
    headStyles: { fillColor: accentRgb, textColor: [255, 255, 255], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [250, 249, 247] },
    margin: { left: 14, right: 14 },
  });

  return finalizeDocumentWithSignaturesAndFooters(doc, ctx, {
    documentNumber,
    lastContentY: getLastTableY(doc, afterBoxY + 25),
    filename: `Monthly-Inventory-Report-${monthKey}`,
    preview: options.preview,
  });
}

// 13. Yearly Inventory Report PDF
export function generateYearlyInventoryReportPdf(
  ctx: PdfGenerationContext,
  options: { year: string; documentNumber: string; preview?: boolean }
): PdfGenerationResult {
  const { year, documentNumber } = options;
  const general = ctx.settings.general;
  const accentRgb = hexToRgb(ctx.settings.pdfBranding.accentColor, [154, 91, 37]);

  const yearTxs = ctx.transactions.filter((t) => t.transactionDate.startsWith(year));
  const incomingVal = yearTxs
    .filter((t) => t.type === 'incoming')
    .reduce((sum, t) => sum + t.totalValue, 0);
  const usageVal = yearTxs
    .filter((t) => t.type === 'usage')
    .reduce((sum, t) => sum + t.totalValue, 0);
  const wastageVal = yearTxs
    .filter((t) => t.type === 'wastage')
    .reduce((sum, t) => sum + t.totalValue, 0);
  const closingValuation = ctx.materials.reduce(
    (sum, m) => sum + m.currentStock * m.purchasePrice,
    0
  );

  const monthNames = [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
  ];

  const monthlyRows = monthNames.map((name, idx) => {
    const prefix = `${year}-${String(idx + 1).padStart(2, '0')}`;
    const slice = yearTxs.filter((t) => t.transactionDate.startsWith(prefix));
    const inSum = slice.filter((t) => t.type === 'incoming').reduce((s, t) => s + t.totalValue, 0);
    const useSum = slice.filter((t) => t.type === 'usage').reduce((s, t) => s + t.totalValue, 0);
    const wstSum = slice.filter((t) => t.type === 'wastage').reduce((s, t) => s + t.totalValue, 0);
    const retSum = slice
      .filter((t) => t.type === 'return_to_stock' || t.type === 'return_to_supplier')
      .reduce((s, t) => s + t.totalValue, 0);

    return [
      `${name} ${year}`,
      String(slice.length),
      formatCurrencyWithSettings(inSum, general),
      formatCurrencyWithSettings(useSum, general),
      formatCurrencyWithSettings(retSum, general),
      formatCurrencyWithSettings(wstSum, general),
    ];
  });

  const { doc, contentStartY } = createBrandedDocument(ctx, {
    reportTitle: `Yearly Inventory Report (${year})`,
    documentNumber,
    subtitle: `Annual Workshop Summary · FY ${year}`,
    orientation: 'landscape',
  });

  const afterBoxY = drawKeyValueBox(
    doc,
    contentStartY,
    [
      ['Reporting Year', year],
      ['Current Inventory Value', formatCurrencyWithSettings(closingValuation, general)],
      ['Annual Incoming Spend', formatCurrencyWithSettings(incomingVal, general)],
      ['Annual Workshop Usage', formatCurrencyWithSettings(usageVal, general)],
      ['Annual Wastage Loss', formatCurrencyWithSettings(wastageVal, general)],
      ['Annual Transactions', String(yearTxs.length)],
    ],
    ctx.settings.pdfBranding.accentColor
  );

  autoTable(doc, {
    startY: afterBoxY,
    showHead: 'everyPage',
    head: [['Month', 'Entries', 'Incoming Value', 'Usage Value', 'Returns Value', 'Wastage Cost']],
    body: monthlyRows,
    columnStyles: {
      1: { halign: 'right' },
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right', fontStyle: 'bold' },
    },
    styles: { fontSize: 8.4, cellPadding: 2.5, lineColor: [232, 228, 222], lineWidth: 0.15 },
    headStyles: { fillColor: accentRgb, textColor: [255, 255, 255], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [250, 249, 247] },
    margin: { left: 14, right: 14 },
  });

  return finalizeDocumentWithSignaturesAndFooters(doc, ctx, {
    documentNumber,
    lastContentY: getLastTableY(doc, afterBoxY + 25),
    filename: `Yearly-Inventory-Report-${year}`,
    preview: options.preview,
  });
}
