import {
  ActivityLog,
  Category,
  Craftsman,
  CraftsmanMaterialLog,
  CraftsmanProject,
  CreateTransactionInput,
  InventoryExportBundle,
  InventorySnapshotData,
  Material,
  PurchaseOrder,
  StockTransaction,
  UnitOfMeasurement,
} from '../types/inventory';
import { executeStockTransaction } from './transactions';

export interface ImportValidationResult {
  ok: boolean;
  error?: string;
  bundle?: InventoryExportBundle;
}

export interface ImportMergePlan {
  newCategories: Category[];
  skippedCategories: number;
  newUnits: UnitOfMeasurement[];
  skippedUnits: number;
  newMaterials: Material[];
  skippedMaterials: Array<{ material: Material; reason: string }>;
  newTransactions: StockTransaction[];
  skippedTransactions: number;
  newActivities: ActivityLog[];
  skippedActivities: number;
  newPurchaseOrders: PurchaseOrder[];
  skippedPurchaseOrders: number;
  newCraftsmen: Craftsman[];
  skippedCraftsmen: number;
  newCraftsmanProjects: CraftsmanProject[];
  skippedCraftsmanProjects: number;
  newCraftsmanMaterialLogs: CraftsmanMaterialLog[];
  skippedCraftsmanMaterialLogs: number;
  merged: InventorySnapshotData;
}

export function isValidFirestoreId(id: unknown): id is string {
  return typeof id === 'string' && id.length >= 1 && id.length <= 128 && /^[a-zA-Z0-9_-]+$/.test(id);
}

export function slugifySupplierId(name: string): string {
  const cleaned = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return cleaned ? `sup-${cleaned}` : 'sup-unknown';
}

export function normalizeMaterialForCloud(m: Material): Material {
  const minStock = Math.max(0, Number(m.minimumStock) || 0);
  const maxStock = Math.max(minStock, Number(m.maximumStock) || 0);
  return {
    ...m,
    materialCode: m.materialCode.trim().toUpperCase().slice(0, 64),
    materialName: m.materialName.trim().slice(0, 200),
    currentStock: Math.max(0, Number(m.currentStock) || 0),
    purchasePrice: Math.max(0, Number(m.purchasePrice) || 0),
    minimumStock: minStock,
    maximumStock: maxStock,
    subcategory: (m.subcategory ?? '').slice(0, 120),
    description: (m.description ?? '').slice(0, 2000),
    brand: (m.brand ?? '').slice(0, 120),
    materialGrade: (m.materialGrade ?? '').slice(0, 120),
    thickness: (m.thickness ?? '').slice(0, 64),
    length: (m.length ?? '').slice(0, 64),
    width: (m.width ?? '').slice(0, 64),
    color: (m.color ?? '').slice(0, 120),
    storageLocation: (m.storageLocation ?? '').slice(0, 200),
    supplier: (m.supplier ?? '').slice(0, 200),
    notes: (m.notes ?? '').slice(0, 2000),
    status: m.status === 'Archived' ? 'Archived' : 'Active',
  };
}

