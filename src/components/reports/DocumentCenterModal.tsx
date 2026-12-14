import React, { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  Calendar,
  Eye,
  FileDown,
  FileSpreadsheet,
  FileText,
  Package,
  Plus,
  ShoppingCart,
  Trash2,
  X,
} from 'lucide-react';
import { useInventory } from '../../context/InventoryContext';
import { useSettings } from '../../context/SettingsContext';
import { formatCurrencyWithSettings } from '../../services/formatting';
import {
  generateDailyStockRegisterPdf,
  generateInventoryReportPdf,
  generateMonthlyInventoryReportPdf,
  generatePurchaseOrderPdf,
  generateSupplierStatementPdf,
  generateYearlyInventoryReportPdf,
  PdfGenerationContext,
  PurchaseOrderLineItem,
} from '../../services/pdfDocuments';
import { formatIsoDateLocal } from '../../services/reportAnalytics';
import { useReportExport } from './ReportExportContext';

export type DocumentCenterTab =
  | 'purchase-order'
  | 'supplier-statement'
  | 'daily-register'
  | 'monthly-report'
  | 'yearly-report'
  | 'inventory-report';

interface DocumentCenterModalProps {
  isOpen: boolean;
  initialTab?: DocumentCenterTab;
  onClose: () => void;
}

