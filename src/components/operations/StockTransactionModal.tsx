import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  QrCode,
  RefreshCw,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { useInventory } from '../../context/InventoryContext';
import { useSettings } from '../../context/SettingsContext';
import {
  getMaterialAliasSubtitle,
  getMaterialSearchAliases,
  isDeliverySheetMaterial,
} from '../../services/materialClassification';
import { formatCurrency, formatNumber } from '../../services/storage';
import { TransactionType } from '../../types/inventory';
import { BarcodeScannerModal } from '../common/BarcodeScannerModal';
import { SearchableSelect, SearchableSelectOption } from '../common/SearchableSelect';

export type OperationModalMode = 'incoming' | 'usage' | 'returns' | 'wastage' | 'adjustments';

interface StockTransactionModalProps {
  isOpen: boolean;
  mode: OperationModalMode;
  defaultMaterialId?: string;
  onClose: () => void;
}

const DEPARTMENTS = [
  'Millroom & Planer Line',
  'CNC & Casework Bay',
  'Cabinet Assembly',
  'Finishing Booth',
  'Upholstery Loft',
  'Packaging & Dispatch',
];

const RETURN_REASONS_WORKSHOP = [
  'Surplus Unused Stock',
  'Job Cancelled / Modified',
  'Specification Changed',
  'Other',
];

const RETURN_REASONS_SUPPLIER = [
  'Defective / Damaged Packaging',
  'Wrong Specification Delivered',
  'Moisture / Warping Defect',
  'Shortage / Quality Claim',
  'Other',
];

const WASTAGE_REASONS = [
  'Off-cut / Milling Scrap',
  'Breakage / Handling',
  'Water / Moisture Damage',
  'Expired / Cured Material',
  'Warping / Wood Defect',
  'Finishing Flaw',
  'Other',
];

const ADJUSTMENT_REASONS = [
  'Physical Count Variance',
  'Opening Stock Correction',
  'Found Unlogged Stock',
  'Unrecorded Loss / Shrinkage',
  'Audit Reconciliation',
];

