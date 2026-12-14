import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  Unsubscribe,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  ActivityLog,
  AppCloudSettings,
  Category,
  CloudBackupRecord,
  Craftsman,
  CraftsmanMaterialLog,
  CraftsmanProject,
  CraftsmanWorkStatus,
  CreateTransactionInput,
  DocumentNumberingSettings,
  DocumentSeriesKey,
  InventorySnapshotData,
  Material,
  MaterialStatus,
  PendingSyncOperation,
  PurchaseOrder,
  PurchaseOrderItem,
  PurchaseOrderStatus,
  StockTransaction,
  TeamMember,
  ThemeMode,
  UnitOfMeasurement,
  WorkshopBrandingAsset,
  WorkshopSettings,
} from '../types/inventory';
import { DEFAULT_WORKSHOP_BRANDING } from '../data/defaultSettings';
import {
  formatDocumentSequence,
  getSeriesConfig,
  mergeWorkshopSettingsWithDefaults,
} from './formatting';
import { inventoryStorage } from './storage';
import {
  evaluateServerTransactionSync,
  normalizeMaterialForCloud,
  planNonOverwritingImport,
  slugifySupplierId,
} from './syncValidation';

function tsToIso(value: unknown, fallback?: string): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (typeof value === 'string' && value.length > 0) {
    return value;
  }
  return fallback ?? new Date().toISOString();
}

function fromFirestoreCategory(data: Record<string, unknown>): Category {
  const created = tsToIso(data.clientCreatedAt ?? data.createdAt);
  const updated = tsToIso(data.clientUpdatedAt ?? data.updatedAt, created);
  return {
    id: String(data.id),
    name: String(data.name ?? ''),
    description: String(data.description ?? ''),
    subcategories: Array.isArray(data.subcategories) ? data.subcategories.map(String) : [],
    isDefault: Boolean(data.isDefault),
    createdAt: created,
    updatedAt: updated,
  };
}

function fromFirestoreUnit(data: Record<string, unknown>): UnitOfMeasurement {
  const created = tsToIso(data.clientCreatedAt ?? data.createdAt);
  const updated = tsToIso(data.clientUpdatedAt ?? data.updatedAt, created);
  return {
    id: String(data.id),
    code: String(data.code ?? ''),
    name: String(data.name ?? ''),
    dimensionType: (data.dimensionType as UnitOfMeasurement['dimensionType']) ?? 'Custom',
    description: String(data.description ?? ''),
    isDefault: Boolean(data.isDefault),
    createdAt: created,
    updatedAt: updated,
  };
}

function fromFirestoreMaterial(data: Record<string, unknown>): Material {
  const created = tsToIso(data.clientCreatedAt ?? data.createdAt);
  const updated = tsToIso(data.clientUpdatedAt ?? data.updatedAt, created);
  return {
    id: String(data.id),
    materialCode: String(data.materialCode ?? ''),
    materialName: String(data.materialName ?? ''),
    categoryId: String(data.categoryId ?? ''),
    subcategory: String(data.subcategory ?? ''),
    description: String(data.description ?? ''),
    brand: String(data.brand ?? ''),
    materialGrade: String(data.materialGrade ?? ''),
    thickness: String(data.thickness ?? ''),
    length: String(data.length ?? ''),
    width: String(data.width ?? ''),
    color: String(data.color ?? ''),
    unitId: String(data.unitId ?? ''),
    currentStock: Number(data.currentStock ?? 0),
    purchasePrice: Number(data.purchasePrice ?? 0),
    minimumStock: Number(data.minimumStock ?? 0),
    maximumStock: Number(data.maximumStock ?? 0),
    storageLocation: String(data.storageLocation ?? ''),
    supplier: String(data.supplier ?? ''),
    notes: String(data.notes ?? ''),
    status: data.status === 'Archived' ? 'Archived' : 'Active',
    createdAt: created,
    updatedAt: updated,
  };
}

function fromFirestoreTransaction(data: Record<string, unknown>): StockTransaction {
  return {
    id: String(data.id),
    ...(typeof data.documentNumber === 'string' && data.documentNumber
      ? { documentNumber: data.documentNumber }
      : {}),
    materialId: String(data.materialId ?? ''),
    type: data.type as StockTransaction['type'],
    quantity: Number(data.quantity ?? 0),
    stockDelta: Number(data.stockDelta ?? 0),
    previousStock: Number(data.previousStock ?? 0),
    newStock: Number(data.newStock ?? 0),
    unitCost: Number(data.unitCost ?? 0),
    totalValue: Number(data.totalValue ?? 0),
    reference: String(data.reference ?? ''),
    reasonOrDepartment: String(data.reasonOrDepartment ?? ''),
    counterparty: String(data.counterparty ?? ''),
    performedBy: String(data.performedBy ?? ''),
    transactionDate: String(data.transactionDate ?? ''),
    notes: String(data.notes ?? ''),
    ...(typeof data.projectName === 'string' && data.projectName
      ? { projectName: data.projectName }
      : {}),
    ...(typeof data.purchaseOrderId === 'string' && data.purchaseOrderId
      ? { purchaseOrderId: data.purchaseOrderId }
      : {}),
    ...(typeof data.issuedQuantity === 'number' ? { issuedQuantity: data.issuedQuantity } : {}),
    ...(typeof data.returnedQuantity === 'number'
      ? { returnedQuantity: data.returnedQuantity }
      : {}),
    ...(typeof data.wastageQuantity === 'number' ? { wastageQuantity: data.wastageQuantity } : {}),
    ...(typeof data.approvedBy === 'string' && data.approvedBy
      ? { approvedBy: data.approvedBy }
      : {}),
    createdAt: tsToIso(data.clientCreatedAt ?? data.createdAt),
  };
}

function fromFirestorePurchaseOrder(data: Record<string, unknown>): PurchaseOrder {
  const created = tsToIso(data.clientCreatedAt ?? data.createdAt);
  const updated = tsToIso(data.clientUpdatedAt ?? data.updatedAt, created);
  const rawItems = Array.isArray(data.items) ? (data.items as Record<string, unknown>[]) : [];
  const items: PurchaseOrderItem[] = rawItems.map((it) => {
    const ordered = Number(it.orderedQuantity ?? 0);
    const received = Number(it.receivedQuantity ?? 0);
    const pending =
      it.pendingQuantity !== undefined ? Number(it.pendingQuantity) : Math.max(0, ordered - received);
    const unitPrice = Number(it.unitPrice ?? 0);
    return {
      materialId: String(it.materialId ?? ''),
      materialCode: String(it.materialCode ?? ''),
      materialName: String(it.materialName ?? ''),
      unitCode: String(it.unitCode ?? ''),
      orderedQuantity: ordered,
      receivedQuantity: received,
      pendingQuantity: Math.max(0, pending),
      unitPrice,
      lineTotal: it.lineTotal !== undefined ? Number(it.lineTotal) : ordered * unitPrice,
    };
  });

  const statusRaw = String(data.status ?? 'Ordered');
  const status: PurchaseOrderStatus =
    statusRaw === 'Draft' ||
    statusRaw === 'Ordered' ||
    statusRaw === 'Partially Received' ||
    statusRaw === 'Received' ||
    statusRaw === 'Cancelled'
      ? statusRaw
      : 'Ordered';

  return {
    id: String(data.id),
    poNumber: String(data.poNumber ?? ''),
    orderDate: String(data.orderDate ?? ''),
    expectedDeliveryDate: String(data.expectedDeliveryDate ?? ''),
    supplierName: String(data.supplierName ?? ''),
    supplierContact: String(data.supplierContact ?? ''),
    status,
    items,
    totalOrderedQty: Number(
      data.totalOrderedQty ?? items.reduce((s, i) => s + i.orderedQuantity, 0)
    ),
    totalReceivedQty: Number(
      data.totalReceivedQty ?? items.reduce((s, i) => s + i.receivedQuantity, 0)
    ),
    totalPendingQty: Number(
      data.totalPendingQty ?? items.reduce((s, i) => s + i.pendingQuantity, 0)
    ),
    totalAmount: Number(data.totalAmount ?? items.reduce((s, i) => s + i.lineTotal, 0)),
    notes: String(data.notes ?? ''),
    preparedBy: String(data.preparedBy ?? ''),
    approvedBy: String(data.approvedBy ?? ''),
    createdAt: created,
    updatedAt: updated,
  };
}

function fromFirestoreActivity(data: Record<string, unknown>): ActivityLog {
  return {
    id: String(data.id),
    entityType: data.entityType as ActivityLog['entityType'],
    entityId: String(data.entityId ?? ''),
    entityLabel: String(data.entityLabel ?? ''),
    action: data.action as ActivityLog['action'],
    summary: String(data.summary ?? ''),
    timestamp: tsToIso(data.clientTimestamp ?? data.createdAt),
  };
}

function fromFirestoreCraftsman(data: Record<string, unknown>): Craftsman {
  const created = tsToIso(data.clientCreatedAt ?? data.createdAt);
  const updated = tsToIso(data.clientUpdatedAt ?? data.updatedAt, created);
  return {
    id: String(data.id),
    name: String(data.name ?? ''),
    specialty: String(data.specialty ?? ''),
    phone: String(data.phone ?? ''),
    dailyRate: Math.max(0, Number(data.dailyRate ?? 0)),
    notes: String(data.notes ?? ''),
    status: data.status === 'Inactive' ? 'Inactive' : 'Active',
    createdAt: created,
    updatedAt: updated,
  };
}

function fromFirestoreCraftsmanProject(data: Record<string, unknown>): CraftsmanProject {
  const created = tsToIso(data.clientCreatedAt ?? data.createdAt);
  const updated = tsToIso(data.clientUpdatedAt ?? data.updatedAt, created);
  const statusRaw = String(data.status ?? 'In Progress');
  const status: CraftsmanWorkStatus =
    statusRaw === 'Planned' ||
    statusRaw === 'In Progress' ||
    statusRaw === 'Completed' ||
    statusRaw === 'On Hold'
      ? statusRaw
      : 'In Progress';
  return {
    id: String(data.id),
    craftsmanId: String(data.craftsmanId ?? ''),
    projectCode: String(data.projectCode ?? ''),
    title: String(data.title ?? ''),
    clientName: String(data.clientName ?? ''),
    description: String(data.description ?? ''),
    startDate: String(data.startDate ?? ''),
    targetDate: String(data.targetDate ?? ''),
    completedDate: String(data.completedDate ?? ''),
    status,
    notes: String(data.notes ?? ''),
    createdAt: created,
    updatedAt: updated,
  };
}