export function validateExportBundle(raw: unknown): ImportValidationResult {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Invalid JSON file format. Expected an inventory export object.' };
  }

  const obj = raw as Record<string, unknown>;
  const dataCandidate =
    obj.data && typeof obj.data === 'object' ? (obj.data as Record<string, unknown>) : obj;

  const materialsRaw = dataCandidate.materials;
  const categoriesRaw = dataCandidate.categories;
  const unitsRaw = dataCandidate.units;
  const transactionsRaw = dataCandidate.transactions ?? [];
  const activitiesRaw = dataCandidate.activities ?? [];
  const purchaseOrdersRaw = dataCandidate.purchaseOrders ?? [];
  const craftsmenRaw = dataCandidate.craftsmen ?? [];
  const craftsmanProjectsRaw = dataCandidate.craftsmanProjects ?? [];
  const craftsmanMaterialLogsRaw = dataCandidate.craftsmanMaterialLogs ?? [];

  if (!Array.isArray(materialsRaw) || !Array.isArray(categoriesRaw) || !Array.isArray(unitsRaw)) {
    return {
      ok: false,
      error: 'Missing required arrays: materials, categories, and units must be present.',
    };
  }
  if (!Array.isArray(transactionsRaw) || !Array.isArray(activitiesRaw)) {
    return {
      ok: false,
      error: 'Invalid transactions or activities format in import file.',
    };
  }

  for (const cat of categoriesRaw) {
    if (!cat || typeof cat !== 'object' || !isValidFirestoreId((cat as Category).id) || !(cat as Category).name) {
      return { ok: false, error: 'One or more category records have invalid IDs or missing names.' };
    }
  }

  for (const unit of unitsRaw) {
    if (
      !unit ||
      typeof unit !== 'object' ||
      !isValidFirestoreId((unit as UnitOfMeasurement).id) ||
      !(unit as UnitOfMeasurement).code ||
      !(unit as UnitOfMeasurement).name
    ) {
      return { ok: false, error: 'One or more unit records have invalid IDs, codes, or names.' };
    }
  }

  for (const mat of materialsRaw) {
    const m = mat as Material;
    if (
      !mat ||
      typeof mat !== 'object' ||
      !isValidFirestoreId(m.id) ||
      typeof m.materialCode !== 'string' ||
      !m.materialCode.trim() ||
      typeof m.materialName !== 'string' ||
      !m.materialName.trim() ||
      !isValidFirestoreId(m.categoryId) ||
      !isValidFirestoreId(m.unitId)
    ) {
      return {
        ok: false,
        error: 'One or more material records are missing valid IDs, codes, names, categoryId, or unitId.',
      };
    }
    if (Number(m.currentStock) < 0 || Number(m.purchasePrice) < 0 || Number(m.minimumStock) < 0) {
      return {
        ok: false,
        error: `Material ${m.materialCode} has negative stock, price, or minimum stock values.`,
      };
    }
  }

  for (const tx of transactionsRaw) {
    const t = tx as StockTransaction;
    if (
      !tx ||
      typeof tx !== 'object' ||
      !isValidFirestoreId(t.id) ||
      !isValidFirestoreId(t.materialId) ||
      typeof t.quantity !== 'number' ||
      t.quantity <= 0 ||
      typeof t.stockDelta !== 'number' ||
      t.stockDelta === 0
    ) {
      return {
        ok: false,
        error: 'One or more stock transaction records are invalid.',
      };
    }
  }

  const normalizedMaterials = (materialsRaw as Material[]).map(normalizeMaterialForCloud);

  const bundle: InventoryExportBundle = {
    schemaVersion: 1,
    appName: 'TimberStock',
    exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
    data: {
      materials: normalizedMaterials,
      categories: categoriesRaw as Category[],
      units: unitsRaw as UnitOfMeasurement[],
      transactions: transactionsRaw as StockTransaction[],
      activities: activitiesRaw as ActivityLog[],
      purchaseOrders: Array.isArray(purchaseOrdersRaw) ? (purchaseOrdersRaw as PurchaseOrder[]) : [],
      craftsmen: Array.isArray(craftsmenRaw) ? (craftsmenRaw as Craftsman[]) : [],
      craftsmanProjects: Array.isArray(craftsmanProjectsRaw)
        ? (craftsmanProjectsRaw as CraftsmanProject[])
        : [],
      craftsmanMaterialLogs: Array.isArray(craftsmanMaterialLogsRaw)
        ? (craftsmanMaterialLogsRaw as CraftsmanMaterialLog[])
        : [],
    },
    ...(obj.workshopSettings && typeof obj.workshopSettings === 'object'
      ? { workshopSettings: obj.workshopSettings as InventoryExportBundle['workshopSettings'] }
      : {}),
    ...(obj.workshopBranding && typeof obj.workshopBranding === 'object'
      ? { workshopBranding: obj.workshopBranding as InventoryExportBundle['workshopBranding'] }
      : {}),
    ...(Array.isArray(obj.teamMembers)
      ? { teamMembers: obj.teamMembers as InventoryExportBundle['teamMembers'] }
      : {}),
  };

  return { ok: true, bundle };
}

