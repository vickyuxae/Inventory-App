import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowRight,
  Boxes,
  Calendar,
  ClipboardCheck,
  DollarSign,
  FolderTree,
  Hammer,
  Layers,
  PackageCheck,
  PackagePlus,
  PackageX,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { useInventory } from '../../context/InventoryContext';
import { useSettings } from '../../context/SettingsContext';
import { exportDashboardExcel } from '../../services/excelExport';
import {
  generateDashboardPdf,
  generateInventoryReportPdf,
  PdfGenerationContext,
} from '../../services/pdfDocuments';
import {
  computeDashboardReportData,
  createDefaultFilterState,
  formatIsoDateLocal,
} from '../../services/reportAnalytics';
import {
  formatCurrency,
  formatDateTime,
  formatNumber,
  formatRelativeDate,
  getStockHealth,
} from '../../services/storage';
import { TRANSACTION_LABELS } from '../../services/transactions';
import { ExportDatePreset, ReportFilterState } from '../../types/inventory';
import { EmptyState } from '../common/EmptyState';
import { StockHealthIndicator } from '../common/StatusText';
import { ExportMenu } from '../reports/ExportMenu';
import { PrintableReportData } from '../reports/PrintableReportSheet';
import { useReportExport } from '../reports/ReportExportContext';
import { PWAInstallButton } from '../pwa/PWAInstallButton';

interface DashboardViewProps {
  onNavigateMaterials: (preset?: { categoryId?: string; stockFilter?: 'all' | 'low' | 'out' }) => void;
  onNavigateCategories: () => void;
  onNavigateOperation?: (view: 'incoming' | 'usage' | 'returns' | 'wastage' | 'adjustments') => void;
  onSelectMaterial: (materialId: string) => void;
  onOpenAddMaterial: () => void;
  onOpenDocumentCenter?: () => void;
}

const DATE_PRESET_OPTIONS: Array<{ value: ExportDatePreset; label: string }> = [
  { value: 'all', label: 'All Dates' },
  { value: 'today', label: 'Today' },
  { value: 'yesterday', label: 'Yesterday' },
  { value: 'this_week', label: 'This Week' },
  { value: 'this_month', label: 'This Month' },
  { value: 'last_month', label: 'Last Month' },
  { value: 'this_year', label: 'This Year' },
  { value: 'custom', label: 'Custom Range' },
];