function fromFirestoreCraftsmanMaterialLog(data: Record<string, unknown>): CraftsmanMaterialLog {
  const created = tsToIso(data.clientCreatedAt ?? data.createdAt);
  const updated = tsToIso(data.clientUpdatedAt ?? data.updatedAt, created);
  return {
    id: String(data.id),
    craftsmanId: String(data.craftsmanId ?? ''),
    projectId: String(data.projectId ?? ''),
    materialId: String(data.materialId ?? ''),
    ...(typeof data.materialCodeSnapshot === 'string' && data.materialCodeSnapshot
      ? { materialCodeSnapshot: data.materialCodeSnapshot }
      : {}),
    ...(typeof data.materialNameSnapshot === 'string' && data.materialNameSnapshot
      ? { materialNameSnapshot: data.materialNameSnapshot }
      : {}),
    ...(typeof data.unitCodeSnapshot === 'string' && data.unitCodeSnapshot
      ? { unitCodeSnapshot: data.unitCodeSnapshot }
      : {}),
    takenDate: String(data.takenDate ?? ''),
    quantity: Math.max(0, Number(data.quantity ?? 0)),
    returnedQuantity: Math.max(0, Number(data.returnedQuantity ?? 0)),
    unitCost: Math.max(0, Number(data.unitCost ?? 0)),
    totalCost: Math.max(0, Number(data.totalCost ?? 0)),
    deductedFromStock: Boolean(data.deductedFromStock),
    ...(typeof data.linkedTransactionId === 'string' && data.linkedTransactionId
      ? { linkedTransactionId: data.linkedTransactionId }
      : {}),
    notes: String(data.notes ?? ''),
    createdAt: created,
    updatedAt: updated,
  };
}

function fromFirestoreBackup(data: Record<string, unknown>): CloudBackupRecord {
  const snapshotRaw = (data.snapshot ?? {}) as Partial<InventorySnapshotData>;
  const countsRaw = (data.summaryCounts ?? {}) as Partial<CloudBackupRecord['summaryCounts']>;
  return {
    id: String(data.id),
    label: String(data.label ?? 'Manual Backup'),
    summaryCounts: {
      materials: Number(countsRaw.materials ?? 0),
      categories: Number(countsRaw.categories ?? 0),
      units: Number(countsRaw.units ?? 0),
      transactions: Number(countsRaw.transactions ?? 0),
      activities: Number(countsRaw.activities ?? 0),
      ...(countsRaw.purchaseOrders !== undefined
        ? { purchaseOrders: Number(countsRaw.purchaseOrders) }
        : {}),
      ...(countsRaw.craftsmen !== undefined ? { craftsmen: Number(countsRaw.craftsmen) } : {}),
      ...(countsRaw.craftsmanProjects !== undefined
        ? { craftsmanProjects: Number(countsRaw.craftsmanProjects) }
        : {}),
      ...(countsRaw.craftsmanMaterialLogs !== undefined
        ? { craftsmanMaterialLogs: Number(countsRaw.craftsmanMaterialLogs) }
        : {}),
    },
    snapshot: {
      materials: Array.isArray(snapshotRaw.materials) ? snapshotRaw.materials : [],
      categories: Array.isArray(snapshotRaw.categories) ? snapshotRaw.categories : [],
      units: Array.isArray(snapshotRaw.units) ? snapshotRaw.units : [],
      transactions: Array.isArray(snapshotRaw.transactions) ? snapshotRaw.transactions : [],
      activities: Array.isArray(snapshotRaw.activities) ? snapshotRaw.activities : [],
      purchaseOrders: Array.isArray(snapshotRaw.purchaseOrders) ? snapshotRaw.purchaseOrders : [],
      craftsmen: Array.isArray(snapshotRaw.craftsmen) ? snapshotRaw.craftsmen : [],
      craftsmanProjects: Array.isArray(snapshotRaw.craftsmanProjects)
        ? snapshotRaw.craftsmanProjects
        : [],
      craftsmanMaterialLogs: Array.isArray(snapshotRaw.craftsmanMaterialLogs)
        ? snapshotRaw.craftsmanMaterialLogs
        : [],
    },
    createdAt: tsToIso(data.clientCreatedAt ?? data.createdAt),
  };
}