/**
 * Plans a safe, non-overwriting merge of imported/migrated inventory data against current records.
 * Existing IDs and duplicate material codes are never silently overwritten.
 */
export function planNonOverwritingImport(
  current: InventorySnapshotData,
  incoming: InventorySnapshotData
): ImportMergePlan {
  const existingCatIds = new Set(current.categories.map((c) => c.id));
  const newCategories: Category[] = [];
  let skippedCategories = 0;
  for (const c of incoming.categories) {
    if (existingCatIds.has(c.id)) {
      skippedCategories += 1;
    } else {
      existingCatIds.add(c.id);
      newCategories.push(c);
    }
  }

  const existingUnitIds = new Set(current.units.map((u) => u.id));
  const newUnits: UnitOfMeasurement[] = [];
  let skippedUnits = 0;
  for (const u of incoming.units) {
    if (existingUnitIds.has(u.id)) {
      skippedUnits += 1;
    } else {
      existingUnitIds.add(u.id);
      newUnits.push(u);
    }
  }

  const existingMatIds = new Set(current.materials.map((m) => m.id));
  const existingMatCodes = new Set(current.materials.map((m) => m.materialCode.trim().toUpperCase()));
  const newMaterials: Material[] = [];
  const skippedMaterials: Array<{ material: Material; reason: string }> = [];

  for (const rawMat of incoming.materials) {
    const m = normalizeMaterialForCloud(rawMat);
    const codeKey = m.materialCode.trim().toUpperCase();
    if (existingMatIds.has(m.id)) {
      skippedMaterials.push({ material: m, reason: `Duplicate material ID (${m.id})` });
    } else if (existingMatCodes.has(codeKey)) {
      skippedMaterials.push({ material: m, reason: `Duplicate material code (${codeKey})` });
    } else {
      existingMatIds.add(m.id);
      existingMatCodes.add(codeKey);
      newMaterials.push(m);
    }
  }

  const existingTxIds = new Set(current.transactions.map((t) => t.id));
  const newTransactions: StockTransaction[] = [];
  let skippedTransactions = 0;
  for (const tx of incoming.transactions) {
    if (existingTxIds.has(tx.id) || !existingMatIds.has(tx.materialId)) {
      skippedTransactions += 1;
    } else {
      existingTxIds.add(tx.id);
      newTransactions.push(tx);
    }
  }

  const existingActIds = new Set(current.activities.map((a) => a.id));
  const newActivities: ActivityLog[] = [];
  let skippedActivities = 0;
  for (const act of incoming.activities) {
    if (existingActIds.has(act.id) || !isValidFirestoreId(act.id)) {
      skippedActivities += 1;
    } else {
      existingActIds.add(act.id);
      newActivities.push(act);
    }
  }

  const existingPoIds = new Set((current.purchaseOrders ?? []).map((p) => p.id));
  const newPurchaseOrders: PurchaseOrder[] = [];
  let skippedPurchaseOrders = 0;
  for (const po of incoming.purchaseOrders ?? []) {
    if (existingPoIds.has(po.id) || !isValidFirestoreId(po.id)) {
      skippedPurchaseOrders += 1;
    } else {
      existingPoIds.add(po.id);
      newPurchaseOrders.push(po);
    }
  }

  const existingCraftsmanIds = new Set((current.craftsmen ?? []).map((c) => c.id));
  const newCraftsmen: Craftsman[] = [];
  let skippedCraftsmen = 0;
  for (const c of incoming.craftsmen ?? []) {
    if (existingCraftsmanIds.has(c.id) || !isValidFirestoreId(c.id)) {
      skippedCraftsmen += 1;
    } else {
      existingCraftsmanIds.add(c.id);
      newCraftsmen.push(c);
    }
  }

  const existingProjectIds = new Set((current.craftsmanProjects ?? []).map((p) => p.id));
  const newCraftsmanProjects: CraftsmanProject[] = [];
  let skippedCraftsmanProjects = 0;
  for (const p of incoming.craftsmanProjects ?? []) {
    if (
      existingProjectIds.has(p.id) ||
      !isValidFirestoreId(p.id) ||
      !existingCraftsmanIds.has(p.craftsmanId)
    ) {
      skippedCraftsmanProjects += 1;
    } else {
      existingProjectIds.add(p.id);
      newCraftsmanProjects.push(p);
    }
  }

  const existingLogIds = new Set((current.craftsmanMaterialLogs ?? []).map((l) => l.id));
  const newCraftsmanMaterialLogs: CraftsmanMaterialLog[] = [];
  let skippedCraftsmanMaterialLogs = 0;
  for (const l of incoming.craftsmanMaterialLogs ?? []) {
    if (
      existingLogIds.has(l.id) ||
      !isValidFirestoreId(l.id) ||
      !existingCraftsmanIds.has(l.craftsmanId) ||
      !existingProjectIds.has(l.projectId) ||
      !isValidFirestoreId(l.materialId)
    ) {
      skippedCraftsmanMaterialLogs += 1;
    } else {
      existingLogIds.add(l.id);
      newCraftsmanMaterialLogs.push(l);
    }
  }

  return {
    newCategories,
    skippedCategories,
    newUnits,
    skippedUnits,
    newMaterials,
    skippedMaterials,
    newTransactions,
    skippedTransactions,
    newActivities,
    skippedActivities,
    newPurchaseOrders,
    skippedPurchaseOrders,
    newCraftsmen,
    skippedCraftsmen,
    newCraftsmanProjects,
    skippedCraftsmanProjects,
    newCraftsmanMaterialLogs,
    skippedCraftsmanMaterialLogs,
    merged: {
      categories: [...current.categories, ...newCategories],
      units: [...current.units, ...newUnits],
      materials: [...newMaterials, ...current.materials],
      transactions: [...newTransactions, ...current.transactions],
      activities: [...newActivities, ...current.activities].slice(0, 100),
      purchaseOrders: [...newPurchaseOrders, ...(current.purchaseOrders ?? [])],
      craftsmen: [...newCraftsmen, ...(current.craftsmen ?? [])],
      craftsmanProjects: [...newCraftsmanProjects, ...(current.craftsmanProjects ?? [])],
      craftsmanMaterialLogs: [
        ...newCraftsmanMaterialLogs,
        ...(current.craftsmanMaterialLogs ?? []),
      ],
    },
  };
}

