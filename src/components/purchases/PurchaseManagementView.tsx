import React, { useMemo, useState } from 'react';
import {
  Eye,
  FileDown,
  Pencil,
  Plus,
  Search,
  ShoppingCart,
  Trash2,
  X,
} from 'lucide-react';
import { useInventory } from '../../context/InventoryContext';
import { useSettings } from '../../context/SettingsContext';
import { exportPurchasesCsv, exportPurchasesExcel } from '../../services/excelExport';
import { formatCurrencyWithSettings, formatDateWithSettings } from '../../services/formatting';
import {
  generatePurchaseDetailsPdf,
  generatePurchaseListPdf,
  generatePurchaseOrderPdf,
  PdfGenerationContext,
} from '../../services/pdfDocuments';
import {
  createDefaultFilterState,
  filterPurchaseOrders,
  resolveDateRange,
} from '../../services/reportAnalytics';
import { formatNumber } from '../../services/storage';
import { PurchaseOrder, ReportFilterState } from '../../types/inventory';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { EmptyState } from '../common/EmptyState';
import { PrintableReportData } from '../reports/PrintableReportSheet';
import { useReportExport } from '../reports/ReportExportContext';
import { UniversalExportToolbar } from '../reports/UniversalExportToolbar';
import { PurchaseOrderDetailModal } from './PurchaseOrderDetailModal';
import { PurchaseOrderModal } from './PurchaseOrderModal';