function todayString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const StockTransactionModal: React.FC<StockTransactionModalProps> = ({
  isOpen,
  mode,
  defaultMaterialId,
  onClose,
}) => {
  const {
    materials,
    categories,
    units,
    craftsmen,
    craftsmanProjects,
    addCraftsman,
    recordTransaction,
  } = useInventory();
  const { workshopSettings } = useSettings();
  const activeMaterials = useMemo(() => materials.filter((m) => m.status === 'Active'), [materials]);
  const categoryMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const unitMap = useMemo(() => new Map(units.map((u) => [u.id, u])), [units]);

  const [materialId, setMaterialId] = useState('');
  const [returnDirection, setReturnDirection] = useState<'return_to_stock' | 'return_to_supplier'>('return_to_stock');
  const [adjustmentDirection, setAdjustmentDirection] = useState<'set' | 'increase' | 'decrease'>('set');
  const [quantity, setQuantity] = useState('');
  const [unitCost, setUnitCost] = useState('');
  const [updateMaterialPrice, setUpdateMaterialPrice] = useState(false);
  const [reference, setReference] = useState('');
  const [reasonOrDepartment, setReasonOrDepartment] = useState('');
  const [counterparty, setCounterparty] = useState('');
  const [performedBy, setPerformedBy] = useState('');
  const [transactionDate, setTransactionDate] = useState(todayString);
  const [notes, setNotes] = useState('');
  const [projectName, setProjectName] = useState('');
  const [approvedBy, setApprovedBy] = useState('');
  const [issuedQuantity, setIssuedQuantity] = useState('');
  const [returnedQuantity, setReturnedQuantity] = useState('');
  const [wastageQuantity, setWastageQuantity] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);

  const [showQuickAddCraftsman, setShowQuickAddCraftsman] = useState(false);
  const [quickCraftsmanName, setQuickCraftsmanName] = useState('');
  const [quickCraftsmanSpecialty, setQuickCraftsmanSpecialty] = useState('Carpenter');
  const [quickCraftsmanError, setQuickCraftsmanError] = useState<string | null>(null);

  const selectedMaterial = useMemo(
    () => activeMaterials.find((m) => m.id === materialId) ?? null,
    [activeMaterials, materialId]
  );

  const selectedMaterialIsDeliverySheet = useMemo(() => {
    if (!selectedMaterial) return false;
    const cat = categoryMap.get(selectedMaterial.categoryId) ?? null;
    return isDeliverySheetMaterial(selectedMaterial, cat);
  }, [selectedMaterial, categoryMap]);

  const materialOptions = useMemo<SearchableSelectOption[]>(
    () =>
      activeMaterials.map((m) => {
        const u = unitMap.get(m.unitId)?.code ?? '';
        const cat = categoryMap.get(m.categoryId) ?? null;
        const aliasSub = getMaterialAliasSubtitle(m, cat);
        const searchAliases = getMaterialSearchAliases(m, cat);
        return {
          value: m.id,
          label: `${m.materialCode} — ${m.materialName}`,
          sublabel: [aliasSub, m.supplier, m.storageLocation].filter(Boolean).join(' · ') || undefined,
          badge: `${formatNumber(m.currentStock)} ${u}`,
          searchText: `${m.materialCode} ${m.materialName} ${m.brand} ${m.supplier} ${m.storageLocation} ${cat?.name ?? ''} ${searchAliases}`,
        };
      }),
    [activeMaterials, unitMap, categoryMap]
  );

  // Initialize form defaults whenever modal opens or mode changes
  useEffect(() => {
    if (!isOpen) return;

    const initialMat =
      (defaultMaterialId && activeMaterials.find((m) => m.id === defaultMaterialId)) ||
      activeMaterials[0] ||
      null;

    setMaterialId(initialMat?.id ?? '');
    setReturnDirection('return_to_stock');
    setAdjustmentDirection('set');
    setQuantity(mode === 'adjustments' && initialMat ? String(initialMat.currentStock) : '');
    setUnitCost(initialMat ? String(initialMat.purchasePrice) : '');
    setUpdateMaterialPrice(false);
    setReference('');
    setPerformedBy('');
    setTransactionDate(todayString());
    setNotes('');
    setProjectName('');
    setApprovedBy(workshopSettings.profile.managerName || '');
    setIssuedQuantity('');
    setReturnedQuantity('');
    setWastageQuantity('');
    setErrorMsg(null);
    setShowQuickAddCraftsman(false);
    setQuickCraftsmanName('');
    setQuickCraftsmanSpecialty('Carpenter');
    setQuickCraftsmanError(null);

    if (mode === 'incoming') {
      setReasonOrDepartment(initialMat?.storageLocation ?? '');
      setCounterparty(initialMat?.supplier ?? '');
    } else if (mode === 'usage') {
      setReasonOrDepartment(DEPARTMENTS[0]);
      setCounterparty('');
    } else if (mode === 'returns') {
      setReasonOrDepartment(RETURN_REASONS_WORKSHOP[0]);
      setCounterparty('');
    } else if (mode === 'wastage') {
      setReasonOrDepartment(WASTAGE_REASONS[0]);
      setCounterparty(DEPARTMENTS[0]);
    } else {
      setReasonOrDepartment(ADJUSTMENT_REASONS[0]);
      setCounterparty(initialMat?.storageLocation ?? '');
    }
  }, [isOpen, mode, defaultMaterialId, activeMaterials]);

  // Sync defaults when user switches selected material
  const handleMaterialChange = (nextId: string) => {
    setMaterialId(nextId);
    setErrorMsg(null);
    const mat = activeMaterials.find((m) => m.id === nextId);
    if (!mat) return;
    setUnitCost(String(mat.purchasePrice));
    if (mode === 'incoming') {
      setCounterparty(mat.supplier);
      setReasonOrDepartment(mat.storageLocation);
    } else if (mode === 'returns' && returnDirection === 'return_to_supplier') {
      setCounterparty(mat.supplier);
    } else if (mode === 'adjustments') {
      setCounterparty(mat.storageLocation);
      if (adjustmentDirection === 'set') {
        setQuantity(String(mat.currentStock));
      }
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const projectedStock = useMemo(() => {
    if (!selectedMaterial) return null;
    const parsed = Number(quantity);
    if (quantity.trim() === '' || Number.isNaN(parsed)) return null;

    if (mode === 'incoming') return Math.round((selectedMaterial.currentStock + parsed) * 10000) / 10000;
    if (mode === 'usage' || mode === 'wastage') {
      return Math.round((selectedMaterial.currentStock - parsed) * 10000) / 10000;
    }
    if (mode === 'returns') {
      return returnDirection === 'return_to_stock'
        ? Math.round((selectedMaterial.currentStock + parsed) * 10000) / 10000
        : Math.round((selectedMaterial.currentStock - parsed) * 10000) / 10000;
    }
    if (adjustmentDirection === 'set') return Math.round(parsed * 10000) / 10000;
    if (adjustmentDirection === 'increase') {
      return Math.round((selectedMaterial.currentStock + parsed) * 10000) / 10000;
    }
    return Math.round((selectedMaterial.currentStock - parsed) * 10000) / 10000;
  }, [selectedMaterial, quantity, mode, returnDirection, adjustmentDirection]);

  if (!isOpen) return null;

  const modalTitle =
    mode === 'incoming'
      ? 'Record Incoming Stock'
      : mode === 'usage'
      ? 'Log Daily Material Usage'
      : mode === 'returns'
      ? 'Record Material Return'
      : mode === 'wastage'
      ? 'Log Material Wastage'
      : 'Record Stock Adjustment';

  const modalSubtitle =
    mode === 'incoming'
      ? 'Receive purchased stock or supplier deliveries into workshop inventory.'
      : mode === 'usage'
      ? 'Issue materials to an active workshop job or production station.'
      : mode === 'returns'
      ? 'Return unused job materials back to stock or damaged goods to supplier.'
      : mode === 'wastage'
      ? 'Write off off-cuts, damaged sheets, expired adhesives, or workshop scrap.'
      : 'Reconcile system stock against physical warehouse counts.';

  const unitCode = selectedMaterial ? unitMap.get(selectedMaterial.unitId)?.code ?? '' : '';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!selectedMaterial) {
      setErrorMsg('Please select an active material.');
      return;
    }

    const parsedQty = Number(quantity);
    if (quantity.trim() === '' || Number.isNaN(parsedQty)) {
      setErrorMsg('Please enter a valid numeric quantity.');
      return;
    }

    if (mode !== 'adjustments' || adjustmentDirection !== 'set') {
      if (parsedQty <= 0) {
        setErrorMsg('Quantity must be greater than 0.');
        return;
      }
    } else if (parsedQty < 0) {
      setErrorMsg('Counted stock cannot be negative.');
      return;
    }

    if (!reference.trim()) {
      setErrorMsg(
        mode === 'incoming'
          ? 'Please enter a PO, Invoice, or Delivery Reference.'
          : mode === 'usage'
          ? 'Please enter a Workshop Job or Work Order reference.'
          : mode === 'returns'
          ? 'Please enter a Job ID or Supplier RMA reference.'
          : mode === 'wastage'
          ? 'Please enter a Job, Station, or Incident reference.'
          : 'Please enter an Audit or Adjustment reference.'
      );
      return;
    }

    if (!performedBy.trim()) {
      setErrorMsg('Please enter the name of the person recording this operation.');
      return;
    }

    if (!transactionDate) {
      setErrorMsg('Please select a transaction date.');
      return;
    }

    const txType: TransactionType =
      mode === 'incoming'
        ? 'incoming'
        : mode === 'usage'
        ? 'usage'
        : mode === 'returns'
        ? returnDirection
        : mode === 'wastage'
        ? 'wastage'
        : 'adjustment';

    const parsedCost = unitCost.trim() !== '' ? Number(unitCost) : undefined;
    if (parsedCost !== undefined && (Number.isNaN(parsedCost) || parsedCost < 0)) {
      setErrorMsg('Unit cost must be 0 or greater.');
      return;
    }

    const result = recordTransaction({
      materialId: selectedMaterial.id,
      type: txType,
      quantity: parsedQty,
      unitCost: parsedCost,
      updateMaterialPrice: mode === 'incoming' ? updateMaterialPrice : false,
      reference,
      reasonOrDepartment,
      counterparty,
      performedBy,
      transactionDate,
      notes,
      projectName: mode === 'usage' && projectName.trim() ? projectName.trim() : undefined,
      approvedBy: mode === 'usage' && approvedBy.trim() ? approvedBy.trim() : undefined,
      issuedQuantity:
        mode === 'usage' && issuedQuantity.trim() !== ''
          ? Math.max(0, Number(issuedQuantity) || parsedQty)
          : undefined,
      returnedQuantity:
        mode === 'usage' && returnedQuantity.trim() !== ''
          ? Math.max(0, Number(returnedQuantity) || 0)
          : undefined,
      wastageQuantity:
        mode === 'usage' && wastageQuantity.trim() !== ''
          ? Math.max(0, Number(wastageQuantity) || 0)
          : undefined,
      adjustmentDirection: mode === 'adjustments' ? adjustmentDirection : undefined,
    });

    if (!result.ok) {
      setErrorMsg(result.error ?? 'Unable to record stock movement.');
      return;
    }

    onClose();
  };

  const inputBase =
    'mt-1.5 min-h-[44px] sm:min-h-[38px] w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-base sm:text-sm text-stone-900 placeholder:text-stone-400 focus:border-[#9A5B25] focus:outline-none focus:ring-2 focus:ring-[#9A5B25]/20 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100 dark:placeholder:text-stone-500';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="stock-tx-modal-title"
    >
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-stone-200 bg-white shadow-2xl dark:border-stone-800 dark:bg-[#1C1B19]">
        {/* Header */}
        <div className="flex items-start justify-between border-b border-stone-200 px-6 py-4 dark:border-stone-800">
          <div>
            <h2 id="stock-tx-modal-title" className="text-lg font-semibold text-stone-900 dark:text-stone-100">
              {modalTitle}
            </h2>
            <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">{modalSubtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700 dark:hover:bg-stone-800 dark:hover:text-stone-200 cursor-pointer"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-hidden" noValidate>
          <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
            {activeMaterials.length === 0 ? (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-300">
                No active materials exist in inventory. Add or restore a material before recording stock operations.
              </div>
            ) : (
              <>
                {errorMsg && (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-3 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{errorMsg}</span>
                  </div>
                )}

                {/* Return Direction Switcher */}
                {mode === 'returns' && (
                  <div>
                    <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                      Return Direction
                    </label>
                    <div className="mt-1.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <button
                        type="button"
                        onClick={() => {
                          setReturnDirection('return_to_stock');
                          setReasonOrDepartment(RETURN_REASONS_WORKSHOP[0]);
                          setCounterparty('');
                          setErrorMsg(null);
                        }}
                        className={`flex items-center gap-2 rounded-lg border px-3.5 py-2.5 text-left text-xs font-medium transition-colors cursor-pointer ${
                          returnDirection === 'return_to_stock'
                            ? 'border-[#9A5B25] bg-[#9A5B25]/10 text-[#8A4F1D] dark:border-[#D48B4B] dark:bg-[#B46D30]/15 dark:text-[#E5B88A]'
                            : 'border-stone-200 text-stone-600 hover:bg-stone-50 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800'
                        }`}
                      >
                        <ArrowDownLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>Workshop Return to Stock (+)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setReturnDirection('return_to_supplier');
                          setReasonOrDepartment(RETURN_REASONS_SUPPLIER[0]);
                          setCounterparty(selectedMaterial?.supplier ?? '');
                          setErrorMsg(null);
                        }}
                        className={`flex items-center gap-2 rounded-lg border px-3.5 py-2.5 text-left text-xs font-medium transition-colors cursor-pointer ${
                          returnDirection === 'return_to_supplier'
                            ? 'border-[#9A5B25] bg-[#9A5B25]/10 text-[#8A4F1D] dark:border-[#D48B4B] dark:bg-[#B46D30]/15 dark:text-[#E5B88A]'
                            : 'border-stone-200 text-stone-600 hover:bg-stone-50 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800'
                        }`}
                      >
                        <ArrowUpRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>Return to Supplier (-)</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Adjustment Mode Switcher */}
                {mode === 'adjustments' && (
                  <div>
                    <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                      Adjustment Mode
                    </label>
                    <div className="mt-1.5 grid grid-cols-3 gap-2">
                      {(
                        [
                          { id: 'set', label: 'Set Counted Stock', icon: RefreshCw },
                          { id: 'increase', label: 'Increase (+)', icon: ArrowDownLeft },
                          { id: 'decrease', label: 'Decrease (-)', icon: Trash2 },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            setAdjustmentDirection(opt.id);
                            setErrorMsg(null);
                            if (opt.id === 'set' && selectedMaterial) {
                              setQuantity(String(selectedMaterial.currentStock));
                            } else {
                              setQuantity('');
                            }
                          }}
                          className={`rounded-lg border px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                            adjustmentDirection === opt.id
                              ? 'border-[#9A5B25] bg-[#9A5B25]/10 text-[#8A4F1D] dark:border-[#D48B4B] dark:bg-[#B46D30]/15 dark:text-[#E5B88A]'
                              : 'border-stone-200 text-stone-600 hover:bg-stone-50 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Material Selection */}
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="tx-material" className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                      Material <span className="text-red-600">*</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => setScannerOpen(true)}
                      className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-[#9A5B25] hover:bg-[#9A5B25]/10 dark:text-[#D48B4B] cursor-pointer"
                    >
                      <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Scan Code</span>
                    </button>
                  </div>
                  <div className="mt-1.5">
                    <SearchableSelect
                      id="tx-material"
                      value={materialId}
                      options={materialOptions}
                      placeholder="Select active material..."
                      searchPlaceholder="Search by code, name, Jaal / Mattress sheet, bay, or supplier..."
                      onChange={handleMaterialChange}
                    />
                  </div>
                  {selectedMaterialIsDeliverySheet && (
                    <p className="mt-1.5 text-[11px] font-medium text-[#9A5B25] dark:text-[#D48B4B]">
                      Delivery Sheet (Jaal / Mattress Sheet) — Essential delivery sheet used with finished product dispatch.
                    </p>
                  )}
                </div>

                {/* Live Stock Projection Strip */}
                {selectedMaterial && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-stone-200 bg-stone-50 px-4 py-3 text-xs dark:border-stone-800 dark:bg-[#171614]">
                    <div>
                      <span className="text-stone-500 dark:text-stone-400">Current Stock: </span>
                      <strong className="font-mono text-stone-900 dark:text-stone-100 tabular-nums">
                        {formatNumber(selectedMaterial.currentStock)} {unitCode}
                      </strong>
                    </div>
                    <div className="flex items-center gap-2">
                      <ArrowRight className="h-3.5 w-3.5 text-stone-400" aria-hidden="true" />
                      <span className="text-stone-500 dark:text-stone-400">Projected Stock: </span>
                      <strong
                        className={`font-mono tabular-nums ${
                          projectedStock !== null && projectedStock < 0
                            ? 'text-red-600 dark:text-red-400'
                            : projectedStock !== null && projectedStock <= selectedMaterial.minimumStock
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {projectedStock !== null ? `${formatNumber(projectedStock)} ${unitCode}` : '—'}
                      </strong>
                    </div>
                  </div>
                )}

                {/* Quantity, Unit Cost / Date Row */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div>
                    <label htmlFor="tx-qty" className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                      {mode === 'adjustments' && adjustmentDirection === 'set'
                        ? `Counted Stock (${unitCode})`
                        : `Quantity (${unitCode})`}{' '}
                      <span className="text-red-600">*</span>
                    </label>
                    <input
                      id="tx-qty"
                      type="number"
                      min={mode === 'adjustments' && adjustmentDirection === 'set' ? '0' : '0.0001'}
                      step="any"
                      placeholder="0"
                      value={quantity}
                      onChange={(e) => setQuantity(e.target.value)}
                      className={`${inputBase} font-mono tabular-nums`}
                    />
                  </div>

                  {mode === 'incoming' ? (
                    <div>
                      <label htmlFor="tx-cost" className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                        Unit Purchase Cost ({workshopSettings.general.currencySymbol || workshopSettings.general.currencyCode})
                      </label>
                      <input
                        id="tx-cost"
                        type="number"
                        min="0"
                        step="0.01"
                        value={unitCost}
                        onChange={(e) => setUnitCost(e.target.value)}
                        className={`${inputBase} font-mono tabular-nums`}
                      />
                    </div>
                  ) : (
                    <div>
                      <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                        Estimated Impact Value
                      </label>
                      <div className="mt-1.5 rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 font-mono text-sm text-stone-700 tabular-nums dark:border-stone-800 dark:bg-[#171614] dark:text-stone-300">
                        {selectedMaterial && quantity && !Number.isNaN(Number(quantity))
                          ? formatCurrency(
                              Math.abs(
                                mode === 'adjustments' && adjustmentDirection === 'set'
                                  ? Number(quantity) - selectedMaterial.currentStock
                                  : Number(quantity)
                              ) * selectedMaterial.purchasePrice,
                              workshopSettings
                            )
                          : formatCurrency(0, workshopSettings)}
                      </div>
                    </div>
                  )}

                  <div>
                    <label htmlFor="tx-date" className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                      Date <span className="text-red-600">*</span>
                    </label>
                    <input
                      id="tx-date"
                      type="date"
                      value={transactionDate}
                      onChange={(e) => setTransactionDate(e.target.value)}
                      className={`${inputBase} font-mono`}
                    />
                  </div>
                </div>

                {mode === 'incoming' && (
                  <label className="flex items-center gap-2 text-xs text-stone-600 dark:text-stone-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={updateMaterialPrice}
                      onChange={(e) => setUpdateMaterialPrice(e.target.checked)}
                      className="h-4 w-4 rounded border-stone-300 accent-[#9A5B25]"
                    />
                    <span>Update material&apos;s default purchase price with this batch cost</span>
                  </label>
                )}

                {/* Reference, Reason/Department, Counterparty, Operator */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <label htmlFor="tx-ref" className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                        {mode === 'incoming'
                          ? 'PO / Invoice Reference'
                          : mode === 'usage'
                          ? 'Workshop Job / Work Order'
                          : mode === 'returns'
                          ? returnDirection === 'return_to_stock'
                            ? 'Job / Work Order Reference'
                            : 'Supplier RMA / Credit Note'
                          : mode === 'wastage'
                          ? 'Job / Incident Reference'
                          : 'Audit / Sheet Reference'}{' '}
                        <span className="text-red-600">*</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setReference((prev) =>
                            prev.trim().toLowerCase() === 'other' ? '' : 'Other'
                          );
                          setErrorMsg(null);
                        }}
                        className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                          reference.trim().toLowerCase() === 'other'
                            ? 'bg-[#9A5B25] text-white'
                            : 'text-[#9A5B25] hover:bg-[#9A5B25]/10 dark:text-[#D48B4B]'
                        }`}
                      >
                        {reference.trim().toLowerCase() === 'other' && (
                          <Check className="h-3 w-3 shrink-0" aria-hidden="true" />
                        )}
                        <span>Other</span>
                      </button>
                    </div>
                    <input
                      id="tx-ref"
                      type="text"
                      list="tx-refs-list"
                      placeholder={
                        mode === 'incoming'
                          ? 'e.g. PO-2026-125 or Other'
                          : mode === 'usage'
                          ? 'e.g. JOB-415 · Oak Credenza or Other'
                          : mode === 'returns'
                          ? returnDirection === 'return_to_stock'
                            ? 'e.g. JOB-415 or Other'
                            : 'e.g. RMA-8840 or Other'
                          : mode === 'wastage'
                          ? 'e.g. JOB-415 · Saw Kerf / Defect or Other'
                          : 'e.g. AUD-2026-12 or Other'
                      }
                      value={reference}
                      onChange={(e) => setReference(e.target.value)}
                      className={inputBase}
                    />
                    <datalist id="tx-refs-list">
                      {mode === 'usage' &&
                        craftsmanProjects.map((p) => (
                          <option key={p.id} value={`${p.projectCode} · ${p.title}`} />
                        ))}
                      <option value="Other" />
                    </datalist>
                  </div>

                  <div>
                    <label htmlFor="tx-reason" className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                      {mode === 'incoming'
                        ? 'Receiving Bay / Storage Location'
                        : mode === 'usage'
                        ? 'Workshop Station / Department'
                        : mode === 'returns'
                        ? 'Return Reason'
                        : mode === 'wastage'
                        ? 'Wastage Reason'
                        : 'Adjustment Reason'}
                    </label>
                    {mode === 'incoming' ? (
                      <input
                        id="tx-reason"
                        type="text"
                        placeholder="e.g. Rack A1 · Timber Bay"
                        value={reasonOrDepartment}
                        onChange={(e) => setReasonOrDepartment(e.target.value)}
                        className={inputBase}
                      />
                    ) : (
                      <select
                        id="tx-reason"
                        value={reasonOrDepartment}
                        onChange={(e) => setReasonOrDepartment(e.target.value)}
                        className={inputBase}
                      >
                        {(mode === 'usage'
                          ? DEPARTMENTS
                          : mode === 'returns'
                          ? returnDirection === 'return_to_stock'
                            ? RETURN_REASONS_WORKSHOP
                            : RETURN_REASONS_SUPPLIER
                          : mode === 'wastage'
                          ? WASTAGE_REASONS
                          : ADJUSTMENT_REASONS
                        ).map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <label htmlFor="tx-counterparty" className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                        {mode === 'incoming'
                          ? 'Supplier'
                          : mode === 'usage'
                          ? 'Issued To (Craftsman)'
                          : mode === 'returns'
                          ? returnDirection === 'return_to_stock'
                            ? 'Returned From (Craftsman / Bay)'
                            : 'Supplier'
                          : mode === 'wastage'
                          ? 'Workstation / Storage Bay'
                          : 'Storage Bay / Shelf'}
                      </label>
                      {mode !== 'wastage' && (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setCounterparty((prev) =>
                                prev.trim().toLowerCase() === 'other' ? '' : 'Other'
                              )
                            }
                            className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                              counterparty.trim().toLowerCase() === 'other'
                                ? 'bg-[#9A5B25] text-white'
                                : 'text-[#9A5B25] hover:bg-[#9A5B25]/10 dark:text-[#D48B4B]'
                            }`}
                          >
                            {counterparty.trim().toLowerCase() === 'other' && (
                              <Check className="h-3 w-3 shrink-0" aria-hidden="true" />
                            )}
                            <span>Other</span>
                          </button>
                          {mode === 'usage' && (
                            <button
                              type="button"
                              onClick={() => {
                                setShowQuickAddCraftsman((v) => !v);
                                setQuickCraftsmanError(null);
                              }}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#9A5B25] hover:underline dark:text-[#D48B4B] cursor-pointer"
                            >
                              <UserPlus className="h-3 w-3" />
                              <span>{showQuickAddCraftsman ? 'Close' : '+ New Craftsman'}</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                    {mode === 'wastage' ? (
                      <select
                        id="tx-counterparty"
                        value={counterparty}
                        onChange={(e) => setCounterparty(e.target.value)}
                        className={inputBase}
                      >
                        {DEPARTMENTS.map((d) => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ))}
                        <option value="Other">Other</option>
                      </select>
                    ) : (
                      <>
                        {mode === 'usage' && showQuickAddCraftsman && (
                          <div className="mt-1.5 space-y-2 rounded-lg border border-stone-200 bg-stone-50 p-2.5 text-xs dark:border-stone-700 dark:bg-[#161513]">
                            {quickCraftsmanError && (
                              <div className="text-[11px] text-red-600 dark:text-red-400">
                                {quickCraftsmanError}
                              </div>
                            )}
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                              <input
                                type="text"
                                placeholder="Carpenter / craftsman name *"
                                value={quickCraftsmanName}
                                onChange={(e) => setQuickCraftsmanName(e.target.value)}
                                className="h-8 rounded-md border border-stone-300 bg-white px-2.5 text-xs text-stone-900 focus:border-[#9A5B25] focus:outline-none dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
                              />
                              <input
                                type="text"
                                placeholder="Trade (e.g. Carpenter)"
                                value={quickCraftsmanSpecialty}
                                onChange={(e) => setQuickCraftsmanSpecialty(e.target.value)}
                                className="h-8 rounded-md border border-stone-300 bg-white px-2.5 text-xs text-stone-900 focus:border-[#9A5B25] focus:outline-none dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
                              />
                            </div>
                            <div className="flex items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setShowQuickAddCraftsman(false);
                                  setQuickCraftsmanError(null);
                                }}
                                className="rounded-md border border-stone-300 bg-white px-2.5 py-1 text-[11px] font-medium text-stone-600 hover:bg-stone-100 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-300 cursor-pointer"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  const cleanName = quickCraftsmanName.trim();
                                  if (!cleanName) {
                                    setQuickCraftsmanError('Enter craftsman name.');
                                    return;
                                  }
                                  const created = addCraftsman({
                                    name: cleanName,
                                    specialty: quickCraftsmanSpecialty.trim() || 'Carpenter',
                                    phone: '',
                                    dailyRate: 0,
                                    status: 'Active',
                                    notes: 'Added from Daily Usage',
                                  });
                                  setCounterparty(created.name);
                                  setQuickCraftsmanName('');
                                  setQuickCraftsmanSpecialty('Carpenter');
                                  setQuickCraftsmanError(null);
                                  setShowQuickAddCraftsman(false);
                                }}
                                className="rounded-md bg-[#9A5B25] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#824B1D] cursor-pointer"
                              >
                                Save &amp; Select
                              </button>
                            </div>
                          </div>
                        )}
                        <input
                          id="tx-counterparty"
                          type="text"
                          list="tx-counterparty-list"
                          placeholder={
                            mode === 'incoming' || returnDirection === 'return_to_supplier'
                              ? 'Supplier name or Other'
                              : mode === 'usage'
                              ? 'Craftsman / carpenter name or Other'
                              : 'Name, bay, or Other'
                          }
                          value={counterparty}
                          onChange={(e) => setCounterparty(e.target.value)}
                          className={inputBase}
                        />
                        <datalist id="tx-counterparty-list">
                          {mode === 'usage' &&
                            craftsmen.map((c) => <option key={c.id} value={c.name} />)}
                          <option value="Other" />
                        </datalist>
                        {mode === 'usage' && (
                          <div className="mt-1.5 max-h-24 divide-y divide-stone-100 overflow-y-auto rounded-md border border-stone-200 dark:divide-stone-800 dark:border-stone-700">
                            {craftsmen.map((c) => {
                              const isChosen =
                                counterparty.trim().toLowerCase() === c.name.trim().toLowerCase();
                              return (
                                <button
                                  key={c.id}
                                  type="button"
                                  onClick={() => setCounterparty(c.name)}
                                  className={`flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left text-[11px] transition-colors cursor-pointer ${
                                    isChosen
                                      ? 'bg-amber-50/80 font-semibold text-[#9A5B25] dark:bg-[#9A5B25]/15 dark:text-[#D48B4B]'
                                      : 'text-stone-700 hover:bg-stone-50 dark:text-stone-300 dark:hover:bg-[#252320]'
                                  }`}
                                >
                                  <span className="truncate">
                                    {c.name}
                                    {c.specialty ? ` · ${c.specialty}` : ''}
                                  </span>
                                  {isChosen && <Check className="h-3 w-3 shrink-0" />}
                                </button>
                              );
                            })}
                            <button
                              type="button"
                              onClick={() => setCounterparty('Other')}
                              className={`flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left text-[11px] transition-colors cursor-pointer ${
                                counterparty.trim().toLowerCase() === 'other'
                                  ? 'bg-amber-50/80 font-semibold text-[#9A5B25] dark:bg-[#9A5B25]/15 dark:text-[#D48B4B]'
                                  : 'text-stone-700 hover:bg-stone-50 dark:text-stone-300 dark:hover:bg-[#252320]'
                              }`}
                            >
                              <span className="truncate">Other</span>
                              {counterparty.trim().toLowerCase() === 'other' && (
                                <Check className="h-3 w-3 shrink-0" />
                              )}
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </div>

                  <div>
                    <label htmlFor="tx-performed-by" className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                      Recorded By <span className="text-red-600">*</span>
                    </label>
                    <input
                      id="tx-performed-by"
                      type="text"
                      placeholder="e.g. Marcus Vance"
                      value={performedBy}
                      onChange={(e) => setPerformedBy(e.target.value)}
                      className={inputBase}
                    />
                  </div>
                </div>

                {mode === 'usage' && (
                  <div className="space-y-3 rounded-lg border border-stone-200 bg-stone-50/70 p-3.5 dark:border-stone-800 dark:bg-[#171614]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs font-semibold text-stone-700 dark:text-stone-300">
                        Workshop Job &amp; Consumption Details
                      </div>
                      <span className="text-[11px] text-[#9A5B25] dark:text-[#D48B4B]">
                        Auto-syncs to Craftsmen, Works &amp; Date Log
                      </span>
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label htmlFor="tx-project" className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                          Project Name
                        </label>
                        <input
                          id="tx-project"
                          type="text"
                          list="tx-project-titles-list"
                          placeholder="e.g. Executive Oak Desk Batch"
                          value={projectName}
                          onChange={(e) => setProjectName(e.target.value)}
                          className={inputBase}
                        />
                        {craftsmanProjects.length > 0 && (
                          <datalist id="tx-project-titles-list">
                            {craftsmanProjects.map((p) => (
                              <option key={p.id} value={p.title} />
                            ))}
                          </datalist>
                        )}
                      </div>
                      <div>
                        <label htmlFor="tx-approved-by" className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                          Approved By
                        </label>
                        <input
                          id="tx-approved-by"
                          type="text"
                          placeholder="Supervisor / Workshop Manager"
                          value={approvedBy}
                          onChange={(e) => setApprovedBy(e.target.value)}
                          className={inputBase}
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <div>
                        <label htmlFor="tx-issued" className="block text-xs font-medium text-stone-600 dark:text-stone-400">
                          Issued Qty (Optional)
                        </label>
                        <input
                          id="tx-issued"
                          type="number"
                          min="0"
                          step="any"
                          placeholder={quantity || 'Same as used'}
                          value={issuedQuantity}
                          onChange={(e) => setIssuedQuantity(e.target.value)}
                          className={`${inputBase} font-mono`}
                        />
                      </div>
                      <div>
                        <label htmlFor="tx-returned" className="block text-xs font-medium text-stone-600 dark:text-stone-400">
                          Returned Qty (Optional)
                        </label>
                        <input
                          id="tx-returned"
                          type="number"
                          min="0"
                          step="any"
                          placeholder="0"
                          value={returnedQuantity}
                          onChange={(e) => setReturnedQuantity(e.target.value)}
                          className={`${inputBase} font-mono`}
                        />
                      </div>
                      <div>
                        <label htmlFor="tx-wastage" className="block text-xs font-medium text-stone-600 dark:text-stone-400">
                          Wastage Qty (Optional)
                        </label>
                        <input
                          id="tx-wastage"
                          type="number"
                          min="0"
                          step="any"
                          placeholder="0"
                          value={wastageQuantity}
                          onChange={(e) => setWastageQuantity(e.target.value)}
                          className={`${inputBase} font-mono`}
                        />
                      </div>
                    </div>
                  </div>
                )}

                <div>
                  <label htmlFor="tx-notes" className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                    Notes
                  </label>
                  <textarea
                    id="tx-notes"
                    rows={2}
                    placeholder="Inspection remarks, batch condition, or job details..."
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className={inputBase}
                  />
                </div>
              </>
            )}
          </div>

          {/* Footer */}
          <div className="flex items-center justify-end gap-3 border-t border-stone-200 bg-stone-50 px-5 py-3.5 sm:px-6 sm:py-4 dark:border-stone-800 dark:bg-[#171614]">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] sm:min-h-[38px] rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-200 dark:hover:bg-stone-800 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            {activeMaterials.length > 0 && (
              <button
                type="submit"
                className="min-h-[44px] sm:min-h-[38px] rounded-lg bg-[#9A5B25] px-5 py-2 text-sm font-medium text-white hover:bg-[#824B1D] transition-colors cursor-pointer"
              >
                Save Transaction
              </button>
            )}
          </div>
        </form>
      </div>

      <BarcodeScannerModal
        isOpen={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onSelectMaterial={(mat) => handleMaterialChange(mat.id)}
      />
    </div>
  );
};
