import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Clock,
  FileText,
  MoreVertical,
  RefreshCw,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { useInventory } from '../../context/InventoryContext';
import { mapTransactionTypeToSeries, useSettings } from '../../context/SettingsContext';
import {
  generateAdjustmentVoucherPdf,
  generateGrnPdf,
  generateReturnVoucherPdf,
  generateUsageVoucherPdf,
  generateWastageReportPdf,
} from '../../services/pdfDocuments';
import { formatCurrency, formatNumber } from '../../services/storage';
import { TRANSACTION_LABELS } from '../../services/transactions';
import { PdfGenerationResult, StockTransaction } from '../../types/inventory';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { PrintableReportData } from '../reports/PrintableReportSheet';
import { useReportExport } from '../reports/ReportExportContext';

interface TransactionTableProps {
  transactions: StockTransaction[];
  showMaterialColumn?: boolean;
  onSelectMaterial?: (materialId: string) => void;
}

export const TransactionTable: React.FC<TransactionTableProps> = ({
  transactions,
  showMaterialColumn = true,
  onSelectMaterial,
}) => {
  const {
    materials,
    categories,
    units,
    transactions: allTransactions,
    pendingQueue,
    conflicts,
    reverseTransaction,
    deleteTransaction,
  } = useInventory();
  const { workshopSettings, workshopBranding, allocateDocumentNumber } = useSettings();
  const { openPdfPreview } = useReportExport();
  const [reverseTarget, setReverseTarget] = useState<StockTransaction | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<StockTransaction | null>(null);
  const [reverseError, setReverseError] = useState<string | null>(null);
  const [openMenuTxId, setOpenMenuTxId] = useState<string | null>(null);
  const [menuCoords, setMenuCoords] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const menuTriggerRef = useRef<HTMLButtonElement | null>(null);
  const menuPopupRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!openMenuTxId) return;
    const onOutside = (e: MouseEvent | TouchEvent) => {
      const node = e.target as Node;
      if (menuTriggerRef.current?.contains(node) || menuPopupRef.current?.contains(node)) return;
      setOpenMenuTxId(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenuTxId(null);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('touchstart', onOutside);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('touchstart', onOutside);
      window.removeEventListener('keydown', onKey);
    };
  }, [openMenuTxId]);

  const toggleRowMenu = (e: React.MouseEvent<HTMLButtonElement>, txId: string) => {
    e.stopPropagation();
    if (openMenuTxId === txId) {
      setOpenMenuTxId(null);
      return;
    }
    menuTriggerRef.current = e.currentTarget;
    const rect = e.currentTarget.getBoundingClientRect();
    const menuWidth = 200;
    const estimatedHeight = 132;
    const left = Math.max(12, Math.min(window.innerWidth - menuWidth - 12, rect.right - menuWidth));
    const top =
      rect.bottom + estimatedHeight > window.innerHeight - 12
        ? Math.max(12, rect.top - estimatedHeight)
        : rect.bottom + 6;
    setMenuCoords({ top, left });
    setOpenMenuTxId(txId);
  };

  const txSyncStateMap = useMemo(() => {
    const map = new Map<string, 'pending' | 'conflict'>();
    for (const op of pendingQueue) {
      if (op.payload.kind === 'record_transaction') {
        map.set(op.payload.transaction.id, op.status === 'conflict' ? 'conflict' : 'pending');
      }
    }
    for (const op of conflicts) {
      if (op.payload.kind === 'record_transaction') {
        map.set(op.payload.transaction.id, 'conflict');
      }
    }
    return map;
  }, [conflicts, pendingQueue]);

  const buildPrintableSingleVoucher = (tx: StockTransaction, docNum: string): PrintableReportData => {
    const mat = materialMap.get(tx.materialId);
    const uCode = mat ? unitMap.get(mat.unitId)?.code ?? '' : '';
    return {
      title:
        tx.type === 'incoming'
          ? 'Goods Received Note (GRN)'
          : tx.type === 'usage'
          ? 'Material Usage Voucher'
          : tx.type === 'wastage'
          ? 'Workshop Wastage Voucher'
          : tx.type === 'adjustment'
          ? 'Stock Adjustment Voucher'
          : 'Material Return Voucher',
      documentNumber: docNum,
      subtitle: `Date: ${tx.transactionDate} · Work Order / Ref: ${tx.reference || '—'}`,
      kpis: [
        { label: 'Material', value: mat ? `${mat.materialCode} · ${mat.materialName}` : tx.materialId },
        { label: 'Department / Bay', value: tx.reasonOrDepartment || '—' },
        { label: 'Project / Party', value: tx.projectName || tx.counterparty || '—' },
        { label: 'Total Cost', value: formatCurrency(tx.totalValue, workshopSettings) },
      ],
      sections: [
        {
          headers:
            tx.type === 'usage'
              ? ['Voucher No', 'Material', 'Issued', 'Used', 'Returned', 'Wastage', 'Unit Cost', 'Total Cost']
              : ['Doc Ref', 'Material', 'Operation', 'Quantity', 'Previous', 'New Stock', 'Value'],
          rows: [
            tx.type === 'usage'
              ? [
                  docNum,
                  mat ? `${mat.materialCode} — ${mat.materialName}` : tx.materialId,
                  `${tx.issuedQuantity ?? tx.quantity} ${uCode}`.trim(),
                  `${tx.quantity} ${uCode}`.trim(),
                  `${tx.returnedQuantity ?? 0} ${uCode}`.trim(),
                  `${tx.wastageQuantity ?? 0} ${uCode}`.trim(),
                  formatCurrency(tx.unitCost, workshopSettings),
                  formatCurrency(tx.totalValue, workshopSettings),
                ]
              : [
                  docNum,
                  mat ? `${mat.materialCode} — ${mat.materialName}` : tx.materialId,
                  TRANSACTION_LABELS[tx.type],
                  `${tx.quantity} ${uCode}`.trim(),
                  tx.previousStock,
                  tx.newStock,
                  formatCurrency(tx.totalValue, workshopSettings),
                ],
          ],
        },
      ],
      preparedBy: tx.performedBy,
      approvedBy: tx.approvedBy,
    };
  };

  const handleDownloadTransactionPdf = async (tx: StockTransaction, preview = false) => {
    const docNum =
      tx.documentNumber?.trim() || (await allocateDocumentNumber(mapTransactionTypeToSeries(tx.type)));
    const ctx = {
      settings: workshopSettings,
      branding: workshopBranding,
      materials,
      categories,
      units,
      transactions: allTransactions,
    };
    let result: PdfGenerationResult;
    if (tx.type === 'incoming') {
      result = generateGrnPdf(ctx, { transactions: [tx], documentNumber: docNum, preview });
    } else if (tx.type === 'usage') {
      result = generateUsageVoucherPdf(ctx, { transactions: [tx], documentNumber: docNum, preview });
    } else if (tx.type === 'return_to_stock' || tx.type === 'return_to_supplier') {
      result = generateReturnVoucherPdf(ctx, { transactions: [tx], documentNumber: docNum, preview });
    } else if (tx.type === 'wastage') {
      result = generateWastageReportPdf(ctx, { transactions: [tx], documentNumber: docNum, preview });
    } else {
      result = generateAdjustmentVoucherPdf(ctx, { transactions: [tx], documentNumber: docNum, preview });
    }
    if (preview) {
      openPdfPreview(`Voucher Preview · ${docNum}`, result, buildPrintableSingleVoucher(tx, docNum));
    }
  };

  const materialMap = useMemo(() => new Map(materials.map((m) => [m.id, m])), [materials]);
  const unitMap = useMemo(() => new Map(units.map((u) => [u.id, u])), [units]);

  const handleConfirmReverse = () => {
    if (!reverseTarget) return;
    const res = reverseTransaction(reverseTarget.id);
    if (!res.ok) {
      setReverseError(res.error ?? 'Unable to reverse transaction.');
    } else {
      setReverseError(null);
    }
    setReverseTarget(null);
  };

  const handleConfirmDeleteTx = () => {
    if (!deleteTarget) return;
    deleteTransaction(deleteTarget.id);
    setDeleteTarget(null);
  };

  const renderTypeLabel = (tx: StockTransaction) => {
    const label = TRANSACTION_LABELS[tx.type];
    if (tx.type === 'incoming' || tx.type === 'return_to_stock') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
          <ArrowDownLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{label}</span>
        </span>
      );
    }
    if (tx.type === 'wastage') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700 dark:text-red-400 whitespace-nowrap">
          <Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{label}</span>
        </span>
      );
    }
    if (tx.type === 'adjustment') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400 whitespace-nowrap">
          <RefreshCw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{label}</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-700 dark:text-stone-300 whitespace-nowrap">
        <ArrowUpRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{label}</span>
      </span>
    );
  };

  return (
    <div className="space-y-3">
      {reverseError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
        >
          <span>{reverseError}</span>
          <button
            type="button"
            onClick={() => setReverseError(null)}
            className="text-xs font-medium underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Desktop Data Table */}
      <div className="hidden overflow-hidden rounded-xl border border-stone-200 bg-white dark:border-stone-800 dark:bg-[#1C1B19] lg:block">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-stone-200 bg-stone-50/80 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:border-stone-800 dark:bg-[#171614] dark:text-stone-400">
                <th className="px-4 py-3">TXN / Date</th>
                {showMaterialColumn && <th className="px-4 py-3">Material</th>}
                <th className="px-4 py-3">Operation</th>
                <th className="px-4 py-3">Reference &amp; Details</th>
                <th className="px-4 py-3 text-right">Qty Change</th>
                <th className="px-4 py-3 text-right">Stock Balance</th>
                <th className="px-4 py-3 text-right">Value</th>
                <th className="px-4 py-3">Recorded By</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 dark:divide-stone-800/80">
              {transactions.map((tx) => {
                const mat = materialMap.get(tx.materialId);
                const unitCode = mat ? unitMap.get(mat.unitId)?.code ?? '' : '';
                const deltaPrefix = tx.stockDelta > 0 ? '+' : '';
                const deltaColor =
                  tx.stockDelta > 0
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-red-700 dark:text-red-400';
                const txSyncState = txSyncStateMap.get(tx.id);

                return (
                  <tr key={tx.id} className="transition-colors hover:bg-stone-50/80 dark:hover:bg-[#23211E]">
                    <td className="px-4 py-3 align-top whitespace-nowrap">
                      <div className="font-mono text-xs font-semibold text-stone-800 dark:text-stone-200">
                        {tx.documentNumber || tx.id}
                      </div>
                      {tx.documentNumber && (
                        <div className="font-mono text-[10px] text-stone-400 dark:text-stone-500">
                          {tx.id}
                        </div>
                      )}
                      <div className="mt-0.5 font-mono text-[11px] text-stone-500 dark:text-stone-400 tabular-nums">
                        {tx.transactionDate}
                      </div>
                      {txSyncState && (
                        <div
                          className={`mt-1 inline-flex items-center gap-1 text-[10px] font-semibold ${
                            txSyncState === 'conflict'
                              ? 'text-red-600 dark:text-red-400'
                              : 'text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          {txSyncState === 'conflict' ? (
                            <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                          ) : (
                            <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                          )}
                          <span>{txSyncState === 'conflict' ? 'Sync Conflict' : 'Pending Sync'}</span>
                        </div>
                      )}
                    </td>

                    {showMaterialColumn && (
                      <td className="px-4 py-3 align-top max-w-[220px]">
                        {mat ? (
                          <button
                            type="button"
                            onClick={() => onSelectMaterial?.(mat.id)}
                            className="block w-full text-left cursor-pointer group"
                          >
                            <div className="font-mono text-xs font-semibold text-[#9A5B25] group-hover:underline dark:text-[#D48B4B]">
                              {mat.materialCode}
                            </div>
                            <div className="truncate text-xs font-medium text-stone-900 dark:text-stone-100">
                              {mat.materialName}
                            </div>
                          </button>
                        ) : (
                          <span className="text-xs text-stone-400">Deleted material ({tx.materialId})</span>
                        )}
                      </td>
                    )}

                    <td className="px-4 py-3 align-top">{renderTypeLabel(tx)}</td>

                    <td className="px-4 py-3 align-top max-w-[260px]">
                      <div className="text-xs font-medium text-stone-900 dark:text-stone-100">
                        {tx.reference || '—'}
                      </div>
                      <div className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
                        {[tx.reasonOrDepartment, tx.counterparty].filter(Boolean).join(' · ')}
                      </div>
                      {tx.notes && (
                        <div className="mt-1 text-[11px] text-stone-400 dark:text-stone-500 line-clamp-2">
                          {tx.notes}
                        </div>
                      )}
                    </td>

                    <td className={`px-4 py-3 align-top text-right font-mono text-xs font-semibold tabular-nums whitespace-nowrap ${deltaColor}`}>
                      {deltaPrefix}
                      {formatNumber(tx.stockDelta)} {unitCode}
                    </td>

                    <td className="px-4 py-3 align-top text-right font-mono text-xs text-stone-700 dark:text-stone-300 tabular-nums whitespace-nowrap">
                      {formatNumber(tx.previousStock)} → <strong>{formatNumber(tx.newStock)}</strong> {unitCode}
                    </td>

                    <td className="px-4 py-3 align-top text-right font-mono text-xs text-stone-800 dark:text-stone-200 tabular-nums whitespace-nowrap">
                      {formatCurrency(tx.totalValue)}
                    </td>

                    <td className="px-4 py-3 align-top text-xs text-stone-600 dark:text-stone-300 whitespace-nowrap">
                      {tx.performedBy || '—'}
                    </td>

                    <td className="px-4 py-3 align-top text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void handleDownloadTransactionPdf(tx, true)}
                          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-stone-500 hover:bg-stone-100 hover:text-[#9A5B25] dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-amber-400 cursor-pointer"
                          title="View, print, or download voucher PDF"
                          aria-label={`View voucher PDF for ${tx.documentNumber || tx.id}`}
                        >
                          <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Voucher</span>
                        </button>
                        <button
                          type="button"
                          onClick={(e) => toggleRowMenu(e, tx.id)}
                          aria-expanded={openMenuTxId === tx.id}
                          aria-haspopup="menu"
                          aria-label={`More options for ${tx.documentNumber || tx.id}`}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-md text-stone-500 hover:bg-stone-100 hover:text-stone-900 dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-100 cursor-pointer"
                        >
                          <MoreVertical className="h-4 w-4" aria-hidden="true" />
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

      {/* Mobile / Tablet Cards */}
      <div className="space-y-3 lg:hidden">
        {transactions.map((tx) => {
          const mat = materialMap.get(tx.materialId);
          const unitCode = mat ? unitMap.get(mat.unitId)?.code ?? '' : '';
          const deltaPrefix = tx.stockDelta > 0 ? '+' : '';
          const deltaColor =
            tx.stockDelta > 0
              ? 'text-emerald-700 dark:text-emerald-400'
              : 'text-red-700 dark:text-red-400';
          const txSyncState = txSyncStateMap.get(tx.id);

          return (
            <article
              key={tx.id}
              className="rounded-xl border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-[#1C1B19]"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500 dark:text-stone-400">
                    <span className="font-mono font-semibold text-stone-800 dark:text-stone-200">
                      {tx.documentNumber || tx.id}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">{tx.transactionDate}</span>
                    {txSyncState && (
                      <span
                        className={`inline-flex items-center gap-1 font-semibold ${
                          txSyncState === 'conflict'
                            ? 'text-red-600 dark:text-red-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {txSyncState === 'conflict' ? (
                          <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                        ) : (
                          <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                        )}
                        {txSyncState === 'conflict' ? 'Sync Conflict' : 'Pending Sync'}
                      </span>
                    )}
                  </div>
                  {showMaterialColumn && mat && (
                    <button
                      type="button"
                      onClick={() => onSelectMaterial?.(mat.id)}
                      className="mt-1 text-left cursor-pointer"
                    >
                      <div className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                        {mat.materialCode} · {mat.materialName}
                      </div>
                    </button>
                  )}
                </div>
                <div className={`font-mono text-sm font-semibold tabular-nums shrink-0 ${deltaColor}`}>
                  {deltaPrefix}
                  {formatNumber(tx.stockDelta)} {unitCode}
                </div>
              </div>

              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                {renderTypeLabel(tx)}
                <span className="font-mono text-stone-500 dark:text-stone-400 tabular-nums">
                  {formatNumber(tx.previousStock)} → {formatNumber(tx.newStock)} {unitCode} · {formatCurrency(tx.totalValue)}
                </span>
              </div>

              <div className="mt-2.5 border-t border-stone-100 pt-2.5 text-xs text-stone-600 dark:border-stone-800 dark:text-stone-300">
                <div className="font-medium text-stone-800 dark:text-stone-200">{tx.reference || '—'}</div>
                <div className="mt-0.5 text-stone-500 dark:text-stone-400">
                  {[tx.reasonOrDepartment, tx.counterparty, tx.performedBy ? `By ${tx.performedBy}` : '']
                    .filter(Boolean)
                    .join(' · ')}
                </div>
                {tx.notes && <p className="mt-1 text-[11px] text-stone-400 dark:text-stone-500">{tx.notes}</p>}
              </div>

              <div className="mt-3 flex justify-end gap-2 border-t border-stone-100 pt-2.5 dark:border-stone-800">
                <button
                  type="button"
                  onClick={() => void handleDownloadTransactionPdf(tx, true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:text-stone-200 dark:hover:bg-stone-800 cursor-pointer"
                >
                  <FileText className="h-3.5 w-3.5 text-[#9A5B25]" />
                  <span>Voucher PDF</span>
                </button>
                <button
                  type="button"
                  onClick={(e) => toggleRowMenu(e, tx.id)}
                  aria-expanded={openMenuTxId === tx.id}
                  aria-haspopup="menu"
                  aria-label={`More options for ${tx.documentNumber || tx.id}`}
                  className="inline-flex items-center justify-center rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:text-stone-200 dark:hover:bg-stone-800 cursor-pointer"
                >
                  <MoreVertical className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </article>
          );
        })}
      </div>

      {openMenuTxId &&
        typeof document !== 'undefined' &&
        (() => {
          const activeTx = transactions.find((t) => t.id === openMenuTxId);
          if (!activeTx) return null;
          return createPortal(
            <div
              ref={menuPopupRef}
              role="menu"
              style={{ top: `${menuCoords.top}px`, left: `${menuCoords.left}px` }}
              className="fixed z-[80] w-48 overflow-hidden rounded-xl border border-stone-200 bg-white p-1.5 shadow-xl dark:border-stone-700 dark:bg-[#1C1B19]"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpenMenuTxId(null);
                  void handleDownloadTransactionPdf(activeTx, true);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-stone-700 hover:bg-stone-100 dark:text-stone-200 dark:hover:bg-stone-800 cursor-pointer"
              >
                <FileText className="h-3.5 w-3.5 text-[#9A5B25]" aria-hidden="true" />
                <span>View Voucher PDF</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpenMenuTxId(null);
                  setReverseError(null);
                  setReverseTarget(activeTx);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-stone-700 hover:bg-stone-100 dark:text-stone-200 dark:hover:bg-stone-800 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
                <span>Reverse &amp; Restore Stock</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpenMenuTxId(null);
                  setDeleteTarget(activeTx);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/30 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Delete Entry</span>
              </button>
            </div>,
            document.body
          );
        })()}

      <ConfirmDialog
        isOpen={!!reverseTarget}
        tone="warning"
        title="Reverse Stock Transaction"
        message={
          reverseTarget
            ? `Reversing ${reverseTarget.id} will remove this entry and adjust the material's stock by ${
                reverseTarget.stockDelta > 0 ? `-${reverseTarget.stockDelta}` : `+${Math.abs(reverseTarget.stockDelta)}`
              }. Continue?`
            : ''
        }
        confirmLabel="Reverse Entry"
        onConfirm={handleConfirmReverse}
        onCancel={() => setReverseTarget(null)}
      />

      <ConfirmDialog
        isOpen={!!deleteTarget}
        tone="danger"
        title={
          deleteTarget?.type === 'usage'
            ? 'Delete Usage Entry & Restore Stock'
            : 'Delete Transaction Entry'
        }
        message={
          deleteTarget
            ? deleteTarget.type === 'usage'
              ? (() => {
                  const mat = materialMap.get(deleteTarget.materialId);
                  const uCode = mat ? unitMap.get(mat.unitId)?.code ?? '' : '';
                  const restoredQty = Math.round(Math.abs(deleteTarget.stockDelta) * 10000) / 10000;
                  return mat
                    ? `Delete usage entry ${deleteTarget.documentNumber || deleteTarget.id}? ${formatNumber(restoredQty)}${uCode ? ` ${uCode}` : ''} will be added back to ${mat.materialName}'s available stock.`
                    : `Delete usage entry ${deleteTarget.documentNumber || deleteTarget.id}?`;
                })()
              : `Delete transaction ${deleteTarget.documentNumber || deleteTarget.id}? Current material stock balances will not be altered.`
            : ''
        }
        confirmLabel="Delete"
        cancelLabel="Cancel"
        confirmDelaySeconds={3}
        onConfirm={handleConfirmDeleteTx}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
