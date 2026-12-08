import * as XLSX from 'xlsx';
import {
  Category,
  InventoryExportColumnKey,
  Material,
  PurchaseOrder,
  StockTransaction,
  UnitOfMeasurement,
  WorkshopSettings,
} from '../types/inventory';
import { formatDateWithSettings, formatWorkshopFullAddress } from './formatting';
import {
  ALL_INVENTORY_EXPORT_COLUMNS,
  DashboardReportData,
  InventoryPeriodRow,
  InventoryPeriodTotals,
} from './reportAnalytics';
import { TRANSACTION_LABELS } from './transactions';

export interface ExcelExportContext {
  settings: WorkshopSettings;
  materials: Material[];
  categories: Category[];
  units: UnitOfMeasurement[];
}

function sanitizeSheetName(name: string): string {
  return name.replace(/[\\/?*[\]:]/g, '-').slice(0, 31) || 'Sheet1';
}

function sanitizeFilename(raw: string): string {
  return (
    raw
      .trim()
      .replace(/[^a-zA-Z0-9._-]+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '') || 'workshop-export'
  );
}

export function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const formulaSafe = /^[=+\-@]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(formulaSafe)) {
    return `"${formulaSafe.replace(/"/g, '""')}"`;
  }
  return formulaSafe;
}

