import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, Plus, Trash2, X } from 'lucide-react';
import { useInventory } from '../../context/InventoryContext';
import { useSettings } from '../../context/SettingsContext';
import { formatCurrencyWithSettings } from '../../services/formatting';
import { PurchaseOrder, PurchaseOrderItem, PurchaseOrderStatus } from '../../types/inventory';
import { SearchableSelect, SearchableSelectOption } from '../common/SearchableSelect';

interface PurchaseOrderModalProps {
  isOpen: boolean;
  editingOrder?: PurchaseOrder | null;
  onClose: () => void;
}

function todayStr(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const PurchaseOrderModal: React.FC<PurchaseOrderModalProps> = ({
  isOpen,
  editingOrder,
  onClose,
}) => {
  const { materials, units, transactions, createPurchaseOrder, updatePurchaseOrder } = useInventory();
  const { workshopSettings, allocateDocumentNumber } = useSettings();

  const activeMaterials = useMemo(() => materials.filter((m) => m.status === 'Active'), [materials]);
  const unitMap = useMemo(() => new Map(units.map((u) => [u.id, u.code])), [units]);
  const matMap = useMemo(() => new Map(materials.map((m) => [m.id, m])), [materials]);

  const materialPickerOptions = useMemo<SearchableSelectOption[]>(
    () =>
      activeMaterials.map((m) => ({
        value: m.id,
        label: `${m.materialCode} — ${m.materialName}`,
        sublabel: m.supplier || undefined,
        badge: unitMap.get(m.unitId) ?? 'PCS',
        searchText: `${m.materialCode} ${m.materialName} ${m.supplier}`,
      })),
    [activeMaterials, unitMap]
  );

  const supplierOptions = useMemo(() => {
    const names = new Set<string>();
    for (const m of materials) if (m.supplier.trim()) names.add(m.supplier.trim());
    for (const t of transactions) {
      if (t.type === 'incoming' && t.counterparty.trim()) names.add(t.counterparty.trim());
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [materials, transactions]);

  const [supplierName, setSupplierName] = useState('');
  const [supplierContact, setSupplierContact] = useState('');
  const [orderDate, setOrderDate] = useState(todayStr);
  const [expectedDeliveryDate, setExpectedDeliveryDate] = useState('');
  const [status, setStatus] = useState<PurchaseOrderStatus>('Ordered');
  const [preparedBy, setPreparedBy] = useState('');
  const [approvedBy, setApprovedBy] = useState('');
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<PurchaseOrderItem[]>([]);
  const [selectedMatId, setSelectedMatId] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    if (editingOrder) {
      setSupplierName(editingOrder.supplierName);
      setSupplierContact(editingOrder.supplierContact);
      setOrderDate(editingOrder.orderDate);
      setExpectedDeliveryDate(editingOrder.expectedDeliveryDate);
      setStatus(editingOrder.status);
      setPreparedBy(editingOrder.preparedBy);
      setApprovedBy(editingOrder.approvedBy);
      setNotes(editingOrder.notes);
      setItems(editingOrder.items.map((i) => ({ ...i })));
    } else {
      setSupplierName(supplierOptions[0] ?? '');
      setSupplierContact('');
      setOrderDate(todayStr());
      setExpectedDeliveryDate('');
      setStatus('Ordered');
      setPreparedBy(workshopSettings.profile.contactPerson || '');
      setApprovedBy(workshopSettings.profile.managerName || '');
      setNotes('');
      const first = activeMaterials[0];
      setItems(
        first
          ? [
              {
                materialId: first.id,
                materialCode: first.materialCode,
                materialName: first.materialName,
                unitCode: unitMap.get(first.unitId) ?? 'PCS',
                orderedQuantity: Math.max(1, first.minimumStock || 5),
                receivedQuantity: 0,
                pendingQuantity: Math.max(1, first.minimumStock || 5),
                unitPrice: first.purchasePrice,
                lineTotal: Math.max(1, first.minimumStock || 5) * first.purchasePrice,
              },
            ]
          : []
      );
    }
    setSelectedMatId('');
  }, [isOpen, editingOrder, activeMaterials, supplierOptions, unitMap, workshopSettings.profile.contactPerson, workshopSettings.profile.managerName]);

  if (!isOpen) return null;

  const handleAddMaterial = () => {
    const mat = matMap.get(selectedMatId);
    if (!mat) return;
    const qty = Math.max(1, mat.minimumStock || 5);
    setItems((prev) => {
      const existing = prev.find((i) => i.materialId === mat.id);
      if (existing) {
        return prev.map((i) =>
          i.materialId === mat.id
            ? {
                ...i,
                orderedQuantity: i.orderedQuantity + qty,
                pendingQuantity: Math.max(0, i.orderedQuantity + qty - i.receivedQuantity),
                lineTotal: (i.orderedQuantity + qty) * i.unitPrice,
              }
            : i
        );
      }
      return [
        ...prev,
        {
          materialId: mat.id,
          materialCode: mat.materialCode,
          materialName: mat.materialName,
          unitCode: unitMap.get(mat.unitId) ?? 'PCS',
          orderedQuantity: qty,
          receivedQuantity: 0,
          pendingQuantity: qty,
          unitPrice: mat.purchasePrice,
          lineTotal: qty * mat.purchasePrice,
        },
      ];
    });
    setSelectedMatId('');
  };

  const handleLoadLowStock = () => {
    const lowStock = activeMaterials.filter((m) => m.currentStock <= m.minimumStock);
    if (lowStock.length === 0) {
      setErrorMsg('No active materials are currently at or below minimum stock.');
      return;
    }
    setErrorMsg(null);
    setItems(
      lowStock.map((m) => {
        const qty = Math.max(
          1,
          (m.maximumStock > m.currentStock ? m.maximumStock - m.currentStock : m.minimumStock) || 10
        );
        return {
          materialId: m.id,
          materialCode: m.materialCode,
          materialName: m.materialName,
          unitCode: unitMap.get(m.unitId) ?? 'PCS',
          orderedQuantity: qty,
          receivedQuantity: 0,
          pendingQuantity: qty,
          unitPrice: m.purchasePrice,
          lineTotal: Math.round(qty * m.purchasePrice * 100) / 100,
        };
      })
    );
  };

  const poTotal = items.reduce((s, i) => s + i.orderedQuantity * i.unitPrice, 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!supplierName.trim()) {
      setErrorMsg('Please select or enter a supplier name.');
      return;
    }
    if (!orderDate) {
      setErrorMsg('Please choose an order date.');
      return;
    }
    const validItems = items.filter((i) => i.orderedQuantity > 0 && i.materialName.trim());
    if (validItems.length === 0) {
      setErrorMsg('Add at least one material line item with ordered quantity greater than 0.');
      return;
    }

    setBusy(true);
    try {
      if (editingOrder) {
        updatePurchaseOrder(editingOrder.id, {
          supplierName: supplierName.trim(),
          supplierContact: supplierContact.trim(),
          orderDate,
          expectedDeliveryDate,
          status,
          preparedBy: preparedBy.trim(),
          approvedBy: approvedBy.trim(),
          notes: notes.trim(),
          items: validItems,
        });
      } else {
        const poNumber = await allocateDocumentNumber('purchaseOrder');
        createPurchaseOrder({
          poNumber,
          supplierName: supplierName.trim(),
          supplierContact: supplierContact.trim(),
          orderDate,
          expectedDeliveryDate,
          status,
          preparedBy: preparedBy.trim(),
          approvedBy: approvedBy.trim(),
          notes: notes.trim(),
          items: validItems,
        });
      }
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const inputClass =
    'mt-1 min-h-[42px] sm:min-h-[36px] w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-base sm:text-xs text-stone-900 focus:border-[#9A5B25] focus:outline-none dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="po-modal-title"
    >
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-2xl dark:border-stone-800 dark:bg-[#1C1B19]">
        <div className="flex items-center justify-between border-b border-stone-200 px-6 py-4 dark:border-stone-800">
          <div>
            <h2
              id="po-modal-title"
              className="font-display text-lg font-bold text-stone-900 dark:text-stone-100"
            >
              {editingOrder ? `Edit Purchase Order · ${editingOrder.poNumber}` : 'Create Purchase Order'}
            </h2>
            <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
              Track supplier orders, ordered vs received fulfillment, and generate branded PO or GRN documents.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-800 dark:hover:bg-stone-800 cursor-pointer"
            aria-label="Close purchase order modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-1 flex-col overflow-hidden" noValidate>
          <div className="flex-1 space-y-4 overflow-y-auto p-6">
            {errorMsg && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <div className="lg:col-span-2">
                <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                  Supplier Name *
                </label>
                <input
                  type="text"
                  list="purchase-order-suppliers"
                  value={supplierName}
                  onChange={(e) => setSupplierName(e.target.value)}
                  placeholder="Select or type supplier"
                  className={inputClass}
                />
                <datalist id="purchase-order-suppliers">
                  {supplierOptions.map((s) => (
                    <option key={s} value={s} />
                  ))}
                </datalist>
              </div>
              <div>
                <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                  Purchase Date *
                </label>
                <input
                  type="date"
                  value={orderDate}
                  onChange={(e) => setOrderDate(e.target.value)}
                  className={`${inputClass} font-mono`}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                  Expected Delivery
                </label>
                <input
                  type="date"
                  value={expectedDeliveryDate}
                  onChange={(e) => setExpectedDeliveryDate(e.target.value)}
                  className={`${inputClass} font-mono`}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                  PO Status
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as PurchaseOrderStatus)}
                  className={inputClass}
                >
                  <option value="Draft">Draft</option>
                  <option value="Ordered">Ordered</option>
                  <option value="Partially Received">Partially Received</option>
                  <option value="Received">Received</option>
                  <option value="Cancelled">Cancelled</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                  Supplier Contact / Phone
                </label>
                <input
                  type="text"
                  value={supplierContact}
                  onChange={(e) => setSupplierContact(e.target.value)}
                  placeholder="Optional contact or phone"
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                  Prepared By
                </label>
                <input
                  type="text"
                  value={preparedBy}
                  onChange={(e) => setPreparedBy(e.target.value)}
                  placeholder="Buyer / Storekeeper"
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                  Approved By
                </label>
                <input
                  type="text"
                  value={approvedBy}
                  onChange={(e) => setApprovedBy(e.target.value)}
                  placeholder="Workshop Manager"
                  className={inputClass}
                />
              </div>
            </div>

            {/* Line Item Picker */}
            <div className="flex flex-col gap-2.5 rounded-lg border border-stone-200 bg-stone-50 p-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between dark:border-stone-800 dark:bg-[#252320]">
              <div className="flex flex-1 flex-col gap-2 sm:flex-row sm:items-center">
                <SearchableSelect
                  value={selectedMatId}
                  options={materialPickerOptions}
                  placeholder="Add material from catalog..."
                  searchPlaceholder="Search material code or name..."
                  onChange={setSelectedMatId}
                  className="w-full sm:max-w-xs sm:flex-1"
                />
                <button
                  type="button"
                  onClick={handleAddMaterial}
                  disabled={!selectedMatId}
                  className="inline-flex min-h-[42px] sm:min-h-[36px] items-center justify-center gap-1 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-100 disabled:opacity-40 dark:border-stone-700 dark:bg-[#1C1B19] dark:text-stone-200 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add Material</span>
                </button>
              </div>
              <button
                type="button"
                onClick={handleLoadLowStock}
                className="inline-flex min-h-[42px] sm:min-h-[36px] items-center justify-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-100 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300 cursor-pointer"
              >
                Auto-Fill Low Stock Materials
              </button>
            </div>

            {/* Line Items Table */}
            <div className="overflow-x-auto rounded-lg border border-stone-200 dark:border-stone-800">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-stone-200 bg-stone-50 text-stone-500 dark:border-stone-800 dark:bg-[#171614] dark:text-stone-400">
                  <tr>
                    <th className="px-3 py-2">Code</th>
                    <th className="px-3 py-2">Material Name</th>
                    <th className="px-3 py-2">Ordered Qty</th>
                    <th className="px-3 py-2">Received</th>
                    <th className="px-3 py-2">Unit</th>
                    <th className="px-3 py-2">Unit Price</th>
                    <th className="px-3 py-2 text-right">Line Total</th>
                    <th className="px-3 py-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-200 dark:divide-stone-800">
                  {items.map((item, idx) => (
                    <tr key={`${item.materialId}-${idx}`}>
                      <td className="px-3 py-2 font-mono font-semibold text-[#9A5B25] dark:text-[#D48B4B]">
                        {item.materialCode}
                      </td>
                      <td className="px-3 py-2 font-medium text-stone-900 dark:text-stone-100">
                        {item.materialName}
                      </td>
                      <td className="px-3 py-2">
                        <input
                          type="number"
                          min={0.01}
                          step="any"
                          value={item.orderedQuantity}
                          onChange={(e) => {
                            const val = Math.max(0, Number(e.target.value) || 0);
                            setItems((prev) =>
                              prev.map((row, i) =>
                                i === idx
                                  ? {
                                      ...row,
                                      orderedQuantity: val,
                                      pendingQuantity: Math.max(0, val - row.receivedQuantity),
                                      lineTotal: Math.round(val * row.unitPrice * 100) / 100,
                                    }
                                  : row
                              )
                            );
                          }}
                          className="w-20 rounded border border-stone-300 bg-white px-2 py-1 font-mono text-xs dark:border-stone-700 dark:bg-[#252320]"
                        />
                      </td>
                      <td className="px-3 py-2 font-mono text-stone-600 dark:text-stone-300">
                        {item.receivedQuantity}
                      </td>
                      <td className="px-3 py-2 text-stone-600 dark:text-stone-300">{item.unitCode}</td>
                      <td className="px-3 py-2">
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          value={item.unitPrice}
                          onChange={(e) => {
                            const price = Math.max(0, Number(e.target.value) || 0);
                            setItems((prev) =>
                              prev.map((row, i) =>
                                i === idx
                                  ? {
                                      ...row,
                                      unitPrice: price,
                                      lineTotal: Math.round(row.orderedQuantity * price * 100) / 100,
                                    }
                                  : row
                              )
                            );
                          }}
                          className="w-24 rounded border border-stone-300 bg-white px-2 py-1 font-mono text-xs dark:border-stone-700 dark:bg-[#252320]"
                        />
                      </td>
                      <td className="px-3 py-2 text-right font-mono font-semibold text-stone-900 dark:text-stone-100">
                        {formatCurrencyWithSettings(
                          item.orderedQuantity * item.unitPrice,
                          workshopSettings.general
                        )}
                      </td>
                      <td className="px-3 py-2 text-right">
                        <button
                          type="button"
                          onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                          className="rounded p-1 text-stone-400 hover:text-red-600 cursor-pointer"
                          aria-label="Remove item"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                  {items.length === 0 && (
                    <tr>
                      <td colSpan={8} className="px-4 py-6 text-center text-stone-500 dark:text-stone-400">
                        Add at least one material above or click &quot;Auto-Fill Low Stock Materials&quot;.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div className="flex-1">
                <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                  Terms &amp; Delivery Instructions
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g. Inspect moisture content and bundle straightness upon arrival"
                  className={inputClass}
                />
              </div>
              <div className="rounded-lg border border-stone-200 bg-stone-50 px-4 py-2 text-right dark:border-stone-800 dark:bg-[#252320]">
                <div className="text-[11px] text-stone-500 dark:text-stone-400">Order Total</div>
                <div className="font-mono text-base font-bold text-[#9A5B25] dark:text-[#D48B4B]">
                  {formatCurrencyWithSettings(poTotal, workshopSettings.general)}
                </div>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-stone-200 bg-stone-50/70 px-5 py-3.5 sm:px-6 sm:py-4 dark:border-stone-800 dark:bg-[#171614]">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] sm:min-h-[38px] rounded-lg border border-stone-300 bg-white px-4 py-2 text-xs font-medium text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-200 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="min-h-[44px] sm:min-h-[38px] rounded-lg bg-[#9A5B25] px-5 py-2 text-xs font-semibold text-white hover:bg-[#824B1D] disabled:opacity-50 cursor-pointer"
            >
              {busy ? 'Saving...' : editingOrder ? 'Save Changes' : 'Create Purchase Order'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
