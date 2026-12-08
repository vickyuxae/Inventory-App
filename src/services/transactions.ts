import {
  ActivityActionType,
  CreateTransactionInput,
  Material,
  StockTransaction,
  TransactionType,
} from '../types/inventory';
import { generateNextTransactionId } from './storage';

export const TRANSACTION_LABELS: Record<TransactionType, string> = {
  incoming: 'Incoming Stock',
  usage: 'Daily Usage',
  return_to_stock: 'Return to Stock',
  return_to_supplier: 'Return to Supplier',
  wastage: 'Wastage',
  adjustment: 'Stock Adjustment',
};

export const TRANSACTION_ACTIVITY_ACTION: Record<TransactionType, ActivityActionType> = {
  incoming: 'received',
  usage: 'issued',
  return_to_stock: 'returned',
  return_to_supplier: 'returned',
  wastage: 'wasted',
  adjustment: 'adjusted',
};

function roundStock(val: number): number {
  return Math.round(val * 10000) / 10000;
}

export type TransactionResult =
  | {
      ok: true;
      transaction: StockTransaction;
      updatedMaterial: Material;
    }
  | {
      ok: false;
      error: string;
    };

export function executeStockTransaction(
  materials: Material[],
  transactions: StockTransaction[],
  input: CreateTransactionInput,
  nowIso: string = new Date().toISOString(),
  options?: { allowNegativeStock?: boolean }
): TransactionResult {
  const allowNegativeStock = Boolean(options?.allowNegativeStock);
  const material = materials.find((m) => m.id === input.materialId);
  if (!material) {
    return { ok: false, error: 'Selected material could not be found.' };
  }

  if (material.status !== 'Active') {
    return {
      ok: false,
      error: 'Archived materials cannot have stock movements. Restore the material first.',
    };
  }

  if (!Number.isFinite(input.quantity)) {
    return { ok: false, error: 'Please enter a valid numeric quantity.' };
  }

  let stockDelta = 0;
  let magnitude = input.quantity;

  if (input.type === 'incoming' || input.type === 'return_to_stock') {
    if (input.quantity <= 0) {
      return { ok: false, error: 'Quantity must be greater than 0.' };
    }
    stockDelta = roundStock(input.quantity);
    magnitude = stockDelta;
  } else if (
    input.type === 'usage' ||
    input.type === 'return_to_supplier' ||
    input.type === 'wastage'
  ) {
    if (input.quantity <= 0) {
      return { ok: false, error: 'Quantity must be greater than 0.' };
    }
    if (!allowNegativeStock && input.quantity > material.currentStock) {
      return {
        ok: false,
        error: `Insufficient stock. Available: ${material.currentStock}, requested: ${input.quantity}.`,
      };
    }
    stockDelta = roundStock(-input.quantity);
    magnitude = roundStock(input.quantity);
  } else if (input.type === 'adjustment') {
    const mode = input.adjustmentDirection ?? 'increase';
    if (mode === 'set') {
      if (!allowNegativeStock && input.quantity < 0) {
        return { ok: false, error: 'Counted stock cannot be negative.' };
      }
      stockDelta = roundStock(input.quantity - material.currentStock);
      if (stockDelta === 0) {
        return {
          ok: false,
          error: 'Counted stock matches current stock. No adjustment is required.',
        };
      }
      magnitude = Math.abs(stockDelta);
    } else if (mode === 'increase') {
      if (input.quantity <= 0) {
        return { ok: false, error: 'Adjustment quantity must be greater than 0.' };
      }
      stockDelta = roundStock(input.quantity);
      magnitude = stockDelta;
    } else {
      if (input.quantity <= 0) {
        return { ok: false, error: 'Adjustment quantity must be greater than 0.' };
      }
      if (!allowNegativeStock && input.quantity > material.currentStock) {
        return {
          ok: false,
          error: `Cannot decrease by ${input.quantity}. Current stock is only ${material.currentStock}.`,
        };
      }
      stockDelta = roundStock(-input.quantity);
      magnitude = roundStock(input.quantity);
    }
  }

  const previousStock = material.currentStock;
  const newStock = roundStock(previousStock + stockDelta);
  if (!allowNegativeStock && newStock < 0) {
    return { ok: false, error: 'Resulting stock cannot be negative.' };
  }

  const unitCost =
    input.unitCost !== undefined && Number.isFinite(input.unitCost) && input.unitCost >= 0
      ? input.unitCost
      : material.purchasePrice;

  const totalValue = Math.round(magnitude * unitCost * 100) / 100;

  const transaction: StockTransaction = {
    id: generateNextTransactionId(transactions),
    ...(input.documentNumber ? { documentNumber: input.documentNumber.trim() } : {}),
    materialId: material.id,
    type: input.type,
    quantity: magnitude,
    stockDelta,
    previousStock,
    newStock,
    unitCost,
    totalValue,
    reference: input.reference.trim(),
    reasonOrDepartment: input.reasonOrDepartment.trim(),
    counterparty: input.counterparty.trim(),
    performedBy: input.performedBy.trim(),
    transactionDate: input.transactionDate,
    notes: input.notes.trim(),
    ...(input.projectName?.trim() ? { projectName: input.projectName.trim().slice(0, 160) } : {}),
    ...(input.purchaseOrderId?.trim() ? { purchaseOrderId: input.purchaseOrderId.trim().slice(0, 128) } : {}),
    ...(input.issuedQuantity !== undefined && Number.isFinite(input.issuedQuantity) && input.issuedQuantity >= 0
      ? { issuedQuantity: roundStock(input.issuedQuantity) }
      : {}),
    ...(input.returnedQuantity !== undefined && Number.isFinite(input.returnedQuantity) && input.returnedQuantity >= 0
      ? { returnedQuantity: roundStock(input.returnedQuantity) }
      : {}),
    ...(input.wastageQuantity !== undefined && Number.isFinite(input.wastageQuantity) && input.wastageQuantity >= 0
      ? { wastageQuantity: roundStock(input.wastageQuantity) }
      : {}),
    ...(input.approvedBy?.trim() ? { approvedBy: input.approvedBy.trim().slice(0, 120) } : {}),
    createdAt: nowIso,
  };

  const updatedMaterial: Material = {
    ...material,
    currentStock: newStock,
    purchasePrice:
      input.type === 'incoming' && input.updateMaterialPrice && unitCost >= 0
        ? unitCost
        : material.purchasePrice,
    updatedAt: nowIso,
  };

  return {
    ok: true,
    transaction,
    updatedMaterial,
  };
}

export type ReverseTransactionResult =
  | {
      ok: true;
      updatedMaterial: Material;
      removedTransaction: StockTransaction;
    }
  | {
      ok: false;
      error: string;
    };

export function reverseStockTransaction(
  materials: Material[],
  transactions: StockTransaction[],
  transactionId: string,
  nowIso: string = new Date().toISOString()
): ReverseTransactionResult {
  const target = transactions.find((t) => t.id === transactionId);
  if (!target) {
    return { ok: false, error: 'Transaction record not found.' };
  }

  const material = materials.find((m) => m.id === target.materialId);
  if (!material) {
    return { ok: false, error: 'Associated material record no longer exists.' };
  }

  const revertedStock = roundStock(material.currentStock - target.stockDelta);
  if (revertedStock < 0) {
    return {
      ok: false,
      error: `Cannot reverse ${target.id} because doing so would make ${material.materialCode} stock negative (${revertedStock}).`,
    };
  }

  return {
    ok: true,
    removedTransaction: target,
    updatedMaterial: {
      ...material,
      currentStock: revertedStock,
      updatedAt: nowIso,
    },
  };
}