function triggerCsvDownload(filename: string, rows: Array<Array<string | number>>): void {
  const csvBody = rows.map((row) => row.map(escapeCsvCell).join(',')).join('\n');
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const blob = new Blob([csvBody], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${sanitizeFilename(filename)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function autoFitColumns(rows: Array<Array<string | number | null | undefined>>): Array<{ wch: number }> {
  const colWidths: number[] = [];
  for (const row of rows) {
    row.forEach((cell, idx) => {
      const len = cell === null || cell === undefined ? 0 : String(cell).length;
      colWidths[idx] = Math.min(48, Math.max(colWidths[idx] ?? 10, len + 3));
    });
  }
  return colWidths.map((wch) => ({ wch }));
}

function appendAoaSheet(
  wb: XLSX.WorkBook,
  title: string,
  rows: Array<Array<string | number>>
): void {
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = autoFitColumns(rows);
  XLSX.utils.book_append_sheet(wb, ws, sanitizeSheetName(title));
}

function saveWorkbook(wb: XLSX.WorkBook, filename: string): void {
  if (typeof window === 'undefined') return;
  XLSX.writeFile(wb, `${sanitizeFilename(filename)}.xlsx`);
}

// 1. Dashboard Excel & CSV
export function buildDashboardWorkbook(
  ctx: ExcelExportContext,
  data: DashboardReportData
): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  const { settings, materials, categories, units } = ctx;
  const matMap = new Map(materials.map((m) => [m.id, m]));
  const catMap = new Map(categories.map((c) => [c.id, c.name]));
  const unitMap = new Map(units.map((u) => [u.id, u.code]));

  const summaryRows: Array<Array<string | number>> = [
    [settings.profile.workshopName || 'Furniture Workshop', 'Workshop Inventory Dashboard'],
    ['Address', formatWorkshopFullAddress(settings.profile) || '—'],
    ['Contact', [settings.profile.primaryPhone, settings.profile.email].filter(Boolean).join(' | ')],
    ['Reporting Period', data.dateRangeLabel],
    ['Generated At', new Date().toISOString()],
    [],
    ['Metric', 'Value', 'Notes'],
    ['Total Active Materials', data.totalMaterials, 'Active catalog SKUs'],
    ['Total Categories', data.totalCategories, 'Configured material groups'],
    ['Total Inventory Quantity', data.totalStockQty, 'Sum of stock across active materials'],
    ['Total Inventory Value', data.totalInventoryValue, settings.general.currencyCode],
    ["Today's Incoming Stock Qty", data.todayIncomingQty, `Value: ${data.todayIncomingValue}`],
    ["Today's Material Consumption Qty", data.todayUsageQty, `Value: ${data.todayUsageValue}`],
    ["Today's Wastage Qty", data.todayWastageQty, `Value: ${data.todayWastageValue}`],
    ['Low Stock Items Count', data.lowStockItems.length, 'At or below minimum stock'],
    ['Out of Stock Items Count', data.outOfStockItems.length, 'Zero or negative stock'],
    ['Open Purchase Orders', data.openPurchaseOrdersCount, 'Draft / Ordered / Partially Received'],
  ];
  appendAoaSheet(wb, 'Dashboard Summary', summaryRows);

  const catRows: Array<Array<string | number>> = [
    ['Category', 'Materials Count', 'Total Stock Qty', `Inventory Value (${settings.general.currencyCode})`],
    ...data.categorySummaries.map((c) => [c.categoryName, c.materialCount, c.stockQty, c.totalValue]),
  ];
  appendAoaSheet(wb, 'Category Summary', catRows);

  const alertRows: Array<Array<string | number>> = [
    ['Alert Type', 'Material Code', 'Material Name', 'Category', 'Available Stock', 'Min Stock', 'Unit', 'Unit Cost'],
    ...data.outOfStockItems.map((m) => [
      'Out of Stock',
      m.materialCode,
      m.materialName,
      catMap.get(m.categoryId) ?? 'Uncategorized',
      m.currentStock,
      m.minimumStock,
      unitMap.get(m.unitId) ?? '',
      m.purchasePrice,
    ]),
    ...data.lowStockItems.map((m) => [
      'Low Stock',
      m.materialCode,
      m.materialName,
      catMap.get(m.categoryId) ?? 'Uncategorized',
      m.currentStock,
      m.minimumStock,
      unitMap.get(m.unitId) ?? '',
      m.purchasePrice,
    ]),
  ];
  appendAoaSheet(wb, 'Low & Out of Stock', alertRows);

  const txRows: Array<Array<string | number>> = [
    ['Date', 'Doc Ref', 'Operation', 'Material Code', 'Material Name', 'Qty Delta', 'Unit', 'Value', 'Reference', 'Performed By'],
    ...data.recentTransactions.map((tx) => {
      const mat = matMap.get(tx.materialId);
      const unitCode = mat ? unitMap.get(mat.unitId) ?? '' : '';
      return [
        tx.transactionDate,
        tx.documentNumber || tx.id,
        TRANSACTION_LABELS[tx.type],
        mat?.materialCode ?? tx.materialId,
        mat?.materialName ?? '',
        tx.stockDelta,
        unitCode,
        tx.totalValue,
        tx.reference,
        tx.performedBy,
      ];
    }),
  ];
  appendAoaSheet(wb, 'Recent Transactions', txRows);

  const monthlyRows: Array<Array<string | number>> = [
    ['Month', 'Incoming Qty', 'Incoming Value', 'Usage Qty', 'Usage Value', 'Wastage Qty', 'Wastage Value', 'Returns Qty'],
    ...data.monthlySummary.map((m) => [
      m.monthKey,
      m.incomingQty,
      m.incomingValue,
      m.usageQty,
      m.usageValue,
      m.wastageQty,
      m.wastageValue,
      m.returnsQty,
    ]),
  ];
  appendAoaSheet(wb, 'Monthly Summary', monthlyRows);

  return wb;
}

export function exportDashboardExcel(
  ctx: ExcelExportContext,
  data: DashboardReportData,
  filename = `Workshop-Dashboard-${new Date().toISOString().slice(0, 10)}`
): void {
  saveWorkbook(buildDashboardWorkbook(ctx, data), filename);
}

export function exportDashboardCsv(
  ctx: ExcelExportContext,
  data: DashboardReportData,
  filename = `Workshop-Dashboard-${new Date().toISOString().slice(0, 10)}`
): void {
  const rows: Array<Array<string | number>> = [
    ['Workshop', ctx.settings.profile.workshopName],
    ['Period', data.dateRangeLabel],
    ['Metric', 'Value'],
    ['Total Materials', data.totalMaterials],
    ['Total Categories', data.totalCategories],
    ['Total Stock Quantity', data.totalStockQty],
    ['Total Inventory Value', data.totalInventoryValue],
    ["Today's Incoming Stock", data.todayIncomingQty],
    ["Today's Material Consumption", data.todayUsageQty],
    ["Today's Wastage", data.todayWastageQty],
    ['Low Stock Items', data.lowStockItems.length],
    ['Out of Stock Items', data.outOfStockItems.length],
  ];
  triggerCsvDownload(filename, rows);
}

// 2. Purchase Management Excel & CSV
export function buildPurchasesWorkbook(
  orders: PurchaseOrder[],
  settings: WorkshopSettings
): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  const general = settings.general;

  const summaryRows: Array<Array<string | number>> = [
    [
      'PO Number',
      'Purchase Date',
      'Expected Delivery',
      'Supplier',
      'Material Codes & Names',
      'Ordered Qty',
      'Received Qty',
      'Pending Qty',
      'Avg Unit Price',
      `Total Amount (${general.currencyCode})`,
      'Purchase Status',
      'Prepared By',
      'Notes',
    ],
    ...orders.map((po) => {
      const avgUnitPrice =
        po.totalOrderedQty > 0
          ? Math.round((po.totalAmount / po.totalOrderedQty) * 100) / 100
          : 0;
      return [
        po.poNumber,
        formatDateWithSettings(po.orderDate, general),
        po.expectedDeliveryDate ? formatDateWithSettings(po.expectedDeliveryDate, general) : '',
        po.supplierName,
        po.items.map((i) => `${i.materialCode} (${i.materialName})`).join('; '),
        po.totalOrderedQty,
        po.totalReceivedQty,
        po.totalPendingQty,
        avgUnitPrice,
        po.totalAmount,
        po.status,
        po.preparedBy,
        po.notes,
      ];
    }),
  ];
  appendAoaSheet(wb, 'Purchase Orders', summaryRows);

  const lineRows: Array<Array<string | number>> = [
    [
      'PO Number',
      'Purchase Date',
      'Supplier',
      'Material Code',
      'Material Name',
      'Unit',
      'Ordered Qty',
      'Received Qty',
      'Pending Qty',
      'Unit Price',
      'Line Total',
      'Purchase Status',
    ],
    ...orders.flatMap((po) =>
      po.items.map((item) => [
        po.poNumber,
        po.orderDate,
        po.supplierName,
        item.materialCode,
        item.materialName,
        item.unitCode,
        item.orderedQuantity,
        item.receivedQuantity,
        item.pendingQuantity,
        item.unitPrice,
        item.lineTotal,
        po.status,
      ])
    ),
  ];
  appendAoaSheet(wb, 'PO Line Items', lineRows);

  return wb;
}

export function exportPurchasesExcel(
  orders: PurchaseOrder[],
  settings: WorkshopSettings,
  filename = `Purchase-Orders-${new Date().toISOString().slice(0, 10)}`
): void {
  saveWorkbook(buildPurchasesWorkbook(orders, settings), filename);
}

export function exportPurchasesCsv(
  orders: PurchaseOrder[],
  settings: WorkshopSettings,
  filename = `Purchase-Orders-${new Date().toISOString().slice(0, 10)}`
): void {
  const rows: Array<Array<string | number>> = [
    [
      'PO Number',
      'Purchase Date',
      'Supplier',
      'Material Code',
      'Material Name',
      'Ordered Qty',
      'Received Qty',
      'Pending Qty',
      'Unit Price',
      `Total Amount (${settings.general.currencyCode})`,
      'Purchase Status',
    ],
    ...orders.flatMap((po) =>
      po.items.map((item) => [
        po.poNumber,
        po.orderDate,
        po.supplierName,
        item.materialCode,
        item.materialName,
        item.orderedQuantity,
        item.receivedQuantity,
        item.pendingQuantity,
        item.unitPrice,
        item.lineTotal,
        po.status,
      ])
    ),
  ];
  triggerCsvDownload(filename, rows);
}

// 3. Daily Material Usage Excel & CSV (Full 19-Column Schema)
export function getUsageExportRows(
  ctx: ExcelExportContext,
  transactions: StockTransaction[]
): Array<Array<string | number>> {
  const matMap = new Map(ctx.materials.map((m) => [m.id, m]));
  const unitMap = new Map(ctx.units.map((u) => [u.id, u.code]));

  const header: Array<string | number> = [
    'Usage Voucher Number',
    'Date',
    'Department',
    'Project Name',
    'Work Order Number',
    'Employee / Issued To',
    'Material Code',
    'Material Name',
    'Issued Quantity',
    'Actually Used Quantity',
    'Returned Quantity',
    'Wastage Quantity',
    'Unit',
    `Unit Cost (${ctx.settings.general.currencyCode})`,
    `Total Consumption Cost (${ctx.settings.general.currencyCode})`,
    'Approved By',
    'Prepared By',
    'Remarks',
  ];

  const body = transactions.map((tx) => {
    const mat = matMap.get(tx.materialId);
    const unitCode = mat ? unitMap.get(mat.unitId) ?? '' : '';
    const issuedQty = tx.issuedQuantity ?? tx.quantity;
    const returnedQty = tx.returnedQuantity ?? 0;
    const wastageQty = tx.wastageQuantity ?? 0;
    return [
      tx.documentNumber || tx.id,
      tx.transactionDate,
      tx.reasonOrDepartment || '—',
      tx.projectName || '—',
      tx.reference || '—',
      tx.counterparty || '—',
      mat?.materialCode ?? tx.materialId,
      mat?.materialName ?? '',
      issuedQty,
      tx.quantity,
      returnedQty,
      wastageQty,
      unitCode,
      tx.unitCost,
      tx.totalValue,
      tx.approvedBy || ctx.settings.profile.managerName || '—',
      tx.performedBy || ctx.settings.profile.contactPerson || '—',
      tx.notes || '',
    ];
  });

  return [header, ...body];
}

export function buildUsageWorkbook(
  ctx: ExcelExportContext,
  transactions: StockTransaction[]
): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  const rows = getUsageExportRows(ctx, transactions);
  appendAoaSheet(wb, 'Daily Material Usage', rows);
  return wb;
}