export const PurchaseManagementView: React.FC = () => {
  const { purchaseOrders, materials, categories, units, transactions, deletePurchaseOrder } =
    useInventory();
  const { workshopSettings, workshopBranding, allocateDocumentNumber } = useSettings();
  const { openPdfPreview, printReport } = useReportExport();

  const [filters, setFilters] = useState<ReportFilterState>(() => createDefaultFilterState('today'));
  const [modalOpen, setModalOpen] = useState(false);
  const [editingOrder, setEditingOrder] = useState<PurchaseOrder | null>(null);
  const [detailOrder, setDetailOrder] = useState<PurchaseOrder | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PurchaseOrder | null>(null);

  const filteredOrders = useMemo(
    () => filterPurchaseOrders(purchaseOrders, materials, filters),
    [purchaseOrders, materials, filters]
  );

  const rangeInfo = useMemo(
    () => resolveDateRange(filters.datePreset, filters.startDate, filters.endDate),
    [filters.datePreset, filters.endDate, filters.startDate]
  );

  const kpis = useMemo(() => {
    let orderedQty = 0;
    let receivedQty = 0;
    let pendingQty = 0;
    let totalSpend = 0;
    for (const po of filteredOrders) {
      orderedQty += po.totalOrderedQty;
      receivedQty += po.totalReceivedQty;
      pendingQty += po.totalPendingQty;
      totalSpend += po.totalAmount;
    }
    return { orderedQty, receivedQty, pendingQty, totalSpend };
  }, [filteredOrders]);

  const pdfCtx: PdfGenerationContext = {
    settings: workshopSettings,
    branding: workshopBranding,
    materials,
    categories,
    units,
    transactions,
  };

  const buildPrintablePurchaseList = (docNumber: string): PrintableReportData => ({
    title: 'Purchase Orders Register',
    documentNumber: docNumber,
    subtitle: `${filteredOrders.length} Purchase Order(s) · Period: ${rangeInfo.label}`,
    kpis: [
      { label: 'Total POs', value: String(filteredOrders.length) },
      { label: 'Ordered Qty', value: formatNumber(kpis.orderedQty) },
      { label: 'Pending Qty', value: formatNumber(kpis.pendingQty) },
      {
        label: 'Total Spend',
        value: formatCurrencyWithSettings(kpis.totalSpend, workshopSettings.general),
      },
    ],
    sections: [
      {
        headers: [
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
        rows: filteredOrders.flatMap((po) =>
          po.items.map((item) => [
            po.poNumber,
            formatDateWithSettings(po.orderDate, workshopSettings.general),
            po.supplierName,
            item.materialCode,
            item.materialName,
            item.orderedQuantity,
            item.receivedQuantity,
            item.pendingQuantity,
            formatCurrencyWithSettings(item.unitPrice, workshopSettings.general),
            formatCurrencyWithSettings(item.lineTotal, workshopSettings.general),
            po.status,
          ])
        ),
        footerRow: [
          'TOTAL',
          '',
          `${filteredOrders.length} PO(s)`,
          '',
          '',
          kpis.orderedQty,
          kpis.receivedQty,
          kpis.pendingQty,
          '',
          formatCurrencyWithSettings(kpis.totalSpend, workshopSettings.general),
          '',
        ],
      },
    ],
  });

  const handlePrintPurchaseList = async () => {
    const docNum = await allocateDocumentNumber('purchaseOrder');
    printReport(buildPrintablePurchaseList(`POL-${docNum}`));
  };

  const handlePreviewPurchaseListPdf = async () => {
    const docNum = await allocateDocumentNumber('purchaseOrder');
    const fullRef = `POL-${docNum}`;
    const res = generatePurchaseListPdf(pdfCtx, filteredOrders, {
      documentNumber: fullRef,
      dateRangeLabel: rangeInfo.label,
      preview: true,
    });
    openPdfPreview('Purchase List PDF Preview', res, buildPrintablePurchaseList(fullRef));
  };

  const handleDownloadPurchaseListPdf = async () => {
    const docNum = await allocateDocumentNumber('purchaseOrder');
    generatePurchaseListPdf(pdfCtx, filteredOrders, {
      documentNumber: `POL-${docNum}`,
      dateRangeLabel: rangeInfo.label,
    });
  };

  const handleDownloadPurchaseDetailsPdf = async () => {
    const docNum = await allocateDocumentNumber('purchaseOrder');
    const fullRef = `POD-${docNum}`;
    const res = generatePurchaseDetailsPdf(pdfCtx, filteredOrders, {
      documentNumber: fullRef,
      dateRangeLabel: rangeInfo.label,
      preview: true,
    });
    openPdfPreview('Purchase Details PDF Preview', res, buildPrintablePurchaseList(fullRef));
  };

  const statusBadgeClass = (status: PurchaseOrder['status']) => {
    if (status === 'Received') {
      return 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300';
    }
    if (status === 'Partially Received') {
      return 'bg-amber-100 text-amber-900 dark:bg-amber-950/50 dark:text-amber-300';
    }
    if (status === 'Ordered') {
      return 'bg-blue-100 text-blue-800 dark:bg-blue-950/50 dark:text-blue-300';
    }
    if (status === 'Cancelled') {
      return 'bg-red-100 text-red-800 dark:bg-red-950/50 dark:text-red-300';
    }
    return 'bg-stone-200 text-stone-700 dark:bg-stone-800 dark:text-stone-300';
  };

  return (
    <div className="space-y-5">
      {/* Header + Dedicated Purchase List Action Toolbar */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-stone-900 dark:text-stone-100">
            Purchase Management
          </h1>
          <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
            Create supplier purchase orders, receive deliveries into GRN stock, and export official purchase reports.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              setEditingOrder(null);
              setModalOpen(true);
            }}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#9A5B25] px-4 text-xs font-semibold text-white hover:bg-[#824B1D] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>New Purchase Order</span>
          </button>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-[#1C1B19]">
          <div className="text-[11px] font-medium uppercase tracking-wider text-stone-500 dark:text-stone-400">
            Purchase Orders
          </div>
          <div className="mt-2 font-mono text-xl sm:text-2xl font-bold tracking-tight text-stone-900 dark:text-stone-100 tabular-nums">
            {formatNumber(filteredOrders.length)}
          </div>
        </div>
        <div className="rounded-xl border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-[#1C1B19]">
          <div className="text-[11px] font-medium uppercase tracking-wider text-stone-500 dark:text-stone-400">
            Ordered / Received Qty
          </div>
          <div className="mt-2 font-mono text-xl sm:text-2xl font-bold tracking-tight text-stone-900 dark:text-stone-100 tabular-nums">
            {formatNumber(kpis.orderedQty)} / {formatNumber(kpis.receivedQty)}
          </div>
        </div>
        <div className="rounded-xl border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-[#1C1B19]">
          <div className="text-[11px] font-medium uppercase tracking-wider text-stone-500 dark:text-stone-400">
            Pending Delivery Qty
          </div>
          <div className="mt-2 font-mono text-xl sm:text-2xl font-bold tracking-tight text-amber-700 dark:text-amber-400 tabular-nums">
            {formatNumber(kpis.pendingQty)}
          </div>
        </div>
        <div className="rounded-xl border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-[#1C1B19]">
          <div className="text-[11px] font-medium uppercase tracking-wider text-stone-500 dark:text-stone-400">
            Total Purchase Spend
          </div>
          <div className="mt-2 font-mono text-xl sm:text-2xl font-bold tracking-tight text-stone-900 dark:text-stone-100 tabular-nums">
            {formatCurrencyWithSettings(kpis.totalSpend, workshopSettings.general)}
          </div>
        </div>
      </section>

      {/* Search Bar */}
      <div className="relative max-w-md">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" aria-hidden="true" />
        <input
          type="text"
          value={filters.searchQuery}
          onChange={(e) => setFilters({ ...filters, searchQuery: e.target.value })}
          placeholder="Search PO number, supplier, material code..."
          aria-label="Search purchase orders"
          className="h-9 w-full rounded-lg border border-stone-200 bg-white pl-9 pr-8 text-base sm:text-xs text-stone-900 placeholder:text-stone-400 focus:border-[#9A5B25] focus:outline-none focus:ring-2 focus:ring-[#9A5B25]/15 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
        />
        {filters.searchQuery && (
          <button
            type="button"
            onClick={() => setFilters({ ...filters, searchQuery: '' })}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* Universal Filter & Export Toolbar */}
      <UniversalExportToolbar
        filters={filters}
        onChangeFilters={setFilters}
        recordCount={filteredOrders.length}
        entityLabel="purchase orders"
        showDateFilter
        showMaterialFilter
        showCategoryFilter
        showSupplierFilter
        showStatusFilter
        statusOptions={[
          { value: 'Draft', label: 'Draft' },
          { value: 'Ordered', label: 'Ordered' },
          { value: 'Partially Received', label: 'Partially Received' },
          { value: 'Received', label: 'Received' },
          { value: 'Cancelled', label: 'Cancelled' },
        ]}
        onPreviewPdf={() => void handlePreviewPurchaseListPdf()}
        onDownloadPdf={() => void handleDownloadPurchaseListPdf()}
        onPrint={() => void handlePrintPurchaseList()}
        onExportExcel={() => exportPurchasesExcel(filteredOrders, workshopSettings)}
        onExportCsv={() => exportPurchasesCsv(filteredOrders, workshopSettings)}
        extraMenuItems={[
          {
            id: 'purchase-details-pdf',
            label: 'Detailed Breakdown PDF',
            icon: 'doc',
            onClick: () => void handleDownloadPurchaseDetailsPdf(),
          },
        ]}
      />

      {/* Purchase List Table / Empty State */}
      {purchaseOrders.length === 0 ? (
        <EmptyState
          icon={ShoppingCart}
          title="No purchase orders created yet"
          description="Create your first supplier Purchase Order to track pending deliveries, receive GRN stock, and download branded PO PDFs."
          actionLabel="New Purchase Order"
          onAction={() => {
            setEditingOrder(null);
            setModalOpen(true);
          }}
        />
      ) : filteredOrders.length === 0 ? (
        <EmptyState
          icon={Search}
          title={
            filters.datePreset === 'today'
              ? 'No purchase orders for today'
              : 'No purchase orders match your filters'
          }
          description="Try widening your date preset, supplier, material, or status filter."
          actionLabel={filters.datePreset === 'today' ? 'Show All Dates' : 'Reset Filters'}
          onAction={() => setFilters(createDefaultFilterState('all'))}
        />
      ) : (
        <>
          <div className="hidden overflow-hidden rounded-xl border border-stone-200 bg-white dark:border-stone-800 dark:bg-[#1C1B19] lg:block">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-stone-200 bg-stone-50/80 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:border-stone-800 dark:bg-[#171614] dark:text-stone-400">
                    <th className="px-4 py-3">PO Number</th>
                    <th className="px-4 py-3">Purchase Date</th>
                    <th className="px-4 py-3">Supplier</th>
                    <th className="px-4 py-3">Materials</th>
                    <th className="px-4 py-3 text-right">Ordered</th>
                    <th className="px-4 py-3 text-right">Received</th>
                    <th className="px-4 py-3 text-right">Pending</th>
                    <th className="px-4 py-3 text-right">Total Amount</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 dark:divide-stone-800/80">
                  {filteredOrders.map((po) => (
                    <tr
                      key={po.id}
                      className="transition-colors hover:bg-stone-50/90 dark:hover:bg-[#23211E]"
                    >
                      <td className="px-4 py-3 font-mono font-semibold text-[#9A5B25] dark:text-[#D48B4B]">
                        <button
                          type="button"
                          onClick={() => setDetailOrder(po)}
                          className="hover:underline cursor-pointer"
                        >
                          {po.poNumber}
                        </button>
                      </td>
                      <td className="px-4 py-3 font-mono text-stone-600 dark:text-stone-300 tabular-nums">
                        {formatDateWithSettings(po.orderDate, workshopSettings.general)}
                      </td>
                      <td className="px-4 py-3 font-medium text-stone-900 dark:text-stone-100">
                        {po.supplierName}
                      </td>
                      <td className="px-4 py-3 max-w-[230px]">
                        <div className="truncate text-stone-800 dark:text-stone-200">
                          {po.items.map((i) => `${i.materialCode} (${i.orderedQuantity})`).join(', ')}
                        </div>
                        <div className="text-[11px] text-stone-400 tabular-nums">
                          {po.items.length} line item{po.items.length === 1 ? '' : 's'}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">{po.totalOrderedQty}</td>
                      <td className="px-4 py-3 text-right font-mono text-emerald-700 dark:text-emerald-400 tabular-nums">
                        {po.totalReceivedQty}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-amber-700 dark:text-amber-400 tabular-nums">
                        {po.totalPendingQty}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold text-stone-900 dark:text-stone-100 tabular-nums">
                        {formatCurrencyWithSettings(po.totalAmount, workshopSettings.general)}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-block rounded-md px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${statusBadgeClass(
                            po.status
                          )}`}
                        >
                          {po.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setDetailOrder(po)}
                            className="rounded p-1.5 text-stone-500 hover:bg-stone-100 hover:text-stone-900 dark:hover:bg-stone-800 cursor-pointer"
                            title="View PO & Receive Goods"
                          >
                            <Eye className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              generatePurchaseOrderPdf(pdfCtx, {
                                documentNumber: po.poNumber,
                                supplierName: po.supplierName,
                                supplierContact: po.supplierContact,
                                orderDate: po.orderDate,
                                expectedDeliveryDate: po.expectedDeliveryDate,
                                status: po.status,
                                notes: po.notes,
                                preparedBy: po.preparedBy,
                                approvedBy: po.approvedBy,
                                items: po.items.map((i) => ({
                                  materialCode: i.materialCode,
                                  materialName: i.materialName,
                                  quantity: i.orderedQuantity,
                                  receivedQuantity: i.receivedQuantity,
                                  pendingQuantity: i.pendingQuantity,
                                  unitCode: i.unitCode,
                                  unitPrice: i.unitPrice,
                                })),
                              });
                            }}
                            className="rounded p-1.5 text-stone-500 hover:bg-stone-100 hover:text-[#9A5B25] dark:hover:bg-stone-800 cursor-pointer"
                            title="Download Purchase Order PDF"
                          >
                            <FileDown className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingOrder(po);
                              setModalOpen(true);
                            }}
                            className="rounded p-1.5 text-stone-500 hover:bg-stone-100 hover:text-stone-900 dark:hover:bg-stone-800 cursor-pointer"
                            title="Edit PO"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(po)}
                            className="rounded p-1.5 text-stone-500 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 cursor-pointer"
                            title="Delete PO"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile PO Cards */}
          <div className="space-y-3 lg:hidden">
            {filteredOrders.map((po) => (
              <article
                key={po.id}
                className="rounded-xl border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-[#1C1B19]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <button
                      type="button"
                      onClick={() => setDetailOrder(po)}
                      className="font-mono text-sm font-bold text-[#9A5B25] dark:text-[#D48B4B] cursor-pointer"
                    >
                      {po.poNumber}
                    </button>
                    <div className="mt-0.5 text-sm font-semibold text-stone-900 dark:text-stone-100">
                      {po.supplierName}
                    </div>
                    <div className="text-xs text-stone-500">
                      {formatDateWithSettings(po.orderDate, workshopSettings.general)}
                    </div>
                  </div>
                  <span
                    className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${statusBadgeClass(
                      po.status
                    )}`}
                  >
                    {po.status}
                  </span>
                </div>

                <div className="mt-3 grid grid-cols-3 gap-2 border-t border-stone-100 pt-3 text-xs dark:border-stone-800">
                  <div>
                    <div className="text-stone-400">Ordered / Rec</div>
                    <div className="font-mono font-semibold tabular-nums">
                      {po.totalOrderedQty} / {po.totalReceivedQty}
                    </div>
                  </div>
                  <div>
                    <div className="text-stone-400">Pending</div>
                    <div className="font-mono font-semibold text-amber-700 dark:text-amber-400 tabular-nums">
                      {po.totalPendingQty}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-stone-400">Amount</div>
                    <div className="font-mono font-semibold tabular-nums">
                      {formatCurrencyWithSettings(po.totalAmount, workshopSettings.general)}
                    </div>
                  </div>
                </div>

                <div className="mt-3 flex justify-end gap-2 border-t border-stone-100 pt-2.5 dark:border-stone-800">
                  <button
                    type="button"
                    onClick={() => setDetailOrder(po)}
                    className="rounded-lg border border-stone-200 px-3 py-1.5 text-xs font-medium text-stone-700 dark:border-stone-700 dark:text-stone-200 cursor-pointer"
                  >
                    Open / Receive
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingOrder(po);
                      setModalOpen(true);
                    }}
                    className="rounded-lg border border-stone-200 px-3 py-1.5 text-xs font-medium text-stone-700 dark:border-stone-700 dark:text-stone-200 cursor-pointer"
                  >
                    Edit
                  </button>
                </div>
              </article>
            ))}
          </div>
        </>
      )}

      <PurchaseOrderModal
        isOpen={modalOpen}
        editingOrder={editingOrder}
        onClose={() => setModalOpen(false)}
      />

      <PurchaseOrderDetailModal
        order={detailOrder}
        onClose={() => setDetailOrder(null)}
      />

      <ConfirmDialog
        isOpen={!!deleteTarget}
        tone="danger"
        title="Delete Purchase Order"
        message={
          deleteTarget
            ? `Permanently delete Purchase Order ${deleteTarget.poNumber} (${deleteTarget.supplierName})? Linked stock transactions already received will remain in the ledger.`
            : ''
        }
        confirmLabel="Delete Order"
        onConfirm={() => {
          if (deleteTarget) deletePurchaseOrder(deleteTarget.id);
          setDeleteTarget(null);
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
