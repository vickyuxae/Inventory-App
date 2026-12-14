import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  ClipboardCheck,
  Hammer,
  LucideIcon,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useInventory } from '../../context/InventoryContext';
import { mapTransactionTypeToSeries, useSettings } from '../../context/SettingsContext';
import {
  exportTransactionsCsv,
  exportTransactionsExcel,
  exportUsageCsv,
  exportUsageExcel,
} from '../../services/excelExport';
import {
  generateAdjustmentVoucherPdf,
  generateGrnPdf,
  generateIncomingReceiptPdf,
  generateIncomingRegisterPdf,
  generateReturnVoucherPdf,
  generateUsageSummaryPdf,
  generateUsageVoucherPdf,
  generateWastageReportPdf,
  PdfGenerationContext,
} from '../../services/pdfDocuments';
import {
  createDefaultFilterState,
  filterTransactions,
  resolveDateRange,
} from '../../services/reportAnalytics';
import { formatCurrency, formatNumber } from '../../services/storage';
import { TRANSACTION_LABELS } from '../../services/transactions';
import { ReportFilterState } from '../../types/inventory';
import { EmptyState } from '../common/EmptyState';
import { PrintableReportData } from '../reports/PrintableReportSheet';
import { useReportExport } from '../reports/ReportExportContext';
import { UniversalExportToolbar } from '../reports/UniversalExportToolbar';
import { OperationModalMode, StockTransactionModal } from './StockTransactionModal';
import { TransactionTable } from './TransactionTable';

interface StockOperationViewProps {
  mode: OperationModalMode;
  onSelectMaterial: (materialId: string) => void;
}

const MODE_CONFIG: Record<
  OperationModalMode,
  {
    title: string;
    subtitle: string;
    ctaLabel: string;
    emptyTitle: string;
    emptyDescription: string;
    icon: LucideIcon;
  }
> = {
  incoming: {
    title: 'Incoming Stock',
    subtitle: 'Receive supplier deliveries, restock workshop bays, and track incoming purchase value.',
    ctaLabel: 'Record Incoming Stock',
    emptyTitle: 'No incoming stock records yet',
    emptyDescription: 'Log supplier deliveries and stock receipts to automatically increment workshop inventory.',
    icon: ArrowDownLeft,
  },
  usage: {
    title: 'Daily Material Usage',
    subtitle: 'Issue lumber, panels, hardware, and finishes to active furniture workshop jobs.',
    ctaLabel: 'Log Material Usage',
    emptyTitle: 'No material usage logged yet',
    emptyDescription: 'Record daily workshop material issues to deduct stock and track consumption by job.',
    icon: Hammer,
  },
  returns: {
    title: 'Material Returns',
    subtitle: 'Manage leftover job materials returned to stock and defective goods returned to suppliers.',
    ctaLabel: 'Record Return',
    emptyTitle: 'No material returns recorded',
    emptyDescription: 'Track unused material returned from workshop benches or defective stock sent back to vendors.',
    icon: RotateCcw,
  },
  wastage: {
    title: 'Wastage Management',
    subtitle: 'Track off-cuts, damaged sheets, cured adhesives, and workshop scrap with full cost visibility.',
    ctaLabel: 'Log Wastage',
    emptyTitle: 'No wastage incidents recorded',
    emptyDescription: 'Log damaged, expired, or scrapped materials to keep inventory counts and cost tracking accurate.',
    icon: Trash2,
  },
  adjustments: {
    title: 'Stock Adjustments',
    subtitle: 'Reconcile physical workshop counts against system balances with full audit traceability.',
    ctaLabel: 'New Stock Adjustment',
    emptyTitle: 'No stock adjustments recorded',
    emptyDescription: 'Post physical count reconciliations or manual stock corrections when audit variances occur.',
    icon: ClipboardCheck,
  },
};

