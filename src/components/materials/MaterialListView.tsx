import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Archive,
  ArchiveRestore,
  Columns3,
  Eye,
  Filter,
  MoreVertical,
  Package,
  Pencil,
  Plus,
  QrCode,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useInventory } from '../../context/InventoryContext';
import { useSettings } from '../../context/SettingsContext';
import { exportInventoryCsv, exportInventoryExcel } from '../../services/excelExport';
import {
  generateInventoryReportPdf,
  PdfGenerationContext,
} from '../../services/pdfDocuments';
import {
  ALL_INVENTORY_EXPORT_COLUMNS,
  computeInventoryPeriodRows,
  createDefaultFilterState,
  DEFAULT_INVENTORY_EXPORT_COLUMNS,
  InventoryPeriodRow,
} from '../../services/reportAnalytics';
import { formatCurrency, formatNumber, getStockHealth } from '../../services/storage';
import {
  InventoryExportColumnKey,
  Material,
  ReportFilterState,
} from '../../types/inventory';
import { BarcodeScannerModal } from '../common/BarcodeScannerModal';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { EmptyState } from '../common/EmptyState';
import { RecordStatusIndicator, StockHealthIndicator } from '../common/StatusText';
import { PrintableReportData } from '../reports/PrintableReportSheet';
import { useReportExport } from '../reports/ReportExportContext';
import { UniversalExportToolbar } from '../reports/UniversalExportToolbar';

interface MaterialListViewProps {
  initialCategoryFilter?: string;
  initialStockFilter?: 'all' | 'low' | 'out';
  onSelectMaterial: (materialId: string) => void;
  onOpenAddMaterial: () => void;
  onOpenEditMaterial: (material: Material) => void;
}

type ConfirmActionState =
  | { type: 'archive'; material: Material }
  | { type: 'delete'; material: Material }
  | null;