export function exportUsageExcel(
  ctx: ExcelExportContext,
  transactions: StockTransaction[],
  filename = `Material-Usage-${new Date().toISOString().slice(0, 10)}`
): void {
  saveWorkbook(buildUsageWorkbook(ctx, transactions), filename);
}

export function exportUsageCsv(
  ctx: ExcelExportContext,
  transactions: StockTransaction[],
  filename = `Material-Usage-${new Date().toISOString().slice(0, 10)}`
): void {
  triggerCsvDownload(filename, getUsageExportRows(ctx, transactions));
}

// 4. General Stock Operations Excel & CSV (Incoming, Returns, Wastage, Adjustments)
export function getTransactionsExportRows(
  ctx: ExcelExportContext,
  transactions: StockTransaction[]
): Array<Array<string | number>> {
  const matMap = new Map(ctx.materials.map((m) => [m.id, m]));
  const unitMap = new Map(ctx.units.map((u) => [u.id, u.code]));

  const header: Array<string | number> = [
    'Document / TXN Ref',
    'Date',
    'Operation',
    'Material Code',
    'Material Name',
    'Quantity',
    'Stock Delta',
    'Unit',
    'Previous Stock',
    'New Stock',
    `Unit Cost (${ctx.settings.general.currencyCode})`,
    `Total Value (${ctx.settings.general.currencyCode})`,
    'Reference / PO / Job',
    'Department / Bay / Reason',
    'Counterparty / Supplier',
    'Performed By',
    'Remarks',
  ];

  const body = transactions.map((tx) => {
    const mat = matMap.get(tx.materialId);
    const unitCode = mat ? unitMap.get(mat.unitId) ?? '' : '';
    return [
      tx.documentNumber || tx.id,
      tx.transactionDate,
      TRANSACTION_LABELS[tx.type],
      mat?.materialCode ?? tx.materialId,
      mat?.materialName ?? '',
      tx.quantity,
      tx.stockDelta,
      unitCode,
      tx.previousStock,
      tx.newStock,
      tx.unitCost,
      tx.totalValue,
      tx.reference,
      tx.reasonOrDepartment,
      tx.counterparty,
      tx.performedBy,
      tx.notes,
    ];
  });

  return [header, ...body];
}