export const DocumentCenterModal: React.FC<DocumentCenterModalProps> = ({
  isOpen,
  initialTab = 'purchase-order',
  onClose,
}) => {
  const { materials, categories, units, transactions } = useInventory();
  const { workshopSettings, workshopBranding, allocateDocumentNumber } = useSettings();
  const { openPdfPreview } = useReportExport();

  const [activeTab, setActiveTab] = useState<DocumentCenterTab>(initialTab);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  // PO State
  const [poSupplier, setPoSupplier] = useState('');
  const [poContact, setPoContact] = useState('');
  const [poDate, setPoDate] = useState(() => formatIsoDateLocal(new Date()));
  const [poDeliveryDate, setPoDeliveryDate] = useState('');
  const [poNotes, setPoNotes] = useState('');
  const [poItems, setPoItems] = useState<PurchaseOrderLineItem[]>([]);
  const [selectedAddMaterialId, setSelectedAddMaterialId] = useState('');

  // Statement & Register State
  const [statementSupplier, setStatementSupplier] = useState('');
  const [registerDate, setRegisterDate] = useState(() => formatIsoDateLocal(new Date()));
  const [monthKey, setMonthKey] = useState(() => formatIsoDateLocal(new Date()).slice(0, 7));
  const [yearValue, setYearValue] = useState(() => String(new Date().getFullYear()));

  const unitMap = useMemo(() => new Map(units.map((u) => [u.id, u.code])), [units]);

  const supplierOptions = useMemo(() => {
    const names = new Set<string>();
    for (const m of materials) {
      if (m.supplier.trim()) names.add(m.supplier.trim());
    }
    for (const t of transactions) {
      if (t.type === 'incoming' && t.counterparty.trim()) {
        names.add(t.counterparty.trim());
      }
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [materials, transactions]);

  useEffect(() => {
    if (!isOpen) return;
    setActiveTab(initialTab);
    setErrorMsg(null);
    setNoticeMsg(null);
    const todayLocal = formatIsoDateLocal(new Date());
    setPoDate(todayLocal);
    setRegisterDate(todayLocal);

    if (!statementSupplier && supplierOptions.length > 0) {
      setStatementSupplier(supplierOptions[0]);
    }
    if (!poSupplier && supplierOptions.length > 0) {
      setPoSupplier(supplierOptions[0]);
    }
    if (poItems.length === 0 && materials.length > 0) {
      const first = materials.find((m) => m.status === 'Active') ?? materials[0];
      if (first) {
        setPoItems([
          {
            materialCode: first.materialCode,
            materialName: first.materialName,
            quantity: Math.max(1, first.minimumStock || 5),
            unitCode: unitMap.get(first.unitId) ?? 'PCS',
            unitPrice: first.purchasePrice,
          },
        ]);
      }
    }
  }, [initialTab, isOpen, materials, poItems.length, poSupplier, statementSupplier, supplierOptions, unitMap]);

  if (!isOpen) return null;

  const pdfCtx: PdfGenerationContext = {
    settings: workshopSettings,
    branding: workshopBranding,
    materials,
    categories,
    units,
    transactions,
  };

  const handleLoadLowStockToPo = () => {
    const lowStock = materials.filter(
      (m) => m.status === 'Active' && m.currentStock <= m.minimumStock
    );
    if (lowStock.length === 0) {
      setErrorMsg('No active materials are currently at or below minimum stock.');
      return;
    }
    setErrorMsg(null);
    setPoItems(
      lowStock.map((m) => ({
        materialCode: m.materialCode,
        materialName: m.materialName,
        quantity: Math.max(1, (m.maximumStock > m.currentStock ? m.maximumStock - m.currentStock : m.minimumStock) || 10),
        unitCode: unitMap.get(m.unitId) ?? 'PCS',
        unitPrice: m.purchasePrice,
      }))
    );
  };

  const handleAddMaterialToPo = () => {
    const mat = materials.find((m) => m.id === selectedAddMaterialId);
    if (!mat) return;
    setPoItems((prev) => [
      ...prev,
      {
        materialCode: mat.materialCode,
        materialName: mat.materialName,
        quantity: Math.max(1, mat.minimumStock || 5),
        unitCode: unitMap.get(mat.unitId) ?? 'PCS',
        unitPrice: mat.purchasePrice,
      },
    ]);
    setSelectedAddMaterialId('');
  };

  const handleGenerate = async (preview = false) => {
    setBusy(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      if (activeTab === 'purchase-order') {
        if (!poSupplier.trim()) {
          setErrorMsg('Please enter or select a supplier name for this Purchase Order.');
          return;
        }
        const validItems = poItems.filter((i) => i.materialName.trim() && i.quantity > 0);
        if (validItems.length === 0) {
          setErrorMsg('Add at least one line item with quantity greater than 0.');
          return;
        }
        const docNumber = await allocateDocumentNumber('purchaseOrder');
        const res = generatePurchaseOrderPdf(
          pdfCtx,
          {
            documentNumber: docNumber,
            supplierName: poSupplier.trim(),
            supplierContact: poContact.trim(),
            orderDate: poDate,
            expectedDeliveryDate: poDeliveryDate,
            notes: poNotes,
            preparedBy: workshopSettings.profile.contactPerson,
            items: validItems,
          },
          { preview }
        );
        if (preview) {
          openPdfPreview(`Purchase Order · ${docNumber}`, res);
        } else {
          setNoticeMsg(`Purchase Order ${docNumber} downloaded as PDF.`);
        }
      } else if (activeTab === 'supplier-statement') {
        if (!statementSupplier.trim()) {
          setErrorMsg('Please select or enter a supplier name.');
          return;
        }
        const docNumber = await allocateDocumentNumber('incoming');
        const res = generateSupplierStatementPdf(pdfCtx, {
          supplierName: statementSupplier.trim(),
          documentNumber: `STMT-${docNumber}`,
          preview,
        });
        if (preview) {
          openPdfPreview(`Supplier Statement · ${statementSupplier.trim()}`, res);
        } else {
          setNoticeMsg(`Supplier Statement for ${statementSupplier.trim()} downloaded.`);
        }
      } else if (activeTab === 'daily-register') {
        if (!registerDate) {
          setErrorMsg('Please select a target date.');
          return;
        }
        const res = generateDailyStockRegisterPdf(pdfCtx, {
          targetDate: registerDate,
          documentNumber: `DSR-${registerDate.replace(/-/g, '')}`,
          preview,
        });
        if (preview) {
          openPdfPreview(`Daily Stock Register · ${registerDate}`, res);
        } else {
          setNoticeMsg(`Daily Stock Register (${registerDate}) downloaded.`);
        }
      } else if (activeTab === 'monthly-report') {
        if (!/^\d{4}-\d{2}$/.test(monthKey)) {
          setErrorMsg('Select a valid month (YYYY-MM).');
          return;
        }
        const res = generateMonthlyInventoryReportPdf(pdfCtx, {
          monthKey,
          documentNumber: `MIR-${monthKey.replace('-', '')}`,
          preview,
        });
        if (preview) {
          openPdfPreview(`Monthly Inventory Report · ${monthKey}`, res);
        } else {
          setNoticeMsg(`Monthly Inventory Report (${monthKey}) downloaded.`);
        }
      } else if (activeTab === 'yearly-report') {
        if (!/^\d{4}$/.test(yearValue.trim())) {
          setErrorMsg('Enter a 4-digit year.');
          return;
        }
        const res = generateYearlyInventoryReportPdf(pdfCtx, {
          year: yearValue.trim(),
          documentNumber: `YIR-${yearValue.trim()}`,
          preview,
        });
        if (preview) {
          openPdfPreview(`Yearly Inventory Report · ${yearValue.trim()}`, res);
        } else {
          setNoticeMsg(`Yearly Inventory Report (${yearValue.trim()}) downloaded.`);
        }
      } else if (activeTab === 'inventory-report') {
        const docNumber = await allocateDocumentNumber('material');
        const res = generateInventoryReportPdf(pdfCtx, {
          documentNumber: `INV-${docNumber}`,
          preview,
        });
        if (preview) {
          openPdfPreview('Workshop Inventory Valuation Report', res);
        } else {
          setNoticeMsg('Full Workshop Inventory Report PDF downloaded.');
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const tabs: Array<{ id: DocumentCenterTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'purchase-order', label: 'Purchase Order', icon: ShoppingCart },
    { id: 'supplier-statement', label: 'Supplier Statement', icon: Building2 },
    { id: 'daily-register', label: 'Daily Stock Register', icon: Calendar },
    { id: 'monthly-report', label: 'Monthly Report', icon: FileSpreadsheet },
    { id: 'yearly-report', label: 'Yearly Report', icon: FileText },
    { id: 'inventory-report', label: 'Full Inventory PDF', icon: Package },
  ];

  const poTotal = poItems.reduce((s, item) => s + item.quantity * item.unitPrice, 0);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="document-center-title"
    >
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-2xl dark:border-stone-800 dark:bg-[#1C1B19]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-stone-200 px-6 py-4 dark:border-stone-800">
          <div>
            <h2
              id="document-center-title"
              className="font-display text-lg font-bold text-stone-900 dark:text-stone-100"
            >
              Workshop Reports &amp; Documents
            </h2>
            <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
              Generate clean A4 purchase orders, supplier statements, and periodic inventory reports.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-800 dark:hover:bg-stone-800 dark:hover:text-stone-200 cursor-pointer"
            aria-label="Close document center"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap gap-1.5 border-b border-stone-200 bg-stone-50/70 px-6 py-3 dark:border-stone-800 dark:bg-[#171614]">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id);
                  setErrorMsg(null);
                  setNoticeMsg(null);
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#9A5B25] text-white'
                    : 'border border-stone-200 bg-white text-stone-700 hover:bg-stone-100 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-300 dark:hover:bg-stone-800'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-6">
          {errorMsg && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
              {errorMsg}
            </div>
          )}
          {noticeMsg && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
              {noticeMsg}
            </div>
          )}

          {activeTab === 'purchase-order' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                    Supplier Name *
                  </label>
                  <input
                    type="text"
                    list="po-supplier-list"
                    value={poSupplier}
                    onChange={(e) => setPoSupplier(e.target.value)}
                    placeholder="Select or type supplier"
                    className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs text-stone-900 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
                  />
                  <datalist id="po-supplier-list">
                    {supplierOptions.map((s) => (
                      <option key={s} value={s} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                    Supplier Contact / Phone
                  </label>
                  <input
                    type="text"
                    value={poContact}
                    onChange={(e) => setPoContact(e.target.value)}
                    placeholder="Optional contact person"
                    className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs text-stone-900 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                    Order Date
                  </label>
                  <input
                    type="date"
                    value={poDate}
                    onChange={(e) => setPoDate(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 font-mono text-xs text-stone-900 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                    Expected Delivery
                  </label>
                  <input
                    type="date"
                    value={poDeliveryDate}
                    onChange={(e) => setPoDeliveryDate(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 font-mono text-xs text-stone-900 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-stone-200 bg-stone-50 p-3 dark:border-stone-800 dark:bg-[#252320]">
                <div className="flex flex-1 items-center gap-2">
                  <select
                    value={selectedAddMaterialId}
                    onChange={(e) => setSelectedAddMaterialId(e.target.value)}
                    className="max-w-xs flex-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs text-stone-900 dark:border-stone-700 dark:bg-[#1C1B19] dark:text-stone-100"
                  >
                    <option value="">Add material from catalog...</option>
                    {materials.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.materialCode} — {m.materialName}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={handleAddMaterialToPo}
                    disabled={!selectedAddMaterialId}
                    className="inline-flex items-center gap-1 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-100 disabled:opacity-40 dark:border-stone-700 dark:bg-[#1C1B19] dark:text-stone-200 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add Item</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleLoadLowStockToPo}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-100 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300 cursor-pointer"
                >
                  Auto-Fill Low Stock Items
                </button>
              </div>

              <div className="overflow-x-auto rounded-lg border border-stone-200 dark:border-stone-800">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-stone-200 bg-stone-50 text-stone-500 dark:border-stone-800 dark:bg-[#171614] dark:text-stone-400">
                    <tr>
                      <th className="px-3 py-2">Code</th>
                      <th className="px-3 py-2">Material Name</th>
                      <th className="px-3 py-2">Qty</th>
                      <th className="px-3 py-2">Unit</th>
                      <th className="px-3 py-2">Unit Price</th>
                      <th className="px-3 py-2 text-right">Line Total</th>
                      <th className="px-3 py-2" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-200 dark:divide-stone-800">
                    {poItems.map((item, idx) => (
                      <tr key={`${item.materialCode}-${idx}`}>
                        <td className="px-3 py-2">
                          <input
                            type="text"
                            value={item.materialCode}
                            onChange={(e) =>
                              setPoItems((prev) =>
                                prev.map((row, i) =>
                                  i === idx ? { ...row, materialCode: e.target.value } : row
                                )
                              )
                            }
                            className="w-24 rounded border border-stone-300 bg-white px-2 py-1 font-mono text-xs dark:border-stone-700 dark:bg-[#252320]"
                          />
                        </td>
                        <td className="px-3 py-2">
                          <input
                            type="text"
                            value={item.materialName}
                            onChange={(e) =>
                              setPoItems((prev) =>
                                prev.map((row, i) =>
                                  i === idx ? { ...row, materialName: e.target.value } : row
                                )
                              )
                            }
                            className="w-full min-w-[160px] rounded border border-stone-300 bg-white px-2 py-1 text-xs dark:border-stone-700 dark:bg-[#252320]"
                          />
                        </td>
                        <td className="px-3 py-2">
                          <input
                            type="number"
                            min={1}
                            step="any"
                            value={item.quantity}
                            onChange={(e) =>
                              setPoItems((prev) =>
                                prev.map((row, i) =>
                                  i === idx
                                    ? { ...row, quantity: Math.max(0, Number(e.target.value) || 0) }
                                    : row
                                )
                              )
                            }
                            className="w-20 rounded border border-stone-300 bg-white px-2 py-1 font-mono text-xs dark:border-stone-700 dark:bg-[#252320]"
                          />
                        </td>
                        <td className="px-3 py-2">
                          <input
                            type="text"
                            value={item.unitCode}
                            onChange={(e) =>
                              setPoItems((prev) =>
                                prev.map((row, i) =>
                                  i === idx ? { ...row, unitCode: e.target.value } : row
                                )
                              )
                            }
                            className="w-16 rounded border border-stone-300 bg-white px-2 py-1 text-xs dark:border-stone-700 dark:bg-[#252320]"
                          />
                        </td>
                        <td className="px-3 py-2">
                          <input
                            type="number"
                            min={0}
                            step="any"
                            value={item.unitPrice}
                            onChange={(e) =>
                              setPoItems((prev) =>
                                prev.map((row, i) =>
                                  i === idx
                                    ? { ...row, unitPrice: Math.max(0, Number(e.target.value) || 0) }
                                    : row
                                )
                              )
                            }
                            className="w-24 rounded border border-stone-300 bg-white px-2 py-1 font-mono text-xs dark:border-stone-700 dark:bg-[#252320]"
                          />
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-semibold text-stone-900 dark:text-stone-100">
                          {formatCurrencyWithSettings(
                            item.quantity * item.unitPrice,
                            workshopSettings.general
                          )}
                        </td>
                        <td className="px-3 py-2 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              setPoItems((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="rounded p-1 text-stone-400 hover:text-red-600 cursor-pointer"
                            aria-label="Remove PO item"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                <div className="flex-1">
                  <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                    PO Notes &amp; Delivery Instructions
                  </label>
                  <input
                    type="text"
                    value={poNotes}
                    onChange={(e) => setPoNotes(e.target.value)}
                    placeholder="e.g., Inspect moisture content upon arrival at Bay 1"
                    className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs text-stone-900 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
                  />
                </div>
                <div className="rounded-lg border border-stone-200 bg-stone-50 px-4 py-2 text-right dark:border-stone-800 dark:bg-[#252320]">
                  <div className="text-[11px] text-stone-500 dark:text-stone-400">PO Total</div>
                  <div className="font-mono text-base font-bold text-[#9A5B25] dark:text-amber-400">
                    {formatCurrencyWithSettings(poTotal, workshopSettings.general)}
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'supplier-statement' && (
            <div className="space-y-4">
              <p className="text-xs text-stone-600 dark:text-stone-300">
                Generate an official statement summarizing all incoming deliveries, supplier returns, and net spend for a specific supplier.
              </p>
              <div className="max-w-md">
                <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                  Supplier Name
                </label>
                <input
                  type="text"
                  list="statement-supplier-list"
                  value={statementSupplier}
                  onChange={(e) => setStatementSupplier(e.target.value)}
                  placeholder="Select or enter supplier name"
                  className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
                />
                <datalist id="statement-supplier-list">
                  {supplierOptions.map((s) => (
                    <option key={s} value={s} />
                  ))}
                </datalist>
              </div>
            </div>
          )}

          {activeTab === 'daily-register' && (
            <div className="space-y-4">
              <p className="text-xs text-stone-600 dark:text-stone-300">
                Export an official A4 Daily Stock Register listing opening balances, signed movements, closing balances, and operator signatures for any date.
              </p>
              <div className="max-w-xs">
                <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                  Register Date
                </label>
                <input
                  type="date"
                  value={registerDate}
                  onChange={(e) => setRegisterDate(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 font-mono text-sm text-stone-900 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
                />
              </div>
            </div>
          )}

          {activeTab === 'monthly-report' && (
            <div className="space-y-4">
              <p className="text-xs text-stone-600 dark:text-stone-300">
                Export a Monthly Inventory Report covering closing valuation, incoming purchases, workshop consumption, wastage cost, and every movement for the selected month.
              </p>
              <div className="max-w-xs">
                <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                  Month (YYYY-MM)
                </label>
                <input
                  type="month"
                  value={monthKey}
                  onChange={(e) => setMonthKey(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 font-mono text-sm text-stone-900 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
                />
              </div>
            </div>
          )}

          {activeTab === 'yearly-report' && (
            <div className="space-y-4">
              <p className="text-xs text-stone-600 dark:text-stone-300">
                Generate a 12-month Yearly Inventory Report summarizing incoming spend, usage, returns, wastage, and closing inventory valuation.
              </p>
              <div className="max-w-xs">
                <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                  Reporting Year
                </label>
                <input
                  type="number"
                  min={2000}
                  max={2100}
                  value={yearValue}
                  onChange={(e) => setYearValue(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 font-mono text-sm text-stone-900 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
                />
              </div>
            </div>
          )}

          {activeTab === 'inventory-report' && (
            <div className="rounded-xl border border-stone-200 bg-stone-50 p-4 text-xs text-stone-700 dark:border-stone-800 dark:bg-[#252320] dark:text-stone-300">
              Generates a landscape A4 official Workshop Inventory Valuation Report across all{' '}
              <strong>{materials.length}</strong> catalog materials with stock levels, reorder thresholds, unit costs, and total valuation in{' '}
              <strong>{workshopSettings.general.currencyCode}</strong>.
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-stone-200 bg-stone-50/70 px-6 py-4 dark:border-stone-800 dark:bg-[#171614]">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-stone-300 bg-white px-4 py-2 text-xs font-medium text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-200 cursor-pointer"
          >
            Close
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleGenerate(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-4 py-2 text-xs font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-50 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-200 cursor-pointer"
          >
            <Eye className="h-3.5 w-3.5 text-[#9A5B25]" aria-hidden="true" />
            <span>Preview PDF</span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleGenerate(false)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#9A5B25] px-5 py-2 text-xs font-semibold text-white hover:bg-[#824B1D] disabled:opacity-50 cursor-pointer"
          >
            <FileDown className="h-4 w-4" aria-hidden="true" />
            <span>{busy ? 'Generating...' : 'Download PDF'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