export const MaterialListView: React.FC<MaterialListViewProps> = ({
  initialCategoryFilter = 'all',
  initialStockFilter = 'all',
  onSelectMaterial,
  onOpenAddMaterial,
  onOpenEditMaterial,
}) => {
  const { materials, categories, units, transactions, toggleArchiveMaterial, deleteMaterial } =
    useInventory();
  const { workshopSettings, workshopBranding, allocateDocumentNumber } = useSettings();
  const { openPdfPreview, printReport } = useReportExport();

  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>(initialCategoryFilter);
  const [statusFilter, setStatusFilter] = useState<'Active' | 'Archived' | 'All'>('Active');
  const [stockFilter, setStockFilter] = useState<'all' | 'in' | 'low' | 'out'>(initialStockFilter);
  const [sortBy, setSortBy] = useState<'updated' | 'name' | 'code' | 'stock' | 'value' | 'category'>('updated');
  const [confirmAction, setConfirmAction] = useState<ConfirmActionState>(null);

  // Phase 9: Period filter and column customization
  const [exportFilters, setExportFilters] = useState<ReportFilterState>(() =>
    createDefaultFilterState('all')
  );
  const [selectedColumns, setSelectedColumns] = useState<InventoryExportColumnKey[]>(
    () => DEFAULT_INVENTORY_EXPORT_COLUMNS
  );
  const [columnPickerOpen, setColumnPickerOpen] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [openMenuMaterialId, setOpenMenuMaterialId] = useState<string | null>(null);
  const [menuCoords, setMenuCoords] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const menuTriggerRef = useRef<HTMLButtonElement | null>(null);
  const menuPopupRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setCategoryFilter(initialCategoryFilter);
  }, [initialCategoryFilter]);

  useEffect(() => {
    setStockFilter(initialStockFilter);
  }, [initialStockFilter]);

  useEffect(() => {
    if (!openMenuMaterialId) return;
    const onOutside = (e: MouseEvent | TouchEvent) => {
      const node = e.target as Node;
      if (menuTriggerRef.current?.contains(node) || menuPopupRef.current?.contains(node)) return;
      setOpenMenuMaterialId(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenuMaterialId(null);
    };
    const onScrollOrResize = () => setOpenMenuMaterialId(null);

    document.addEventListener('mousedown', onOutside);
    document.addEventListener('touchstart', onOutside);
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', onScrollOrResize);
    window.addEventListener('scroll', onScrollOrResize, true);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('touchstart', onOutside);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onScrollOrResize);
      window.removeEventListener('scroll', onScrollOrResize, true);
    };
  }, [openMenuMaterialId]);

  const toggleCardMenu = (e: React.MouseEvent<HTMLButtonElement>, materialId: string) => {
    e.stopPropagation();
    if (openMenuMaterialId === materialId) {
      setOpenMenuMaterialId(null);
      return;
    }
    menuTriggerRef.current = e.currentTarget;
    const rect = e.currentTarget.getBoundingClientRect();
    const menuWidth = 188;
    const estimatedHeight = 168;
    const left = Math.max(12, Math.min(window.innerWidth - menuWidth - 12, rect.right - menuWidth));
    const top =
      rect.bottom + estimatedHeight > window.innerHeight - 12
        ? Math.max(12, rect.top - estimatedHeight - 4)
        : rect.bottom + 6;
    setMenuCoords({ top, left });
    setOpenMenuMaterialId(materialId);
  };

  const categoryMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const categoryOrderMap = useMemo(
    () => new Map(categories.map((c, idx) => [c.id, idx])),
    [categories]
  );
  const unitMap = useMemo(() => new Map(units.map((u) => [u.id, u])), [units]);

  const filteredMaterials = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return materials
      .filter((m) => {
        if (statusFilter !== 'All' && m.status !== statusFilter) return false;
        if (categoryFilter !== 'all' && m.categoryId !== categoryFilter) return false;
        if (exportFilters.categoryId !== 'all' && m.categoryId !== exportFilters.categoryId) {
          return false;
        }
        if (exportFilters.materialId !== 'all' && m.id !== exportFilters.materialId) {
          return false;
        }
        if (
          exportFilters.supplier !== 'all' &&
          m.supplier.trim().toLowerCase() !== exportFilters.supplier.trim().toLowerCase()
        ) {
          return false;
        }

        if (stockFilter !== 'all') {
          const health = getStockHealth(m);
          if (stockFilter === 'in' && health !== 'In Stock') return false;
          if (stockFilter === 'low' && health !== 'Low Stock' && health !== 'Out of Stock') return false;
          if (stockFilter === 'out' && health !== 'Out of Stock') return false;
        }

        if (q) {
          const catName = categoryMap.get(m.categoryId)?.name.toLowerCase() ?? '';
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
      })
      .sort((a, b) => {
        if (sortBy === 'category') {
          const orderA = categoryOrderMap.get(a.categoryId) ?? Number.MAX_SAFE_INTEGER;
          const orderB = categoryOrderMap.get(b.categoryId) ?? Number.MAX_SAFE_INTEGER;
          if (orderA !== orderB) return orderA - orderB;
          return a.materialName.localeCompare(b.materialName);
        }
        if (sortBy === 'name') return a.materialName.localeCompare(b.materialName);
        if (sortBy === 'code') return a.materialCode.localeCompare(b.materialCode);
        if (sortBy === 'stock') return b.currentStock - a.currentStock;
        if (sortBy === 'value') return b.currentStock * b.purchasePrice - a.currentStock * a.purchasePrice;
        return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
      });
  }, [
    materials,
    statusFilter,
    categoryFilter,
    exportFilters.categoryId,
    exportFilters.materialId,
    exportFilters.supplier,
    stockFilter,
    searchQuery,
    sortBy,
    categoryMap,
    categoryOrderMap,
  ]);

  const toggleColumn = (key: InventoryExportColumnKey) => {
    setSelectedColumns((prev) => {
      if (prev.includes(key)) {
        if (prev.length <= 2) return prev;
        return prev.filter((k) => k !== key);
      }
      // Preserve canonical column order
      return ALL_INVENTORY_EXPORT_COLUMNS.map((c) => c.key).filter(
        (k) => k === key || prev.includes(k)
      );
    });
  };

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    categoryFilter !== 'all' ||
    statusFilter !== 'Active' ||
    stockFilter !== 'all';

  const resetFilters = () => {
    setSearchQuery('');
    setCategoryFilter('all');
    setStatusFilter('Active');
    setStockFilter('all');
  };

  const handleConfirm = () => {
    if (!confirmAction) return;
    if (confirmAction.type === 'archive') {
      toggleArchiveMaterial(confirmAction.material.id);
    } else {
      deleteMaterial(confirmAction.material.id);
    }
    setConfirmAction(null);
  };

  const pdfCtx: PdfGenerationContext = {
    settings: workshopSettings,
    branding: workshopBranding,
    materials,
    categories,
    units,
    transactions,
  };

  const buildPrintableInventory = (
    subset: Material[],
    title: string,
    docNum: string
  ): PrintableReportData => {
    const { rows, totals, dateRangeLabel } = computeInventoryPeriodRows(
      subset,
      categories,
      units,
      transactions,
      exportFilters
    );
    const labelMap = new Map(ALL_INVENTORY_EXPORT_COLUMNS.map((c) => [c.key, c.label]));
    const cols = selectedColumns.length > 0 ? selectedColumns : DEFAULT_INVENTORY_EXPORT_COLUMNS;

    const getCell = (row: InventoryPeriodRow, key: InventoryExportColumnKey): string | number => {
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
          return formatCurrency(row.unitCost, workshopSettings);
        case 'totalStockValue':
          return formatCurrency(row.totalStockValue, workshopSettings);
        case 'stockStatus':
          return row.stockStatus;
      }
    };

    return {
      title,
      documentNumber: docNum,
      subtitle: `${rows.length} material(s) · Period: ${dateRangeLabel}`,
      kpis: [
        { label: 'Materials Count', value: String(rows.length) },
        { label: 'Available Units', value: formatNumber(totals.availableStock) },
        { label: 'Total Stock Value', value: formatCurrency(totals.totalStockValue, workshopSettings) },
        {
          label: 'Low / Out',
          value: String(subset.filter((m) => m.status === 'Active' && m.currentStock <= m.minimumStock).length),
        },
      ],
      sections: [
        {
          headers: cols.map((k) => labelMap.get(k) ?? k),
          rows: rows.map((r) => cols.map((k) => getCell(r, k))),
          footerRow: cols.map((k, idx) => {
            if (idx === 0) return 'TOTAL';
            if (k === 'openingStock') return totals.openingStock;
            if (k === 'totalIncoming') return totals.incomingQty;
            if (k === 'totalReturns') return totals.returnQty;
            if (k === 'totalUsage') return totals.usageQty;
            if (k === 'totalWastage') return totals.wastageQty;
            if (k === 'adjustments') return totals.adjustmentQty;
            if (k === 'availableStock') return totals.availableStock;
            if (k === 'totalStockValue') return formatCurrency(totals.totalStockValue, workshopSettings);
            return '';
          }),
        },
      ],
    };
  };

  const runInventoryPdf = async (
    subset: Material[],
    reportKind: 'complete' | 'selected' | 'category' | 'low_stock' | 'out_of_stock',
    preview: boolean,
    customTitle?: string
  ) => {
    const docNum = await allocateDocumentNumber('material');
    const fullRef = `INV-${docNum}`;
    const res = generateInventoryReportPdf(pdfCtx, {
      documentNumber: fullRef,
      materialsSubset: subset,
      selectedColumns,
      filters: exportFilters,
      reportKind,
      title: customTitle,
      preview,
    });
    if (preview) {
      openPdfPreview(
        customTitle ?? 'Inventory Report PDF Preview',
        res,
        buildPrintableInventory(subset, customTitle ?? 'Workshop Inventory Valuation Report', fullRef)
      );
    }
  };

  const lowStockSubset = useMemo(
    () =>
      materials.filter(
        (m) => m.status === 'Active' && (getStockHealth(m) === 'Low Stock' || getStockHealth(m) === 'Out of Stock')
      ),
    [materials]
  );

  const outOfStockSubset = useMemo(
    () => materials.filter((m) => m.status === 'Active' && getStockHealth(m) === 'Out of Stock'),
    [materials]
  );

  const periodComputed = useMemo(
    () =>
      computeInventoryPeriodRows(
        filteredMaterials,
        categories,
        units,
        transactions,
        exportFilters
      ),
    [filteredMaterials, categories, units, transactions, exportFilters]
  );

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-stone-900 dark:text-stone-100">
            Materials Inventory
          </h1>
          <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
            Browse, filter, select, edit, and export workshop materials, stock balances, and valuation reports.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setColumnPickerOpen((prev) => !prev)}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs font-medium text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-200 cursor-pointer whitespace-nowrap"
          >
            <Columns3 className="h-3.5 w-3.5 text-[#9A5B25]" aria-hidden="true" />
            <span>Columns ({selectedColumns.length}/15)</span>
          </button>
          <button
            type="button"
            onClick={onOpenAddMaterial}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#9A5B25] px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-[#824B1D] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Add Material</span>
          </button>
        </div>
      </div>

      {/* Column Selection Drawer */}
      {columnPickerOpen && (
        <div className="rounded-xl border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-[#1C1B19]">
          <div className="flex items-center justify-between">
            <div className="text-xs font-semibold text-stone-800 dark:text-stone-200">
              Select Columns for Inventory PDF, Print &amp; Excel Exports
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedColumns(DEFAULT_INVENTORY_EXPORT_COLUMNS)}
                className="text-xs font-medium text-[#9A5B25] hover:underline cursor-pointer"
              >
                Select All 15
              </button>
              <button
                type="button"
                onClick={() => setColumnPickerOpen(false)}
                className="rounded p-1 text-stone-400 hover:text-stone-700 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {ALL_INVENTORY_EXPORT_COLUMNS.map((col) => {
              const checked = selectedColumns.includes(col.key);
              return (
                <label
                  key={col.key}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs cursor-pointer ${
                    checked
                      ? 'border-[#9A5B25] bg-[#9A5B25]/10 font-medium text-[#824B1D] dark:text-[#E5B88A]'
                      : 'border-stone-200 text-stone-600 dark:border-stone-700 dark:text-stone-400'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleColumn(col.key)}
                    className="h-3.5 w-3.5 accent-[#9A5B25]"
                  />
                  <span>{col.label}</span>
                </label>
              );
            })}
          </div>
        </div>
      )}

      {/* Period Filter & Consolidated Export Menu */}
      <UniversalExportToolbar
        filters={exportFilters}
        onChangeFilters={setExportFilters}
        recordCount={filteredMaterials.length}
        entityLabel="materials"
        showDateFilter
        showSupplierFilter
        onPreviewPdf={() => void runInventoryPdf(filteredMaterials, 'complete', true)}
        onDownloadPdf={() => void runInventoryPdf(filteredMaterials, 'complete', false)}
        onPrint={() =>
          void (async () => {
            const docNum = await allocateDocumentNumber('material');
            printReport(
              buildPrintableInventory(
                filteredMaterials,
                'Workshop Inventory Valuation Report',
                `INV-${docNum}`
              )
            );
          })()
        }
        onExportExcel={() =>
          exportInventoryExcel(
            { settings: workshopSettings, materials, categories, units },
            periodComputed.rows,
            periodComputed.totals,
            selectedColumns,
            periodComputed.dateRangeLabel
          )
        }
        onExportCsv={() =>
          exportInventoryCsv(periodComputed.rows, periodComputed.totals, selectedColumns)
        }
        extraMenuItems={[
          {
            id: 'category-pdf',
            label: 'Category-Wise Inventory PDF',
            icon: 'pdf',
            onClick: () => void runInventoryPdf(filteredMaterials, 'category', false),
          },
          {
            id: 'category-print',
            label: 'Print Category-Wise Inventory',
            icon: 'print',
            onClick: () =>
              void (async () => {
                const docNum = await allocateDocumentNumber('material');
                printReport(
                  buildPrintableInventory(
                    filteredMaterials,
                    'Category-Wise Inventory Report',
                    `INV-CAT-${docNum}`
                  )
                );
              })(),
          },
          {
            id: 'low-stock-pdf',
            label: `Low Stock Report PDF (${lowStockSubset.length})`,
            icon: 'pdf',
            dividerBefore: true,
            tone: 'warning',
            onClick: () => void runInventoryPdf(lowStockSubset, 'low_stock', false),
          },
          {
            id: 'out-stock-pdf',
            label: `Out-of-Stock Report PDF (${outOfStockSubset.length})`,
            icon: 'pdf',
            tone: 'danger',
            onClick: () => void runInventoryPdf(outOfStockSubset, 'out_of_stock', false),
          },
        ]}
      />

      {/* Filter & Search Bar */}
      <section
        aria-label="Material filters"
        className="rounded-xl border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-[#1C1B19]"
      >
        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="flex items-center gap-2 md:col-span-4">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400"
                aria-hidden="true"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search code, name, brand, supplier, bay..."
                aria-label="Search materials"
                className="min-h-[42px] sm:min-h-[38px] w-full rounded-lg border border-stone-300 bg-white py-2 pl-9 pr-8 text-base sm:text-sm text-stone-900 placeholder:text-stone-400 focus:border-[#9A5B25] focus:outline-none focus:ring-2 focus:ring-[#9A5B25]/20 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100 dark:placeholder:text-stone-500"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 cursor-pointer"
                  aria-label="Clear search"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              title="Scan barcode or lookup SKU"
              aria-label="Scan barcode or lookup SKU"
              className="inline-flex min-h-[42px] sm:min-h-[38px] shrink-0 items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs font-medium text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-200 cursor-pointer"
            >
              <QrCode className="h-4 w-4 text-[#9A5B25]" aria-hidden="true" />
              <span className="hidden sm:inline">Scan</span>
            </button>
          </div>

          <div className="md:col-span-3">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Filter by category"
              className="min-h-[42px] sm:min-h-[38px] w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-base sm:text-sm text-stone-800 focus:border-[#9A5B25] focus:outline-none dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
            >
              <option value="all">All Categories</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              value={stockFilter}
              onChange={(e) => setStockFilter(e.target.value as 'all' | 'in' | 'low' | 'out')}
              aria-label="Filter by stock level"
              className="min-h-[42px] sm:min-h-[38px] w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-base sm:text-sm text-stone-800 focus:border-[#9A5B25] focus:outline-none dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
            >
              <option value="all">All Stock Levels</option>
              <option value="in">In Stock</option>
              <option value="low">Low &amp; Out of Stock</option>
              <option value="out">Out of Stock Only</option>
            </select>
          </div>

          <div className="md:col-span-3 flex items-center gap-2">
            <select
              value={sortBy}
              onChange={(e) =>
                setSortBy(
                  e.target.value as 'updated' | 'name' | 'code' | 'stock' | 'value' | 'category'
                )
              }
              aria-label="Sort materials"
              className="min-h-[42px] sm:min-h-[38px] w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-base sm:text-sm text-stone-800 focus:border-[#9A5B25] focus:outline-none dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
            >
              <option value="updated">Sort: Recently Updated</option>
              <option value="category">Sort: Category Order</option>
              <option value="name">Sort: Name (A–Z)</option>
              <option value="code">Sort: Material Code</option>
              <option value="stock">Sort: Stock Quantity</option>
              <option value="value">Sort: Total Value</option>
            </select>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-stone-100 pt-3 dark:border-stone-800">
          <div className="inline-flex items-center gap-1 rounded-lg bg-stone-100 p-1 dark:bg-[#252320]" role="tablist" aria-label="Material status filter">
            {(['Active', 'Archived', 'All'] as const).map((status) => (
              <button
                key={status}
                type="button"
                role="tab"
                aria-selected={statusFilter === status}
                onClick={() => setStatusFilter(status)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  statusFilter === status
                    ? 'bg-white text-stone-900 shadow-sm dark:bg-[#1C1B19] dark:text-stone-100'
                    : 'text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-200'
                }`}
              >
                {status}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs text-stone-500 dark:text-stone-400">
            <span className="tabular-nums">
              Showing <strong className="font-semibold text-stone-800 dark:text-stone-200">{filteredMaterials.length}</strong> of{' '}
              {materials.length} materials
            </span>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1 font-medium text-[#9A5B25] hover:underline dark:text-[#D48B4B] cursor-pointer"
              >
                <Filter className="h-3 w-3" aria-hidden="true" />
                <span>Reset filters</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Materials Table / Empty State */}
      {materials.length === 0 ? (
        <EmptyState
          icon={Package}
          title="Your workshop catalog is empty"
          description="Add timber, sheet goods, hardware, adhesives, or upholstery supplies to begin tracking workshop inventory."
          actionLabel="Add First Material"
          onAction={onOpenAddMaterial}
        />
      ) : filteredMaterials.length === 0 ? (
        <EmptyState
          icon={Search}
          title="No materials match your filters"
          description="Try adjusting your search query, category filter, or stock status selection."
          actionLabel="Clear Filters"
          onAction={resetFilters}
        />
      ) : (
        <>
          {/* Desktop Data Table */}
          <div className="hidden overflow-hidden rounded-xl border border-stone-200 bg-white dark:border-stone-800 dark:bg-[#1C1B19] lg:block">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-stone-200 bg-stone-50/70 text-xs font-medium text-stone-500 dark:border-stone-800 dark:bg-[#171614] dark:text-stone-400">
                    <th className="px-4 py-3">Code / ID</th>
                    <th className="px-4 py-3">Material &amp; Specs</th>
                    <th className="px-4 py-3">Category</th>
                    <th className="px-4 py-3">Location</th>
                    <th className="px-4 py-3 text-right">Stock</th>
                    <th className="px-4 py-3 text-right">Unit Price</th>
                    <th className="px-4 py-3">Stock Status</th>
                    <th className="px-4 py-3">Record</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 dark:divide-stone-800/80">
                  {filteredMaterials.map((material) => {
                    const catName = categoryMap.get(material.categoryId)?.name ?? 'Uncategorized';
                    const unitCode = unitMap.get(material.unitId)?.code ?? '';
                    const health = getStockHealth(material);

                    return (
                      <tr
                        key={material.id}
                        className="group transition-colors hover:bg-stone-50/90 dark:hover:bg-[#23211E]"
                      >
                        <td className="px-4 py-3 align-middle">
                          <button
                            type="button"
                            onClick={() => onSelectMaterial(material.id)}
                            className="text-left cursor-pointer"
                          >
                            <div className="font-mono text-xs font-semibold text-[#9A5B25] group-hover:underline dark:text-[#D48B4B]">
                              {material.materialCode}
                            </div>
                            <div className="font-mono text-[11px] text-stone-400 dark:text-stone-500">
                              {material.id}
                            </div>
                          </button>
                        </td>

                        <td className="px-4 py-3 align-middle max-w-[260px]">
                          <button
                            type="button"
                            onClick={() => onSelectMaterial(material.id)}
                            className="block w-full text-left cursor-pointer"
                          >
                            <div className="truncate font-medium text-stone-900 group-hover:text-[#9A5B25] dark:text-stone-100 dark:group-hover:text-[#D48B4B]">
                              {material.materialName}
                            </div>
                            <div className="mt-0.5 truncate text-xs text-stone-500 dark:text-stone-400">
                              {[material.brand, material.materialGrade, material.color].filter(Boolean).join(' · ') ||
                                'No brand/grade specified'}
                            </div>
                          </button>
                        </td>

                        <td className="px-4 py-3 align-middle">
                          <div className="text-xs font-medium text-stone-800 dark:text-stone-200">{catName}</div>
                          {material.subcategory && (
                            <div className="text-xs text-stone-500 dark:text-stone-400">{material.subcategory}</div>
                          )}
                        </td>

                        <td className="px-4 py-3 align-middle text-xs text-stone-600 dark:text-stone-300">
                          {material.storageLocation || '—'}
                        </td>

                        <td className="px-4 py-3 align-middle text-right font-mono text-xs tabular-nums whitespace-nowrap">
                          <div className="font-semibold text-stone-900 dark:text-stone-100">
                            {formatNumber(material.currentStock)} {unitCode}
                          </div>
                          <div className="text-[11px] text-stone-400 dark:text-stone-500">
                            Min {formatNumber(material.minimumStock)}
                          </div>
                        </td>

                        <td className="px-4 py-3 align-middle text-right font-mono text-xs text-stone-800 dark:text-stone-200 tabular-nums whitespace-nowrap">
                          {formatCurrency(material.purchasePrice)}
                        </td>

                        <td className="px-4 py-3 align-middle">
                          <StockHealthIndicator health={health} />
                        </td>

                        <td className="px-4 py-3 align-middle">
                          <RecordStatusIndicator status={material.status} />
                        </td>

                        <td className="px-4 py-3 align-middle text-right">
                          <div className="inline-flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => onSelectMaterial(material.id)}
                              className="rounded-md p-1.5 text-stone-500 hover:bg-stone-100 hover:text-stone-900 dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-100 cursor-pointer"
                              title="View material details"
                              aria-label={`View ${material.materialName}`}
                            >
                              <Eye className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onOpenEditMaterial(material)}
                              className="rounded-md p-1.5 text-stone-500 hover:bg-stone-100 hover:text-stone-900 dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-100 cursor-pointer"
                              title="Edit material"
                              aria-label={`Edit ${material.materialName}`}
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmAction({ type: 'archive', material })}
                              className="rounded-md p-1.5 text-stone-500 hover:bg-stone-100 hover:text-amber-700 dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-amber-400 cursor-pointer"
                              title={material.status === 'Active' ? 'Archive material' : 'Restore material'}
                              aria-label={
                                material.status === 'Active'
                                  ? `Archive ${material.materialName}`
                                  : `Restore ${material.materialName}`
                              }
                            >
                              {material.status === 'Active' ? (
                                <Archive className="h-4 w-4" />
                              ) : (
                                <ArchiveRestore className="h-4 w-4" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmAction({ type: 'delete', material })}
                              className="rounded-md p-1.5 text-stone-500 hover:bg-red-50 hover:text-red-600 dark:text-stone-400 dark:hover:bg-red-950/40 dark:hover:text-red-400 cursor-pointer"
                              title="Delete material"
                              aria-label={`Delete ${material.materialName}`}
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile / Tablet Responsive Cards */}
          <div className="space-y-3 lg:hidden">
            {filteredMaterials.map((material) => {
              const catName = categoryMap.get(material.categoryId)?.name ?? 'Uncategorized';
              const unitCode = unitMap.get(material.unitId)?.code ?? '';
              const health = getStockHealth(material);

              return (
                <article
                  key={material.id}
                  className="rounded-xl border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-[#1C1B19]"
                >
                  <div className="flex items-start justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => onSelectMaterial(material.id)}
                      className="min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-2 text-xs text-stone-500 dark:text-stone-400">
                        <span className="font-mono font-semibold text-[#9A5B25] dark:text-[#D48B4B]">
                          {material.materialCode}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{catName}</span>
                      </div>
                      <h3 className="mt-1 text-sm font-semibold text-stone-900 dark:text-stone-100">
                        {material.materialName}
                      </h3>
                    </button>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <StockHealthIndicator health={health} />
                      <button
                        type="button"
                        onClick={(e) => toggleCardMenu(e, material.id)}
                        aria-expanded={openMenuMaterialId === material.id}
                        aria-haspopup="menu"
                        aria-label={`More options for ${material.materialName}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-stone-200 text-stone-600 hover:bg-stone-50 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800 cursor-pointer"
                      >
                        <MoreVertical className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  <div className="mt-3 grid grid-cols-3 gap-2 border-t border-stone-100 pt-3 text-xs dark:border-stone-800">
                    <div>
                      <div className="text-stone-400 dark:text-stone-500">Stock</div>
                      <div className="mt-0.5 font-mono font-medium text-stone-900 dark:text-stone-100 tabular-nums">
                        {formatNumber(material.currentStock)} {unitCode}
                      </div>
                    </div>
                    <div>
                      <div className="text-stone-400 dark:text-stone-500">Price</div>
                      <div className="mt-0.5 font-mono font-medium text-stone-900 dark:text-stone-100 tabular-nums">
                        {formatCurrency(material.purchasePrice)}
                      </div>
                    </div>
                    <div>
                      <div className="text-stone-400 dark:text-stone-500">Status</div>
                      <div className="mt-0.5">
                        <RecordStatusIndicator status={material.status} />
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          {openMenuMaterialId &&
            typeof document !== 'undefined' &&
            (() => {
              const activeMaterial = filteredMaterials.find((m) => m.id === openMenuMaterialId);
              if (!activeMaterial) return null;
              return createPortal(
                <div
                  ref={menuPopupRef}
                  role="menu"
                  style={{ top: `${menuCoords.top}px`, left: `${menuCoords.left}px` }}
                  className="fixed z-[80] w-47 overflow-hidden rounded-xl border border-stone-200 bg-white p-1.5 shadow-xl dark:border-stone-700 dark:bg-[#1C1B19]"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOpenMenuMaterialId(null);
                      onSelectMaterial(activeMaterial.id);
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-stone-700 hover:bg-stone-100 dark:text-stone-200 dark:hover:bg-stone-800 cursor-pointer"
                  >
                    <Eye className="h-3.5 w-3.5 text-stone-500 dark:text-stone-400" aria-hidden="true" />
                    <span>Details</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOpenMenuMaterialId(null);
                      onOpenEditMaterial(activeMaterial);
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-stone-700 hover:bg-stone-100 dark:text-stone-200 dark:hover:bg-stone-800 cursor-pointer"
                  >
                    <Pencil className="h-3.5 w-3.5 text-[#9A5B25] dark:text-[#D48B4B]" aria-hidden="true" />
                    <span>Edit</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOpenMenuMaterialId(null);
                      setConfirmAction({ type: 'archive', material: activeMaterial });
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-amber-700 hover:bg-amber-50 dark:text-amber-400 dark:hover:bg-amber-950/30 cursor-pointer"
                  >
                    {activeMaterial.status === 'Active' ? (
                      <>
                        <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Archive</span>
                      </>
                    ) : (
                      <>
                        <ArchiveRestore className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Restore</span>
                      </>
                    )}
                  </button>
                  <div className="my-1 border-t border-stone-100 dark:border-stone-800" />
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOpenMenuMaterialId(null);
                      setConfirmAction({ type: 'delete', material: activeMaterial });
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/30 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Delete</span>
                  </button>
                </div>,
                document.body
              );
            })()}
        </>
      )}

      {/* Archive / Delete Confirmation Modal */}
      <ConfirmDialog
        isOpen={!!confirmAction}
        tone={confirmAction?.type === 'delete' ? 'danger' : 'warning'}
        title={
          confirmAction?.type === 'delete'
            ? 'Delete Material Permanently'
            : confirmAction?.material.status === 'Active'
            ? 'Archive Material'
            : 'Restore Material'
        }
        message={
          confirmAction?.type === 'delete'
            ? `Are you sure you want to permanently delete "${confirmAction.material.materialName}" (${confirmAction.material.materialCode})? This action cannot be undone.`
            : confirmAction?.material.status === 'Active'
            ? `Archive "${confirmAction?.material.materialName}"? Archived materials remain stored and can be restored anytime, but are excluded from active stock metrics.`
            : `Restore "${confirmAction?.material.materialName}" back to Active workshop inventory?`
        }
        confirmLabel={
          confirmAction?.type === 'delete'
            ? 'Delete Material'
            : confirmAction?.material.status === 'Active'
            ? 'Archive'
            : 'Restore'
        }
        onConfirm={handleConfirm}
        onCancel={() => setConfirmAction(null)}
      />

      <BarcodeScannerModal
        isOpen={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onSelectMaterial={(mat) => onSelectMaterial(mat.id)}
        onCodeDetected={(code) => setSearchQuery(code)}
      />
    </div>
  );
};