export const DashboardView: React.FC<DashboardViewProps> = ({
  onNavigateMaterials,
  onNavigateCategories,
  onNavigateOperation,
  onSelectMaterial,
  onOpenAddMaterial,
  onOpenDocumentCenter,
}) => {
  const { materials, categories, units, activities, transactions, purchaseOrders } = useInventory();
  const { workshopSettings, workshopBranding, allocateDocumentNumber } = useSettings();
  const { openPdfPreview, printReport } = useReportExport();
  void workshopSettings.general;

  const [reportFilter, setReportFilter] = useState<ReportFilterState>(() =>
    createDefaultFilterState('today')
  );

  const categoryMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const unitMap = useMemo(() => new Map(units.map((u) => [u.id, u])), [units]);
  const materialMap = useMemo(() => new Map(materials.map((m) => [m.id, m])), [materials]);

  const activeMaterials = useMemo(() => materials.filter((m) => m.status === 'Active'), [materials]);
  const archivedCount = materials.length - activeMaterials.length;

  const dashboardReportData = useMemo(
    () =>
      computeDashboardReportData(
        materials,
        categories,
        units,
        transactions,
        purchaseOrders,
        reportFilter
      ),
    [materials, categories, units, transactions, purchaseOrders, reportFilter]
  );

  const metrics = useMemo(() => {
    let totalStockQty = 0;
    let totalValue = 0;
    let lowStockCount = 0;
    let outOfStockCount = 0;

    for (const m of activeMaterials) {
      totalStockQty += m.currentStock;
      totalValue += m.currentStock * m.purchasePrice;
      const health = getStockHealth(m);
      if (health === 'Low Stock') lowStockCount += 1;
      if (health === 'Out of Stock') outOfStockCount += 1;
    }

    return {
      totalMaterials: activeMaterials.length,
      totalCategories: categories.length,
      totalStockQty,
      totalValue,
      lowStockCount,
      outOfStockCount,
    };
  }, [activeMaterials, categories.length]);

  const alertMaterials = useMemo(() => {
    return activeMaterials
      .filter((m) => {
        const h = getStockHealth(m);
        return h === 'Out of Stock' || h === 'Low Stock';
      })
      .sort((a, b) => {
        const ha = getStockHealth(a) === 'Out of Stock' ? 0 : 1;
        const hb = getStockHealth(b) === 'Out of Stock' ? 0 : 1;
        if (ha !== hb) return ha - hb;
        return a.currentStock - b.currentStock;
      });
  }, [activeMaterials]);

  const categorySummaries = useMemo(() => {
    return categories.map((cat) => {
      const catMaterials = activeMaterials.filter((m) => m.categoryId === cat.id);
      const value = catMaterials.reduce((sum, m) => sum + m.currentStock * m.purchasePrice, 0);
      return {
        category: cat,
        count: catMaterials.length,
        value,
      };
    });
  }, [activeMaterials, categories]);

  const recentlyAdded = useMemo(() => {
    return [...activeMaterials]
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 5);
  }, [activeMaterials]);

  const operationSummaries = useMemo(() => {
    const counts = {
      incoming: { count: 0, value: 0 },
      usage: { count: 0, value: 0 },
      returns: { count: 0, value: 0 },
      wastage: { count: 0, value: 0 },
      adjustments: { count: 0, value: 0 },
    };
    for (const tx of transactions) {
      if (tx.type === 'incoming') {
        counts.incoming.count += 1;
        counts.incoming.value += tx.totalValue;
      } else if (tx.type === 'usage') {
        counts.usage.count += 1;
        counts.usage.value += tx.totalValue;
      } else if (tx.type === 'return_to_stock' || tx.type === 'return_to_supplier') {
        counts.returns.count += 1;
        counts.returns.value += tx.totalValue;
      } else if (tx.type === 'wastage') {
        counts.wastage.count += 1;
        counts.wastage.value += tx.totalValue;
      } else if (tx.type === 'adjustment') {
        counts.adjustments.count += 1;
        counts.adjustments.value += tx.totalValue;
      }
    }
    return [
      {
        id: 'incoming' as const,
        label: 'Incoming Stock',
        count: counts.incoming.count,
        value: counts.incoming.value,
        icon: ArrowDownLeft,
        tone: 'text-emerald-700 dark:text-emerald-400',
      },
      {
        id: 'usage' as const,
        label: 'Daily Usage',
        count: counts.usage.count,
        value: counts.usage.value,
        icon: Hammer,
        tone: 'text-[#9A5B25] dark:text-[#D48B4B]',
      },
      {
        id: 'returns' as const,
        label: 'Material Returns',
        count: counts.returns.count,
        value: counts.returns.value,
        icon: RotateCcw,
        tone: 'text-stone-700 dark:text-stone-300',
      },
      {
        id: 'wastage' as const,
        label: 'Wastage',
        count: counts.wastage.count,
        value: counts.wastage.value,
        icon: Trash2,
        tone: 'text-red-700 dark:text-red-400',
      },
      {
        id: 'adjustments' as const,
        label: 'Stock Adjustments',
        count: counts.adjustments.count,
        value: counts.adjustments.value,
        icon: ClipboardCheck,
        tone: 'text-amber-700 dark:text-amber-400',
      },
    ];
  }, [transactions]);

  const pdfCtx: PdfGenerationContext = {
    settings: workshopSettings,
    branding: workshopBranding,
    materials,
    categories,
    units,
    transactions,
  };

  const buildPrintableDashboard = (docNumber: string): PrintableReportData => ({
    title: 'Workshop Inventory Dashboard',
    documentNumber: docNumber,
    subtitle: `Period: ${dashboardReportData.dateRangeLabel}`,
    kpis: [
      { label: 'Total Materials', value: formatNumber(dashboardReportData.totalMaterials) },
      { label: 'Inventory Qty', value: formatNumber(dashboardReportData.totalStockQty) },
      { label: 'Inventory Value', value: formatCurrency(dashboardReportData.totalInventoryValue, workshopSettings) },
      { label: "Today's Incoming", value: formatNumber(dashboardReportData.todayIncomingQty) },
      { label: "Today's Consumption", value: formatNumber(dashboardReportData.todayUsageQty) },
      { label: "Today's Wastage", value: formatNumber(dashboardReportData.todayWastageQty) },
      { label: 'Low Stock Items', value: String(dashboardReportData.lowStockItems.length) },
      { label: 'Out of Stock Items', value: String(dashboardReportData.outOfStockItems.length) },
    ],
    sections: [
      {
        heading: 'Material Category Summary',
        headers: ['Category', 'Materials', 'Stock Quantity', 'Inventory Value'],
        rows: dashboardReportData.categorySummaries.map((c) => [
          c.categoryName,
          c.materialCount,
          formatNumber(c.stockQty),
          formatCurrency(c.totalValue, workshopSettings),
        ]),
        footerRow: [
          'TOTAL',
          dashboardReportData.totalMaterials,
          formatNumber(dashboardReportData.totalStockQty),
          formatCurrency(dashboardReportData.totalInventoryValue, workshopSettings),
        ],
      },
      {
        heading: 'Monthly Inventory Summary',
        headers: ['Month', 'Incoming Qty', 'Incoming Value', 'Usage Qty', 'Usage Value', 'Wastage Value'],
        rows: dashboardReportData.monthlySummary.map((m) => [
          m.monthKey,
          formatNumber(m.incomingQty),
          formatCurrency(m.incomingValue, workshopSettings),
          formatNumber(m.usageQty),
          formatCurrency(m.usageValue, workshopSettings),
          formatCurrency(m.wastageValue, workshopSettings),
        ]),
      },
      {
        heading: 'Recent Inventory Transactions',
        headers: ['Date', 'Doc Ref', 'Operation', 'Material', 'Delta', 'Value'],
        rows: dashboardReportData.recentTransactions.map((tx) => {
          const mat = materialMap.get(tx.materialId);
          const uCode = mat ? unitMap.get(mat.unitId)?.code ?? '' : '';
          return [
            tx.transactionDate,
            tx.documentNumber || tx.id,
            TRANSACTION_LABELS[tx.type],
            mat ? `${mat.materialCode} — ${mat.materialName}` : tx.materialId,
            `${tx.stockDelta > 0 ? '+' : ''}${tx.stockDelta} ${uCode}`.trim(),
            formatCurrency(tx.totalValue, workshopSettings),
          ];
        }),
      },
    ],
  });

  const handlePrintDashboard = () => {
    const docNum = `DASH-${dashboardReportData.todayDate.replace(/-/g, '')}`;
    printReport(buildPrintableDashboard(docNum));
  };

  const handleDownloadDashboardPdf = (preview = false) => {
    const docNum = `DASH-${dashboardReportData.todayDate.replace(/-/g, '')}`;
    const res = generateDashboardPdf(pdfCtx, dashboardReportData, {
      documentNumber: docNum,
      preview,
    });
    if (preview) {
      openPdfPreview('Workshop Inventory Dashboard PDF', res, buildPrintableDashboard(docNum));
    }
  };

  const handleExportDashboardExcel = () => {
    exportDashboardExcel(
      { settings: workshopSettings, materials, categories, units },
      dashboardReportData
    );
  };

  const handleDownloadCompleteInventoryPdf = async () => {
    const docNum = await allocateDocumentNumber('material');
    generateInventoryReportPdf(pdfCtx, {
      documentNumber: `INV-${docNum}`,
      reportKind: 'complete',
    });
  };

  const summaryCards = [
    {
      label: 'Total Materials',
      value: formatNumber(metrics.totalMaterials),
      subtext: archivedCount > 0 ? `${archivedCount} archived` : 'Active catalog',
      icon: Layers,
      accentClass: 'text-[#9A5B25] dark:text-[#D48B4B]',
      onClick: () => onNavigateMaterials({ stockFilter: 'all' }),
    },
    {
      label: 'Total Categories',
      value: formatNumber(metrics.totalCategories),
      subtext: 'Workshop groups',
      icon: FolderTree,
      accentClass: 'text-stone-700 dark:text-stone-300',
      onClick: onNavigateCategories,
    },
    {
      label: 'Total Stock Quantity',
      value: formatNumber(metrics.totalStockQty),
      subtext: 'Units across bays',
      icon: Boxes,
      accentClass: 'text-stone-700 dark:text-stone-300',
      onClick: () => onNavigateMaterials({ stockFilter: 'all' }),
    },
    {
      label: 'Total Inventory Value',
      value: formatCurrency(metrics.totalValue),
      subtext: 'At purchase cost',
      icon: DollarSign,
      accentClass: 'text-emerald-700 dark:text-emerald-400',
      onClick: () => onNavigateMaterials({ stockFilter: 'all' }),
    },
    {
      label: 'Low Stock Items',
      value: formatNumber(metrics.lowStockCount),
      subtext: 'At or below minimum',
      icon: AlertTriangle,
      accentClass: metrics.lowStockCount > 0 ? 'text-amber-700 dark:text-amber-400' : 'text-stone-500 dark:text-stone-400',
      onClick: () => onNavigateMaterials({ stockFilter: 'low' }),
    },
    {
      label: 'Out of Stock Items',
      value: formatNumber(metrics.outOfStockCount),
      subtext: 'Needs immediate order',
      icon: PackageX,
      accentClass: metrics.outOfStockCount > 0 ? 'text-red-700 dark:text-red-400' : 'text-stone-500 dark:text-stone-400',
      onClick: () => onNavigateMaterials({ stockFilter: 'out' }),
    },
  ];

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-stone-900 dark:text-stone-100">
            Workshop Inventory Overview
          </h1>
          <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
            Real-time material catalog, stock thresholds, and valuation across all workshop bays.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-2.5 dark:border-stone-700 dark:bg-[#252320]">
            <Calendar className="h-3.5 w-3.5 text-stone-400 shrink-0" aria-hidden="true" />
            <select
              aria-label="Dashboard report date range"
              value={reportFilter.datePreset}
              onChange={(e) => {
                const nextPreset = e.target.value as ExportDatePreset;
                const todayStr = formatIsoDateLocal(new Date());
                setReportFilter({
                  ...reportFilter,
                  datePreset: nextPreset,
                  startDate: nextPreset === 'custom' ? reportFilter.startDate || todayStr : reportFilter.startDate,
                  endDate: nextPreset === 'custom' ? reportFilter.endDate || todayStr : reportFilter.endDate,
                });
              }}
              className="bg-transparent py-1 text-xs font-medium text-stone-800 focus:outline-none dark:text-stone-100 cursor-pointer"
            >
              {DATE_PRESET_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value} className="bg-white dark:bg-[#252320]">
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          {reportFilter.datePreset === 'custom' && (
            <div className="inline-flex items-center gap-1.5">
              <input
                type="date"
                aria-label="Dashboard report start date"
                value={reportFilter.startDate}
                onChange={(e) =>
                  setReportFilter({ ...reportFilter, startDate: e.target.value })
                }
                className="h-9 rounded-lg border border-stone-200 bg-white px-2.5 font-mono text-xs text-stone-800 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
              />
              <input
                type="date"
                aria-label="Dashboard report end date"
                value={reportFilter.endDate}
                onChange={(e) =>
                  setReportFilter({ ...reportFilter, endDate: e.target.value })
                }
                className="h-9 rounded-lg border border-stone-200 bg-white px-2.5 font-mono text-xs text-stone-800 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
              />
            </div>
          )}

          <ExportMenu
            label="Export"
            items={[
              {
                id: 'preview-dashboard',
                label: 'Preview Dashboard PDF',
                icon: 'preview',
                onClick: () => handleDownloadDashboardPdf(true),
              },
              {
                id: 'download-dashboard',
                label: 'Download Dashboard PDF',
                icon: 'pdf',
                onClick: () => handleDownloadDashboardPdf(false),
              },
              {
                id: 'print-dashboard',
                label: 'Print Dashboard',
                icon: 'print',
                onClick: handlePrintDashboard,
              },
              {
                id: 'excel-dashboard',
                label: 'Export Excel (.xlsx)',
                icon: 'excel',
                dividerBefore: true,
                onClick: handleExportDashboardExcel,
              },
              {
                id: 'complete-inventory-pdf',
                label: 'Complete Inventory PDF',
                icon: 'pdf',
                dividerBefore: true,
                onClick: () => void handleDownloadCompleteInventoryPdf(),
              },
              ...(onOpenDocumentCenter
                ? [
                    {
                      id: 'open-doc-center',
                      label: 'More Reports & POs...',
                      icon: 'doc' as const,
                      onClick: onOpenDocumentCenter,
                    },
                  ]
                : []),
            ]}
          />

          <PWAInstallButton variant="dashboard" />

          <button
            type="button"
            onClick={onOpenAddMaterial}
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-[#9A5B25] px-4 text-xs font-semibold text-white hover:bg-[#824B1D] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Add Material</span>
          </button>
        </div>
      </div>

      {/* Summary Cards Grid (6 Cards) */}
      <section aria-label="Inventory summary metrics" className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3 xl:grid-cols-6">
        {summaryCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.label}
              type="button"
              onClick={card.onClick}
              className="group flex flex-col justify-between rounded-xl border border-stone-200 bg-white p-4 text-left transition-colors hover:border-[#9A5B25]/45 hover:bg-stone-50/70 dark:border-stone-800 dark:bg-[#1C1B19] dark:hover:border-[#D48B4B]/45 dark:hover:bg-[#23211E] cursor-pointer"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium uppercase tracking-wider text-stone-500 dark:text-stone-400">
                  {card.label}
                </span>
                <Icon className={`h-4 w-4 shrink-0 ${card.accentClass}`} aria-hidden="true" />
              </div>
              <div className="mt-3">
                <div className="font-mono text-xl font-bold tracking-tight text-stone-900 dark:text-stone-100 tabular-nums">
                  {card.value}
                </div>
                <div className="mt-1 flex items-center justify-between text-[11px] text-stone-500 dark:text-stone-400">
                  <span>{card.subtext}</span>
                  <ArrowRight className="h-3 w-3 opacity-0 transition-opacity group-hover:opacity-100 text-[#9A5B25] dark:text-[#D48B4B]" aria-hidden="true" />
                </div>
              </div>
            </button>
          );
        })}
      </section>

      {/* Main 2-column Workspace Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Column: Low Stock Alerts & Recently Added Materials */}
        <div className="space-y-6 lg:col-span-7">
          {/* Low Stock Alerts */}
          <section className="overflow-hidden rounded-xl border border-stone-200 bg-white dark:border-stone-800 dark:bg-[#1C1B19]">
            <div className="flex items-center justify-between border-b border-stone-200 bg-stone-50/60 px-5 py-3.5 dark:border-stone-800 dark:bg-[#171614]">
              <div>
                <h2 className="text-sm font-semibold text-stone-900 dark:text-stone-100">Low Stock Alerts</h2>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  Active materials at or below their minimum stock threshold
                </p>
              </div>
              {alertMaterials.length > 0 && (
                <button
                  type="button"
                  onClick={() => onNavigateMaterials({ stockFilter: 'low' })}
                  className="text-xs font-medium text-[#9A5B25] hover:underline dark:text-[#D48B4B] cursor-pointer whitespace-nowrap shrink-0"
                >
                  View all alerts
                </button>
              )}
            </div>

            {alertMaterials.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  icon={PackageCheck}
                  title="All stock levels are healthy"
                  description="No active materials are currently at or below their minimum stock threshold."
                />
              </div>
            ) : (
              <div className="divide-y divide-stone-100 dark:divide-stone-800/80">
                {alertMaterials.slice(0, 6).map((item) => {
                  const unitCode = unitMap.get(item.unitId)?.code ?? '';
                  const catName = categoryMap.get(item.categoryId)?.name ?? 'Uncategorized';
                  const health = getStockHealth(item);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onSelectMaterial(item.id)}
                      className="flex w-full items-center justify-between gap-4 px-5 py-3.5 text-left transition-colors hover:bg-stone-50 dark:hover:bg-[#23211E] cursor-pointer"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 text-sm font-medium text-stone-900 dark:text-stone-100">
                          <span className="font-mono text-xs text-stone-500 dark:text-stone-400 shrink-0">
                            {item.materialCode}
                          </span>
                          <span aria-hidden="true" className="text-stone-300 dark:text-stone-600">·</span>
                          <span className="truncate">{item.materialName}</span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-stone-500 dark:text-stone-400">
                          <span>{catName}</span>
                          {item.storageLocation && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{item.storageLocation}</span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <StockHealthIndicator health={health} />
                        <span className="font-mono text-xs text-stone-600 dark:text-stone-300 tabular-nums">
                          {formatNumber(item.currentStock)} / min {formatNumber(item.minimumStock)} {unitCode}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* Recently Added Materials */}
          <section className="overflow-hidden rounded-xl border border-stone-200 bg-white dark:border-stone-800 dark:bg-[#1C1B19]">
            <div className="flex items-center justify-between border-b border-stone-200 bg-stone-50/60 px-5 py-3.5 dark:border-stone-800 dark:bg-[#171614]">
              <div>
                <h2 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                  Recently Added Materials
                </h2>
                <p className="text-xs text-stone-500 dark:text-stone-400">Latest catalog entries in the workshop</p>
              </div>
              <button
                type="button"
                onClick={() => onNavigateMaterials({ stockFilter: 'all' })}
                className="text-xs font-medium text-[#9A5B25] hover:underline dark:text-[#D48B4B] cursor-pointer whitespace-nowrap shrink-0"
              >
                Open inventory
              </button>
            </div>

            {recentlyAdded.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  icon={PackagePlus}
                  title="No materials added yet"
                  description="Start building your workshop catalog by adding lumber, hardware, or finishing materials."
                  actionLabel="Add First Material"
                  onAction={onOpenAddMaterial}
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-stone-200 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:border-stone-800 dark:text-stone-400">
                      <th className="px-5 py-3">Material</th>
                      <th className="px-4 py-3">Category</th>
                      <th className="px-4 py-3 text-right">Stock</th>
                      <th className="px-5 py-3 text-right">Unit Price</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 dark:divide-stone-800/80">
                    {recentlyAdded.map((item) => {
                      const catName = categoryMap.get(item.categoryId)?.name ?? 'Uncategorized';
                      const unitCode = unitMap.get(item.unitId)?.code ?? '';
                      return (
                        <tr
                          key={item.id}
                          onClick={() => onSelectMaterial(item.id)}
                          className="transition-colors hover:bg-stone-50 dark:hover:bg-[#23211E] cursor-pointer"
                        >
                          <td className="px-5 py-3">
                            <div className="font-medium text-stone-900 dark:text-stone-100">{item.materialName}</div>
                            <div className="mt-0.5 flex items-center gap-1.5 text-xs text-stone-500 dark:text-stone-400">
                              <span className="font-mono">{item.materialCode}</span>
                              <span aria-hidden="true">·</span>
                              <span>Added {formatRelativeDate(item.createdAt)}</span>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-xs text-stone-600 dark:text-stone-300">{catName}</td>
                          <td className="px-4 py-3 text-right font-mono text-xs text-stone-800 dark:text-stone-200 tabular-nums whitespace-nowrap">
                            {formatNumber(item.currentStock)} {unitCode}
                          </td>
                          <td className="px-5 py-3 text-right font-mono text-xs text-stone-800 dark:text-stone-200 tabular-nums whitespace-nowrap">
                            {formatCurrency(item.purchasePrice)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        {/* Right Column: Material Categories & Recent Activities */}
        <div className="space-y-6 lg:col-span-5">
          {/* Material Categories */}
          <section className="overflow-hidden rounded-xl border border-stone-200 bg-white dark:border-stone-800 dark:bg-[#1C1B19]">
            <div className="flex items-center justify-between border-b border-stone-200 bg-stone-50/60 px-5 py-3.5 dark:border-stone-800 dark:bg-[#171614]">
              <div>
                <h2 className="text-sm font-semibold text-stone-900 dark:text-stone-100">Material Categories</h2>
                <p className="text-xs text-stone-500 dark:text-stone-400">Stock value and item counts by group</p>
              </div>
              <button
                type="button"
                onClick={onNavigateCategories}
                className="text-xs font-medium text-[#9A5B25] hover:underline dark:text-[#D48B4B] cursor-pointer whitespace-nowrap shrink-0"
              >
                Manage
              </button>
            </div>

            {categorySummaries.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  icon={FolderTree}
                  title="No categories configured"
                  description="Create material categories to organize timber, hardware, finishes, and packaging."
                  actionLabel="Manage Categories"
                  onAction={onNavigateCategories}
                />
              </div>
            ) : (
              <div className="divide-y divide-stone-100 dark:divide-stone-800/80">
                {categorySummaries.map(({ category, count, value }) => (
                  <button
                    key={category.id}
                    type="button"
                    onClick={() => onNavigateMaterials({ categoryId: category.id, stockFilter: 'all' })}
                    className="flex w-full items-center justify-between gap-4 px-5 py-3 text-left transition-colors hover:bg-stone-50 dark:hover:bg-[#23211E] cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium text-stone-900 dark:text-stone-100">
                        {category.name}
                      </div>
                      <div className="mt-0.5 text-xs text-stone-500 dark:text-stone-400 tabular-nums">
                        {count} {count === 1 ? 'material' : 'materials'}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-mono text-xs font-medium text-stone-800 dark:text-stone-200 tabular-nums">
                        {formatCurrency(value)}
                      </div>
                      <div className="mt-0.5 text-[11px] text-stone-400 dark:text-stone-500">Inventory value</div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* Recent Activities */}
          <section className="overflow-hidden rounded-xl border border-stone-200 bg-white dark:border-stone-800 dark:bg-[#1C1B19]">
            <div className="border-b border-stone-200 bg-stone-50/60 px-5 py-3.5 dark:border-stone-800 dark:bg-[#171614]">
              <h2 className="text-sm font-semibold text-stone-900 dark:text-stone-100">Recent Activities</h2>
              <p className="text-xs text-stone-500 dark:text-stone-400">Latest catalog and configuration updates</p>
            </div>

            {activities.length === 0 ? (
              <div className="px-5 py-8 text-center text-sm text-stone-500 dark:text-stone-400">
                No recent workshop inventory activity recorded yet.
              </div>
            ) : (
              <div className="divide-y divide-stone-100 dark:divide-stone-800/80">
                {activities.slice(0, 7).map((act) => (
                  <div key={act.id} className="px-5 py-3.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium text-stone-900 dark:text-stone-100">
                          {act.entityLabel}
                        </div>
                        <p className="mt-0.5 text-xs text-stone-600 dark:text-stone-300">{act.summary}</p>
                      </div>
                      <span className="shrink-0 text-[11px] font-medium capitalize text-[#9A5B25] dark:text-[#D48B4B]">
                        {act.action}
                      </span>
                    </div>
                    <div className="mt-1 text-[11px] text-stone-400 dark:text-stone-500 tabular-nums">
                      {formatDateTime(act.timestamp)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Phase 2 Stock Operations Summary */}
      {onNavigateOperation && (
        <section aria-label="Stock operations summary" className="overflow-hidden rounded-xl border border-stone-200 bg-white dark:border-stone-800 dark:bg-[#1C1B19]">
          <div className="border-b border-stone-200 bg-stone-50/60 px-5 py-3.5 dark:border-stone-800 dark:bg-[#171614]">
            <h2 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
              Stock Operations Ledger
            </h2>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              Recorded movements across incoming deliveries, daily workshop usage, returns, wastage, and count audits
            </p>
          </div>
          <div className="grid grid-cols-1 divide-y divide-stone-100 sm:grid-cols-2 sm:divide-y-0 sm:divide-x lg:grid-cols-5 dark:divide-stone-800">
            {operationSummaries.map((op) => {
              const Icon = op.icon;
              return (
                <button
                  key={op.id}
                  type="button"
                  onClick={() => onNavigateOperation(op.id)}
                  className="group flex flex-col justify-between p-4 text-left transition-colors hover:bg-stone-50 dark:hover:bg-[#23211E] cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-stone-600 dark:text-stone-300">{op.label}</span>
                    <Icon className={`h-4 w-4 shrink-0 ${op.tone}`} aria-hidden="true" />
                  </div>
                  <div className="mt-3">
                    <div className="font-mono text-lg font-semibold text-stone-900 dark:text-stone-100 tabular-nums">
                      {formatNumber(op.count)} {op.count === 1 ? 'entry' : 'entries'}
                    </div>
                    <div className="mt-0.5 flex items-center justify-between font-mono text-xs text-stone-500 dark:text-stone-400 tabular-nums">
                      <span>{formatCurrency(op.value)}</span>
                      <ArrowRight className="h-3 w-3 opacity-0 transition-opacity group-hover:opacity-100" aria-hidden="true" />
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