export function exportTransactionsExcel(
  ctx: ExcelExportContext,
  transactions: StockTransaction[],
  sheetTitle: string,
  filename: string
): void {
  const wb = XLSX.utils.book_new();
  appendAoaSheet(wb, sheetTitle, getTransactionsExportRows(ctx, transactions));
  saveWorkbook(wb, filename);
}

export function exportTransactionsCsv(
  ctx: ExcelExportContext,
  transactions: StockTransaction[],
  filename: string
): void {
  triggerCsvDownload(filename, getTransactionsExportRows(ctx, transactions));
}

// 5. Inventory List Excel & CSV (Configurable Columns + Grand Totals)
function getInventoryColumnValue(
  row: InventoryPeriodRow,
  key: InventoryExportColumnKey
): string | number {
  switch (key) {
    case 'serial':
      return row.serial;
    case 'materialCode':
      return row.materialCode;
    case 'materialName':
      return row.materialName;
    case 'category':
      return row.categoryName;
    case 'unit':
      return row.unitCode;
    case 'openingStock':
      return row.openingStock;
    case 'totalIncoming':
      return row.incomingQty;
    case 'totalReturns':
      return row.returnQty;
    case 'totalUsage':
      return row.usageQty;
    case 'totalWastage':
      return row.wastageQty;
    case 'adjustments':
      return row.adjustmentQty;
    case 'availableStock':
      return row.availableStock;
    case 'unitCost':
      return row.unitCost;
    case 'totalStockValue':
      return row.totalStockValue;
    case 'stockStatus':
      return row.stockStatus;
  }
}