export type TransactionConflictCheck =
  | { status: 'duplicate' }
  | { status: 'conflict'; reason: string; serverStock?: number }
  | { status: 'ready'; transaction: StockTransaction; updatedMaterial: Material };

export function evaluateServerTransactionSync(params: {
  serverMaterial: Material | null;
  transactionAlreadyExists: boolean;
  queuedTransactionId: string;
  expectedPreviousStock?: number;
  input: CreateTransactionInput;
  allowUpdatedServerStock?: boolean;
  allowNegativeStock?: boolean;
  updatedAt?: string;
}): TransactionConflictCheck {
  if (params.transactionAlreadyExists) {
    return { status: 'duplicate' };
  }

  if (!params.serverMaterial) {
    return {
      status: 'conflict',
      reason: 'Target material no longer exists in cloud inventory.',
    };
  }

  if (
    !params.allowUpdatedServerStock &&
    params.expectedPreviousStock !== undefined &&
    params.serverMaterial.currentStock !== params.expectedPreviousStock
  ) {
    return {
      status: 'conflict',
      reason: `Stock level changed on another device (local expected ${params.expectedPreviousStock}, cloud currently has ${params.serverMaterial.currentStock}).`,
      serverStock: params.serverMaterial.currentStock,
    };
  }

  const exec = executeStockTransaction(
    [params.serverMaterial],
    [],
    params.input,
    params.updatedAt ?? new Date().toISOString(),
    { allowNegativeStock: params.allowNegativeStock }
  );
  if (!exec.ok) {
    return {
      status: 'conflict',
      reason: exec.error,
      serverStock: params.serverMaterial.currentStock,
    };
  }

  return {
    status: 'ready',
    transaction: {
      ...exec.transaction,
      id: params.queuedTransactionId,
    },
    updatedMaterial: exec.updatedMaterial,
  };
}