export const StockOperationView: React.FC<StockOperationViewProps> = ({
  mode,
  onSelectMaterial,
}) => {
  const { transactions, materials, categories, units } = useInventory();
  const { workshopSettings, workshopBranding, allocateDocumentNumber } = useSettings();
  const { openPdfPreview, printReport } = useReportExport();

  const [modalOpen, setModalOpen] = useState(false);
  const [filters, setFilters] = useState<ReportFilterState>(() => createDefaultFilterState('today'));

  useEffect(() => {
    setFilters(createDefaultFilterState('today'));
  }, [mode]);

  const config = MODE_CONFIG[mode];
  const HeaderIcon = config.icon;

  const materialMap = useMemo(() => new Map(materials.map((m) => [m.id, m])), [materials]);
  const unitMap = useMemo(() => new Map(units.map((u) => [u.id, u.code])), [units]);

  const modeTransactions = useMemo(() => {
    return transactions.filter((tx) => {
      if (mode === 'returns') {
        return tx.type === 'return_to_stock' || tx.type === 'return_to_supplier';
      }
      if (mode === 'adjustments') {
        return tx.type === 'adjustment';
      }
      return tx.type === mode;
    });
  }, [transactions, mode]);

  const filteredTransactions = useMemo(
    () => filterTransactions(modeTransactions, materials, filters),
    [modeTransactions, materials, filters]
  );

  const rangeInfo = useMemo(
    () => resolveDateRange(filters.datePreset, filters.startDate, filters.endDate),
    [filters.datePreset, filters.endDate, filters.startDate]
  );

  const summary = useMemo(() => {
    let totalUnits = 0;
    let totalValue = 0;
    let secondaryMetric = 0;

    for (const tx of filteredTransactions) {
      totalUnits += tx.quantity;
      totalValue += tx.totalValue;
      if (mode === 'returns' && tx.type === 'return_to_stock') {
        secondaryMetric += tx.quantity;
      } else if (mode === 'adjustments') {
        secondaryMetric += tx.stockDelta;
      }
    }

    const latestDate = filteredTransactions[0]?.transactionDate ?? '—';

    return {
      count: filteredTransactions.length,
      totalUnits,
      totalValue,
      secondaryMetric,
      latestDate,
    };
  }, [filteredTransactions, mode]);

  const pdfCtx: PdfGenerationContext = {
    settings: workshopSettings,
    branding: workshopBranding,
    materials,
    categories,
    units,
    transactions,
  };

  const excelCtx = {
    settings: workshopSettings,
    materials,
    categories,
    units,
  };

  const buildPrintableOperationsReport = (
    title: string,
    docNum: string
  ): PrintableReportData => {
    if (mode === 'usage') {
      const totalIssued = filteredTransactions.reduce(
        (s, t) => s + (t.issuedQuantity ?? t.quantity),
        0
      );
      const totalReturned = filteredTransactions.reduce(
        (s, t) => s + (t.returnedQuantity ?? 0),
        0
      );
      const totalWastage = filteredTransactions.reduce(
        (s, t) => s + (t.wastageQuantity ?? 0),
        0
      );
      return {
        title,
        documentNumber: docNum,
        subtitle: `${filteredTransactions.length} usage record(s) · Period: ${rangeInfo.label}`,
        kpis: [
          { label: 'Usage Vouchers', value: String(filteredTransactions.length) },
          { label: 'Issued / Used Qty', value: `${formatNumber(totalIssued)} / ${formatNumber(summary.totalUnits)}` },
          { label: 'Returned / Wastage', value: `${formatNumber(totalReturned)} / ${formatNumber(totalWastage)}` },
          { label: 'Consumption Cost', value: formatCurrency(summary.totalValue, workshopSettings) },
        ],
        sections: [
          {
            headers: [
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
              'Returned',
              'Wastage',
              'Unit',
              'Total Cost',
            ],
            rows: filteredTransactions.map((tx) => {
              const mat = materialMap.get(tx.materialId);
              const uCode = mat ? unitMap.get(mat.unitId) ?? '' : '';
              return [
                tx.documentNumber || tx.id,
                tx.transactionDate,
                tx.reasonOrDepartment || '—',
                tx.projectName || '—',
                tx.reference || '—',
                tx.counterparty || '—',
                mat?.materialCode ?? tx.materialId,
                mat?.materialName ?? '',
                tx.issuedQuantity ?? tx.quantity,
                tx.quantity,
                tx.returnedQuantity ?? 0,
                tx.wastageQuantity ?? 0,
                uCode,
                formatCurrency(tx.totalValue, workshopSettings),
              ];
            }),
            footerRow: [
              'TOTAL',
              '',
              '',
              '',
              '',
              '',
              '',
              `${filteredTransactions.length} entries`,
              totalIssued,
              summary.totalUnits,
              totalReturned,
              totalWastage,
              '',
              formatCurrency(summary.totalValue, workshopSettings),
            ],
          },
        ],
      };
    }

    return {
      title,
      documentNumber: docNum,
      subtitle: `${filteredTransactions.length} entries · Period: ${rangeInfo.label}`,
      kpis: [
        { label: 'Total Entries', value: String(filteredTransactions.length) },
        { label: 'Total Quantity', value: formatNumber(summary.totalUnits) },
        { label: 'Total Valuation', value: formatCurrency(summary.totalValue, workshopSettings) },
        { label: 'Latest Date', value: summary.latestDate },
      ],
      sections: [
        {
          headers: ['Date', 'Doc Ref', 'Operation', 'Material', 'Qty', 'Bay / Dept', 'Party', 'Value'],
          rows: filteredTransactions.map((tx) => {
            const mat = materialMap.get(tx.materialId);
            const uCode = mat ? unitMap.get(mat.unitId) ?? '' : '';
            return [
              tx.transactionDate,
              tx.documentNumber || tx.id,
              TRANSACTION_LABELS[tx.type],
              mat ? `${mat.materialCode} — ${mat.materialName}` : tx.materialId,
              `${tx.quantity} ${uCode}`.trim(),
              tx.reasonOrDepartment || '—',
              tx.counterparty || '—',
              formatCurrency(tx.totalValue, workshopSettings),
            ];
          }),
          footerRow: [
            'TOTAL',
            '',
            '',
            `${filteredTransactions.length} entries`,
            formatNumber(summary.totalUnits),
            '',
            '',
            formatCurrency(summary.totalValue, workshopSettings),
          ],
        },
      ],
    };
  };

  const getSeriesKey = () =>
    mapTransactionTypeToSeries(
      mode === 'returns'
        ? 'return_to_stock'
        : mode === 'adjustments'
        ? 'adjustment'
        : mode
    );

  const runModePdf = async (preview: boolean) => {
    const docNum = await allocateDocumentNumber(getSeriesKey());
    if (mode === 'incoming') {
      const res = generateIncomingRegisterPdf(pdfCtx, {
        transactions: filteredTransactions,
        documentNumber: docNum,
        dateRangeLabel: rangeInfo.label,
        preview,
      });
      if (preview) {
        openPdfPreview(
          'Incoming Stock Register Preview',
          res,
          buildPrintableOperationsReport('Incoming Stock Register', docNum)
        );
      }
      return;
    }
    if (mode === 'usage') {
      const res = generateUsageVoucherPdf(pdfCtx, {
        transactions: filteredTransactions,
        documentNumber: docNum,
        preview,
      });
      if (preview) {
        openPdfPreview(
          'Daily Material Usage Preview',
          res,
          buildPrintableOperationsReport('Daily Material Usage Report', docNum)
        );
      }
      return;
    }
    if (mode === 'returns') {
      const res = generateReturnVoucherPdf(pdfCtx, {
        transactions: filteredTransactions,
        documentNumber: docNum,
        preview,
      });
      if (preview) {
        openPdfPreview(
          'Material Returns Report Preview',
          res,
          buildPrintableOperationsReport('Material Return Voucher', docNum)
        );
      }
      return;
    }
    if (mode === 'wastage') {
      const res = generateWastageReportPdf(pdfCtx, {
        transactions: filteredTransactions,
        documentNumber: docNum,
        preview,
      });
      if (preview) {
        openPdfPreview(
          'Wastage Report Preview',
          res,
          buildPrintableOperationsReport('Workshop Wastage Report', docNum)
        );
      }
      return;
    }
    const res = generateAdjustmentVoucherPdf(pdfCtx, {
      transactions: filteredTransactions,
      documentNumber: docNum,
      preview,
    });
    if (preview) {
      openPdfPreview(
        'Stock Adjustment Report Preview',
        res,
        buildPrintableOperationsReport('Stock Adjustment Voucher', docNum)
      );
    }
  };

  const handlePrintMode = async () => {
    const docNum = await allocateDocumentNumber(getSeriesKey());
    const printTitle =
      mode === 'incoming'
        ? 'Incoming Stock Register'
        : mode === 'usage'
        ? 'Daily Material Usage Report'
        : mode === 'returns'
        ? 'Material Returns Register'
        : mode === 'wastage'
        ? 'Workshop Wastage Report'
        : 'Stock Adjustments Register';
    printReport(buildPrintableOperationsReport(printTitle, docNum));
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-stone-900 dark:text-stone-100">
            {config.title}
          </h1>
          <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">{config.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-[#9A5B25] px-4 text-xs font-semibold text-white hover:bg-[#824B1D] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>{config.ctaLabel}</span>
          </button>
        </div>
      </div>

      {/* Summary Strip */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-[#1C1B19]">
          <div className="flex items-center justify-between text-[11px] font-medium uppercase tracking-wider text-stone-500 dark:text-stone-400">
            <span>Matching Entries</span>
            <HeaderIcon className="h-4 w-4 text-[#9A5B25] dark:text-[#D48B4B]" aria-hidden="true" />
          </div>
          <div className="mt-2 font-mono text-xl sm:text-2xl font-bold tracking-tight text-stone-900 dark:text-stone-100 tabular-nums">
            {formatNumber(summary.count)}
          </div>
        </div>

        <div className="rounded-xl border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-[#1C1B19]">
          <div className="text-[11px] font-medium uppercase tracking-wider text-stone-500 dark:text-stone-400">
            {mode === 'adjustments' ? 'Total Units Adjusted' : 'Total Quantity Moved'}
          </div>
          <div className="mt-2 font-mono text-xl sm:text-2xl font-bold tracking-tight text-stone-900 dark:text-stone-100 tabular-nums">
            {formatNumber(summary.totalUnits)}
          </div>
        </div>

        <div className="rounded-xl border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-[#1C1B19]">
          <div className="text-[11px] font-medium uppercase tracking-wider text-stone-500 dark:text-stone-400">
            {mode === 'wastage'
              ? 'Total Wastage Cost'
              : mode === 'incoming'
              ? 'Total Received Value'
              : mode === 'returns'
              ? 'Returned to Stock (Units)'
              : mode === 'adjustments'
              ? 'Net Stock Delta'
              : 'Total Consumed Value'}
          </div>
          <div className="mt-2 font-mono text-xl sm:text-2xl font-bold tracking-tight text-stone-900 dark:text-stone-100 tabular-nums">
            {mode === 'returns'
              ? formatNumber(summary.secondaryMetric)
              : mode === 'adjustments'
              ? `${summary.secondaryMetric > 0 ? '+' : ''}${formatNumber(summary.secondaryMetric)}`
              : formatCurrency(summary.totalValue)}
          </div>
        </div>

        <div className="rounded-xl border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-[#1C1B19]">
          <div className="flex items-center justify-between text-[11px] font-medium uppercase tracking-wider text-stone-500 dark:text-stone-400">
            <span>{mode === 'returns' ? 'Total Return Value' : 'Latest Entry Date'}</span>
            {mode === 'returns' && <ArrowUpRight className="h-4 w-4 text-stone-400" aria-hidden="true" />}
          </div>
          <div className="mt-2 font-mono text-xl sm:text-2xl font-bold tracking-tight text-stone-900 dark:text-stone-100 tabular-nums">
            {mode === 'returns' ? formatCurrency(summary.totalValue) : summary.latestDate}
          </div>
        </div>
      </section>

      {/* Search Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-md">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400"
            aria-hidden="true"
          />
          <input
            type="text"
            value={filters.searchQuery}
            onChange={(e) => setFilters({ ...filters, searchQuery: e.target.value })}
            placeholder="Search doc ref, work order, project, material, operator..."
            aria-label="Search transactions"
            className="h-9 w-full rounded-lg border border-stone-200 bg-white pl-9 pr-8 text-base sm:text-xs text-stone-900 placeholder:text-stone-400 focus:border-[#9A5B25] focus:outline-none focus:ring-2 focus:ring-[#9A5B25]/15 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
          />
          {filters.searchQuery && (
            <button
              type="button"
              onClick={() => setFilters({ ...filters, searchQuery: '' })}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700 cursor-pointer"
              aria-label="Clear search"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="text-xs text-stone-500 dark:text-stone-400 tabular-nums">
          Showing <strong>{filteredTransactions.length}</strong> of {modeTransactions.length} entries
        </div>
      </div>

      {/* Universal Filter & Export Toolbar */}
      <UniversalExportToolbar
        filters={filters}
        onChangeFilters={setFilters}
        recordCount={filteredTransactions.length}
        entityLabel={`${config.title.toLowerCase()} records`}
        showDateFilter
        showMaterialFilter
        showCategoryFilter
        showSupplierFilter={mode === 'incoming' || mode === 'returns'}
        showDepartmentFilter={mode === 'usage' || mode === 'wastage'}
        showProjectFilter={mode === 'usage'}
        showStatusFilter={mode === 'returns'}
        statusOptions={
          mode === 'returns'
            ? [
                { value: 'return_to_stock', label: 'Return to Stock (+)' },
                { value: 'return_to_supplier', label: 'Return to Supplier (-)' },
              ]
            : []
        }
        onPreviewPdf={() => void runModePdf(true)}
        onDownloadPdf={() => void runModePdf(false)}
        onPrint={() => void handlePrintMode()}
        onExportExcel={() =>
          mode === 'usage'
            ? exportUsageExcel(excelCtx, filteredTransactions)
            : exportTransactionsExcel(
                excelCtx,
                filteredTransactions,
                config.title,
                `${mode}-register-${new Date().toISOString().slice(0, 10)}`
              )
        }
        onExportCsv={() =>
          mode === 'usage'
            ? exportUsageCsv(excelCtx, filteredTransactions)
            : exportTransactionsCsv(
                excelCtx,
                filteredTransactions,
                `${mode}-register-${new Date().toISOString().slice(0, 10)}`
              )
        }
        extraMenuItems={
          mode === 'incoming'
            ? [
                {
                  id: 'grn-pdf',
                  label: 'Download GRN PDF',
                  icon: 'pdf',
                  onClick: () =>
                    void (async () => {
                      const docNum = await allocateDocumentNumber('grn');
                      generateGrnPdf(pdfCtx, {
                        transactions: filteredTransactions,
                        documentNumber: docNum,
                      });
                    })(),
                },
                {
                  id: 'grn-print',
                  label: 'Print Goods Received Note',
                  icon: 'print',
                  onClick: () =>
                    void (async () => {
                      const docNum = await allocateDocumentNumber('grn');
                      printReport(buildPrintableOperationsReport('Goods Received Note (GRN)', docNum));
                    })(),
                },
                {
                  id: 'incoming-receipt-pdf',
                  label: 'Incoming Receipt PDF',
                  icon: 'pdf',
                  onClick: () =>
                    void (async () => {
                      const docNum = await allocateDocumentNumber('incoming');
                      generateIncomingReceiptPdf(pdfCtx, {
                        transactions: filteredTransactions,
                        documentNumber: docNum,
                      });
                    })(),
                },
              ]
            : mode === 'usage'
            ? [
                {
                  id: 'usage-summary-pdf',
                  label: 'Usage Summary PDF',
                  icon: 'doc',
                  onClick: () =>
                    void (async () => {
                      const docNum = await allocateDocumentNumber('usage');
                      const res = generateUsageSummaryPdf(pdfCtx, {
                        transactions: filteredTransactions,
                        documentNumber: `SUM-${docNum}`,
                        dateRangeLabel: rangeInfo.label,
                        preview: true,
                      });
                      openPdfPreview(
                        'Material Usage Summary Preview',
                        res,
                        buildPrintableOperationsReport('Material Usage Summary', `SUM-${docNum}`)
                      );
                    })(),
                },
              ]
            : []
        }
      />

      {/* Ledger Table / Empty State */}
      {modeTransactions.length === 0 ? (
        <EmptyState
          icon={HeaderIcon}
          title={config.emptyTitle}
          description={config.emptyDescription}
          actionLabel={config.ctaLabel}
          onAction={() => setModalOpen(true)}
        />
      ) : filteredTransactions.length === 0 ? (
        <EmptyState
          icon={Search}
          title={
            filters.datePreset === 'today'
              ? `No ${config.title.toLowerCase()} entries for today`
              : 'No entries match your filters'
          }
          description="Clear or widen the date range, material, or search filter to view recorded entries."
          actionLabel={filters.datePreset === 'today' ? 'Show All Dates' : 'Reset Filters'}
          onAction={() => setFilters(createDefaultFilterState('all'))}
        />
      ) : (
        <TransactionTable
          transactions={filteredTransactions}
          showMaterialColumn
          onSelectMaterial={onSelectMaterial}
        />
      )}

      <StockTransactionModal
        isOpen={modalOpen}
        mode={mode}
        onClose={() => setModalOpen(false)}
      />
    </div>
  );
};