function getInventoryColumnTotal(
  totals: InventoryPeriodTotals,
  key: InventoryExportColumnKey,
  idx: number
): string | number {
  if (idx === 0) return 'GRAND TOTAL';
  switch (key) {
    case 'openingStock':
      return totals.openingStock;
    case 'totalIncoming':
      return totals.incomingQty;
    case 'totalReturns':
      return totals.returnQty;
    case 'totalUsage':
      return totals.usageQty;
    case 'totalWastage':
      return totals.wastageQty;
    case 'adjustments':
      return totals.adjustmentQty;
    case 'availableStock':
      return totals.availableStock;
    case 'totalStockValue':
      return totals.totalStockValue;
    default:
      return '';
  }
}

export function getInventoryExportRows(
  rows: InventoryPeriodRow[],
  totals: InventoryPeriodTotals,
  selectedColumns: InventoryExportColumnKey[]
): Array<Array<string | number>> {
  const labelMap = new Map(ALL_INVENTORY_EXPORT_COLUMNS.map((c) => [c.key, c.label]));
  const cols = selectedColumns.length > 0 ? selectedColumns : ALL_INVENTORY_EXPORT_COLUMNS.map((c) => c.key);

  const header = cols.map((k) => labelMap.get(k) ?? k);
  const body = rows.map((row) => cols.map((k) => getInventoryColumnValue(row, k)));
  const footer = cols.map((k, idx) => getInventoryColumnTotal(totals, k, idx));

  return [header, ...body, footer];
}

export function buildInventoryWorkbook(
  ctx: ExcelExportContext,
  rows: InventoryPeriodRow[],
  totals: InventoryPeriodTotals,
  selectedColumns: InventoryExportColumnKey[],
  dateRangeLabel: string
): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  const tableRows = getInventoryExportRows(rows, totals, selectedColumns);
  const sheetRows: Array<Array<string | number>> = [
    [ctx.settings.profile.workshopName || 'Furniture Workshop', 'Inventory Valuation & Movement Report'],
    ['Period', dateRangeLabel, 'Currency', ctx.settings.general.currencyCode],
    [],
    ...tableRows,
  ];
  appendAoaSheet(wb, 'Workshop Inventory', sheetRows);
  return wb;
}

export function exportInventoryExcel(
  ctx: ExcelExportContext,
  rows: InventoryPeriodRow[],
  totals: InventoryPeriodTotals,
  selectedColumns: InventoryExportColumnKey[],
  dateRangeLabel: string,
  filename = `Workshop-Inventory-${new Date().toISOString().slice(0, 10)}`
): void {
  saveWorkbook(buildInventoryWorkbook(ctx, rows, totals, selectedColumns, dateRangeLabel), filename);
}

export function exportInventoryCsv(
  rows: InventoryPeriodRow[],
  totals: InventoryPeriodTotals,
  selectedColumns: InventoryExportColumnKey[],
  filename = `Workshop-Inventory-${new Date().toISOString().slice(0, 10)}`
): void {
  triggerCsvDownload(filename, getInventoryExportRows(rows, totals, selectedColumns));
}
