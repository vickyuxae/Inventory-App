import React, { useMemo, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  ArrowDownLeft,
  ArrowLeft,
  Clock,
  ClipboardCheck,
  FileDown,
  Hammer,
  Pencil,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { useInventory } from '../../context/InventoryContext';
import { useSettings } from '../../context/SettingsContext';
import { generateIndividualMaterialPdf } from '../../services/pdfDocuments';
import {
  formatCurrency,
  formatDateTime,
  formatNumber,
  getStockHealth,
} from '../../services/storage';
import { Material } from '../../types/inventory';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { EmptyState } from '../common/EmptyState';
import { RecordStatusIndicator, StockHealthIndicator } from '../common/StatusText';
import { OperationModalMode, StockTransactionModal } from '../operations/StockTransactionModal';
import { TransactionTable } from '../operations/TransactionTable';
import { useReportExport } from '../reports/ReportExportContext';

interface MaterialDetailViewProps {
  materialId: string;
  onBack: () => void;
  onEdit: (material: Material) => void;
}

export const MaterialDetailView: React.FC<MaterialDetailViewProps> = ({
  materialId,
  onBack,
  onEdit,
}) => {
  const { materials, categories, units, transactions, toggleArchiveMaterial, deleteMaterial } = useInventory();
  const { workshopSettings, workshopBranding, allocateDocumentNumber } = useSettings();
  const { openPdfPreview } = useReportExport();
  const [confirmMode, setConfirmMode] = useState<'archive' | 'delete' | null>(null);
  const [txModalMode, setTxModalMode] = useState<OperationModalMode | null>(null);
  const [txTypeFilter, setTxTypeFilter] = useState<'all' | 'incoming' | 'usage' | 'returns' | 'wastage' | 'adjustment'>('all');

  const material = useMemo(
    () => materials.find((m) => m.id === materialId) ?? null,
    [materials, materialId]
  );

  const materialTransactions = useMemo(() => {
    return transactions.filter((tx) => {
      if (tx.materialId !== materialId) return false;
      if (txTypeFilter === 'all') return true;
      if (txTypeFilter === 'returns') {
        return tx.type === 'return_to_stock' || tx.type === 'return_to_supplier';
      }
      return tx.type === txTypeFilter;
    });
  }, [transactions, materialId, txTypeFilter]);

  const totalMaterialTxCount = useMemo(
    () => transactions.filter((tx) => tx.materialId === materialId).length,
    [transactions, materialId]
  );

  if (!material) {
    return (
      <div className="rounded-xl border border-stone-200 bg-white p-8 text-center dark:border-stone-800 dark:bg-[#1C1B19]">
        <h2 className="text-lg font-semibold text-stone-900 dark:text-stone-100">Material not found</h2>
        <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
          This material record may have been removed.
        </p>
        <button
          type="button"
          onClick={onBack}
          className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#9A5B25] px-4 py-2 text-sm font-medium text-white hover:bg-[#824B1D] transition-colors cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to Materials</span>
        </button>
      </div>
    );
  }

  const category = categories.find((c) => c.id === material.categoryId);
  const unit = units.find((u) => u.id === material.unitId);
  const unitCode = unit?.code ?? '';
  const stockHealth = getStockHealth(material);
  const totalValue = material.currentStock * material.purchasePrice;

  const progressRatio =
    material.maximumStock > 0
      ? Math.min(100, Math.round((material.currentStock / material.maximumStock) * 100))
      : 0;

  const handleConfirm = () => {
    if (confirmMode === 'archive') {
      toggleArchiveMaterial(material.id);
      setConfirmMode(null);
    } else if (confirmMode === 'delete') {
      deleteMaterial(material.id);
      setConfirmMode(null);
      onBack();
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Navigation & Actions */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100 cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Back to Materials Inventory</span>
          </button>

          <div className="mt-2 flex flex-wrap items-center gap-2.5 text-xs text-stone-500 dark:text-stone-400">
            <span className="font-mono font-semibold text-[#9A5B25] dark:text-[#D48B4B]">
              {material.materialCode}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">{material.id}</span>
            <span aria-hidden="true">·</span>
            <RecordStatusIndicator status={material.status} />
          </div>

          <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-stone-900 dark:text-stone-100">
            {material.materialName}
          </h1>
          <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
            {[category?.name, material.subcategory].filter(Boolean).join(' · ') || 'Uncategorized'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              void (async () => {
                const docNum = await allocateDocumentNumber('material');
                const res = generateIndividualMaterialPdf(
                  {
                    settings: workshopSettings,
                    branding: workshopBranding,
                    materials,
                    categories,
                    units,
                    transactions,
                  },
                  {
                    material,
                    documentNumber: docNum,
                    preview: true,
                  }
                );
                openPdfPreview(`${material.materialCode} · Material Specification`, res);
              })();
            }}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 text-xs font-medium text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-200 dark:hover:bg-stone-800 transition-colors cursor-pointer whitespace-nowrap"
          >
            <FileDown className="h-3.5 w-3.5 text-[#9A5B25] dark:text-[#D48B4B]" aria-hidden="true" />
            <span>Export PDF</span>
          </button>
          {material.status === 'Active' && (
            <button
              type="button"
              onClick={() => setTxModalMode('usage')}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3.5 text-xs font-semibold text-stone-800 hover:bg-stone-50 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Hammer className="h-3.5 w-3.5 text-[#9A5B25] dark:text-[#D48B4B]" aria-hidden="true" />
              <span>Record usage</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onEdit(material)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#9A5B25] px-4 text-xs font-semibold text-white hover:bg-[#824B1D] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Edit Material</span>
          </button>
          <button
            type="button"
            onClick={() => setConfirmMode('archive')}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 text-xs font-medium text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-200 dark:hover:bg-stone-800 transition-colors cursor-pointer whitespace-nowrap"
          >
            {material.status === 'Active' ? (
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
          <button
            type="button"
            onClick={() => setConfirmMode('delete')}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 text-xs font-medium text-red-600 hover:bg-red-50 dark:border-red-900/60 dark:bg-[#252320] dark:text-red-400 dark:hover:bg-red-950/30 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Delete</span>
          </button>
        </div>
      </div>

      {/* Key Stock & Pricing Overview Strip */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-[#1C1B19]">
          <div className="text-[11px] font-medium uppercase tracking-wider text-stone-500 dark:text-stone-400">
            Current Stock
          </div>
          <div className="mt-2 font-mono text-2xl font-bold tracking-tight text-stone-900 dark:text-stone-100 tabular-nums">
            {formatNumber(material.currentStock)} <span className="text-sm font-normal text-stone-500">{unitCode}</span>
          </div>
          <div className="mt-3">
            <div className="h-1.5 w-full overflow-hidden rounded-sm bg-stone-100 dark:bg-stone-800">
              <div
                className={`h-full rounded-sm ${
                  stockHealth === 'Out of Stock'
                    ? 'bg-red-600'
                    : stockHealth === 'Low Stock'
                    ? 'bg-amber-600'
                    : 'bg-emerald-600'
                }`}
                style={{ width: `${progressRatio}%` }}
              />
            </div>
            <div className="mt-1.5 text-[11px] text-stone-400 dark:text-stone-500 tabular-nums">
              {progressRatio}% of {formatNumber(material.maximumStock)} {unitCode} capacity
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-[#1C1B19]">
          <div className="text-[11px] font-medium uppercase tracking-wider text-stone-500 dark:text-stone-400">
            Purchase Price
          </div>
          <div className="mt-2 font-mono text-2xl font-bold tracking-tight text-stone-900 dark:text-stone-100 tabular-nums">
            {formatCurrency(material.purchasePrice)}
          </div>
          <div className="mt-2 text-xs text-stone-500 dark:text-stone-400 tabular-nums">
            Total value: <strong className="font-mono text-stone-800 dark:text-stone-200">{formatCurrency(totalValue)}</strong>
          </div>
        </div>

        <div className="rounded-xl border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-[#1C1B19]">
          <div className="text-[11px] font-medium uppercase tracking-wider text-stone-500 dark:text-stone-400">
            Minimum Stock Threshold
          </div>
          <div className="mt-2 font-mono text-2xl font-bold tracking-tight text-stone-900 dark:text-stone-100 tabular-nums">
            {formatNumber(material.minimumStock)} <span className="text-sm font-normal text-stone-500">{unitCode}</span>
          </div>
          <div className="mt-2 text-xs text-stone-500 dark:text-stone-400 tabular-nums">
            Max capacity: {formatNumber(material.maximumStock)} {unitCode}
          </div>
        </div>

        <div className="rounded-xl border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-[#1C1B19]">
          <div className="text-[11px] font-medium uppercase tracking-wider text-stone-500 dark:text-stone-400">
            Stock Status
          </div>
          <div className="mt-3">
            <StockHealthIndicator health={stockHealth} />
          </div>
          <p className="mt-2.5 text-xs text-stone-500 dark:text-stone-400">
            {stockHealth === 'Out of Stock'
              ? 'Zero units remaining in workshop storage.'
              : stockHealth === 'Low Stock'
              ? 'At or below minimum threshold. Reorder recommended.'
              : 'Stock level is above the minimum threshold.'}
          </p>
        </div>
      </section>

      {/* Detailed Material Information Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <section className="rounded-xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#1C1B19] lg:col-span-2">
          <h2 className="text-base font-semibold text-stone-900 dark:text-stone-100">Material Information</h2>

          <dl className="mt-4 grid grid-cols-1 gap-x-6 gap-y-4 border-t border-stone-100 pt-4 text-sm sm:grid-cols-2 dark:border-stone-800">
            <div>
              <dt className="text-xs text-stone-500 dark:text-stone-400">Material ID</dt>
              <dd className="mt-1 font-mono font-medium text-stone-900 dark:text-stone-100">{material.id}</dd>
            </div>
            <div>
              <dt className="text-xs text-stone-500 dark:text-stone-400">Material Code</dt>
              <dd className="mt-1 font-mono font-medium text-stone-900 dark:text-stone-100">{material.materialCode}</dd>
            </div>
            <div>
              <dt className="text-xs text-stone-500 dark:text-stone-400">Category</dt>
              <dd className="mt-1 font-medium text-stone-900 dark:text-stone-100">{category?.name ?? 'Uncategorized'}</dd>
            </div>
            <div>
              <dt className="text-xs text-stone-500 dark:text-stone-400">Subcategory</dt>
              <dd className="mt-1 text-stone-900 dark:text-stone-100">{material.subcategory || '—'}</dd>
            </div>
            <div>
              <dt className="text-xs text-stone-500 dark:text-stone-400">Brand</dt>
              <dd className="mt-1 text-stone-900 dark:text-stone-100">{material.brand || '—'}</dd>
            </div>
            <div>
              <dt className="text-xs text-stone-500 dark:text-stone-400">Material Grade</dt>
              <dd className="mt-1 text-stone-900 dark:text-stone-100">{material.materialGrade || '—'}</dd>
            </div>
            <div>
              <dt className="text-xs text-stone-500 dark:text-stone-400">Unit of Measurement</dt>
              <dd className="mt-1 text-stone-900 dark:text-stone-100">
                {unit ? `${unit.code} (${unit.name})` : '—'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-stone-500 dark:text-stone-400">Color / Finish</dt>
              <dd className="mt-1 text-stone-900 dark:text-stone-100">{material.color || '—'}</dd>
            </div>
          </dl>

          {/* Physical Dimensions */}
          <h3 className="mt-6 text-xs font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
            Dimensions
          </h3>
          <dl className="mt-3 grid grid-cols-3 gap-4 border-t border-stone-100 pt-4 text-sm dark:border-stone-800">
            <div>
              <dt className="text-xs text-stone-500 dark:text-stone-400">Thickness</dt>
              <dd className="mt-1 font-mono text-stone-900 dark:text-stone-100">{material.thickness || '—'}</dd>
            </div>
            <div>
              <dt className="text-xs text-stone-500 dark:text-stone-400">Length</dt>
              <dd className="mt-1 font-mono text-stone-900 dark:text-stone-100">{material.length || '—'}</dd>
            </div>
            <div>
              <dt className="text-xs text-stone-500 dark:text-stone-400">Width</dt>
              <dd className="mt-1 font-mono text-stone-900 dark:text-stone-100">{material.width || '—'}</dd>
            </div>
          </dl>

          {/* Description & Notes */}
          <div className="mt-6 space-y-4 border-t border-stone-100 pt-4 dark:border-stone-800">
            <div>
              <h3 className="text-xs font-medium text-stone-500 dark:text-stone-400">Description</h3>
              <p className="mt-1 text-sm leading-relaxed text-stone-700 dark:text-stone-300">
                {material.description || 'No description provided.'}
              </p>
            </div>
            <div>
              <h3 className="text-xs font-medium text-stone-500 dark:text-stone-400">Workshop Notes</h3>
              <p className="mt-1 text-sm leading-relaxed text-stone-700 dark:text-stone-300">
                {material.notes || 'No handling or workshop notes recorded.'}
              </p>
            </div>
          </div>
        </section>

        {/* Storage, Supply & Timestamps */}
        <section className="rounded-xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#1C1B19]">
          <h2 className="text-base font-semibold text-stone-900 dark:text-stone-100">Storage &amp; Supply</h2>
          <dl className="mt-4 space-y-4 border-t border-stone-100 pt-4 text-sm dark:border-stone-800">
            <div>
              <dt className="text-xs text-stone-500 dark:text-stone-400">Storage Location</dt>
              <dd className="mt-1 font-medium text-stone-900 dark:text-stone-100">
                {material.storageLocation || 'Unassigned'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-stone-500 dark:text-stone-400">Primary Supplier</dt>
              <dd className="mt-1 font-medium text-stone-900 dark:text-stone-100">
                {material.supplier || 'Unassigned'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-stone-500 dark:text-stone-400">Record Created</dt>
              <dd className="mt-1 font-mono text-xs text-stone-700 dark:text-stone-300 tabular-nums">
                {formatDateTime(material.createdAt)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-stone-500 dark:text-stone-400">Last Updated</dt>
              <dd className="mt-1 font-mono text-xs text-stone-700 dark:text-stone-300 tabular-nums">
                {formatDateTime(material.updatedAt)}
              </dd>
            </div>
          </dl>
        </section>
      </div>

      {/* Live Transaction History (Phase 2) */}
      <section className="space-y-4">
        <div className="flex flex-col gap-4 rounded-xl border border-stone-200 bg-white p-5 dark:border-stone-800 dark:bg-[#1C1B19]">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-semibold text-stone-900 dark:text-stone-100">
                Transaction History
              </h2>
              <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
                Stock movements, job issues, returns, wastage, and count adjustments for{' '}
                <span className="font-mono font-medium text-stone-700 dark:text-stone-300">
                  {material.materialCode}
                </span>
              </p>
            </div>

            {material.status === 'Active' && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setTxModalMode('incoming')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#9A5B25] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#824B1D] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <ArrowDownLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Incoming</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTxModalMode('usage')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-200 dark:hover:bg-stone-800 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Hammer className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Usage</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTxModalMode('returns')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-200 dark:hover:bg-stone-800 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Return</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTxModalMode('wastage')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-200 dark:hover:bg-stone-800 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Wastage</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTxModalMode('adjustments')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-200 dark:hover:bg-stone-800 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Adjust</span>
                </button>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-stone-100 pt-3 dark:border-stone-800">
            <div className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-stone-100 p-1 dark:bg-[#252320]" role="tablist" aria-label="Filter material transactions">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'incoming', label: 'Incoming' },
                  { id: 'usage', label: 'Usage' },
                  { id: 'returns', label: 'Returns' },
                  { id: 'wastage', label: 'Wastage' },
                  { id: 'adjustment', label: 'Adjustments' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={txTypeFilter === tab.id}
                  onClick={() => setTxTypeFilter(tab.id)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    txTypeFilter === tab.id
                      ? 'bg-white text-stone-900 shadow-sm dark:bg-[#1C1B19] dark:text-stone-100'
                      : 'text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <span className="text-xs text-stone-500 dark:text-stone-400 tabular-nums">
              {materialTransactions.length} of {totalMaterialTxCount} entries
            </span>
          </div>
        </div>

        {totalMaterialTxCount === 0 ? (
          <EmptyState
            icon={Clock}
            title="No stock movements recorded for this material"
            description="Record incoming deliveries, daily workshop usage, returns, wastage, or stock adjustments to build a full audit trail."
            actionLabel={material.status === 'Active' ? 'Record Incoming Stock' : undefined}
            onAction={material.status === 'Active' ? () => setTxModalMode('incoming') : undefined}
          />
        ) : materialTransactions.length === 0 ? (
          <EmptyState
            icon={Clock}
            title="No matching transactions"
            description="No entries of the selected operation type exist for this material."
            actionLabel="Show All Transactions"
            onAction={() => setTxTypeFilter('all')}
          />
        ) : (
          <TransactionTable transactions={materialTransactions} showMaterialColumn={false} />
        )}
      </section>

      <StockTransactionModal
        isOpen={!!txModalMode}
        mode={txModalMode ?? 'incoming'}
        defaultMaterialId={material.id}
        onClose={() => setTxModalMode(null)}
      />

      <ConfirmDialog
        isOpen={!!confirmMode}
        tone={confirmMode === 'delete' ? 'danger' : 'warning'}
        title={
          confirmMode === 'delete'
            ? 'Delete Material Permanently'
            : material.status === 'Active'
            ? 'Archive Material'
            : 'Restore Material'
        }
        message={
          confirmMode === 'delete'
            ? `Are you sure you want to permanently delete "${material.materialName}" (${material.materialCode})?`
            : material.status === 'Active'
            ? `Archive "${material.materialName}"? You can restore it anytime from the Archived tab.`
            : `Restore "${material.materialName}" back to Active workshop inventory?`
        }
        confirmLabel={
          confirmMode === 'delete'
            ? 'Delete Material'
            : material.status === 'Active'
            ? 'Archive'
            : 'Restore'
        }
        onConfirm={handleConfirm}
        onCancel={() => setConfirmMode(null)}
      />
    </div>
  );
};
