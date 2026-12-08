import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  PackageCheck,
  Truck,
  X,
} from 'lucide-react';
import { useInventory } from '../../context/InventoryContext';
import { useSettings } from '../../context/SettingsContext';
import { formatCurrencyWithSettings, formatDateWithSettings } from '../../services/formatting';
import {
  generateGrnPdf,
  generatePurchaseOrderPdf,
  PdfGenerationContext,
  PurchaseOrderPayload,
} from '../../services/pdfDocuments';
import { PurchaseOrder } from '../../types/inventory';
import { ExportMenu } from '../reports/ExportMenu';
import { PrintableReportData } from '../reports/PrintableReportSheet';
import { useReportExport } from '../reports/ReportExportContext';

interface PurchaseOrderDetailModalProps {
  order: PurchaseOrder | null;
  onClose: () => void;
}

function todayStr(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const PurchaseOrderDetailModal: React.FC<PurchaseOrderDetailModalProps> = ({
  order,
  onClose,
}) => {
  const { materials, categories, units, transactions, purchaseOrders, receivePurchaseOrderItems } =
    useInventory();
  const { workshopSettings, workshopBranding, allocateDocumentNumber } = useSettings();
  const { openPdfPreview, printReport } = useReportExport();

  // Read live version from state so receiving updates immediately
  const liveOrder = order ? purchaseOrders.find((p) => p.id === order.id) ?? order : null;

  const [showReceiveForm, setShowReceiveForm] = useState(false);
  const [receiveDate, setReceiveDate] = useState(todayStr);
  const [receivedBy, setReceivedBy] = useState('');
  const [receiveNotes, setReceiveNotes] = useState('');
  const [receiveQtys, setReceiveQtys] = useState<Record<string, string>>({});
  const [receiveMsg, setReceiveMsg] = useState<{ type: 'error' | 'success'; text: string } | null>(
    null
  );

  useEffect(() => {
    if (!liveOrder) return;
    setShowReceiveForm(false);
    setReceiveMsg(null);
    setReceiveDate(todayStr());
    setReceivedBy(workshopSettings.profile.contactPerson || '');
    setReceiveNotes('');
    const initial: Record<string, string> = {};
    for (const item of liveOrder.items) {
      initial[item.materialId] = item.pendingQuantity > 0 ? String(item.pendingQuantity) : '0';
    }
    setReceiveQtys(initial);
  }, [liveOrder?.id, workshopSettings.profile.contactPerson]);

  if (!liveOrder) return null;

  const pdfCtx: PdfGenerationContext = {
    settings: workshopSettings,
    branding: workshopBranding,
    materials,
    categories,
    units,
    transactions,
  };

  const payload: PurchaseOrderPayload = {
    documentNumber: liveOrder.poNumber,
    supplierName: liveOrder.supplierName,
    supplierContact: liveOrder.supplierContact,
    orderDate: liveOrder.orderDate,
    expectedDeliveryDate: liveOrder.expectedDeliveryDate,
    status: liveOrder.status,
    notes: liveOrder.notes,
    preparedBy: liveOrder.preparedBy,
    approvedBy: liveOrder.approvedBy,
    items: liveOrder.items.map((item) => ({
      materialCode: item.materialCode,
      materialName: item.materialName,
      quantity: item.orderedQuantity,
      receivedQuantity: item.receivedQuantity,
      pendingQuantity: item.pendingQuantity,
      unitCode: item.unitCode,
      unitPrice: item.unitPrice,
    })),
  };

  const buildPrintablePo = (supplierCopy: boolean, showFulfillment: boolean): PrintableReportData => ({
    title: supplierCopy ? 'Purchase Order (Supplier Copy)' : 'Purchase Order',
    documentNumber: liveOrder.poNumber,
    subtitle: `Supplier: ${liveOrder.supplierName} · Date: ${formatDateWithSettings(
      liveOrder.orderDate,
      workshopSettings.general
    )} · Status: ${liveOrder.status}`,
    kpis: [
      { label: 'PO Number', value: liveOrder.poNumber },
      { label: 'Supplier', value: liveOrder.supplierName },
      { label: 'Order Status', value: liveOrder.status },
      {
        label: 'Order Total',
        value: formatCurrencyWithSettings(liveOrder.totalAmount, workshopSettings.general),
      },
    ],
    sections: [
      {
        heading: showFulfillment ? 'Ordered & Fulfillment Quantities' : 'Order Line Items',
        headers: showFulfillment && !supplierCopy
          ? ['#', 'Code', 'Material', 'Ordered', 'Received', 'Pending', 'Unit', 'Unit Price', 'Line Total']
          : ['#', 'Code', 'Material', 'Qty', 'Unit', 'Unit Price', 'Line Total'],
        rows: liveOrder.items.map((item, idx) =>
          showFulfillment && !supplierCopy
            ? [
                idx + 1,
                item.materialCode,
                item.materialName,
                item.orderedQuantity,
                item.receivedQuantity,
                item.pendingQuantity,
                item.unitCode,
                formatCurrencyWithSettings(item.unitPrice, workshopSettings.general),
                formatCurrencyWithSettings(item.lineTotal, workshopSettings.general),
              ]
            : [
                idx + 1,
                item.materialCode,
                item.materialName,
                item.orderedQuantity,
                item.unitCode,
                formatCurrencyWithSettings(item.unitPrice, workshopSettings.general),
                formatCurrencyWithSettings(item.lineTotal, workshopSettings.general),
              ]
        ),
        footerRow: showFulfillment && !supplierCopy
          ? [
              '',
              '',
              'TOTAL',
              liveOrder.totalOrderedQty,
              liveOrder.totalReceivedQty,
              liveOrder.totalPendingQty,
              '',
              '',
              formatCurrencyWithSettings(liveOrder.totalAmount, workshopSettings.general),
            ]
          : [
              '',
              '',
              'GRAND TOTAL',
              liveOrder.totalOrderedQty,
              '',
              '',
              formatCurrencyWithSettings(liveOrder.totalAmount, workshopSettings.general),
            ],
      },
    ],
    preparedBy: liveOrder.preparedBy,
    approvedBy: liveOrder.approvedBy,
  });

  const handleReceiveGoods = async (e: React.FormEvent) => {
    e.preventDefault();
    setReceiveMsg(null);
    const lines = liveOrder.items
      .map((item) => ({
        materialId: item.materialId,
        receiveQty: Math.max(0, Number(receiveQtys[item.materialId] ?? 0) || 0),
        unitCost: item.unitPrice,
      }))
      .filter((l) => l.receiveQty > 0);

    const grnDoc = await allocateDocumentNumber('grn');
    const res = receivePurchaseOrderItems({
      poId: liveOrder.id,
      receivedLines: lines,
      receiveDate,
      receivedBy,
      grnNumber: grnDoc,
      notes: receiveNotes,
    });

    if (!res.ok) {
      setReceiveMsg({ type: 'error', text: res.error ?? 'Unable to record receipt.' });
      return;
    }

    setReceiveMsg({
      type: 'success',
      text: `Posted ${res.transactions?.length ?? 0} incoming stock entry(ies) under ${grnDoc}.`,
    });
    setShowReceiveForm(false);

    if (res.transactions && res.transactions.length > 0) {
      const pdfRes = generateGrnPdf(pdfCtx, {
        transactions: res.transactions,
        documentNumber: grnDoc,
        preview: true,
      });
      openPdfPreview(`Goods Received Note (${grnDoc})`, pdfRes);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="po-detail-title"
    >
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-2xl dark:border-stone-800 dark:bg-[#1C1B19]">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-200 px-6 py-4 dark:border-stone-800">
          <div>
            <div className="flex items-center gap-2.5">
              <h2
                id="po-detail-title"
                className="font-display text-lg font-bold text-stone-900 dark:text-stone-100"
              >
                {liveOrder.poNumber}
              </h2>
              <span className="rounded-md bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900 dark:bg-amber-950/60 dark:text-amber-300">
                {liveOrder.status}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
              Supplier: <strong>{liveOrder.supplierName}</strong> · Order Date:{' '}
              {formatDateWithSettings(liveOrder.orderDate, workshopSettings.general)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-800 dark:hover:bg-stone-800 cursor-pointer"
            aria-label="Close purchase order details"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Individual PO Export Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 bg-stone-50/70 px-6 py-3 dark:border-stone-800 dark:bg-[#171614]">
          <ExportMenu
            label="Export / Print"
            align="left"
            items={[
              {
                id: 'po-preview-details',
                label: 'Preview Purchase Order PDF',
                icon: 'preview',
                onClick: () => {
                  const res = generatePurchaseOrderPdf(pdfCtx, payload, {
                    showFulfillmentColumns: true,
                    preview: true,
                  });
                  openPdfPreview(
                    `Purchase Order · ${liveOrder.poNumber}`,
                    res,
                    buildPrintablePo(false, true)
                  );
                },
              },
              {
                id: 'po-download',
                label: 'Download Purchase Order PDF',
                icon: 'pdf',
                onClick: () => generatePurchaseOrderPdf(pdfCtx, payload),
              },
              {
                id: 'po-supplier-pdf',
                label: 'Download Supplier Copy PDF',
                icon: 'pdf',
                onClick: () =>
                  generatePurchaseOrderPdf(pdfCtx, payload, { supplierCopy: true }),
              },
              {
                id: 'po-print',
                label: 'Print Purchase Order',
                icon: 'print',
                dividerBefore: true,
                onClick: () => printReport(buildPrintablePo(false, true)),
              },
              {
                id: 'po-print-supplier',
                label: 'Print Supplier Copy',
                icon: 'print',
                onClick: () => printReport(buildPrintablePo(true, false)),
              },
            ]}
          />

          {liveOrder.totalPendingQty > 0 && liveOrder.status !== 'Cancelled' && (
            <button
              type="button"
              onClick={() => setShowReceiveForm((prev) => !prev)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#9A5B25] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#824B1D] cursor-pointer"
            >
              <Truck className="h-3.5 w-3.5" />
              <span>{showReceiveForm ? 'Hide GRN Form' : 'Receive Goods (GRN)'}</span>
            </button>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-6">
          {receiveMsg && (
            <div
              role="status"
              className={`flex items-start gap-2 rounded-lg border px-4 py-2.5 text-xs ${
                receiveMsg.type === 'error'
                  ? 'border-red-200 bg-red-50 text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300'
              }`}
            >
              {receiveMsg.type === 'error' ? (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              ) : (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              )}
              <span>{receiveMsg.text}</span>
            </div>
          )}

          {/* KPI Strip */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-lg border border-stone-200 bg-stone-50 p-3 dark:border-stone-800 dark:bg-[#252320]">
              <div className="text-[11px] text-stone-500 dark:text-stone-400">Ordered Qty</div>
              <div className="mt-0.5 font-mono text-base font-bold text-stone-900 dark:text-stone-100">
                {liveOrder.totalOrderedQty}
              </div>
            </div>
            <div className="rounded-lg border border-stone-200 bg-stone-50 p-3 dark:border-stone-800 dark:bg-[#252320]">
              <div className="text-[11px] text-stone-500 dark:text-stone-400">Received Qty</div>
              <div className="mt-0.5 font-mono text-base font-bold text-emerald-700 dark:text-emerald-400">
                {liveOrder.totalReceivedQty}
              </div>
            </div>
            <div className="rounded-lg border border-stone-200 bg-stone-50 p-3 dark:border-stone-800 dark:bg-[#252320]">
              <div className="text-[11px] text-stone-500 dark:text-stone-400">Pending Qty</div>
              <div className="mt-0.5 font-mono text-base font-bold text-amber-700 dark:text-amber-400">
                {liveOrder.totalPendingQty}
              </div>
            </div>
            <div className="rounded-lg border border-stone-200 bg-stone-50 p-3 dark:border-stone-800 dark:bg-[#252320]">
              <div className="text-[11px] text-stone-500 dark:text-stone-400">Total Amount</div>
              <div className="mt-0.5 font-mono text-base font-bold text-[#9A5B25] dark:text-[#D48B4B]">
                {formatCurrencyWithSettings(liveOrder.totalAmount, workshopSettings.general)}
              </div>
            </div>
          </div>

          {/* Receive Goods Inline Form */}
          {showReceiveForm && (
            <form
              onSubmit={(e) => void handleReceiveGoods(e)}
              className="space-y-3 rounded-xl border border-[#9A5B25]/40 bg-amber-50/40 p-4 dark:border-amber-900/50 dark:bg-amber-950/15"
            >
              <div className="flex items-center gap-2 text-xs font-bold text-[#9A5B25] dark:text-[#D48B4B]">
                <PackageCheck className="h-4 w-4" />
                <span>Post Goods Receipt &amp; Generate GRN</span>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                    Receipt Date
                  </label>
                  <input
                    type="date"
                    value={receiveDate}
                    onChange={(e) => setReceiveDate(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-stone-700 dark:bg-[#252320]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                    Received By *
                  </label>
                  <input
                    type="text"
                    value={receivedBy}
                    onChange={(e) => setReceivedBy(e.target.value)}
                    placeholder="Receiver name"
                    className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs dark:border-stone-700 dark:bg-[#252320]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                    GRN Inspection Notes
                  </label>
                  <input
                    type="text"
                    value={receiveNotes}
                    onChange={(e) => setReceiveNotes(e.target.value)}
                    placeholder="Optional remarks"
                    className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs dark:border-stone-700 dark:bg-[#252320]"
                  />
                </div>
              </div>

              <div className="overflow-x-auto rounded-lg border border-stone-200 bg-white dark:border-stone-800 dark:bg-[#1C1B19]">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-stone-200 bg-stone-50 text-stone-500 dark:border-stone-800 dark:bg-[#171614]">
                    <tr>
                      <th className="px-3 py-2">Material</th>
                      <th className="px-3 py-2 text-right">Ordered</th>
                      <th className="px-3 py-2 text-right">Already Received</th>
                      <th className="px-3 py-2 text-right">Pending</th>
                      <th className="px-3 py-2 text-right">Receive Now</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                    {liveOrder.items.map((item) => (
                      <tr key={item.materialId}>
                        <td className="px-3 py-2">
                          <span className="font-mono font-semibold text-[#9A5B25]">
                            {item.materialCode}
                          </span>{' '}
                          — {item.materialName}
                        </td>
                        <td className="px-3 py-2 text-right font-mono">{item.orderedQuantity}</td>
                        <td className="px-3 py-2 text-right font-mono">{item.receivedQuantity}</td>
                        <td className="px-3 py-2 text-right font-mono">{item.pendingQuantity}</td>
                        <td className="px-3 py-2 text-right">
                          <input
                            type="number"
                            min={0}
                            step="any"
                            value={receiveQtys[item.materialId] ?? '0'}
                            onChange={(e) =>
                              setReceiveQtys((prev) => ({
                                ...prev,
                                [item.materialId]: e.target.value,
                              }))
                            }
                            className="w-24 rounded border border-stone-300 bg-white px-2 py-1 text-right font-mono text-xs dark:border-stone-700 dark:bg-[#252320]"
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowReceiveForm(false)}
                  className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-200 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-[#9A5B25] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#824B1D] cursor-pointer"
                >
                  Confirm Stock Receipt &amp; Preview GRN
                </button>
              </div>
            </form>
          )}

          {/* Items Table */}
          <div className="overflow-x-auto rounded-xl border border-stone-200 dark:border-stone-800">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-stone-200 bg-stone-50 text-stone-500 dark:border-stone-800 dark:bg-[#171614] dark:text-stone-400">
                <tr>
                  <th className="px-3 py-2.5">Code</th>
                  <th className="px-3 py-2.5">Material Name</th>
                  <th className="px-3 py-2.5 text-right">Ordered</th>
                  <th className="px-3 py-2.5 text-right">Received</th>
                  <th className="px-3 py-2.5 text-right">Pending</th>
                  <th className="px-3 py-2.5">Unit</th>
                  <th className="px-3 py-2.5 text-right">Unit Price</th>
                  <th className="px-3 py-2.5 text-right">Line Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                {liveOrder.items.map((item) => (
                  <tr key={item.materialId}>
                    <td className="px-3 py-2.5 font-mono font-semibold text-[#9A5B25] dark:text-[#D48B4B]">
                      {item.materialCode}
                    </td>
                    <td className="px-3 py-2.5 font-medium text-stone-900 dark:text-stone-100">
                      {item.materialName}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono">{item.orderedQuantity}</td>
                    <td className="px-3 py-2.5 text-right font-mono text-emerald-700 dark:text-emerald-400">
                      {item.receivedQuantity}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-amber-700 dark:text-amber-400">
                      {item.pendingQuantity}
                    </td>
                    <td className="px-3 py-2.5">{item.unitCode}</td>
                    <td className="px-3 py-2.5 text-right font-mono">
                      {formatCurrencyWithSettings(item.unitPrice, workshopSettings.general)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono font-semibold">
                      {formatCurrencyWithSettings(item.lineTotal, workshopSettings.general)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {liveOrder.notes && (
            <div className="rounded-lg border border-stone-200 bg-stone-50 p-3 text-xs text-stone-600 dark:border-stone-800 dark:bg-[#252320] dark:text-stone-300">
              <strong>Notes:</strong> {liveOrder.notes}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
