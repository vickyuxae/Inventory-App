import {
  Category,
  ExportDatePreset,
  InventoryExportColumnKey,
  Material,
  PurchaseOrder,
  ReportFilterState,
  StockTransaction,
  UnitOfMeasurement,
} from '../types/inventory';
import { getStockHealth } from './storage';

export function formatIsoDateLocal(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function createDefaultFilterState(datePreset: ExportDatePreset = 'today'): ReportFilterState {
  return {
    datePreset,
    startDate: '',
    endDate: '',
    materialId: 'all',
    categoryId: 'all',
    supplier: 'all',
    project: 'all',
    department: 'all',
    status: 'all',
    searchQuery: '',
  };
}

export function resolveDateRange(
  preset: ExportDatePreset,
  customStart: string = '',
  customEnd: string = '',
  now: Date = new Date()
): { startDate: string; endDate: string; label: string } {
  const todayStr = formatIsoDateLocal(now);

  if (preset === 'today') {
    return { startDate: todayStr, endDate: todayStr, label: `Today (${todayStr})` };
  }

  if (preset === 'yesterday') {
    const y = new Date(now);
    y.setDate(now.getDate() - 1);
    const yStr = formatIsoDateLocal(y);
    return { startDate: yStr, endDate: yStr, label: `Yesterday (${yStr})` };
  }

  if (preset === 'this_week') {
    const dayOfWeek = now.getDay(); // 0 = Sun ... 6 = Sat
    const diffToMon = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
    const start = new Date(now);
    start.setDate(now.getDate() - diffToMon);
    return {
      startDate: formatIsoDateLocal(start),
      endDate: todayStr,
      label: `This Week (${formatIsoDateLocal(start)} to ${todayStr})`,
    };
  }

  if (preset === 'this_month') {
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    return {
      startDate: formatIsoDateLocal(start),
      endDate: todayStr,
      label: `This Month (${formatIsoDateLocal(start)} to ${todayStr})`,
    };
  }

  if (preset === 'last_month') {
    const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const end = new Date(now.getFullYear(), now.getMonth(), 0);
    return {
      startDate: formatIsoDateLocal(start),
      endDate: formatIsoDateLocal(end),
      label: `Last Month (${formatIsoDateLocal(start)} to ${formatIsoDateLocal(end)})`,
    };
  }

  if (preset === 'this_year') {
    const start = `${now.getFullYear()}-01-01`;
    return {
      startDate: start,
      endDate: todayStr,
      label: `This Year (${start} to ${todayStr})`,
    };
  }

  if (preset === 'custom') {
    const start = customStart.trim();
    const end = customEnd.trim();
    if (start && end && start > end) {
      return { startDate: end, endDate: start, label: `${end} to ${start}` };
    }
    return {
      startDate: start,
      endDate: end,
      label:
        start && end
          ? `${start} to ${end}`
          : start
          ? `From ${start}`
          : end
          ? `Through ${end}`
          : 'Custom Date Range',
    };
  }

  return { startDate: '', endDate: '', label: 'All Dates' };
}

export function filterTransactions(
  transactions: StockTransaction[],
  materials: Material[],
  filters: ReportFilterState,
  now: Date = new Date()
): StockTransaction[] {
  const matMap = new Map(materials.map((m) => [m.id, m]));
  const { startDate, endDate } = resolveDateRange(
    filters.datePreset,
    filters.startDate,
    filters.endDate,
    now
  );
  const q = filters.searchQuery.trim().toLowerCase();

  return transactions.filter((tx) => {
    if (startDate && tx.transactionDate < startDate) return false;
    if (endDate && tx.transactionDate > endDate) return false;

    const mat = matMap.get(tx.materialId);
    if (filters.materialId !== 'all' && tx.materialId !== filters.materialId) return false;
    if (filters.categoryId !== 'all' && mat?.categoryId !== filters.categoryId) return false;

    if (filters.supplier !== 'all') {
      const targetSup = filters.supplier.trim().toLowerCase();
      const txSup = tx.counterparty.trim().toLowerCase();
      const matSup = (mat?.supplier ?? '').trim().toLowerCase();
      if (txSup !== targetSup && matSup !== targetSup) return false;
    }

    if (filters.project !== 'all') {
      const targetProj = filters.project.trim().toLowerCase();
      const txProj = (tx.projectName ?? '').trim().toLowerCase();
      const txRef = tx.reference.trim().toLowerCase();
      if (txProj !== targetProj && !txRef.includes(targetProj)) return false;
    }

    if (filters.department !== 'all') {
      const targetDept = filters.department.trim().toLowerCase();
      const txDept = tx.reasonOrDepartment.trim().toLowerCase();
      if (txDept !== targetDept) return false;
    }

    if (filters.status !== 'all') {
      const targetStatus = filters.status.trim().toLowerCase();
      if (tx.type.toLowerCase() !== targetStatus) return false;
    }

    if (q) {
      const haystack = [
        tx.id,
        tx.documentNumber ?? '',
        tx.reference,
        tx.reasonOrDepartment,
        tx.counterparty,
        tx.performedBy,
        tx.projectName ?? '',
        tx.notes,
        mat?.materialCode ?? '',
        mat?.materialName ?? '',
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }

    return true;
  });
}

export function filterMaterials(
  materials: Material[],
  filters: ReportFilterState,
  categories: Category[] = []
): Material[] {
  const catMap = new Map(categories.map((c) => [c.id, c.name]));
  const q = filters.searchQuery.trim().toLowerCase();

  return materials.filter((m) => {
    if (filters.materialId !== 'all' && m.id !== filters.materialId) return false;
    if (filters.categoryId !== 'all' && m.categoryId !== filters.categoryId) return false;

    if (
      filters.supplier !== 'all' &&
      m.supplier.trim().toLowerCase() !== filters.supplier.trim().toLowerCase()
    ) {
      return false;
    }

    if (filters.status !== 'all') {
      const s = filters.status;
      if (s === 'Active' || s === 'Archived') {
        if (m.status !== s) return false;
      } else if (s === 'Low Stock') {
        const h = getStockHealth(m);
        if (m.status !== 'Active' || (h !== 'Low Stock' && h !== 'Out of Stock')) return false;
      } else if (s === 'Out of Stock') {
        if (m.status !== 'Active' || getStockHealth(m) !== 'Out of Stock') return false;
      } else if (s === 'In Stock') {
        if (m.status !== 'Active' || getStockHealth(m) !== 'In Stock') return false;
      }
    }

    if (q) {
      const catName = catMap.get(m.categoryId) ?? '';
      const haystack = [
        m.id,
        m.materialCode,
        m.materialName,
        m.subcategory,
        m.brand,
        m.supplier,
        m.storageLocation,
        catName,
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }

    return true;
  });
}

export function filterPurchaseOrders(
  orders: PurchaseOrder[],
  materials: Material[],
  filters: ReportFilterState,
  now: Date = new Date()
): PurchaseOrder[] {
  const matMap = new Map(materials.map((m) => [m.id, m]));
  const { startDate, endDate } = resolveDateRange(
    filters.datePreset,
    filters.startDate,
    filters.endDate,
    now
  );
  const q = filters.searchQuery.trim().toLowerCase();

  return orders.filter((po) => {
    if (startDate && po.orderDate < startDate) return false;
    if (endDate && po.orderDate > endDate) return false;

    if (
      filters.supplier !== 'all' &&
      po.supplierName.trim().toLowerCase() !== filters.supplier.trim().toLowerCase()
    ) {
      return false;
    }

    if (filters.status !== 'all' && po.status !== filters.status) {
      return false;
    }

    if (filters.materialId !== 'all') {
      const hasMat = po.items.some((item) => item.materialId === filters.materialId);
      if (!hasMat) return false;
    }

    if (filters.categoryId !== 'all') {
      const hasCat = po.items.some(
        (item) => matMap.get(item.materialId)?.categoryId === filters.categoryId
      );
      if (!hasCat) return false;
    }

    if (q) {
      const haystack = [
        po.id,
        po.poNumber,
        po.supplierName,
        po.supplierContact,
        po.notes,
        po.preparedBy,
        ...po.items.flatMap((i) => [i.materialCode, i.materialName]),
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }

    return true;
  });
}

export interface InventoryPeriodRow {
  serial: number;
  material: Material;
  materialCode: string;
  materialName: string;
  categoryName: string;
  unitCode: string;
  openingStock: number;
  incomingQty: number;
  returnQty: number;
  usageQty: number;
  wastageQty: number;
  adjustmentQty: number;
  availableStock: number;
  unitCost: number;
  totalStockValue: number;
  stockStatus: string;
}

export interface InventoryPeriodTotals {
  openingStock: number;
  incomingQty: number;
  returnQty: number;
  usageQty: number;
  wastageQty: number;
  adjustmentQty: number;
  availableStock: number;
  totalStockValue: number;
}

export const ALL_INVENTORY_EXPORT_COLUMNS: Array<{
  key: InventoryExportColumnKey;
  label: string;
}> = [
  { key: 'serial', label: 'S.No' },
  { key: 'materialCode', label: 'Material Code' },
  { key: 'materialName', label: 'Material Name' },
  { key: 'category', label: 'Category' },
  { key: 'unit', label: 'Unit' },
  { key: 'openingStock', label: 'Opening Stock' },
  { key: 'totalIncoming', label: 'Total Incoming' },
  { key: 'totalReturns', label: 'Total Returns' },
  { key: 'totalUsage', label: 'Total Usage' },
  { key: 'totalWastage', label: 'Total Wastage' },
  { key: 'adjustments', label: 'Adjustments' },
  { key: 'availableStock', label: 'Available Stock' },
  { key: 'unitCost', label: 'Unit Cost' },
  { key: 'totalStockValue', label: 'Total Stock Value' },
  { key: 'stockStatus', label: 'Stock Status' },
];

export const DEFAULT_INVENTORY_EXPORT_COLUMNS: InventoryExportColumnKey[] =
  ALL_INVENTORY_EXPORT_COLUMNS.map((c) => c.key);

function round4(val: number): number {
  return Math.round(val * 10000) / 10000;
}

export function computeInventoryPeriodRows(
  materialsSubset: Material[],
  categories: Category[],
  units: UnitOfMeasurement[],
  transactions: StockTransaction[],
  filters: ReportFilterState,
  now: Date = new Date()
): {
  rows: InventoryPeriodRow[];
  totals: InventoryPeriodTotals;
  dateRangeLabel: string;
} {
  const catMap = new Map(categories.map((c) => [c.id, c.name]));
  const unitMap = new Map(units.map((u) => [u.id, u.code]));
  const range = resolveDateRange(filters.datePreset, filters.startDate, filters.endDate, now);

  const txByMat = new Map<string, StockTransaction[]>();
  for (const tx of transactions) {
    const list = txByMat.get(tx.materialId);
    if (list) {
      list.push(tx);
    } else {
      txByMat.set(tx.materialId, [tx]);
    }
  }

  const rows: InventoryPeriodRow[] = materialsSubset.map((mat, idx) => {
    const matTxs = txByMat.get(mat.id) ?? [];

    let periodIncoming = 0;
    let periodReturnsNet = 0;
    let periodUsage = 0;
    let periodWastage = 0;
    let periodAdjustments = 0;
    let postPeriodDelta = 0;

    for (const tx of matTxs) {
      if (range.endDate && tx.transactionDate > range.endDate) {
        postPeriodDelta += tx.stockDelta;
        continue;
      }
      if (range.startDate && tx.transactionDate < range.startDate) {
        continue;
      }

      if (tx.type === 'incoming') {
        periodIncoming += tx.quantity;
      } else if (tx.type === 'return_to_stock') {
        periodReturnsNet += tx.quantity;
      } else if (tx.type === 'return_to_supplier') {
        periodReturnsNet -= tx.quantity;
      } else if (tx.type === 'usage') {
        periodUsage += tx.quantity;
      } else if (tx.type === 'wastage') {
        periodWastage += tx.quantity;
      } else if (tx.type === 'adjustment') {
        periodAdjustments += tx.stockDelta;
      }
    }

    const availableAtPeriodEnd = round4(mat.currentStock - postPeriodDelta);
    const periodNetDelta = round4(
      periodIncoming + periodReturnsNet - periodUsage - periodWastage + periodAdjustments
    );
    const openingStock = round4(availableAtPeriodEnd - periodNetDelta);
    const stockValue = Math.round(availableAtPeriodEnd * mat.purchasePrice * 100) / 100;

    return {
      serial: idx + 1,
      material: mat,
      materialCode: mat.materialCode,
      materialName: mat.materialName,
      categoryName: catMap.get(mat.categoryId) ?? 'Uncategorized',
      unitCode: unitMap.get(mat.unitId) ?? 'Units',
      openingStock,
      incomingQty: round4(periodIncoming),
      returnQty: round4(periodReturnsNet),
      usageQty: round4(periodUsage),
      wastageQty: round4(periodWastage),
      adjustmentQty: round4(periodAdjustments),
      availableStock: availableAtPeriodEnd,
      unitCost: mat.purchasePrice,
      totalStockValue: stockValue,
      stockStatus: mat.status === 'Archived' ? 'Archived' : getStockHealth(mat),
    };
  });

  const totals: InventoryPeriodTotals = rows.reduce(
    (acc, r) => ({
      openingStock: round4(acc.openingStock + r.openingStock),
      incomingQty: round4(acc.incomingQty + r.incomingQty),
      returnQty: round4(acc.returnQty + r.returnQty),
      usageQty: round4(acc.usageQty + r.usageQty),
      wastageQty: round4(acc.wastageQty + r.wastageQty),
      adjustmentQty: round4(acc.adjustmentQty + r.adjustmentQty),
      availableStock: round4(acc.availableStock + r.availableStock),
      totalStockValue: Math.round((acc.totalStockValue + r.totalStockValue) * 100) / 100,
    }),
    {
      openingStock: 0,
      incomingQty: 0,
      returnQty: 0,
      usageQty: 0,
      wastageQty: 0,
      adjustmentQty: 0,
      availableStock: 0,
      totalStockValue: 0,
    }
  );

  return { rows, totals, dateRangeLabel: range.label };
}

export interface DashboardReportData {
  dateRangeLabel: string;
  todayDate: string;
  totalMaterials: number;
  totalCategories: number;
  totalStockQty: number;
  totalInventoryValue: number;
  todayIncomingQty: number;
  todayIncomingValue: number;
  todayUsageQty: number;
  todayUsageValue: number;
  todayWastageQty: number;
  todayWastageValue: number;
  lowStockItems: Material[];
  outOfStockItems: Material[];
  recentTransactions: StockTransaction[];
  categorySummaries: Array<{
    categoryId: string;
    categoryName: string;
    materialCount: number;
    stockQty: number;
    totalValue: number;
  }>;
  incomingVsUsageSeries: Array<{
    date: string;
    incomingQty: number;
    usageQty: number;
    incomingValue: number;
    usageValue: number;
  }>;
  monthlySummary: Array<{
    monthKey: string;
    incomingQty: number;
    incomingValue: number;
    usageQty: number;
    usageValue: number;
    wastageQty: number;
    wastageValue: number;
    returnsQty: number;
  }>;
  openPurchaseOrdersCount: number;
}

export function computeDashboardReportData(
  materials: Material[],
  categories: Category[],
  _units: UnitOfMeasurement[],
  transactions: StockTransaction[],
  purchaseOrders: PurchaseOrder[],
  filters: ReportFilterState,
  now: Date = new Date()
): DashboardReportData {
  const todayStr = formatIsoDateLocal(now);
  const range = resolveDateRange(filters.datePreset, filters.startDate, filters.endDate, now);
  const activeMaterials = materials.filter((m) => m.status === 'Active');

  let totalStockQty = 0;
  let totalInventoryValue = 0;
  const lowStockItems: Material[] = [];
  const outOfStockItems: Material[] = [];

  for (const m of activeMaterials) {
    totalStockQty += m.currentStock;
    totalInventoryValue += m.currentStock * m.purchasePrice;
    const h = getStockHealth(m);
    if (h === 'Out of Stock') {
      outOfStockItems.push(m);
    } else if (h === 'Low Stock') {
      lowStockItems.push(m);
    }
  }

  let todayIncomingQty = 0;
  let todayIncomingValue = 0;
  let todayUsageQty = 0;
  let todayUsageValue = 0;
  let todayWastageQty = 0;
  let todayWastageValue = 0;

  for (const tx of transactions) {
    if (tx.transactionDate !== todayStr) continue;
    if (tx.type === 'incoming') {
      todayIncomingQty += tx.quantity;
      todayIncomingValue += tx.totalValue;
    } else if (tx.type === 'usage') {
      todayUsageQty += tx.quantity;
      todayUsageValue += tx.totalValue;
    } else if (tx.type === 'wastage') {
      todayWastageQty += tx.quantity;
      todayWastageValue += tx.totalValue;
    }
  }

  const filteredTxs = filterTransactions(transactions, materials, filters, now);
  const recentTransactions = [...filteredTxs]
    .sort((a, b) => b.transactionDate.localeCompare(a.transactionDate) || b.createdAt.localeCompare(a.createdAt))
    .slice(0, 20);

  const categorySummaries = categories.map((cat) => {
    const items = activeMaterials.filter((m) => m.categoryId === cat.id);
    return {
      categoryId: cat.id,
      categoryName: cat.name,
      materialCount: items.length,
      stockQty: round4(items.reduce((s, m) => s + m.currentStock, 0)),
      totalValue: Math.round(items.reduce((s, m) => s + m.currentStock * m.purchasePrice, 0) * 100) / 100,
    };
  });

  // Incoming vs Usage series across last 7 active days (or dates present in filteredTxs)
  const dayBuckets = new Map<
    string,
    { date: string; incomingQty: number; usageQty: number; incomingValue: number; usageValue: number }
  >();
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    const iso = formatIsoDateLocal(d);
    dayBuckets.set(iso, { date: iso, incomingQty: 0, usageQty: 0, incomingValue: 0, usageValue: 0 });
  }
  for (const tx of filteredTxs) {
    if (tx.type !== 'incoming' && tx.type !== 'usage') continue;
    const bucket = dayBuckets.get(tx.transactionDate) ?? {
      date: tx.transactionDate,
      incomingQty: 0,
      usageQty: 0,
      incomingValue: 0,
      usageValue: 0,
    };
    if (tx.type === 'incoming') {
      bucket.incomingQty = round4(bucket.incomingQty + tx.quantity);
      bucket.incomingValue = Math.round((bucket.incomingValue + tx.totalValue) * 100) / 100;
    } else {
      bucket.usageQty = round4(bucket.usageQty + tx.quantity);
      bucket.usageValue = Math.round((bucket.usageValue + tx.totalValue) * 100) / 100;
    }
    dayBuckets.set(tx.transactionDate, bucket);
  }
  const incomingVsUsageSeries = Array.from(dayBuckets.values())
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-10);

  // Monthly Inventory Summary across all months present (up to last 6 months including current month)
  const monthMap = new Map<
    string,
    {
      monthKey: string;
      incomingQty: number;
      incomingValue: number;
      usageQty: number;
      usageValue: number;
      wastageQty: number;
      wastageValue: number;
      returnsQty: number;
    }
  >();
  const currentMonthKey = todayStr.slice(0, 7);
  monthMap.set(currentMonthKey, {
    monthKey: currentMonthKey,
    incomingQty: 0,
    incomingValue: 0,
    usageQty: 0,
    usageValue: 0,
    wastageQty: 0,
    wastageValue: 0,
    returnsQty: 0,
  });

  for (const tx of filteredTxs) {
    const mKey = tx.transactionDate.slice(0, 7);
    if (!mKey) continue;
    const entry = monthMap.get(mKey) ?? {
      monthKey: mKey,
      incomingQty: 0,
      incomingValue: 0,
      usageQty: 0,
      usageValue: 0,
      wastageQty: 0,
      wastageValue: 0,
      returnsQty: 0,
    };
    if (tx.type === 'incoming') {
      entry.incomingQty = round4(entry.incomingQty + tx.quantity);
      entry.incomingValue = Math.round((entry.incomingValue + tx.totalValue) * 100) / 100;
    } else if (tx.type === 'usage') {
      entry.usageQty = round4(entry.usageQty + tx.quantity);
      entry.usageValue = Math.round((entry.usageValue + tx.totalValue) * 100) / 100;
    } else if (tx.type === 'wastage') {
      entry.wastageQty = round4(entry.wastageQty + tx.quantity);
      entry.wastageValue = Math.round((entry.wastageValue + tx.totalValue) * 100) / 100;
    } else if (tx.type === 'return_to_stock' || tx.type === 'return_to_supplier') {
      entry.returnsQty = round4(entry.returnsQty + tx.quantity);
    }
    monthMap.set(mKey, entry);
  }
  const monthlySummary = Array.from(monthMap.values())
    .sort((a, b) => b.monthKey.localeCompare(a.monthKey))
    .slice(0, 6);

  const openPurchaseOrdersCount = purchaseOrders.filter(
    (po) => po.status === 'Ordered' || po.status === 'Partially Received' || po.status === 'Draft'
  ).length;

  return {
    dateRangeLabel: range.label,
    todayDate: todayStr,
    totalMaterials: activeMaterials.length,
    totalCategories: categories.length,
    totalStockQty: round4(totalStockQty),
    totalInventoryValue: Math.round(totalInventoryValue * 100) / 100,
    todayIncomingQty: round4(todayIncomingQty),
    todayIncomingValue: Math.round(todayIncomingValue * 100) / 100,
    todayUsageQty: round4(todayUsageQty),
    todayUsageValue: Math.round(todayUsageValue * 100) / 100,
    todayWastageQty: round4(todayWastageQty),
    todayWastageValue: Math.round(todayWastageValue * 100) / 100,
    lowStockItems,
    outOfStockItems,
    recentTransactions,
    categorySummaries,
    incomingVsUsageSeries,
    monthlySummary,
    openPurchaseOrdersCount,
  };
}