function toFirestoreCategoryCreate(uid: string, cat: Category) {
  return {
    id: cat.id,
    ownerId: uid,
    name: cat.name.slice(0, 120),
    description: (cat.description ?? '').slice(0, 1000),
    subcategories: (cat.subcategories ?? []).slice(0, 50).map((s) => s.slice(0, 120)),
    isDefault: Boolean(cat.isDefault),
    clientCreatedAt: cat.createdAt,
    clientUpdatedAt: cat.updatedAt,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function toFirestoreUnitCreate(uid: string, unit: UnitOfMeasurement) {
  return {
    id: unit.id,
    ownerId: uid,
    code: unit.code.slice(0, 32),
    name: unit.name.slice(0, 80),
    dimensionType: unit.dimensionType,
    description: (unit.description ?? '').slice(0, 500),
    isDefault: Boolean(unit.isDefault),
    clientCreatedAt: unit.createdAt,
    clientUpdatedAt: unit.updatedAt,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function toFirestoreMaterialCreate(uid: string, raw: Material) {
  const m = normalizeMaterialForCloud(raw);
  return {
    id: m.id,
    ownerId: uid,
    materialCode: m.materialCode,
    materialName: m.materialName,
    categoryId: m.categoryId,
    subcategory: m.subcategory,
    description: m.description,
    brand: m.brand,
    materialGrade: m.materialGrade,
    thickness: m.thickness,
    length: m.length,
    width: m.width,
    color: m.color,
    unitId: m.unitId,
    currentStock: m.currentStock,
    purchasePrice: m.purchasePrice,
    minimumStock: m.minimumStock,
    maximumStock: m.maximumStock,
    storageLocation: m.storageLocation,
    supplier: m.supplier,
    notes: m.notes,
    status: m.status,
    clientCreatedAt: m.createdAt,
    clientUpdatedAt: m.updatedAt,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function toFirestoreTransactionCreate(uid: string, tx: StockTransaction) {
  return {
    id: tx.id,
    ownerId: uid,
    materialId: tx.materialId,
    type: tx.type,
    quantity: tx.quantity,
    stockDelta: tx.stockDelta,
    previousStock: tx.previousStock,
    newStock: tx.newStock,
    unitCost: tx.unitCost,
    totalValue: tx.totalValue,
    ...(tx.documentNumber ? { documentNumber: tx.documentNumber.slice(0, 64) } : {}),
    reference: (tx.reference ?? '').slice(0, 200),
    reasonOrDepartment: (tx.reasonOrDepartment ?? '').slice(0, 200),
    counterparty: (tx.counterparty ?? '').slice(0, 200),
    performedBy: (tx.performedBy ?? '').slice(0, 120),
    transactionDate: tx.transactionDate.slice(0, 32),
    notes: (tx.notes ?? '').slice(0, 2000),
    ...(tx.projectName ? { projectName: tx.projectName.slice(0, 160) } : {}),
    ...(tx.purchaseOrderId ? { purchaseOrderId: tx.purchaseOrderId.slice(0, 128) } : {}),
    ...(tx.issuedQuantity !== undefined && tx.issuedQuantity >= 0
      ? { issuedQuantity: tx.issuedQuantity }
      : {}),
    ...(tx.returnedQuantity !== undefined && tx.returnedQuantity >= 0
      ? { returnedQuantity: tx.returnedQuantity }
      : {}),
    ...(tx.wastageQuantity !== undefined && tx.wastageQuantity >= 0
      ? { wastageQuantity: tx.wastageQuantity }
      : {}),
    ...(tx.approvedBy ? { approvedBy: tx.approvedBy.slice(0, 120) } : {}),
    clientCreatedAt: tx.createdAt,
    createdAt: serverTimestamp(),
  };
}

function toFirestorePurchaseOrderCreate(uid: string, po: PurchaseOrder) {
  return {
    id: po.id,
    ownerId: uid,
    poNumber: po.poNumber.slice(0, 64),
    orderDate: po.orderDate.slice(0, 32),
    expectedDeliveryDate: (po.expectedDeliveryDate ?? '').slice(0, 32),
    supplierName: po.supplierName.trim().slice(0, 160) || 'Supplier',
    supplierContact: (po.supplierContact ?? '').slice(0, 120),
    status: po.status,
    items: po.items.slice(0, 100),
    totalOrderedQty: Math.max(0, Number(po.totalOrderedQty) || 0),
    totalReceivedQty: Math.max(0, Number(po.totalReceivedQty) || 0),
    totalPendingQty: Math.max(0, Number(po.totalPendingQty) || 0),
    totalAmount: Math.max(0, Number(po.totalAmount) || 0),
    notes: (po.notes ?? '').slice(0, 2000),
    preparedBy: (po.preparedBy ?? '').slice(0, 120),
    approvedBy: (po.approvedBy ?? '').slice(0, 120),
    clientCreatedAt: po.createdAt,
    clientUpdatedAt: po.updatedAt,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function toFirestoreActivityCreate(uid: string, act: ActivityLog) {
  return {
    id: act.id,
    ownerId: uid,
    entityType: act.entityType,
    entityId: act.entityId.slice(0, 128),
    entityLabel: act.entityLabel.slice(0, 300),
    action: act.action,
    summary: act.summary.slice(0, 500),
    clientTimestamp: act.timestamp,
    createdAt: serverTimestamp(),
  };
}

function toFirestoreCraftsmanCreate(uid: string, c: Craftsman) {
  return {
    id: c.id,
    ownerId: uid,
    name: c.name.trim().slice(0, 120) || 'Craftsman',
    specialty: (c.specialty ?? '').trim().slice(0, 120),
    phone: (c.phone ?? '').trim().slice(0, 40),
    dailyRate: Math.max(0, Number(c.dailyRate) || 0),
    notes: (c.notes ?? '').trim().slice(0, 1000),
    status: c.status === 'Inactive' ? 'Inactive' : 'Active',
    clientCreatedAt: c.createdAt,
    clientUpdatedAt: c.updatedAt,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function toFirestoreCraftsmanProjectCreate(uid: string, p: CraftsmanProject) {
  return {
    id: p.id,
    ownerId: uid,
    craftsmanId: p.craftsmanId,
    projectCode: p.projectCode.trim().slice(0, 64) || p.id,
    title: p.title.trim().slice(0, 200) || 'Untitled Work',
    clientName: (p.clientName ?? '').trim().slice(0, 160),
    description: (p.description ?? '').trim().slice(0, 2000),
    startDate: p.startDate.slice(0, 32),
    targetDate: (p.targetDate ?? '').slice(0, 32),
    completedDate: (p.completedDate ?? '').slice(0, 32),
    status: p.status,
    notes: (p.notes ?? '').trim().slice(0, 2000),
    clientCreatedAt: p.createdAt,
    clientUpdatedAt: p.updatedAt,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function toFirestoreCraftsmanMaterialLogCreate(uid: string, l: CraftsmanMaterialLog) {
  return {
    id: l.id,
    ownerId: uid,
    craftsmanId: l.craftsmanId,
    projectId: l.projectId,
    materialId: l.materialId,
    ...(l.materialCodeSnapshot ? { materialCodeSnapshot: l.materialCodeSnapshot.slice(0, 64) } : {}),
    ...(l.materialNameSnapshot ? { materialNameSnapshot: l.materialNameSnapshot.slice(0, 200) } : {}),
    ...(l.unitCodeSnapshot ? { unitCodeSnapshot: l.unitCodeSnapshot.slice(0, 32) } : {}),
    takenDate: l.takenDate.slice(0, 32),
    quantity: Math.max(0.0001, Number(l.quantity) || 0),
    returnedQuantity: Math.max(0, Number(l.returnedQuantity) || 0),
    unitCost: Math.max(0, Number(l.unitCost) || 0),
    totalCost: Math.max(0, Number(l.totalCost) || 0),
    deductedFromStock: Boolean(l.deductedFromStock),
    ...(l.linkedTransactionId ? { linkedTransactionId: l.linkedTransactionId.slice(0, 128) } : {}),
    notes: (l.notes ?? '').trim().slice(0, 2000),
    clientCreatedAt: l.createdAt,
    clientUpdatedAt: l.updatedAt,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

async function syncSupplierRecord(uid: string, supplierName: string): Promise<void> {
  const trimmed = supplierName.trim().slice(0, 160);
  if (!trimmed) return;
  const supplierId = slugifySupplierId(trimmed);
  const path = `users/${uid}/suppliers/${supplierId}`;
  const ref = doc(db, 'users', uid, 'suppliers', supplierId);
  try {
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        id: supplierId,
        ownerId: uid,
        name: trimmed,
        contactName: '',
        email: '',
        phone: '',
        notes: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else if (existing.data().name !== trimmed) {
      await updateDoc(ref, {
        name: trimmed,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchSuppliersCloud(uid: string): Promise<Array<{ id: string; name: string; contactName: string; email: string; phone: string; notes: string }>> {
  const path = `users/${uid}/suppliers`;
  try {
    const snap = await getDocs(
      query(collection(db, 'users', uid, 'suppliers'), where('ownerId', '==', uid), limit(500))
    );
    return snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      return {
        id: String(data.id ?? d.id),
        name: String(data.name ?? ''),
        contactName: String(data.contactName ?? ''),
        email: String(data.email ?? ''),
        phone: String(data.phone ?? ''),
        notes: String(data.notes ?? ''),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function upsertSupplierCloud(
  uid: string,
  supplier: { id?: string; name: string; contactName?: string; email?: string; phone?: string; notes?: string }
): Promise<string> {
  const trimmed = supplier.name.trim().slice(0, 160);
  const supplierId = supplier.id?.trim() || slugifySupplierId(trimmed);
  const path = `users/${uid}/suppliers/${supplierId}`;
  const ref = doc(db, 'users', uid, 'suppliers', supplierId);
  try {
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        id: supplierId,
        ownerId: uid,
        name: trimmed || 'Supplier',
        contactName: (supplier.contactName ?? '').trim().slice(0, 120),
        email: (supplier.email ?? '').trim().slice(0, 254),
        phone: (supplier.phone ?? '').trim().slice(0, 40),
        notes: (supplier.notes ?? '').trim().slice(0, 1000),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        name: trimmed || String(existing.data().name ?? 'Supplier'),
        contactName: (supplier.contactName ?? String(existing.data().contactName ?? '')).trim().slice(0, 120),
        email: (supplier.email ?? String(existing.data().email ?? '')).trim().slice(0, 254),
        phone: (supplier.phone ?? String(existing.data().phone ?? '')).trim().slice(0, 40),
        notes: (supplier.notes ?? String(existing.data().notes ?? '')).trim().slice(0, 1000),
        updatedAt: serverTimestamp(),
      });
    }
    return supplierId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteSupplierCloud(uid: string, supplierId: string): Promise<void> {
  const path = `users/${uid}/suppliers/${supplierId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'suppliers', supplierId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchCloudSnapshot(uid: string): Promise<{
  snapshot: InventorySnapshotData;
  backups: CloudBackupRecord[];
  settings: AppCloudSettings | null;
}> {
  const loadCol = async <T>(
    subcol: string,
    maxLimit: number,
    mapper: (d: Record<string, unknown>) => T
  ): Promise<T[]> => {
    const path = `users/${uid}/${subcol}`;
    try {
      const q = query(collection(db, 'users', uid, subcol), where('ownerId', '==', uid), limit(maxLimit));
      const snap = await getDocs(q);
      return snap.docs.map((d) => mapper(d.data() as Record<string, unknown>));
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  };

  const [
    categories,
    units,
    materials,
    transactions,
    purchaseOrders,
    craftsmen,
    craftsmanProjects,
    craftsmanMaterialLogs,
    activities,
    backups,
    settingsDocs,
  ] = await Promise.all([
    loadCol('categories', 200, fromFirestoreCategory),
    loadCol('units', 200, fromFirestoreUnit),
    loadCol('materials', 500, fromFirestoreMaterial),
    loadCol('transactions', 500, fromFirestoreTransaction),
    loadCol('purchaseOrders', 250, fromFirestorePurchaseOrder),
    loadCol('craftsmen', 250, fromFirestoreCraftsman),
    loadCol('craftsmanProjects', 500, fromFirestoreCraftsmanProject),
    loadCol('craftsmanMaterialLogs', 1000, fromFirestoreCraftsmanMaterialLog),
    loadCol('activities', 100, fromFirestoreActivity),
    loadCol('backups', 30, fromFirestoreBackup),
    loadCol('settings', 5, (d): AppCloudSettings => ({
      id: String(d.id ?? 'default'),
      theme: d.theme === 'dark' ? 'dark' : 'light',
      autoSyncEnabled: d.autoSyncEnabled !== false,
      lastSyncAt: String(d.lastSyncAt ?? ''),
    })),
  ]);

  materials.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  transactions.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  purchaseOrders.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  craftsmen.sort((a, b) => a.name.localeCompare(b.name));
  craftsmanProjects.sort((a, b) => b.startDate.localeCompare(a.startDate) || b.createdAt.localeCompare(a.createdAt));
  craftsmanMaterialLogs.sort((a, b) => b.takenDate.localeCompare(a.takenDate) || b.createdAt.localeCompare(a.createdAt));
  activities.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  backups.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return {
    snapshot: {
      categories,
      units,
      materials,
      transactions,
      activities,
      purchaseOrders,
      craftsmen,
      craftsmanProjects,
      craftsmanMaterialLogs,
    },
    backups,
    settings: settingsDocs[0] ?? null,
  };
}

export function subscribeCloudInventory(
  uid: string,
  handlers: {
    onMaterials: (items: Material[]) => void;
    onCategories: (items: Category[]) => void;
    onUnits: (items: UnitOfMeasurement[]) => void;
    onTransactions: (items: StockTransaction[]) => void;
    onPurchaseOrders?: (items: PurchaseOrder[]) => void;
    onCraftsmen?: (items: Craftsman[]) => void;
    onCraftsmanProjects?: (items: CraftsmanProject[]) => void;
    onCraftsmanMaterialLogs?: (items: CraftsmanMaterialLog[]) => void;
    onActivities: (items: ActivityLog[]) => void;
    onBackups: (items: CloudBackupRecord[]) => void;
    onSettings: (settings: AppCloudSettings | null) => void;
    onError?: (error: Error) => void;
  }
): Unsubscribe {
  const unsubs: Unsubscribe[] = [];

  const watch = <T>(
    subcol: string,
    maxLimit: number,
    mapper: (d: Record<string, unknown>) => T,
    onData: (items: T[]) => void
  ) => {
    const path = `users/${uid}/${subcol}`;
    const q = query(collection(db, 'users', uid, subcol), where('ownerId', '==', uid), limit(maxLimit));
    const unsub = onSnapshot(
      q,
      (snap) => {
        onData(snap.docs.map((d) => mapper(d.data() as Record<string, unknown>)));
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, path);
        } catch (wrapped) {
          handlers.onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
        }
      }
    );
    unsubs.push(unsub);
  };

  watch('materials', 500, fromFirestoreMaterial, (items) => {
    items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    handlers.onMaterials(items);
  });
  watch('categories', 200, fromFirestoreCategory, (items) => {
    items.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    handlers.onCategories(items);
  });
  watch('units', 200, fromFirestoreUnit, (items) => {
    items.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    handlers.onUnits(items);
  });
  watch('transactions', 500, fromFirestoreTransaction, (items) => {
    items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    handlers.onTransactions(items);
  });
  if (handlers.onPurchaseOrders) {
    const cb = handlers.onPurchaseOrders;
    watch('purchaseOrders', 250, fromFirestorePurchaseOrder, (items) => {
      items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      cb(items);
    });
  }
  if (handlers.onCraftsmen) {
    const cb = handlers.onCraftsmen;
    watch('craftsmen', 250, fromFirestoreCraftsman, (items) => {
      items.sort((a, b) => a.name.localeCompare(b.name));
      cb(items);
    });
  }
  if (handlers.onCraftsmanProjects) {
    const cb = handlers.onCraftsmanProjects;
    watch('craftsmanProjects', 500, fromFirestoreCraftsmanProject, (items) => {
      items.sort((a, b) => b.startDate.localeCompare(a.startDate) || b.createdAt.localeCompare(a.createdAt));
      cb(items);
    });
  }
  if (handlers.onCraftsmanMaterialLogs) {
    const cb = handlers.onCraftsmanMaterialLogs;
    watch('craftsmanMaterialLogs', 1000, fromFirestoreCraftsmanMaterialLog, (items) => {
      items.sort((a, b) => b.takenDate.localeCompare(a.takenDate) || b.createdAt.localeCompare(a.createdAt));
      cb(items);
    });
  }
  watch('activities', 100, fromFirestoreActivity, (items) => {
    items.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
    handlers.onActivities(items);
  });
  watch('backups', 30, fromFirestoreBackup, (items) => {
    items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    handlers.onBackups(items);
  });
  watch(
    'settings',
    5,
    (d): AppCloudSettings => ({
      id: String(d.id ?? 'default'),
      theme: d.theme === 'dark' ? 'dark' : 'light',
      autoSyncEnabled: d.autoSyncEnabled !== false,
      lastSyncAt: String(d.lastSyncAt ?? ''),
    }),
    (items) => {
      handlers.onSettings(items[0] ?? null);
    }
  );

  return () => {
    unsubs.forEach((u) => u());
  };
}

export async function upsertCloudSettings(
  uid: string,
  params: { theme: ThemeMode; autoSyncEnabled: boolean; lastSyncAt?: string }
): Promise<void> {
  const path = `users/${uid}/settings/default`;
  const ref = doc(db, 'users', uid, 'settings', 'default');
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        id: 'default',
        ownerId: uid,
        theme: params.theme,
        autoSyncEnabled: params.autoSyncEnabled,
        lastSyncAt: params.lastSyncAt ?? new Date().toISOString(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        theme: params.theme,
        autoSyncEnabled: params.autoSyncEnabled,
        ...(params.lastSyncAt ? { lastSyncAt: params.lastSyncAt } : {}),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function pushCategoryToCloud(uid: string, category: Category): Promise<void> {
  const path = `users/${uid}/categories/${category.id}`;
  const ref = doc(db, 'users', uid, 'categories', category.id);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, toFirestoreCategoryCreate(uid, category));
    } else {
      await updateDoc(ref, {
        name: category.name.slice(0, 120),
        description: (category.description ?? '').slice(0, 1000),
        subcategories: (category.subcategories ?? []).slice(0, 50).map((s) => s.slice(0, 120)),
        clientUpdatedAt: category.updatedAt,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteCategoryFromCloud(uid: string, categoryId: string): Promise<void> {
  const path = `users/${uid}/categories/${categoryId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'categories', categoryId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function pushUnitToCloud(uid: string, unit: UnitOfMeasurement): Promise<void> {
  const path = `users/${uid}/units/${unit.id}`;
  const ref = doc(db, 'users', uid, 'units', unit.id);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, toFirestoreUnitCreate(uid, unit));
    } else {
      await updateDoc(ref, {
        code: unit.code.slice(0, 32),
        name: unit.name.slice(0, 80),
        dimensionType: unit.dimensionType,
        description: (unit.description ?? '').slice(0, 500),
        clientUpdatedAt: unit.updatedAt,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteUnitFromCloud(uid: string, unitId: string): Promise<void> {
  const path = `users/${uid}/units/${unitId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'units', unitId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function pushMaterialToCloud(
  uid: string,
  material: Material,
  options?: { baseUpdatedAt?: string; forceOverwrite?: boolean }
): Promise<{ status: 'synced'; updatedMaterial: Material } | { status: 'conflict'; reason: string }> {
  const path = `users/${uid}/materials/${material.id}`;
  const ref = doc(db, 'users', uid, 'materials', material.id);
  const normalized = normalizeMaterialForCloud(material);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, toFirestoreMaterialCreate(uid, normalized));
      await syncSupplierRecord(uid, normalized.supplier);
      return { status: 'synced', updatedMaterial: normalized };
    }

    await updateDoc(ref, {
      materialCode: normalized.materialCode,
      materialName: normalized.materialName,
      categoryId: normalized.categoryId,
      subcategory: normalized.subcategory,
      description: normalized.description,
      brand: normalized.brand,
      materialGrade: normalized.materialGrade,
      thickness: normalized.thickness,
      length: normalized.length,
      width: normalized.width,
      color: normalized.color,
      unitId: normalized.unitId,
      currentStock: normalized.currentStock,
      purchasePrice: normalized.purchasePrice,
      minimumStock: normalized.minimumStock,
      maximumStock: normalized.maximumStock,
      storageLocation: normalized.storageLocation,
      supplier: normalized.supplier,
      notes: normalized.notes,
      status: normalized.status,
      clientUpdatedAt: normalized.updatedAt,
      updatedAt: serverTimestamp(),
    });
    await syncSupplierRecord(uid, normalized.supplier);
    return { status: 'synced', updatedMaterial: normalized };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateMaterialStatusInCloud(
  uid: string,
  materialId: string,
  status: MaterialStatus,
  updatedAt: string
): Promise<void> {
  const path = `users/${uid}/materials/${materialId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'materials', materialId), {
      status,
      clientUpdatedAt: updatedAt,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteMaterialFromCloud(uid: string, materialId: string): Promise<void> {
  const path = `users/${uid}/materials/${materialId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'materials', materialId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function pushPurchaseOrderToCloud(uid: string, po: PurchaseOrder): Promise<void> {
  const path = `users/${uid}/purchaseOrders/${po.id}`;
  const ref = doc(db, 'users', uid, 'purchaseOrders', po.id);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, toFirestorePurchaseOrderCreate(uid, po));
    } else {
      await updateDoc(ref, {
        orderDate: po.orderDate.slice(0, 32),
        expectedDeliveryDate: (po.expectedDeliveryDate ?? '').slice(0, 32),
        supplierName: po.supplierName.trim().slice(0, 160) || 'Supplier',
        supplierContact: (po.supplierContact ?? '').slice(0, 120),
        status: po.status,
        items: po.items.slice(0, 100),
        totalOrderedQty: Math.max(0, Number(po.totalOrderedQty) || 0),
        totalReceivedQty: Math.max(0, Number(po.totalReceivedQty) || 0),
        totalPendingQty: Math.max(0, Number(po.totalPendingQty) || 0),
        totalAmount: Math.max(0, Number(po.totalAmount) || 0),
        notes: (po.notes ?? '').slice(0, 2000),
        preparedBy: (po.preparedBy ?? '').slice(0, 120),
        approvedBy: (po.approvedBy ?? '').slice(0, 120),
        clientUpdatedAt: po.updatedAt,
        updatedAt: serverTimestamp(),
      });
    }
    await syncSupplierRecord(uid, po.supplierName);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deletePurchaseOrderFromCloud(uid: string, poId: string): Promise<void> {
  const path = `users/${uid}/purchaseOrders/${poId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'purchaseOrders', poId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function pushActivityToCloud(uid: string, activity: ActivityLog): Promise<void> {
  const path = `users/${uid}/activities/${activity.id}`;
  const ref = doc(db, 'users', uid, 'activities', activity.id);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, toFirestoreActivityCreate(uid, activity));
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function pushCraftsmanToCloud(uid: string, craftsman: Craftsman): Promise<void> {
  const path = `users/${uid}/craftsmen/${craftsman.id}`;
  const ref = doc(db, 'users', uid, 'craftsmen', craftsman.id);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, toFirestoreCraftsmanCreate(uid, craftsman));
    } else {
      await updateDoc(ref, {
        name: craftsman.name.trim().slice(0, 120) || 'Craftsman',
        specialty: (craftsman.specialty ?? '').trim().slice(0, 120),
        phone: (craftsman.phone ?? '').trim().slice(0, 40),
        dailyRate: Math.max(0, Number(craftsman.dailyRate) || 0),
        notes: (craftsman.notes ?? '').trim().slice(0, 1000),
        status: craftsman.status === 'Inactive' ? 'Inactive' : 'Active',
        clientUpdatedAt: craftsman.updatedAt,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteCraftsmanFromCloud(uid: string, craftsmanId: string): Promise<void> {
  const path = `users/${uid}/craftsmen/${craftsmanId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'craftsmen', craftsmanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function pushCraftsmanProjectToCloud(
  uid: string,
  project: CraftsmanProject
): Promise<void> {
  const path = `users/${uid}/craftsmanProjects/${project.id}`;
  const ref = doc(db, 'users', uid, 'craftsmanProjects', project.id);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, toFirestoreCraftsmanProjectCreate(uid, project));
    } else {
      await updateDoc(ref, {
        craftsmanId: project.craftsmanId,
        projectCode: project.projectCode.trim().slice(0, 64) || project.id,
        title: project.title.trim().slice(0, 200) || 'Untitled Work',
        clientName: (project.clientName ?? '').trim().slice(0, 160),
        description: (project.description ?? '').trim().slice(0, 2000),
        startDate: project.startDate.slice(0, 32),
        targetDate: (project.targetDate ?? '').slice(0, 32),
        completedDate: (project.completedDate ?? '').slice(0, 32),
        status: project.status,
        notes: (project.notes ?? '').trim().slice(0, 2000),
        clientUpdatedAt: project.updatedAt,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteCraftsmanProjectFromCloud(uid: string, projectId: string): Promise<void> {
  const path = `users/${uid}/craftsmanProjects/${projectId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'craftsmanProjects', projectId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function pushCraftsmanMaterialLogToCloud(
  uid: string,
  log: CraftsmanMaterialLog
): Promise<void> {
  const path = `users/${uid}/craftsmanMaterialLogs/${log.id}`;
  const ref = doc(db, 'users', uid, 'craftsmanMaterialLogs', log.id);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, toFirestoreCraftsmanMaterialLogCreate(uid, log));
    } else {
      await updateDoc(ref, {
        craftsmanId: log.craftsmanId,
        projectId: log.projectId,
        materialId: log.materialId,
        ...(log.materialCodeSnapshot
          ? { materialCodeSnapshot: log.materialCodeSnapshot.slice(0, 64) }
          : {}),
        ...(log.materialNameSnapshot
          ? { materialNameSnapshot: log.materialNameSnapshot.slice(0, 200) }
          : {}),
        ...(log.unitCodeSnapshot ? { unitCodeSnapshot: log.unitCodeSnapshot.slice(0, 32) } : {}),
        takenDate: log.takenDate.slice(0, 32),
        quantity: Math.max(0.0001, Number(log.quantity) || 0),
        returnedQuantity: Math.max(0, Number(log.returnedQuantity) || 0),
        unitCost: Math.max(0, Number(log.unitCost) || 0),
        totalCost: Math.max(0, Number(log.totalCost) || 0),
        deductedFromStock: Boolean(log.deductedFromStock),
        ...(log.linkedTransactionId
          ? { linkedTransactionId: log.linkedTransactionId.slice(0, 128) }
          : {}),
        notes: (log.notes ?? '').trim().slice(0, 2000),
        clientUpdatedAt: log.updatedAt,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteCraftsmanMaterialLogFromCloud(
  uid: string,
  logId: string
): Promise<void> {
  const path = `users/${uid}/craftsmanMaterialLogs/${logId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'craftsmanMaterialLogs', logId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function executeAtomicCloudTransaction(
  uid: string,
  params: {
    queuedTransactionId: string;
    input: CreateTransactionInput;
    expectedPreviousStock?: number;
    expectedUpdatedAt?: string;
    allowUpdatedServerStock?: boolean;
  }
): Promise<
  | { status: 'synced'; transaction: StockTransaction; updatedMaterial: Material }
  | { status: 'duplicate' }
  | { status: 'conflict'; reason: string; serverStock?: number }
> {
  const matPath = `users/${uid}/materials/${params.input.materialId}`;
  const txPath = `users/${uid}/transactions/${params.queuedTransactionId}`;
  const matRef = doc(db, 'users', uid, 'materials', params.input.materialId);
  const txRef = doc(db, 'users', uid, 'transactions', params.queuedTransactionId);

  try {
    const outcome = await runTransaction(db, async (tx) => {
      const [txSnap, matSnap] = await Promise.all([tx.get(txRef), tx.get(matRef)]);
      const serverMaterial = matSnap.exists()
        ? fromFirestoreMaterial(matSnap.data() as Record<string, unknown>)
        : null;

      const check = evaluateServerTransactionSync({
        serverMaterial,
        transactionAlreadyExists: txSnap.exists(),
        queuedTransactionId: params.queuedTransactionId,
        expectedPreviousStock: params.expectedPreviousStock,
        input: params.input,
        allowUpdatedServerStock: params.allowUpdatedServerStock,
        allowNegativeStock: inventoryStorage.getWorkshopSettings().inventoryPrefs.allowNegativeStock,
        updatedAt: params.expectedUpdatedAt,
      });

      if (check.status !== 'ready') {
        return check;
      }

      tx.update(matRef, {
        currentStock: check.updatedMaterial.currentStock,
        purchasePrice: check.updatedMaterial.purchasePrice,
        clientUpdatedAt: check.updatedMaterial.updatedAt,
        updatedAt: serverTimestamp(),
      });

      tx.set(txRef, toFirestoreTransactionCreate(uid, check.transaction));
      return {
        status: 'synced' as const,
        transaction: check.transaction,
        updatedMaterial: check.updatedMaterial,
      };
    });

    return outcome;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${matPath} & ${txPath}`);
  }
}

export async function reverseCloudTransaction(
  uid: string,
  params: { transactionId: string; materialId: string; updatedAt?: string }
): Promise<{ ok: true; updatedMaterial: Material } | { ok: false; error: string }> {
  const matRef = doc(db, 'users', uid, 'materials', params.materialId);
  const txRef = doc(db, 'users', uid, 'transactions', params.transactionId);
  const path = `users/${uid}/transactions/${params.transactionId}`;

  try {
    return await runTransaction(db, async (tx) => {
      const [txSnap, matSnap] = await Promise.all([tx.get(txRef), tx.get(matRef)]);
      if (!txSnap.exists()) {
        return { ok: false as const, error: 'Transaction was already reversed or deleted in cloud.' };
      }
      if (!matSnap.exists()) {
        return { ok: false as const, error: 'Associated material no longer exists in cloud.' };
      }

      const serverTx = fromFirestoreTransaction(txSnap.data() as Record<string, unknown>);
      const serverMat = fromFirestoreMaterial(matSnap.data() as Record<string, unknown>);
      const revertedStock = Math.round((serverMat.currentStock - serverTx.stockDelta) * 10000) / 10000;
      const allowNeg = inventoryStorage.getWorkshopSettings().inventoryPrefs.allowNegativeStock;
      if (!allowNeg && revertedStock < 0) {
        return {
          ok: false as const,
          error: `Cannot reverse ${serverTx.id}: reverting would make ${serverMat.materialCode} stock negative (${revertedStock}).`,
        };
      }

      const nowIso = params.updatedAt ?? new Date().toISOString();
      tx.update(matRef, {
        currentStock: revertedStock,
        purchasePrice: serverMat.purchasePrice,
        clientUpdatedAt: nowIso,
        updatedAt: serverTimestamp(),
      });
      tx.delete(txRef);

      return {
        ok: true as const,
        updatedMaterial: { ...serverMat, currentStock: revertedStock, updatedAt: nowIso },
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteTransactionFromCloud(
  uid: string,
  transactionId: string
): Promise<void> {
  const path = `users/${uid}/transactions/${transactionId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'transactions', transactionId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function flushPendingSyncQueue(
  uid: string,
  queue: PendingSyncOperation[]
): Promise<{
  remainingQueue: PendingSyncOperation[];
  conflictOps: PendingSyncOperation[];
  processedOpIds: string[];
  syncedMaterials: Material[];
  syncedCount: number;
  duplicateCount: number;
  conflictCount: number;
}> {
  const remainingQueue: PendingSyncOperation[] = [];
  const conflictOps: PendingSyncOperation[] = [];
  const processedOpIds: string[] = [];
  const syncedMaterialsMap = new Map<string, Material>();
  let syncedCount = 0;
  let duplicateCount = 0;
  let conflictCount = 0;

  for (const op of queue) {
    if (op.ownerId !== uid && op.ownerId !== 'local') {
      remainingQueue.push(op);
      continue;
    }

    if (op.status === 'conflict' && op.payload.kind !== 'upsert_material') {
      remainingQueue.push(op);
      conflictOps.push(op);
      conflictCount += 1;
      continue;
    }

    const p = op.payload;
    if (p.kind === 'upsert_category') {
      await pushCategoryToCloud(uid, p.category);
      syncedCount += 1;
      processedOpIds.push(op.opId);
    } else if (p.kind === 'delete_category') {
      await deleteCategoryFromCloud(uid, p.categoryId);
      syncedCount += 1;
      processedOpIds.push(op.opId);
    } else if (p.kind === 'upsert_unit') {
      await pushUnitToCloud(uid, p.unit);
      syncedCount += 1;
      processedOpIds.push(op.opId);
    } else if (p.kind === 'delete_unit') {
      await deleteUnitFromCloud(uid, p.unitId);
      syncedCount += 1;
      processedOpIds.push(op.opId);
    } else if (p.kind === 'upsert_material') {
      const res = await pushMaterialToCloud(uid, p.material, { forceOverwrite: true });
      processedOpIds.push(op.opId);
      if (res.status === 'conflict') {
        const conflictOp: PendingSyncOperation = {
          ...op,
          ownerId: uid,
          status: 'conflict',
          conflictReason: res.reason,
        };
        remainingQueue.push(conflictOp);
        conflictOps.push(conflictOp);
        conflictCount += 1;
      } else {
        syncedCount += 1;
        syncedMaterialsMap.set(res.updatedMaterial.id, res.updatedMaterial);
      }
    } else if (p.kind === 'archive_material') {
      await updateMaterialStatusInCloud(uid, p.materialId, p.status, p.updatedAt);
      syncedCount += 1;
      processedOpIds.push(op.opId);
    } else if (p.kind === 'delete_material') {
      await deleteMaterialFromCloud(uid, p.materialId);
      syncedCount += 1;
      processedOpIds.push(op.opId);
    } else if (p.kind === 'record_transaction') {
      const res = await executeAtomicCloudTransaction(uid, {
        queuedTransactionId: p.transaction.id,
        input: p.input,
        expectedPreviousStock: p.expectedPreviousStock,
        expectedUpdatedAt: p.transaction.createdAt,
      });
      processedOpIds.push(op.opId);
      if (res.status === 'duplicate') {
        duplicateCount += 1;
      } else if (res.status === 'conflict') {
        const conflictOp: PendingSyncOperation = {
          ...op,
          ownerId: uid,
          status: 'conflict',
          conflictReason: res.reason,
          serverStockAtConflict: res.serverStock,
        };
        remainingQueue.push(conflictOp);
        conflictOps.push(conflictOp);
        conflictCount += 1;
      } else {
        syncedCount += 1;
        syncedMaterialsMap.set(res.updatedMaterial.id, res.updatedMaterial);
      }
    } else if (p.kind === 'reverse_transaction') {
      const res = await reverseCloudTransaction(uid, {
        transactionId: p.transactionId,
        materialId: p.materialId,
      });
      processedOpIds.push(op.opId);
      if (!res.ok) {
        const conflictOp: PendingSyncOperation = {
          ...op,
          ownerId: uid,
          status: 'conflict',
          conflictReason: res.error,
        };
        remainingQueue.push(conflictOp);
        conflictOps.push(conflictOp);
        conflictCount += 1;
      } else {
        syncedCount += 1;
        syncedMaterialsMap.set(res.updatedMaterial.id, res.updatedMaterial);
      }
    } else if (p.kind === 'delete_transaction') {
      await deleteTransactionFromCloud(uid, p.transactionId);
      syncedCount += 1;
      processedOpIds.push(op.opId);
    } else if (p.kind === 'upsert_purchase_order') {
      await pushPurchaseOrderToCloud(uid, p.purchaseOrder);
      syncedCount += 1;
      processedOpIds.push(op.opId);
    } else if (p.kind === 'delete_purchase_order') {
      await deletePurchaseOrderFromCloud(uid, p.purchaseOrderId);
      syncedCount += 1;
      processedOpIds.push(op.opId);
    } else if (p.kind === 'upsert_craftsman') {
      await pushCraftsmanToCloud(uid, p.craftsman);
      syncedCount += 1;
      processedOpIds.push(op.opId);
    } else if (p.kind === 'delete_craftsman') {
      await deleteCraftsmanFromCloud(uid, p.craftsmanId);
      syncedCount += 1;
      processedOpIds.push(op.opId);
    } else if (p.kind === 'upsert_craftsman_project') {
      await pushCraftsmanProjectToCloud(uid, p.project);
      syncedCount += 1;
      processedOpIds.push(op.opId);
    } else if (p.kind === 'delete_craftsman_project') {
      await deleteCraftsmanProjectFromCloud(uid, p.projectId);
      syncedCount += 1;
      processedOpIds.push(op.opId);
    } else if (p.kind === 'upsert_craftsman_material_log') {
      await pushCraftsmanMaterialLogToCloud(uid, p.log);
      syncedCount += 1;
      processedOpIds.push(op.opId);
    } else if (p.kind === 'delete_craftsman_material_log') {
      await deleteCraftsmanMaterialLogFromCloud(uid, p.logId);
      syncedCount += 1;
      processedOpIds.push(op.opId);
    } else if (p.kind === 'record_activity') {
      await pushActivityToCloud(uid, p.activity);
      syncedCount += 1;
      processedOpIds.push(op.opId);
    }
  }

  return {
    remainingQueue,
    conflictOps,
    processedOpIds,
    syncedMaterials: Array.from(syncedMaterialsMap.values()),
    syncedCount,
    duplicateCount,
    conflictCount,
  };
}

async function commitInBatches(operations: Array<(batch: ReturnType<typeof writeBatch>) => void>, pathContext: string) {
  for (let i = 0; i < operations.length; i += 350) {
    const batch = writeBatch(db);
    operations.slice(i, i + 350).forEach((fn) => fn(batch));
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, pathContext);
    }
  }
}

export async function migrateLocalDataToCloud(
  uid: string,
  localSnapshot: InventorySnapshotData
): Promise<{
  migratedMaterials: number;
  migratedCategories: number;
  migratedUnits: number;
  migratedTransactions: number;
  migratedActivities: number;
  skippedDuplicates: number;
  verifiedCloudCounts: {
    materials: number;
    categories: number;
    units: number;
    transactions: number;
    activities: number;
  };
}> {
  // 1. Always preserve local pre-migration snapshot first
  inventoryStorage.savePreMigrationBackup({
    createdAt: new Date().toISOString(),
    uid,
    snapshot: localSnapshot,
  });

  // 2. Fetch existing cloud state to prevent duplicate IDs or duplicate material codes
  const cloud = await fetchCloudSnapshot(uid);
  const plan = planNonOverwritingImport(cloud.snapshot, localSnapshot);

  // 3. Commit categories, units, materials, and suppliers first (so material docs exist before transactions)
  const setupOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];

  for (const cat of plan.newCategories) {
    const ref = doc(db, 'users', uid, 'categories', cat.id);
    setupOps.push((batch) => batch.set(ref, toFirestoreCategoryCreate(uid, cat)));
  }

  for (const unit of plan.newUnits) {
    const ref = doc(db, 'users', uid, 'units', unit.id);
    setupOps.push((batch) => batch.set(ref, toFirestoreUnitCreate(uid, unit)));
  }

  const uniqueSuppliers = new Map<string, string>();
  for (const mat of plan.newMaterials) {
    const ref = doc(db, 'users', uid, 'materials', mat.id);
    setupOps.push((batch) => batch.set(ref, toFirestoreMaterialCreate(uid, mat)));
    if (mat.supplier.trim()) {
      uniqueSuppliers.set(slugifySupplierId(mat.supplier), mat.supplier.trim().slice(0, 160));
    }
  }

  let existingSupplierIds = new Set<string>();
  try {
    const existingSupSnap = await getDocs(
      query(collection(db, 'users', uid, 'suppliers'), where('ownerId', '==', uid), limit(500))
    );
    existingSupplierIds = new Set(existingSupSnap.docs.map((d) => d.id));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `users/${uid}/suppliers`);
  }

  for (const [supId, supName] of uniqueSuppliers.entries()) {
    const ref = doc(db, 'users', uid, 'suppliers', supId);
    if (existingSupplierIds.has(supId)) {
      setupOps.push((batch) =>
        batch.update(ref, {
          name: supName,
          updatedAt: serverTimestamp(),
        })
      );
    } else {
      setupOps.push((batch) =>
        batch.set(ref, {
          id: supId,
          ownerId: uid,
          name: supName,
          contactName: '',
          email: '',
          phone: '',
          notes: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    }
  }

  for (const c of plan.newCraftsmen) {
    const ref = doc(db, 'users', uid, 'craftsmen', c.id);
    setupOps.push((batch) => batch.set(ref, toFirestoreCraftsmanCreate(uid, c)));
  }

  if (setupOps.length > 0) {
    await commitInBatches(setupOps, `users/${uid}/migration-catalog`);
  }

  const projectOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
  for (const p of plan.newCraftsmanProjects) {
    const ref = doc(db, 'users', uid, 'craftsmanProjects', p.id);
    projectOps.push((batch) => batch.set(ref, toFirestoreCraftsmanProjectCreate(uid, p)));
  }
  if (projectOps.length > 0) {
    await commitInBatches(projectOps, `users/${uid}/migration-projects`);
  }

  // 4. Commit transactions, activities, purchase orders, and craftsman material logs after parent docs exist
  const ledgerOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
  for (const tx of plan.newTransactions) {
    const ref = doc(db, 'users', uid, 'transactions', tx.id);
    ledgerOps.push((batch) => batch.set(ref, toFirestoreTransactionCreate(uid, tx)));
  }
  for (const act of plan.newActivities) {
    const ref = doc(db, 'users', uid, 'activities', act.id);
    ledgerOps.push((batch) => batch.set(ref, toFirestoreActivityCreate(uid, act)));
  }
  for (const po of plan.newPurchaseOrders) {
    const ref = doc(db, 'users', uid, 'purchaseOrders', po.id);
    ledgerOps.push((batch) => batch.set(ref, toFirestorePurchaseOrderCreate(uid, po)));
  }
  for (const l of plan.newCraftsmanMaterialLogs) {
    const ref = doc(db, 'users', uid, 'craftsmanMaterialLogs', l.id);
    ledgerOps.push((batch) => batch.set(ref, toFirestoreCraftsmanMaterialLogCreate(uid, l)));
  }

  if (ledgerOps.length > 0) {
    await commitInBatches(ledgerOps, `users/${uid}/migration-ledger`);
  }

  // 5. Verify post-migration cloud record counts
  const verified = await fetchCloudSnapshot(uid);
  const verifiedCloudCounts = {
    materials: verified.snapshot.materials.length,
    categories: verified.snapshot.categories.length,
    units: verified.snapshot.units.length,
    transactions: verified.snapshot.transactions.length,
    activities: verified.snapshot.activities.length,
  };

  const preBackup = inventoryStorage.getPreMigrationBackup();
  if (preBackup) {
    inventoryStorage.savePreMigrationBackup({
      ...preBackup,
      verifiedCloudCounts,
    });
  }
  inventoryStorage.markUidMigrated(uid);

  const skippedDuplicates =
    plan.skippedCategories +
    plan.skippedUnits +
    plan.skippedMaterials.length +
    plan.skippedTransactions +
    plan.skippedActivities +
    plan.skippedPurchaseOrders +
    plan.skippedCraftsmen +
    plan.skippedCraftsmanProjects +
    plan.skippedCraftsmanMaterialLogs;

  return {
    migratedMaterials: plan.newMaterials.length,
    migratedCategories: plan.newCategories.length,
    migratedUnits: plan.newUnits.length,
    migratedTransactions: plan.newTransactions.length,
    migratedActivities: plan.newActivities.length,
    skippedDuplicates,
    verifiedCloudCounts,
  };
}

export async function createCloudBackup(
  uid: string,
  label: string,
  snapshot: InventorySnapshotData
): Promise<CloudBackupRecord> {
  const backupId = `bkp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const nowIso = new Date().toISOString();
  const normalizedMaterials = snapshot.materials.map(normalizeMaterialForCloud);
  const boundedSnapshot: InventorySnapshotData = {
    materials: normalizedMaterials,
    categories: snapshot.categories,
    units: snapshot.units,
    transactions: snapshot.transactions.slice(0, 500),
    activities: snapshot.activities.slice(0, 100),
    purchaseOrders: (snapshot.purchaseOrders ?? []).slice(0, 200),
    craftsmen: (snapshot.craftsmen ?? []).slice(0, 200),
    craftsmanProjects: (snapshot.craftsmanProjects ?? []).slice(0, 400),
    craftsmanMaterialLogs: (snapshot.craftsmanMaterialLogs ?? []).slice(0, 700),
  };

  const summaryCounts = {
    materials: boundedSnapshot.materials.length,
    categories: boundedSnapshot.categories.length,
    units: boundedSnapshot.units.length,
    transactions: boundedSnapshot.transactions.length,
    activities: boundedSnapshot.activities.length,
    purchaseOrders: boundedSnapshot.purchaseOrders?.length ?? 0,
    craftsmen: boundedSnapshot.craftsmen?.length ?? 0,
    craftsmanProjects: boundedSnapshot.craftsmanProjects?.length ?? 0,
    craftsmanMaterialLogs: boundedSnapshot.craftsmanMaterialLogs?.length ?? 0,
  };

  const path = `users/${uid}/backups/${backupId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'backups', backupId), {
      id: backupId,
      ownerId: uid,
      label: label.trim().slice(0, 160) || 'Manual Cloud Backup',
      summaryCounts,
      snapshot: boundedSnapshot,
      clientCreatedAt: nowIso,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  return {
    id: backupId,
    label: label.trim().slice(0, 160) || 'Manual Cloud Backup',
    summaryCounts,
    snapshot: boundedSnapshot,
    createdAt: nowIso,
  };
}

export async function restoreCloudBackup(
  uid: string,
  backup: CloudBackupRecord,
  mode: 'merge' | 'replace',
  currentCloudSnapshot: InventorySnapshotData
): Promise<{
  restoredMaterials: number;
  restoredCategories: number;
  restoredUnits: number;
  restoredTransactions: number;
  skippedDuplicates: number;
}> {
  // Always create a safety backup first so no data is ever lost unexpectedly
  await createCloudBackup(uid, `Pre-Restore Safety Snapshot (${backup.label})`, currentCloudSnapshot);

  if (mode === 'merge') {
    const plan = planNonOverwritingImport(currentCloudSnapshot, backup.snapshot);
    const catalogOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
    for (const c of plan.newCategories) {
      catalogOps.push((b) => b.set(doc(db, 'users', uid, 'categories', c.id), toFirestoreCategoryCreate(uid, c)));
    }
    for (const u of plan.newUnits) {
      catalogOps.push((b) => b.set(doc(db, 'users', uid, 'units', u.id), toFirestoreUnitCreate(uid, u)));
    }
    for (const m of plan.newMaterials) {
      catalogOps.push((b) => b.set(doc(db, 'users', uid, 'materials', m.id), toFirestoreMaterialCreate(uid, m)));
    }
    for (const cr of plan.newCraftsmen) {
      catalogOps.push((b) => b.set(doc(db, 'users', uid, 'craftsmen', cr.id), toFirestoreCraftsmanCreate(uid, cr)));
    }
    if (catalogOps.length > 0) await commitInBatches(catalogOps, `users/${uid}/restore-merge-catalog`);

    const projectOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
    for (const p of plan.newCraftsmanProjects) {
      projectOps.push((b) => b.set(doc(db, 'users', uid, 'craftsmanProjects', p.id), toFirestoreCraftsmanProjectCreate(uid, p)));
    }
    if (projectOps.length > 0) await commitInBatches(projectOps, `users/${uid}/restore-merge-projects`);

    const ledgerOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
    for (const t of plan.newTransactions) {
      ledgerOps.push((b) => b.set(doc(db, 'users', uid, 'transactions', t.id), toFirestoreTransactionCreate(uid, t)));
    }
    for (const a of plan.newActivities) {
      ledgerOps.push((b) => b.set(doc(db, 'users', uid, 'activities', a.id), toFirestoreActivityCreate(uid, a)));
    }
    for (const po of plan.newPurchaseOrders) {
      ledgerOps.push((b) => b.set(doc(db, 'users', uid, 'purchaseOrders', po.id), toFirestorePurchaseOrderCreate(uid, po)));
    }
    for (const l of plan.newCraftsmanMaterialLogs) {
      ledgerOps.push((b) => b.set(doc(db, 'users', uid, 'craftsmanMaterialLogs', l.id), toFirestoreCraftsmanMaterialLogCreate(uid, l)));
    }
    if (ledgerOps.length > 0) await commitInBatches(ledgerOps, `users/${uid}/restore-merge-ledger`);

    return {
      restoredMaterials: plan.newMaterials.length,
      restoredCategories: plan.newCategories.length,
      restoredUnits: plan.newUnits.length,
      restoredTransactions: plan.newTransactions.length,
      skippedDuplicates:
        plan.skippedCategories +
        plan.skippedUnits +
        plan.skippedMaterials.length +
        plan.skippedTransactions +
        plan.skippedActivities +
        plan.skippedPurchaseOrders +
        plan.skippedCraftsmen +
        plan.skippedCraftsmanProjects +
        plan.skippedCraftsmanMaterialLogs,
    };
  }

  // Replace mode (explicitly confirmed by user): clear current docs and write backup snapshot
  const deleteOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
  for (const l of currentCloudSnapshot.craftsmanMaterialLogs ?? []) {
    deleteOps.push((b) => b.delete(doc(db, 'users', uid, 'craftsmanMaterialLogs', l.id)));
  }
  for (const p of currentCloudSnapshot.craftsmanProjects ?? []) {
    deleteOps.push((b) => b.delete(doc(db, 'users', uid, 'craftsmanProjects', p.id)));
  }
  for (const cr of currentCloudSnapshot.craftsmen ?? []) {
    deleteOps.push((b) => b.delete(doc(db, 'users', uid, 'craftsmen', cr.id)));
  }
  for (const t of currentCloudSnapshot.transactions) {
    deleteOps.push((b) => b.delete(doc(db, 'users', uid, 'transactions', t.id)));
  }
  for (const a of currentCloudSnapshot.activities) {
    deleteOps.push((b) => b.delete(doc(db, 'users', uid, 'activities', a.id)));
  }
  for (const po of currentCloudSnapshot.purchaseOrders ?? []) {
    deleteOps.push((b) => b.delete(doc(db, 'users', uid, 'purchaseOrders', po.id)));
  }
  for (const m of currentCloudSnapshot.materials) {
    deleteOps.push((b) => b.delete(doc(db, 'users', uid, 'materials', m.id)));
  }
  for (const c of currentCloudSnapshot.categories) {
    deleteOps.push((b) => b.delete(doc(db, 'users', uid, 'categories', c.id)));
  }
  for (const u of currentCloudSnapshot.units) {
    deleteOps.push((b) => b.delete(doc(db, 'users', uid, 'units', u.id)));
  }
  if (deleteOps.length > 0) await commitInBatches(deleteOps, `users/${uid}/restore-replace-clear`);

  const writeCatalogOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
  for (const c of backup.snapshot.categories) {
    writeCatalogOps.push((b) => b.set(doc(db, 'users', uid, 'categories', c.id), toFirestoreCategoryCreate(uid, c)));
  }
  for (const u of backup.snapshot.units) {
    writeCatalogOps.push((b) => b.set(doc(db, 'users', uid, 'units', u.id), toFirestoreUnitCreate(uid, u)));
  }
  for (const m of backup.snapshot.materials) {
    writeCatalogOps.push((b) => b.set(doc(db, 'users', uid, 'materials', m.id), toFirestoreMaterialCreate(uid, m)));
  }
  for (const cr of backup.snapshot.craftsmen ?? []) {
    writeCatalogOps.push((b) => b.set(doc(db, 'users', uid, 'craftsmen', cr.id), toFirestoreCraftsmanCreate(uid, cr)));
  }
  if (writeCatalogOps.length > 0) await commitInBatches(writeCatalogOps, `users/${uid}/restore-replace-catalog`);

  const writeProjectOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
  for (const p of backup.snapshot.craftsmanProjects ?? []) {
    writeProjectOps.push((b) => b.set(doc(db, 'users', uid, 'craftsmanProjects', p.id), toFirestoreCraftsmanProjectCreate(uid, p)));
  }
  if (writeProjectOps.length > 0) await commitInBatches(writeProjectOps, `users/${uid}/restore-replace-projects`);

  const writeLedgerOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
  for (const t of backup.snapshot.transactions) {
    writeLedgerOps.push((b) => b.set(doc(db, 'users', uid, 'transactions', t.id), toFirestoreTransactionCreate(uid, t)));
  }
  for (const a of backup.snapshot.activities) {
    writeLedgerOps.push((b) => b.set(doc(db, 'users', uid, 'activities', a.id), toFirestoreActivityCreate(uid, a)));
  }
  for (const po of backup.snapshot.purchaseOrders ?? []) {
    writeLedgerOps.push((b) => b.set(doc(db, 'users', uid, 'purchaseOrders', po.id), toFirestorePurchaseOrderCreate(uid, po)));
  }
  for (const l of backup.snapshot.craftsmanMaterialLogs ?? []) {
    writeLedgerOps.push((b) => b.set(doc(db, 'users', uid, 'craftsmanMaterialLogs', l.id), toFirestoreCraftsmanMaterialLogCreate(uid, l)));
  }
  if (writeLedgerOps.length > 0) await commitInBatches(writeLedgerOps, `users/${uid}/restore-replace-ledger`);

  return {
    restoredMaterials: backup.snapshot.materials.length,
    restoredCategories: backup.snapshot.categories.length,
    restoredUnits: backup.snapshot.units.length,
    restoredTransactions: backup.snapshot.transactions.length,
    skippedDuplicates: 0,
  };
}

export async function importNonOverwritingToCloud(
  uid: string,
  currentSnapshot: InventorySnapshotData,
  incomingSnapshot: InventorySnapshotData
): Promise<{
  importedMaterials: number;
  importedCategories: number;
  importedUnits: number;
  importedTransactions: number;
  skippedCount: number;
}> {
  const plan = planNonOverwritingImport(currentSnapshot, incomingSnapshot);

  const catalogOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
  for (const c of plan.newCategories) {
    catalogOps.push((b) => b.set(doc(db, 'users', uid, 'categories', c.id), toFirestoreCategoryCreate(uid, c)));
  }
  for (const u of plan.newUnits) {
    catalogOps.push((b) => b.set(doc(db, 'users', uid, 'units', u.id), toFirestoreUnitCreate(uid, u)));
  }
  for (const m of plan.newMaterials) {
    catalogOps.push((b) => b.set(doc(db, 'users', uid, 'materials', m.id), toFirestoreMaterialCreate(uid, m)));
  }
  for (const cr of plan.newCraftsmen) {
    catalogOps.push((b) => b.set(doc(db, 'users', uid, 'craftsmen', cr.id), toFirestoreCraftsmanCreate(uid, cr)));
  }
  if (catalogOps.length > 0) await commitInBatches(catalogOps, `users/${uid}/import-catalog`);

  const projectOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
  for (const p of plan.newCraftsmanProjects) {
    projectOps.push((b) => b.set(doc(db, 'users', uid, 'craftsmanProjects', p.id), toFirestoreCraftsmanProjectCreate(uid, p)));
  }
  if (projectOps.length > 0) await commitInBatches(projectOps, `users/${uid}/import-projects`);

  const ledgerOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
  for (const t of plan.newTransactions) {
    ledgerOps.push((b) => b.set(doc(db, 'users', uid, 'transactions', t.id), toFirestoreTransactionCreate(uid, t)));
  }
  for (const a of plan.newActivities) {
    ledgerOps.push((b) => b.set(doc(db, 'users', uid, 'activities', a.id), toFirestoreActivityCreate(uid, a)));
  }
  for (const po of plan.newPurchaseOrders) {
    ledgerOps.push((b) => b.set(doc(db, 'users', uid, 'purchaseOrders', po.id), toFirestorePurchaseOrderCreate(uid, po)));
  }
  for (const l of plan.newCraftsmanMaterialLogs) {
    ledgerOps.push((b) => b.set(doc(db, 'users', uid, 'craftsmanMaterialLogs', l.id), toFirestoreCraftsmanMaterialLogCreate(uid, l)));
  }
  if (ledgerOps.length > 0) await commitInBatches(ledgerOps, `users/${uid}/import-ledger`);

  return {
    importedMaterials: plan.newMaterials.length,
    importedCategories: plan.newCategories.length,
    importedUnits: plan.newUnits.length,
    importedTransactions: plan.newTransactions.length,
    skippedCount:
      plan.skippedCategories +
      plan.skippedUnits +
      plan.skippedMaterials.length +
      plan.skippedTransactions +
      plan.skippedActivities +
      plan.skippedPurchaseOrders +
      plan.skippedCraftsmen +
      plan.skippedCraftsmanProjects +
      plan.skippedCraftsmanMaterialLogs,
  };
}

// --- Phase 8: Workshop Settings, Logo Asset, Atomic Counters & Team Members ---

function fromFirestoreWorkshopSettings(data: Record<string, unknown>): WorkshopSettings {
  const clientUpdatedAt = tsToIso(data.clientUpdatedAt ?? data.updatedAt);
  return mergeWorkshopSettingsWithDefaults({
    id: String(data.id ?? 'default'),
    profile: data.profile as WorkshopSettings['profile'],
    pdfBranding: data.pdfBranding as WorkshopSettings['pdfBranding'],
    general: data.general as WorkshopSettings['general'],
    inventoryPrefs: data.inventoryPrefs as WorkshopSettings['inventoryPrefs'],
    numbering: data.numbering as WorkshopSettings['numbering'],
    updatedAt: clientUpdatedAt,
  });
}

function fromFirestoreBranding(data: Record<string, unknown>): WorkshopBrandingAsset {
  return {
    id: String(data.id ?? 'logo'),
    logoDataUrl: String(data.logoDataUrl ?? ''),
    logoMimeType: String(data.logoMimeType ?? ''),
    logoWidth: Number(data.logoWidth ?? 0),
    logoHeight: Number(data.logoHeight ?? 0),
    updatedAt: tsToIso(data.clientUpdatedAt ?? data.updatedAt),
  };
}

function fromFirestoreTeamMember(data: Record<string, unknown>): TeamMember {
  const created = tsToIso(data.createdAt);
  const updated = tsToIso(data.updatedAt, created);
  const role = data.role;
  return {
    id: String(data.id),
    fullName: String(data.fullName ?? ''),
    email: String(data.email ?? ''),
    phoneNumber: String(data.phoneNumber ?? ''),
    role:
      role === 'admin' || role === 'manager' || role === 'operator' || role === 'viewer'
        ? role
        : 'operator',
    department: String(data.department ?? ''),
    status: data.status === 'Inactive' ? 'Inactive' : 'Active',
    notes: String(data.notes ?? ''),
    createdAt: created,
    updatedAt: updated,
  };
}

export async function fetchWorkshopConfigSnapshot(uid: string): Promise<{
  workshopSettings: WorkshopSettings | null;
  workshopBranding: WorkshopBrandingAsset | null;
  teamMembers: TeamMember[];
}> {
  const [settingsSnap, brandingSnap, membersSnap] = await Promise.all([
    getDoc(doc(db, 'users', uid, 'workshopSettings', 'default')).catch((error) =>
      handleFirestoreError(error, OperationType.GET, `users/${uid}/workshopSettings/default`)
    ),
    getDoc(doc(db, 'users', uid, 'workshopBranding', 'logo')).catch((error) =>
      handleFirestoreError(error, OperationType.GET, `users/${uid}/workshopBranding/logo`)
    ),
    getDocs(
      query(collection(db, 'users', uid, 'teamMembers'), where('ownerId', '==', uid), limit(100))
    ).catch((error) =>
      handleFirestoreError(error, OperationType.LIST, `users/${uid}/teamMembers`)
    ),
  ]);

  const teamMembers = membersSnap.docs.map((d) =>
    fromFirestoreTeamMember(d.data() as Record<string, unknown>)
  );
  teamMembers.sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  return {
    workshopSettings: settingsSnap.exists()
      ? fromFirestoreWorkshopSettings(settingsSnap.data() as Record<string, unknown>)
      : null,
    workshopBranding: brandingSnap.exists()
      ? fromFirestoreBranding(brandingSnap.data() as Record<string, unknown>)
      : null,
    teamMembers,
  };
}

export function subscribeCloudWorkshopConfig(
  uid: string,
  handlers: {
    onWorkshopSettings: (settings: WorkshopSettings) => void;
    onWorkshopBranding: (branding: WorkshopBrandingAsset) => void;
    onTeamMembers: (members: TeamMember[]) => void;
    onError?: (error: Error) => void;
  }
): Unsubscribe {
  const unsubs: Unsubscribe[] = [];
  const notifyError = (error: unknown, op: OperationType, path: string) => {
    try {
      handleFirestoreError(error, op, path);
    } catch (wrapped) {
      handlers.onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
    }
  };

  unsubs.push(
    onSnapshot(
      doc(db, 'users', uid, 'workshopSettings', 'default'),
      (snap) => {
        if (snap.exists()) {
          handlers.onWorkshopSettings(
            fromFirestoreWorkshopSettings(snap.data() as Record<string, unknown>)
          );
        }
      },
      (error) => {
        notifyError(error, OperationType.GET, `users/${uid}/workshopSettings/default`);
      }
    )
  );

  unsubs.push(
    onSnapshot(
      doc(db, 'users', uid, 'workshopBranding', 'logo'),
      (snap) => {
        if (snap.exists()) {
          handlers.onWorkshopBranding(fromFirestoreBranding(snap.data() as Record<string, unknown>));
        } else {
          handlers.onWorkshopBranding(DEFAULT_WORKSHOP_BRANDING);
        }
      },
      (error) => {
        notifyError(error, OperationType.GET, `users/${uid}/workshopBranding/logo`);
      }
    )
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'users', uid, 'teamMembers'), where('ownerId', '==', uid), limit(100)),
      (snap) => {
        const items = snap.docs.map((d) =>
          fromFirestoreTeamMember(d.data() as Record<string, unknown>)
        );
        items.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
        handlers.onTeamMembers(items);
      },
      (error) => {
        notifyError(error, OperationType.LIST, `users/${uid}/teamMembers`);
      }
    )
  );

  return () => {
    unsubs.forEach((u) => u());
  };
}

export async function saveWorkshopSettingsCloud(
  uid: string,
  settings: WorkshopSettings
): Promise<void> {
  const path = `users/${uid}/workshopSettings/default`;
  const ref = doc(db, 'users', uid, 'workshopSettings', 'default');
  try {
    const snap = await getDoc(ref);
    const payload = {
      id: 'default',
      ownerId: uid,
      profile: settings.profile,
      pdfBranding: settings.pdfBranding,
      general: settings.general,
      inventoryPrefs: settings.inventoryPrefs,
      numbering: settings.numbering,
      clientUpdatedAt: settings.updatedAt,
      updatedAt: serverTimestamp(),
    };
    if (!snap.exists()) {
      await setDoc(ref, payload);
    } else {
      await updateDoc(ref, {
        profile: settings.profile,
        pdfBranding: settings.pdfBranding,
        general: settings.general,
        inventoryPrefs: settings.inventoryPrefs,
        numbering: settings.numbering,
        clientUpdatedAt: settings.updatedAt,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveWorkshopBrandingCloud(
  uid: string,
  branding: WorkshopBrandingAsset
): Promise<void> {
  const path = `users/${uid}/workshopBranding/logo`;
  const ref = doc(db, 'users', uid, 'workshopBranding', 'logo');
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        id: 'logo',
        ownerId: uid,
        logoDataUrl: branding.logoDataUrl,
        logoMimeType: branding.logoMimeType.slice(0, 64),
        logoWidth: branding.logoWidth,
        logoHeight: branding.logoHeight,
        clientUpdatedAt: branding.updatedAt,
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        logoDataUrl: branding.logoDataUrl,
        logoMimeType: branding.logoMimeType.slice(0, 64),
        logoWidth: branding.logoWidth,
        logoHeight: branding.logoHeight,
        clientUpdatedAt: branding.updatedAt,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function removeWorkshopBrandingCloud(uid: string): Promise<void> {
  const path = `users/${uid}/workshopBranding/logo`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'workshopBranding', 'logo'));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function allocateAtomicDocumentNumberCloud(
  uid: string,
  series: DocumentSeriesKey,
  numbering: DocumentNumberingSettings
): Promise<{ documentNumber: string; sequenceNumber: number; year: number }> {
  const path = `users/${uid}/counters/${series}`;
  const ref = doc(db, 'users', uid, 'counters', series);
  const cfg = getSeriesConfig(numbering, series);
  const currentYear = new Date().getFullYear();

  try {
    return await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      let nextSeq = 1;
      if (snap.exists()) {
        const data = snap.data();
        const prevSeq = Number(data.lastSequence ?? 0);
        const prevYear = Number(data.year ?? currentYear);
        nextSeq = cfg.includeYear && prevYear !== currentYear ? 1 : prevSeq + 1;
        tx.update(ref, {
          prefix: cfg.prefix.slice(0, 24),
          lastSequence: nextSeq,
          year: currentYear,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(ref, {
          id: series,
          ownerId: uid,
          prefix: cfg.prefix.slice(0, 24),
          lastSequence: nextSeq,
          year: currentYear,
          updatedAt: serverTimestamp(),
        });
      }
      return {
        documentNumber: formatDocumentSequence(numbering, series, nextSeq, currentYear),
        sequenceNumber: nextSeq,
        year: currentYear,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function upsertTeamMemberCloud(uid: string, member: TeamMember): Promise<void> {
  const path = `users/${uid}/teamMembers/${member.id}`;
  const ref = doc(db, 'users', uid, 'teamMembers', member.id);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        id: member.id,
        ownerId: uid,
        fullName: member.fullName.trim().slice(0, 120),
        email: member.email.trim().slice(0, 254),
        phoneNumber: member.phoneNumber.trim().slice(0, 40),
        role: member.role,
        department: member.department.trim().slice(0, 120),
        status: member.status,
        notes: member.notes.trim().slice(0, 1000),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        fullName: member.fullName.trim().slice(0, 120),
        email: member.email.trim().slice(0, 254),
        phoneNumber: member.phoneNumber.trim().slice(0, 40),
        role: member.role,
        department: member.department.trim().slice(0, 120),
        status: member.status,
        notes: member.notes.trim().slice(0, 1000),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteTeamMemberCloud(uid: string, memberId: string): Promise<void> {
  const path = `users/${uid}/teamMembers/${memberId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'teamMembers', memberId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

async function deleteCollectionForOwner(uid: string, subcol: string): Promise<void> {
  const path = `users/${uid}/${subcol}`;
  while (true) {
    let docsToDelete;
    try {
      const snap = await getDocs(
        query(collection(db, 'users', uid, subcol), where('ownerId', '==', uid), limit(350))
      );
      if (snap.empty) break;
      docsToDelete = snap.docs;
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }

    const batch = writeBatch(db);
    docsToDelete.forEach((d) => batch.delete(d.ref));
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }

    if (docsToDelete.length < 350) break;
  }
}

export async function deleteDocumentsByIdsCloud(
  uid: string,
  subcol:
    | 'materials'
    | 'categories'
    | 'units'
    | 'purchaseOrders'
    | 'transactions'
    | 'craftsmen'
    | 'craftsmanProjects'
    | 'craftsmanMaterialLogs',
  ids: string[]
): Promise<void> {
  if (ids.length === 0) return;
  const ops = ids.map((id) => (batch: ReturnType<typeof writeBatch>) => {
    batch.delete(doc(db, 'users', uid, subcol, id));
  });
  await commitInBatches(ops, `users/${uid}/${subcol}`);
}

export async function deleteAllWorkshopDataCloud(uid: string): Promise<void> {
  const collectionsToClear = [
    'craftsmanMaterialLogs',
    'craftsmanProjects',
    'craftsmen',
    'transactions',
    'purchaseOrders',
    'activities',
    'materials',
    'suppliers',
    'categories',
    'units',
    'counters',
  ];
  for (const colName of collectionsToClear) {
    await deleteCollectionForOwner(uid, colName);
  }
}

export async function restoreAllWorkshopDataCloud(
  uid: string,
  snapshot: InventorySnapshotData
): Promise<{
  restoredMaterials: number;
  restoredCategories: number;
  restoredUnits: number;
  restoredTransactions: number;
  restoredPurchaseOrders: number;
}> {
  await deleteAllWorkshopDataCloud(uid);

  const normalizedMaterials = snapshot.materials.map(normalizeMaterialForCloud);
  const materialIds = new Set(normalizedMaterials.map((m) => m.id));

  const catalogOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
  for (const c of snapshot.categories) {
    catalogOps.push((b) =>
      b.set(doc(db, 'users', uid, 'categories', c.id), toFirestoreCategoryCreate(uid, c))
    );
  }
  for (const u of snapshot.units) {
    catalogOps.push((b) => b.set(doc(db, 'users', uid, 'units', u.id), toFirestoreUnitCreate(uid, u)));
  }

  const uniqueSuppliers = new Map<string, string>();
  for (const m of normalizedMaterials) {
    catalogOps.push((b) =>
      b.set(doc(db, 'users', uid, 'materials', m.id), toFirestoreMaterialCreate(uid, m))
    );
    if (m.supplier.trim()) {
      uniqueSuppliers.set(slugifySupplierId(m.supplier), m.supplier.trim().slice(0, 160));
    }
  }
  for (const po of snapshot.purchaseOrders ?? []) {
    if (po.supplierName.trim()) {
      uniqueSuppliers.set(slugifySupplierId(po.supplierName), po.supplierName.trim().slice(0, 160));
    }
  }

  for (const [supId, supName] of uniqueSuppliers.entries()) {
    catalogOps.push((b) =>
      b.set(doc(db, 'users', uid, 'suppliers', supId), {
        id: supId,
        ownerId: uid,
        name: supName,
        contactName: '',
        email: '',
        phone: '',
        notes: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  }

  const craftsmanIds = new Set<string>();
  for (const cr of snapshot.craftsmen ?? []) {
    craftsmanIds.add(cr.id);
    catalogOps.push((b) =>
      b.set(doc(db, 'users', uid, 'craftsmen', cr.id), toFirestoreCraftsmanCreate(uid, cr))
    );
  }

  if (catalogOps.length > 0) {
    await commitInBatches(catalogOps, `users/${uid}/restore-all-catalog`);
  }

  const projectIds = new Set<string>();
  const validProjects = (snapshot.craftsmanProjects ?? []).filter((p) =>
    craftsmanIds.has(p.craftsmanId)
  );
  const projectOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
  for (const p of validProjects) {
    projectIds.add(p.id);
    projectOps.push((b) =>
      b.set(doc(db, 'users', uid, 'craftsmanProjects', p.id), toFirestoreCraftsmanProjectCreate(uid, p))
    );
  }
  if (projectOps.length > 0) {
    await commitInBatches(projectOps, `users/${uid}/restore-all-projects`);
  }

  const validTransactions = snapshot.transactions.filter((t) => materialIds.has(t.materialId));
  const validPurchaseOrders = (snapshot.purchaseOrders ?? []).filter(
    (po) => Array.isArray(po.items) && po.items.length >= 1
  );
  const validMaterialLogs = (snapshot.craftsmanMaterialLogs ?? []).filter(
    (l) => craftsmanIds.has(l.craftsmanId) && projectIds.has(l.projectId)
  );

  const ledgerOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
  for (const t of validTransactions) {
    ledgerOps.push((b) =>
      b.set(doc(db, 'users', uid, 'transactions', t.id), toFirestoreTransactionCreate(uid, t))
    );
  }
  for (const a of snapshot.activities) {
    ledgerOps.push((b) =>
      b.set(doc(db, 'users', uid, 'activities', a.id), toFirestoreActivityCreate(uid, a))
    );
  }
  for (const po of validPurchaseOrders) {
    ledgerOps.push((b) =>
      b.set(doc(db, 'users', uid, 'purchaseOrders', po.id), toFirestorePurchaseOrderCreate(uid, po))
    );
  }
  for (const l of validMaterialLogs) {
    ledgerOps.push((b) =>
      b.set(
        doc(db, 'users', uid, 'craftsmanMaterialLogs', l.id),
        toFirestoreCraftsmanMaterialLogCreate(uid, l)
      )
    );
  }

  if (ledgerOps.length > 0) {
    await commitInBatches(ledgerOps, `users/${uid}/restore-all-ledger`);
  }

  return {
    restoredMaterials: normalizedMaterials.length,
    restoredCategories: snapshot.categories.length,
    restoredUnits: snapshot.units.length,
    restoredTransactions: validTransactions.length,
    restoredPurchaseOrders: validPurchaseOrders.length,
  };
}
