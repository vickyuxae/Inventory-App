import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ActivityActionType,
  ActivityEntityType,
  ActivityLog,
  AutoSyncPreferences,
  Category,
  CloudBackupRecord,
  Craftsman,
  CraftsmanMaterialLog,
  CraftsmanProject,
  CraftsmanStatus,
  CraftsmanWorkStatus,
  CreateTransactionInput,
  InventoryExportBundle,
  InventorySnapshotData,
  Material,
  MaterialFormValues,
  MigrationCandidate,
  NavigationTargetId,
  PendingSyncOperation,
  PendingSyncOperationPayload,
  PurchaseOrder,
  PurchaseOrderItem,
  StockTransaction,
  SyncStatusState,
  ThemeMode,
  UnitOfMeasurement,
} from '../types/inventory';
import {
  generateNextCraftsmanId,
  generateNextCraftsmanMaterialLogId,
  generateNextCraftsmanProjectId,
  generateNextMaterialId,
  generateNextProjectCode,
  generateNextPurchaseOrderId,
  inventoryStorage,
  PreMigrationBackupRecord,
  sortCategoriesByPreference,
  sortUnitsByPreference,
} from '../services/storage';
import {
  executeStockTransaction,
  reverseStockTransaction,
  TRANSACTION_ACTIVITY_ACTION,
  TRANSACTION_LABELS,
} from '../services/transactions';
import {
  createCloudBackup,
  deleteAllWorkshopDataCloud,
  deleteDocumentsByIdsCloud,
  deleteTransactionFromCloud,
  executeAtomicCloudTransaction,
  fetchCloudSnapshot,
  flushPendingSyncQueue,
  importNonOverwritingToCloud,
  migrateLocalDataToCloud,
  pushMaterialToCloud,
  restoreAllWorkshopDataCloud,
  restoreCloudBackup,
  reverseCloudTransaction,
  subscribeCloudInventory,
  upsertCloudSettings,
} from '../services/cloudSync';
import {
  ImportMergePlan,
  normalizeMaterialForCloud,
  planNonOverwritingImport,
  validateExportBundle,
} from '../services/syncValidation';
import { deriveCraftsmenFromUsageTransactions } from '../services/craftsmanUsageSync';
import {
  DEFAULT_ACTIVITIES,
  DEFAULT_CATEGORIES,
  DEFAULT_MATERIALS,
  DEFAULT_TRANSACTIONS,
  DEFAULT_UNITS,
} from '../data/seedData';
import {
  DELIVERY_SHEETS_CATEGORY_SEED,
  isDeliverySheetCategory,
} from '../services/materialClassification';
import { formatFirestoreErrorForUser } from '../lib/firebase';
import { useAuth } from './AuthContext';
import { mapTransactionTypeToSeries, useSettings } from './SettingsContext';

interface InventoryContextValue {
  materials: Material[];
  categories: Category[];
  units: UnitOfMeasurement[];
  activities: ActivityLog[];
  transactions: StockTransaction[];
  purchaseOrders: PurchaseOrder[];
  theme: ThemeMode;
  toggleTheme: () => void;

  // Material CRUD
  addMaterial: (values: MaterialFormValues) => Material;
  updateMaterial: (id: string, values: MaterialFormValues) => Material | null;
  toggleArchiveMaterial: (id: string) => void;
  deleteMaterial: (id: string) => void;
  isMaterialCodeUnique: (code: string, excludeMaterialId?: string) => boolean;

  // Category CRUD & Ordering
  addCategory: (data: { name: string; description: string; subcategories: string[] }) => Category;
  updateCategory: (
    id: string,
    data: { name: string; description: string; subcategories: string[] }
  ) => Category | null;
  deleteCategory: (id: string) => { ok: boolean; reason?: string };
  reorderCategories: (orderedIds: string[]) => void;
  moveCategory: (id: string, direction: 'up' | 'down' | 'top' | 'bottom') => void;
  resetCategoryOrder: () => void;
  ensureDeliverySheetsCategory: () => Category;

  // Unit CRUD & Ordering
  addUnit: (data: {
    code: string;
    name: string;
    dimensionType: UnitOfMeasurement['dimensionType'];
    description: string;
  }) => UnitOfMeasurement;
  updateUnit: (
    id: string,
    data: {
      code: string;
      name: string;
      dimensionType: UnitOfMeasurement['dimensionType'];
      description: string;
    }
  ) => UnitOfMeasurement | null;
  deleteUnit: (id: string) => { ok: boolean; reason?: string };
  reorderUnits: (orderedIds: string[]) => void;
  moveUnit: (id: string, direction: 'up' | 'down' | 'top' | 'bottom') => void;
  resetUnitOrder: () => void;

  // Phase 2 Stock Transactions
  recordTransaction: (
    input: CreateTransactionInput
  ) => { ok: boolean; error?: string; transaction?: StockTransaction };
  reverseTransaction: (transactionId: string) => { ok: boolean; error?: string };
  deleteTransaction: (transactionId: string) => void;

  // Phase 9 Purchase Orders
  createPurchaseOrder: (
    input: Omit<
      PurchaseOrder,
      | 'id'
      | 'poNumber'
      | 'createdAt'
      | 'updatedAt'
      | 'totalOrderedQty'
      | 'totalReceivedQty'
      | 'totalPendingQty'
      | 'totalAmount'
    > & { poNumber?: string }
  ) => PurchaseOrder;
  updatePurchaseOrder: (
    id: string,
    patch: Partial<
      Omit<PurchaseOrder, 'id' | 'createdAt' | 'updatedAt'>
    >
  ) => PurchaseOrder | null;
  deletePurchaseOrder: (id: string) => void;
  receivePurchaseOrderItems: (params: {
    poId: string;
    receivedLines: Array<{
      materialId: string;
      receiveQty: number;
      unitCost?: number;
      storageLocation?: string;
    }>;
    receiveDate: string;
    receivedBy: string;
    grnNumber?: string;
    notes?: string;
  }) => {
    ok: boolean;
    error?: string;
    transactions?: StockTransaction[];
    updatedOrder?: PurchaseOrder;
  };

  // Craftsmen / Carpenters, Works & Date-Wise Material Logs
  craftsmen: Craftsman[];
  craftsmanProjects: CraftsmanProject[];
  craftsmanMaterialLogs: CraftsmanMaterialLog[];
  addCraftsman: (input: {
    name: string;
    specialty: string;
    phone: string;
    dailyRate?: number;
    notes: string;
    status?: CraftsmanStatus;
  }) => Craftsman;
  updateCraftsman: (
    id: string,
    patch: Partial<Omit<Craftsman, 'id' | 'createdAt' | 'updatedAt'>>
  ) => Craftsman | null;
  deleteCraftsman: (
    id: string,
    options?: { cascade?: boolean; restoreLinkedStock?: boolean }
  ) => { ok: boolean; error?: string };
  addCraftsmanProject: (input: {
    craftsmanId: string;
    projectCode?: string;
    title: string;
    clientName: string;
    description: string;
    startDate: string;
    targetDate: string;
    completedDate?: string;
    status: CraftsmanWorkStatus;
    notes: string;
  }) => { ok: boolean; error?: string; project?: CraftsmanProject };
  updateCraftsmanProject: (
    id: string,
    patch: Partial<Omit<CraftsmanProject, 'id' | 'createdAt' | 'updatedAt'>>
  ) => CraftsmanProject | null;
  deleteCraftsmanProject: (
    id: string,
    options?: { cascadeLogs?: boolean; restoreLinkedStock?: boolean }
  ) => { ok: boolean; error?: string };
  recordCraftsmanMaterialLog: (input: {
    craftsmanId: string;
    projectId: string;
    materialId: string;
    takenDate: string;
    quantity: number;
    returnedQuantity?: number;
    unitCost?: number;
    deductFromStock: boolean;
    notes: string;
  }) => {
    ok: boolean;
    error?: string;
    log?: CraftsmanMaterialLog;
    transaction?: StockTransaction;
  };
  updateCraftsmanMaterialLog: (
    id: string,
    patch: {
      craftsmanId: string;
      projectId: string;
      materialId: string;
      takenDate: string;
      quantity: number;
      returnedQuantity?: number;
      unitCost: number;
      notes: string;
    }
  ) => { ok: boolean; error?: string; log?: CraftsmanMaterialLog };
  deleteCraftsmanMaterialLog: (id: string, options?: { restoreLinkedStock?: boolean }) => void;
  syncCraftsmenFromDailyUsage: (options?: { includePreviouslySynced?: boolean }) => {
    addedCraftsmen: number;
    addedProjects: number;
    addedLogs: number;
  };

  // Phase 7 Cloud Sync, Offline Queue, Migration, Backup & Export/Import
  isOnline: boolean;
  autoSyncEnabled: boolean;
  setAutoSyncEnabled: (enabled: boolean) => void;
  autoSyncPrefs: AutoSyncPreferences;
  updateAutoSyncPrefs: (patch: Partial<AutoSyncPreferences>) => void;
  backgroundSyncing: boolean;
  backgroundSyncError: string | null;
  syncStatus: SyncStatusState;
  syncError: string | null;
  syncNotice: string | null;
  lastSyncAt: string | null;
  pendingQueue: PendingSyncOperation[];
  conflicts: PendingSyncOperation[];
  cloudBackups: CloudBackupRecord[];
  migrationCandidate: MigrationCandidate | null;
  migrationBusy: boolean;
  preMigrationBackup: PreMigrationBackupRecord | null;
  clearSyncMessages: () => void;
  syncNow: () => Promise<void>;
  runMigrationToCloud: () => Promise<boolean>;
  dismissMigrationPrompt: () => void;
  clearPreMigrationBackup: () => void;
  resolveConflictRetry: (opId: string) => Promise<{ ok: boolean; error?: string }>;
  resolveConflictDiscard: (opId: string) => Promise<void>;
  createManualBackup: (label: string) => Promise<boolean>;
  restoreFromBackup: (backupId: string, mode: 'merge' | 'replace') => Promise<boolean>;
  exportInventoryJson: () => void;
  exportMaterialsData: (format: 'csv' | 'json') => void;
  exportTransactionsData: (format: 'csv' | 'json') => void;
  exportSuppliersData: (format: 'csv' | 'json') => void;
  previewImportJson: (jsonText: string) => {
    ok: boolean;
    error?: string;
    bundle?: InventoryExportBundle;
    plan?: ImportMergePlan;
  };
  confirmImportBundle: (
    bundle: InventoryExportBundle
  ) => Promise<{ ok: boolean; summary?: string; error?: string }>;
  restoreAllData: (options?: {
    source?: 'latest_backup' | 'default_dataset';
  }) => Promise<{ ok: boolean; summary?: string; error?: string }>;
  deleteAllData: () => Promise<{ ok: boolean; error?: string }>;
  deleteNavigationData: (
    target: NavigationTargetId,
    options?: { materialId?: string }
  ) => Promise<{ ok: boolean; summary?: string; error?: string }>;
}

const InventoryContext = createContext<InventoryContextValue | null>(null);

function makeOpId(): string {
  return `op-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  // Neutralize CSV formula injection (leading =, +, -, @) while quoting special characters
  const formulaSafe = /^[=+\-@]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(formulaSafe)) {
    return `"${formulaSafe.replace(/"/g, '""')}"`;
  }
  return formulaSafe;
}

function triggerFileDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const InventoryProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { authReady, user, isVerified, isConfigured } = useAuth();
  const {
    workshopSettings,
    workshopBranding,
    teamMembers,
    allocateLocalDocumentNumber,
    applyImportedSettings,
    recordBackupTimestamp,
    resetCountersAfterClear,
    restoreDefaultSettingsAndCounters,
  } = useSettings();

  const [materials, setMaterials] = useState<Material[]>(() => inventoryStorage.getMaterials());
  const [categories, setCategories] = useState<Category[]>(() => inventoryStorage.getCategories());
  const [units, setUnits] = useState<UnitOfMeasurement[]>(() => inventoryStorage.getUnits());
  const [activities, setActivities] = useState<ActivityLog[]>(() => inventoryStorage.getActivities());
  const [transactions, setTransactions] = useState<StockTransaction[]>(() =>
    inventoryStorage.getTransactions()
  );
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>(() =>
    inventoryStorage.getPurchaseOrders()
  );
  const [craftsmen, setCraftsmen] = useState<Craftsman[]>(() =>
    inventoryStorage.getCraftsmen()
  );
  const [craftsmanProjects, setCraftsmanProjects] = useState<CraftsmanProject[]>(() =>
    inventoryStorage.getCraftsmanProjects()
  );
  const [craftsmanMaterialLogs, setCraftsmanMaterialLogs] = useState<CraftsmanMaterialLog[]>(() =>
    inventoryStorage.getCraftsmanMaterialLogs()
  );
  const [theme, setTheme] = useState<ThemeMode>(() => inventoryStorage.getTheme());

  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [autoSyncPrefs, setAutoSyncPrefsState] = useState<AutoSyncPreferences>(() =>
    inventoryStorage.getAutoSyncPrefs()
  );
  const autoSyncEnabled = autoSyncPrefs.mode !== 'manual';
  const [pendingQueue, setPendingQueue] = useState<PendingSyncOperation[]>(() => {
    const raw = inventoryStorage.getPendingQueue();
    let changed = false;
    const cleaned: PendingSyncOperation[] = raw.map((op) => {
      if (op.status === 'conflict' && op.payload.kind === 'upsert_material') {
        changed = true;
        return {
          ...op,
          status: 'pending',
          conflictReason: undefined,
          payload: {
            kind: 'upsert_material',
            material: op.payload.material,
          },
        };
      }
      return op;
    });
    if (changed) {
      inventoryStorage.savePendingQueue(cleaned);
    }
    return cleaned;
  });
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(() =>
    inventoryStorage.getLastSyncAt()
  );
  const [cloudBackups, setCloudBackups] = useState<CloudBackupRecord[]>([]);
  const [syncingNow, setSyncingNow] = useState(false);
  const [backgroundSyncing, setBackgroundSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [backgroundSyncError, setBackgroundSyncError] = useState<string | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [migrationCandidate, setMigrationCandidate] = useState<MigrationCandidate | null>(null);
  const [migrationBusy, setMigrationBusy] = useState(false);
  const [preMigrationBackup, setPreMigrationBackup] = useState<PreMigrationBackupRecord | null>(() =>
    inventoryStorage.getPreMigrationBackup()
  );
  const [liveSyncReadyForUid, setLiveSyncReadyForUid] = useState<string | null>(null);

  // Refs for fresh async access without circular hook dependencies
  const materialsRef = useRef(materials);
  materialsRef.current = materials;
  const categoriesRef = useRef(categories);
  categoriesRef.current = categories;
  const unitsRef = useRef(units);
  unitsRef.current = units;
  const transactionsRef = useRef(transactions);
  transactionsRef.current = transactions;
  const purchaseOrdersRef = useRef(purchaseOrders);
  purchaseOrdersRef.current = purchaseOrders;
  const craftsmenRef = useRef(craftsmen);
  craftsmenRef.current = craftsmen;
  const craftsmanProjectsRef = useRef(craftsmanProjects);
  craftsmanProjectsRef.current = craftsmanProjects;
  const craftsmanMaterialLogsRef = useRef(craftsmanMaterialLogs);
  craftsmanMaterialLogsRef.current = craftsmanMaterialLogs;
  const activitiesRef = useRef(activities);
  activitiesRef.current = activities;
  const pendingQueueRef = useRef(pendingQueue);
  pendingQueueRef.current = pendingQueue;
  const autoSyncPrefsRef = useRef(autoSyncPrefs);
  autoSyncPrefsRef.current = autoSyncPrefs;
  const autoSyncRef = useRef(autoSyncEnabled);
  autoSyncRef.current = autoSyncEnabled;
  const lastNonManualModeRef = useRef<'realtime' | 'interval'>(
    autoSyncPrefs.mode === 'interval' ? 'interval' : 'realtime'
  );
  if (autoSyncPrefs.mode !== 'manual') {
    lastNonManualModeRef.current = autoSyncPrefs.mode;
  }
  const isOnlineRef = useRef(isOnline);
  isOnlineRef.current = isOnline;
  const flushingRef = useRef(false);
  const needsReflushRef = useRef(false);
  const debounceFlushTimerRef = useRef<number | null>(null);
  const lastSettingsWriteMsRef = useRef<number>(0);
  const deferredCloudUpdatesRef = useRef<{
    materials?: Material[];
    categories?: Category[];
    units?: UnitOfMeasurement[];
    transactions?: StockTransaction[];
    activities?: ActivityLog[];
    purchaseOrders?: PurchaseOrder[];
    craftsmen?: Craftsman[];
    craftsmanProjects?: CraftsmanProject[];
    craftsmanMaterialLogs?: CraftsmanMaterialLog[];
  }>({});
  const [hasDeferredUpdates, setHasDeferredUpdates] = useState(false);
  const prevAuthUidRef = useRef<string | null>(null);

  useEffect(() => {
    if (!authReady) return;
    const prevUid = prevAuthUidRef.current;
    const nextUid = user?.uid ?? null;
    if (prevUid && !nextUid) {
      inventoryStorage.clearWorkshopSessionCache();
      setMaterials(inventoryStorage.getMaterials());
      setCategories(inventoryStorage.getCategories());
      setUnits(inventoryStorage.getUnits());
      setTransactions(inventoryStorage.getTransactions());
      setActivities(inventoryStorage.getActivities());
      setPurchaseOrders(inventoryStorage.getPurchaseOrders());
      setCraftsmen(inventoryStorage.getCraftsmen());
      setCraftsmanProjects(inventoryStorage.getCraftsmanProjects());
      setCraftsmanMaterialLogs(inventoryStorage.getCraftsmanMaterialLogs());
      setLastSyncAt(null);
      setPreMigrationBackup(null);
      setSyncError(null);
      setSyncNotice(null);
    }
    prevAuthUidRef.current = nextUid;
  }, [authReady, user?.uid]);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    inventoryStorage.saveTheme(theme);
  }, [theme]);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const updatePendingQueue = useCallback(
    (updater: (prev: PendingSyncOperation[]) => PendingSyncOperation[]) => {
      setPendingQueue((prev) => {
        const next = updater(prev);
        inventoryStorage.savePendingQueue(next);
        pendingQueueRef.current = next;
        return next;
      });
    },
    []
  );

  const applyLocalSnapshot = useCallback((snapshot: InventorySnapshotData) => {
    const sortedCategories = sortCategoriesByPreference(snapshot.categories);
    const sortedUnits = sortUnitsByPreference(snapshot.units);
    setMaterials(snapshot.materials);
    setCategories(sortedCategories);
    setUnits(sortedUnits);
    setTransactions(snapshot.transactions);
    setActivities(snapshot.activities);
    const orders = snapshot.purchaseOrders ?? [];
    setPurchaseOrders(orders);
    const nextCraftsmen = snapshot.craftsmen ?? [];
    const nextProjects = snapshot.craftsmanProjects ?? [];
    const nextLogs = snapshot.craftsmanMaterialLogs ?? [];
    setCraftsmen(nextCraftsmen);
    setCraftsmanProjects(nextProjects);
    setCraftsmanMaterialLogs(nextLogs);
    inventoryStorage.saveMaterials(snapshot.materials);
    inventoryStorage.saveCategories(sortedCategories);
    inventoryStorage.saveUnits(sortedUnits);
    inventoryStorage.saveTransactions(snapshot.transactions);
    inventoryStorage.saveActivities(snapshot.activities);
    inventoryStorage.savePurchaseOrders(orders);
    inventoryStorage.saveCraftsmen(nextCraftsmen);
    inventoryStorage.saveCraftsmanProjects(nextProjects);
    inventoryStorage.saveCraftsmanMaterialLogs(nextLogs);
  }, []);

  const isUserActivelyEditing = useCallback((): boolean => {
    if (typeof document === 'undefined') return false;
    if (document.querySelector('[role="dialog"], [aria-modal="true"]')) {
      return true;
    }
    const active = document.activeElement as HTMLElement | null;
    if (!active) return false;
    const tag = active.tagName;
    return (
      tag === 'INPUT' ||
      tag === 'TEXTAREA' ||
      tag === 'SELECT' ||
      active.isContentEditable
    );
  }, []);

  const flushDeferredUpdates = useCallback(() => {
    const pending = deferredCloudUpdatesRef.current;
    if (
      !pending.materials &&
      !pending.categories &&
      !pending.units &&
      !pending.transactions &&
      !pending.activities &&
      !pending.purchaseOrders &&
      !pending.craftsmen &&
      !pending.craftsmanProjects &&
      !pending.craftsmanMaterialLogs
    ) {
      setHasDeferredUpdates(false);
      return;
    }

    if (pending.materials) {
      const hasPendingMaterialWrite = pendingQueueRef.current.some(
        (op) =>
          (op.ownerId === user?.uid || op.ownerId === 'local') &&
          op.status === 'pending' &&
          (op.payload.kind === 'upsert_material' ||
            op.payload.kind === 'archive_material' ||
            op.payload.kind === 'delete_material' ||
            op.payload.kind === 'record_transaction' ||
            op.payload.kind === 'reverse_transaction')
      );
      if (!hasPendingMaterialWrite) {
        setMaterials(pending.materials);
        materialsRef.current = pending.materials;
        inventoryStorage.saveMaterials(pending.materials);
      }
    }
    if (pending.categories) {
      const sortedCats = sortCategoriesByPreference(pending.categories);
      setCategories(sortedCats);
      inventoryStorage.saveCategories(sortedCats);
    }
    if (pending.units) {
      const sortedUnits = sortUnitsByPreference(pending.units);
      setUnits(sortedUnits);
      inventoryStorage.saveUnits(sortedUnits);
    }
    if (pending.transactions) {
      setTransactions(pending.transactions);
      inventoryStorage.saveTransactions(pending.transactions);
    }
    if (pending.activities) {
      setActivities(pending.activities);
      inventoryStorage.saveActivities(pending.activities);
    }
    if (pending.purchaseOrders) {
      setPurchaseOrders(pending.purchaseOrders);
      inventoryStorage.savePurchaseOrders(pending.purchaseOrders);
    }
    if (pending.craftsmen) {
      setCraftsmen(pending.craftsmen);
      craftsmenRef.current = pending.craftsmen;
      inventoryStorage.saveCraftsmen(pending.craftsmen);
    }
    if (pending.craftsmanProjects) {
      setCraftsmanProjects(pending.craftsmanProjects);
      craftsmanProjectsRef.current = pending.craftsmanProjects;
      inventoryStorage.saveCraftsmanProjects(pending.craftsmanProjects);
    }
    if (pending.craftsmanMaterialLogs) {
      setCraftsmanMaterialLogs(pending.craftsmanMaterialLogs);
      craftsmanMaterialLogsRef.current = pending.craftsmanMaterialLogs;
      inventoryStorage.saveCraftsmanMaterialLogs(pending.craftsmanMaterialLogs);
    }

    deferredCloudUpdatesRef.current = {};
    setHasDeferredUpdates(false);
  }, [user?.uid]);

  useEffect(() => {
    if (!hasDeferredUpdates) return;
    const checkAndApply = () => {
      if (!isUserActivelyEditing()) {
        flushDeferredUpdates();
      }
    };
    const timer = window.setInterval(checkAndApply, 1200);
    window.addEventListener('focusout', checkAndApply, true);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focusout', checkAndApply, true);
    };
  }, [flushDeferredUpdates, hasDeferredUpdates, isUserActivelyEditing]);

  const flushQueueForUser = useCallback(
    async (uid: string, options?: { silent?: boolean }): Promise<boolean> => {
      const silent = Boolean(options?.silent);
      if (!isOnlineRef.current) return false;
      if (flushingRef.current) {
        needsReflushRef.current = true;
        return true;
      }
      const userOps = pendingQueueRef.current
        .filter(
          (op) =>
            (op.ownerId === uid || op.ownerId === 'local') &&
            (op.status === 'pending' ||
              (op.status === 'conflict' && op.payload.kind === 'upsert_material'))
        )
        .map((op) =>
          op.status === 'conflict' && op.payload.kind === 'upsert_material'
            ? {
                ...op,
                status: 'pending' as const,
                conflictReason: undefined,
                payload: { kind: 'upsert_material' as const, material: op.payload.material },
              }
            : op
        );
      if (userOps.length === 0) {
        const hasRemainingConflicts = pendingQueueRef.current.some(
          (op) => (op.ownerId === uid || op.ownerId === 'local') && op.status === 'conflict'
        );
        if (!hasRemainingConflicts) {
          setBackgroundSyncError(null);
          setSyncError(null);
        }
        return true;
      }

      flushingRef.current = true;
      if (silent) {
        setBackgroundSyncing(true);
        setBackgroundSyncError(null);
      } else {
        setSyncingNow(true);
        setSyncError(null);
      }
      let hadError = false;
      try {
        const result = await flushPendingSyncQueue(uid, userOps);
        const processedSet = new Set(result.processedOpIds);
        const conflictById = new Map(result.conflictOps.map((c) => [c.opId, c]));
        const applyQueueFilter = (list: PendingSyncOperation[]) =>
          list.flatMap((item) => {
            if (!processedSet.has(item.opId)) return [item];
            const conflict = conflictById.get(item.opId);
            return conflict ? [conflict] : [];
          });
        const remainingSnapshot = applyQueueFilter(pendingQueueRef.current);
        updatePendingQueue(applyQueueFilter);

        if (result.syncedMaterials.length > 0) {
          const blockedMaterialIds = new Set<string>();
          for (const op of remainingSnapshot) {
            if (op.ownerId !== uid && op.ownerId !== 'local') continue;
            if (op.payload.kind === 'upsert_material') {
              blockedMaterialIds.add(op.payload.material.id);
            } else if (
              op.payload.kind === 'archive_material' ||
              op.payload.kind === 'delete_material'
            ) {
              blockedMaterialIds.add(op.payload.materialId);
            } else if (op.payload.kind === 'record_transaction') {
              blockedMaterialIds.add(op.payload.transaction.materialId);
            } else if (op.payload.kind === 'reverse_transaction') {
              blockedMaterialIds.add(op.payload.materialId);
            }
          }
          const syncedById = new Map(
            result.syncedMaterials
              .filter((m) => !blockedMaterialIds.has(m.id))
              .map((m) => [m.id, m])
          );
          if (syncedById.size > 0) {
            setMaterials((prev) => {
              const merged = prev.map((m) => syncedById.get(m.id) ?? m);
              materialsRef.current = merged;
              inventoryStorage.saveMaterials(merged);
              return merged;
            });
          }
        }

        const nowIso = new Date().toISOString();
        setLastSyncAt(nowIso);
        inventoryStorage.saveLastSyncAt(nowIso);
        const nowMs = Date.now();
        if (!silent || nowMs - lastSettingsWriteMsRef.current >= 5 * 60 * 1000) {
          lastSettingsWriteMsRef.current = nowMs;
          await upsertCloudSettings(uid, {
            theme,
            autoSyncEnabled: autoSyncRef.current,
            lastSyncAt: nowIso,
          });
        }

        if (result.conflictCount > 0) {
          hadError = true;
          const conflictMsg = `${result.conflictCount} offline change${
            result.conflictCount === 1 ? '' : 's'
          } conflicted with cloud records and require your review.`;
          if (silent) {
            setBackgroundSyncError(conflictMsg);
          } else {
            setSyncError(conflictMsg);
          }
        } else {
          setBackgroundSyncError(null);
          if (!silent) {
            if (result.duplicateCount > 0) {
              setSyncNotice(
                `Synchronized ${result.syncedCount} change(s); skipped ${result.duplicateCount} duplicate transaction(s).`
              );
            } else if (result.syncedCount > 0) {
              setSyncNotice(`Synchronized ${result.syncedCount} queued change(s) to cloud.`);
            }
          }
        }
        return !hadError;
      } catch (err) {
        hadError = true;
        const msg = formatFirestoreErrorForUser(err);
        if (silent) {
          setBackgroundSyncError(msg);
        } else {
          setSyncError(msg);
        }
        return false;
      } finally {
        flushingRef.current = false;
        if (silent) {
          setBackgroundSyncing(false);
        } else {
          setSyncingNow(false);
        }
        const shouldReflush =
          !hadError &&
          needsReflushRef.current &&
          isOnlineRef.current &&
          pendingQueueRef.current.some(
            (op) => (op.ownerId === uid || op.ownerId === 'local') && op.status === 'pending'
          );
        needsReflushRef.current = false;
        if (shouldReflush) {
          void flushQueueForUser(uid, { silent });
        }
      }
    },
    [theme, updatePendingQueue]
  );

  const enqueueSyncOperation = useCallback(
    (payload: PendingSyncOperationPayload) => {
      if (!user || !isVerified) return;
      const op: PendingSyncOperation = {
        opId: makeOpId(),
        ownerId: user.uid,
        createdAt: new Date().toISOString(),
        status: 'pending',
        payload,
      };
      updatePendingQueue((prev) => {
        const filtered =
          payload.kind === 'upsert_material'
            ? prev.filter(
                (existingOp) =>
                  !(
                    (existingOp.ownerId === user.uid || existingOp.ownerId === 'local') &&
                    ((existingOp.payload.kind === 'upsert_material' &&
                      existingOp.payload.material.id === payload.material.id) ||
                      (existingOp.payload.kind === 'archive_material' &&
                        existingOp.payload.materialId === payload.material.id))
                  )
              )
            : prev;
        return [...filtered, op];
      });
      const prefs = autoSyncPrefsRef.current;
      if (
        prefs.mode === 'realtime' &&
        isOnlineRef.current &&
        liveSyncReadyForUid === user.uid
      ) {
        if (debounceFlushTimerRef.current !== null) {
          window.clearTimeout(debounceFlushTimerRef.current);
        }
        debounceFlushTimerRef.current = window.setTimeout(() => {
          debounceFlushTimerRef.current = null;
          if (isOnlineRef.current && autoSyncPrefsRef.current.mode === 'realtime') {
            void flushQueueForUser(user.uid, { silent: autoSyncPrefsRef.current.quietMode });
          }
        }, 1200);
      }
    },
    [flushQueueForUser, isVerified, liveSyncReadyForUid, updatePendingQueue, user]
  );

  useEffect(() => {
    return () => {
      if (debounceFlushTimerRef.current !== null) {
        window.clearTimeout(debounceFlushTimerRef.current);
      }
    };
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === 'light' ? 'dark' : 'light';
      if (user && isVerified && isOnlineRef.current) {
        void upsertCloudSettings(user.uid, {
          theme: next,
          autoSyncEnabled: autoSyncRef.current,
        }).catch((err) => {
          setSyncError(formatFirestoreErrorForUser(err));
        });
      }
      return next;
    });
  }, [isVerified, user]);

  const updateAutoSyncPrefs = useCallback(
    (patch: Partial<AutoSyncPreferences>) => {
      setAutoSyncPrefsState((prev) => {
        const next: AutoSyncPreferences = { ...prev, ...patch };
        inventoryStorage.saveAutoSyncPrefs(next);
        autoSyncPrefsRef.current = next;
        const nextEnabled = next.mode !== 'manual';
        autoSyncRef.current = nextEnabled;
        if (user && isVerified && isOnlineRef.current && nextEnabled !== (prev.mode !== 'manual')) {
          lastSettingsWriteMsRef.current = Date.now();
          void upsertCloudSettings(user.uid, {
            theme,
            autoSyncEnabled: nextEnabled,
          }).catch((err) => {
            if (next.quietMode) {
              setBackgroundSyncError(formatFirestoreErrorForUser(err));
            } else {
              setSyncError(formatFirestoreErrorForUser(err));
            }
          });
        }
        return next;
      });
    },
    [isVerified, theme, user]
  );

  const setAutoSyncEnabled = useCallback(
    (enabled: boolean) => {
      const nextMode = enabled ? lastNonManualModeRef.current : 'manual';
      updateAutoSyncPrefs({ mode: nextMode });
    },
    [updateAutoSyncPrefs]
  );

  // Initialize cloud session & migration check when user signs in and is verified
  useEffect(() => {
    if (!authReady) return;
    if (!user || !isVerified || !isConfigured) {
      setMigrationCandidate(null);
      setLiveSyncReadyForUid(null);
      setCloudBackups([]);
      return;
    }

    if (!isOnline) return;

    let cancelled = false;
    const silentInit = autoSyncPrefsRef.current.quietMode;

    void (async () => {
      if (silentInit) {
        setBackgroundSyncing(true);
        setBackgroundSyncError(null);
      } else {
        setSyncingNow(true);
        setSyncError(null);
      }
      try {
        const cloud = await fetchCloudSnapshot(user.uid);
        if (cancelled) return;

        setCloudBackups(cloud.backups);
        if (cloud.settings) {
          setAutoSyncPrefsState((prev) => {
            if (!cloud.settings) return prev;
            if (cloud.settings.autoSyncEnabled && prev.mode === 'manual') {
              const next: AutoSyncPreferences = {
                ...prev,
                mode: lastNonManualModeRef.current,
              };
              inventoryStorage.saveAutoSyncPrefs(next);
              return next;
            }
            if (!cloud.settings.autoSyncEnabled && prev.mode !== 'manual') {
              const next: AutoSyncPreferences = { ...prev, mode: 'manual' };
              inventoryStorage.saveAutoSyncPrefs(next);
              return next;
            }
            return prev;
          });
        }

        const migratedUids = inventoryStorage.getMigratedUids();
        const dismissedUids = inventoryStorage.getDismissedMigrationUids();
        const localHasData =
          materialsRef.current.length > 0 ||
          transactionsRef.current.length > 0 ||
          categoriesRef.current.length > 0 ||
          unitsRef.current.length > 0;

        if (
          localHasData &&
          !migratedUids.includes(user.uid) &&
          !dismissedUids.includes(user.uid)
        ) {
          setMigrationCandidate({
            uid: user.uid,
            materialsCount: materialsRef.current.length,
            categoriesCount: categoriesRef.current.length,
            unitsCount: unitsRef.current.length,
            transactionsCount: transactionsRef.current.length,
            activitiesCount: activitiesRef.current.length,
            cloudMaterialsCount: cloud.snapshot.materials.length,
            cloudTransactionsCount: cloud.snapshot.transactions.length,
            hasPreMigrationBackup: Boolean(inventoryStorage.getPreMigrationBackup()),
          });
          setSyncingNow(false);
          setBackgroundSyncing(false);
          return;
        }

        await flushQueueForUser(user.uid, { silent: silentInit });
        if (!cancelled) {
          setLiveSyncReadyForUid(user.uid);
        }
      } catch (err) {
        if (!cancelled) {
          const msg = formatFirestoreErrorForUser(err);
          if (silentInit) {
            setBackgroundSyncError(msg);
          } else {
            setSyncError(msg);
          }
        }
      } finally {
        if (!cancelled) {
          setSyncingNow(false);
          setBackgroundSyncing(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authReady, flushQueueForUser, isConfigured, isOnline, isVerified, user]);

  // Attach real-time Firestore listeners for multi-device synchronization (paused in manual mode)
  useEffect(() => {
    if (
      !user ||
      !isVerified ||
      liveSyncReadyForUid !== user.uid ||
      !isOnline ||
      autoSyncPrefs.mode === 'manual'
    ) {
      return;
    }

    const uid = user.uid;
    const hasPendingOfflineWrites = () =>
      pendingQueueRef.current.some((op) => op.ownerId === uid && op.status === 'pending');

    const applyOrDefer = <K extends keyof typeof deferredCloudUpdatesRef.current>(
      key: K,
      nextItems: NonNullable<(typeof deferredCloudUpdatesRef.current)[K]>,
      applyNow: () => void
    ) => {
      if (autoSyncPrefsRef.current.deferRemoteUpdatesWhileEditing && isUserActivelyEditing()) {
        deferredCloudUpdatesRef.current[key] = nextItems;
        setHasDeferredUpdates(true);
        return;
      }
      applyNow();
    };

    const unsub = subscribeCloudInventory(uid, {
      onMaterials: (items) => {
        if (hasPendingOfflineWrites()) return;
        applyOrDefer('materials', items, () => {
          setMaterials(items);
          inventoryStorage.saveMaterials(items);
        });
      },
      onCategories: (items) => {
        if (hasPendingOfflineWrites()) return;
        const raw =
          items.length > 0 || inventoryStorage.isCategoriesExplicitlyEmpty()
            ? items
            : DEFAULT_CATEGORIES;
        const next = sortCategoriesByPreference(raw);
        applyOrDefer('categories', next, () => {
          setCategories(next);
          inventoryStorage.saveCategories(next);
        });
      },
      onUnits: (items) => {
        if (hasPendingOfflineWrites()) return;
        const raw =
          items.length > 0 || inventoryStorage.isUnitsExplicitlyEmpty() ? items : DEFAULT_UNITS;
        const next = sortUnitsByPreference(raw);
        applyOrDefer('units', next, () => {
          setUnits(next);
          inventoryStorage.saveUnits(next);
        });
      },
      onTransactions: (items) => {
        if (hasPendingOfflineWrites()) return;
        applyOrDefer('transactions', items, () => {
          setTransactions(items);
          inventoryStorage.saveTransactions(items);
        });
      },
      onActivities: (items) => {
        if (hasPendingOfflineWrites()) return;
        applyOrDefer('activities', items, () => {
          setActivities(items);
          inventoryStorage.saveActivities(items);
        });
      },
      onPurchaseOrders: (items) => {
        if (hasPendingOfflineWrites()) return;
        applyOrDefer('purchaseOrders', items, () => {
          setPurchaseOrders(items);
          inventoryStorage.savePurchaseOrders(items);
        });
      },
      onCraftsmen: (items) => {
        if (hasPendingOfflineWrites()) return;
        applyOrDefer('craftsmen', items, () => {
          setCraftsmen(items);
          craftsmenRef.current = items;
          inventoryStorage.saveCraftsmen(items);
        });
      },
      onCraftsmanProjects: (items) => {
        if (hasPendingOfflineWrites()) return;
        applyOrDefer('craftsmanProjects', items, () => {
          setCraftsmanProjects(items);
          craftsmanProjectsRef.current = items;
          inventoryStorage.saveCraftsmanProjects(items);
        });
      },
      onCraftsmanMaterialLogs: (items) => {
        if (hasPendingOfflineWrites()) return;
        applyOrDefer('craftsmanMaterialLogs', items, () => {
          setCraftsmanMaterialLogs(items);
          craftsmanMaterialLogsRef.current = items;
          inventoryStorage.saveCraftsmanMaterialLogs(items);
        });
      },
      onBackups: (items) => {
        setCloudBackups(items);
      },
      onSettings: (settings) => {
        if (settings) {
          if (settings.lastSyncAt) {
            setLastSyncAt(settings.lastSyncAt);
            inventoryStorage.saveLastSyncAt(settings.lastSyncAt);
          }
        }
      },
      onError: (err) => {
        const msg = formatFirestoreErrorForUser(err);
        if (autoSyncPrefsRef.current.quietMode) {
          setBackgroundSyncError(msg);
        } else {
          setSyncError(msg);
        }
      },
    });

    const nowIso = new Date().toISOString();
    setLastSyncAt(nowIso);
    inventoryStorage.saveLastSyncAt(nowIso);

    return unsub;
  }, [autoSyncPrefs.mode, isOnline, isUserActivelyEditing, isVerified, liveSyncReadyForUid, user]);

  // Scheduled interval & tab-switch background flush
  useEffect(() => {
    if (
      !isOnline ||
      !user ||
      !isVerified ||
      liveSyncReadyForUid !== user.uid ||
      autoSyncPrefs.mode === 'manual'
    ) {
      return;
    }

    const runScheduledFlush = () => {
      const pendingCount = pendingQueueRef.current.filter(
        (op) => (op.ownerId === user.uid || op.ownerId === 'local') && op.status === 'pending'
      ).length;
      if (pendingCount > 0) {
        void flushQueueForUser(user.uid, { silent: autoSyncPrefsRef.current.quietMode });
      }
    };

    const intervalMs =
      autoSyncPrefs.mode === 'interval' ? autoSyncPrefs.intervalSeconds * 1000 : 30000;
    const timer = window.setInterval(runScheduledFlush, intervalMs);

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        runScheduledFlush();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [
    autoSyncPrefs.intervalSeconds,
    autoSyncPrefs.mode,
    flushQueueForUser,
    isOnline,
    isVerified,
    liveSyncReadyForUid,
    user,
  ]);

  // Auto-flush offline queue when connection returns (respecting syncOnReconnect & quietMode)
  useEffect(() => {
    if (
      isOnline &&
      user &&
      isVerified &&
      liveSyncReadyForUid === user.uid &&
      autoSyncPrefs.mode !== 'manual' &&
      autoSyncPrefs.syncOnReconnect
    ) {
      const pendingCount = pendingQueueRef.current.filter(
        (op) => (op.ownerId === user.uid || op.ownerId === 'local') && op.status === 'pending'
      ).length;
      if (pendingCount > 0) {
        void flushQueueForUser(user.uid, { silent: autoSyncPrefs.quietMode });
      }
    }
  }, [
    autoSyncPrefs.mode,
    autoSyncPrefs.quietMode,
    autoSyncPrefs.syncOnReconnect,
    flushQueueForUser,
    isOnline,
    isVerified,
    liveSyncReadyForUid,
    user,
  ]);

  const recordActivity = useCallback(
    (
      entityType: ActivityEntityType,
      entityId: string,
      entityLabel: string,
      action: ActivityActionType,
      summary: string
    ) => {
      const entry: ActivityLog = {
        id: `act-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        entityType,
        entityId,
        entityLabel,
        action,
        summary,
        timestamp: new Date().toISOString(),
      };
      const next = [entry, ...activitiesRef.current].slice(0, 50);
      setActivities(next);
      inventoryStorage.saveActivities(next);
      enqueueSyncOperation({ kind: 'record_activity', activity: entry });
    },
    [enqueueSyncOperation]
  );

  const isMaterialCodeUnique = useCallback((code: string, excludeMaterialId?: string) => {
    const normalized = code.trim().toLowerCase();
    return !materialsRef.current.some(
      (m) => m.id !== excludeMaterialId && m.materialCode.trim().toLowerCase() === normalized
    );
  }, []);

  const addMaterial = useCallback(
    (values: MaterialFormValues): Material => {
      const now = new Date().toISOString();
      const nextId = generateNextMaterialId(materialsRef.current);
      const createdMaterial = normalizeMaterialForCloud({
        id: nextId,
        materialCode: values.materialCode.trim().toUpperCase(),
        materialName: values.materialName.trim(),
        categoryId: values.categoryId,
        subcategory: values.subcategory.trim(),
        description: values.description.trim(),
        brand: values.brand.trim(),
        materialGrade: values.materialGrade.trim(),
        thickness: values.thickness.trim(),
        length: values.length.trim(),
        width: values.width.trim(),
        color: values.color.trim(),
        unitId: values.unitId,
        currentStock: Number(values.currentStock) || 0,
        purchasePrice: Number(values.purchasePrice) || 0,
        minimumStock: Number(values.minimumStock) || 0,
        maximumStock: Number(values.maximumStock) || 0,
        storageLocation: values.storageLocation.trim(),
        supplier: values.supplier.trim(),
        notes: values.notes.trim(),
        status: values.status,
        createdAt: now,
        updatedAt: now,
      });

      inventoryStorage.saveDataCleared(false);
      deferredCloudUpdatesRef.current.materials = undefined;
      const next = [createdMaterial, ...materialsRef.current];
      setMaterials(next);
      materialsRef.current = next;
      inventoryStorage.saveMaterials(next);
      enqueueSyncOperation({ kind: 'upsert_material', material: createdMaterial });

      const unitCode = unitsRef.current.find((u) => u.id === values.unitId)?.code ?? 'Units';
      recordActivity(
        'material',
        createdMaterial.id,
        `${createdMaterial.materialCode} · ${createdMaterial.materialName}`,
        'created',
        `Added ${createdMaterial.currentStock} ${unitCode}${
          createdMaterial.storageLocation ? ` at ${createdMaterial.storageLocation}` : ''
        }`
      );
      return createdMaterial;
    },
    [enqueueSyncOperation, recordActivity]
  );

  const updateMaterial = useCallback(
    (id: string, values: MaterialFormValues): Material | null => {
      const existing = materialsRef.current.find((m) => m.id === id);
      if (!existing) return null;

      const now = new Date().toISOString();
      const updated = normalizeMaterialForCloud({
        ...existing,
        materialCode: values.materialCode.trim().toUpperCase(),
        materialName: values.materialName.trim(),
        categoryId: values.categoryId,
        subcategory: values.subcategory.trim(),
        description: values.description.trim(),
        brand: values.brand.trim(),
        materialGrade: values.materialGrade.trim(),
        thickness: values.thickness.trim(),
        length: values.length.trim(),
        width: values.width.trim(),
        color: values.color.trim(),
        unitId: values.unitId,
        currentStock: Number(values.currentStock) || 0,
        purchasePrice: Number(values.purchasePrice) || 0,
        minimumStock: Number(values.minimumStock) || 0,
        maximumStock: Number(values.maximumStock) || 0,
        storageLocation: values.storageLocation.trim(),
        supplier: values.supplier.trim(),
        notes: values.notes.trim(),
        status: values.status,
        updatedAt: now,
      });

      deferredCloudUpdatesRef.current.materials = undefined;
      const next = materialsRef.current.map((m) => (m.id === id ? updated : m));
      setMaterials(next);
      materialsRef.current = next;
      inventoryStorage.saveMaterials(next);

      enqueueSyncOperation({
        kind: 'upsert_material',
        material: updated,
      });

      const unitCode = unitsRef.current.find((unit) => unit.id === updated.unitId)?.code ?? 'Units';
      recordActivity(
        'material',
        updated.id,
        `${updated.materialCode} · ${updated.materialName}`,
        'updated',
        `Updated details (${updated.currentStock} ${unitCode} on hand)`
      );
      return updated;
    },
    [enqueueSyncOperation, recordActivity]
  );

  const toggleArchiveMaterial = useCallback(
    (id: string) => {
      const target = materialsRef.current.find((m) => m.id === id);
      if (!target) return;

      const now = new Date().toISOString();
      const nextStatus: 'Active' | 'Archived' = target.status === 'Active' ? 'Archived' : 'Active';
      const updated: Material = { ...target, status: nextStatus, updatedAt: now };

      deferredCloudUpdatesRef.current.materials = undefined;
      const next = materialsRef.current.map((m) => (m.id === id ? updated : m));
      setMaterials(next);
      materialsRef.current = next;
      inventoryStorage.saveMaterials(next);
      enqueueSyncOperation({
        kind: 'archive_material',
        materialId: updated.id,
        status: nextStatus,
        updatedAt: now,
      });

      recordActivity(
        'material',
        updated.id,
        `${updated.materialCode} · ${updated.materialName}`,
        nextStatus === 'Archived' ? 'archived' : 'restored',
        nextStatus === 'Archived'
          ? 'Material moved to archive'
          : 'Material restored to active inventory'
      );
    },
    [enqueueSyncOperation, recordActivity]
  );

  const deleteMaterial = useCallback(
    (id: string) => {
      const existing = materialsRef.current.find((m) => m.id === id);
      deferredCloudUpdatesRef.current.materials = undefined;
      const next = materialsRef.current.filter((m) => m.id !== id);
      setMaterials(next);
      materialsRef.current = next;
      inventoryStorage.saveMaterials(next);
      enqueueSyncOperation({ kind: 'delete_material', materialId: id });

      if (existing) {
        recordActivity(
          'material',
          existing.id,
          `${existing.materialCode} · ${existing.materialName}`,
          'deleted',
          'Permanently removed material record'
        );
      }
    },
    [enqueueSyncOperation, recordActivity]
  );

  const addCategory = useCallback(
    (data: { name: string; description: string; subcategories: string[] }): Category => {
      const now = new Date().toISOString();
      const created: Category = {
        id: `cat-${Date.now().toString(36)}`,
        name: data.name.trim(),
        description: data.description.trim(),
        subcategories: data.subcategories.map((s) => s.trim()).filter(Boolean),
        isDefault: false,
        createdAt: now,
        updatedAt: now,
      };
      inventoryStorage.saveDataCleared(false);
      const savedOrder = inventoryStorage.getCategoryOrder();
      if (savedOrder.length > 0) {
        inventoryStorage.saveCategoryOrder([...savedOrder, created.id]);
      }
      const next = sortCategoriesByPreference([...categoriesRef.current, created]);
      setCategories(next);
      categoriesRef.current = next;
      inventoryStorage.saveCategories(next);
      enqueueSyncOperation({ kind: 'upsert_category', category: created });
      recordActivity('category', created.id, created.name, 'created', 'Created new material category');
      return created;
    },
    [enqueueSyncOperation, recordActivity]
  );

  const updateCategory = useCallback(
    (
      id: string,
      data: { name: string; description: string; subcategories: string[] }
    ): Category | null => {
      const existing = categoriesRef.current.find((c) => c.id === id);
      if (!existing) return null;

      const now = new Date().toISOString();
      const updated: Category = {
        ...existing,
        name: data.name.trim(),
        description: data.description.trim(),
        subcategories: data.subcategories.map((s) => s.trim()).filter(Boolean),
        updatedAt: now,
      };
      const next = sortCategoriesByPreference(
        categoriesRef.current.map((c) => (c.id === id ? updated : c))
      );
      setCategories(next);
      categoriesRef.current = next;
      inventoryStorage.saveCategories(next);
      enqueueSyncOperation({ kind: 'upsert_category', category: updated });
      recordActivity(
        'category',
        updated.id,
        updated.name,
        'updated',
        'Updated category details and subcategories'
      );
      return updated;
    },
    [enqueueSyncOperation, recordActivity]
  );

  const deleteCategory = useCallback(
    (id: string): { ok: boolean; reason?: string } => {
      const assignedCount = materialsRef.current.filter((m) => m.categoryId === id).length;
      if (assignedCount > 0) {
        return {
          ok: false,
          reason: `Cannot delete this category because ${assignedCount} material${
            assignedCount === 1 ? ' is' : 's are'
          } currently assigned to it.`,
        };
      }
      const existing = categoriesRef.current.find((c) => c.id === id);
      const next = categoriesRef.current.filter((c) => c.id !== id);
      const savedOrder = inventoryStorage.getCategoryOrder();
      if (savedOrder.length > 0) {
        inventoryStorage.saveCategoryOrder(savedOrder.filter((itemId) => itemId !== id));
      }
      setCategories(next);
      categoriesRef.current = next;
      inventoryStorage.saveCategories(next);
      enqueueSyncOperation({ kind: 'delete_category', categoryId: id });
      if (existing) {
        recordActivity('category', existing.id, existing.name, 'deleted', 'Removed unused material category');
      }
      return { ok: true };
    },
    [enqueueSyncOperation, recordActivity]
  );

  const reorderCategories = useCallback((orderedIds: string[]) => {
    inventoryStorage.saveCategoryOrder(orderedIds);
    const next = sortCategoriesByPreference(categoriesRef.current, orderedIds);
    setCategories(next);
    categoriesRef.current = next;
    inventoryStorage.saveCategories(next);
  }, []);

  const moveCategory = useCallback(
    (id: string, direction: 'up' | 'down' | 'top' | 'bottom') => {
      const currentIds = categoriesRef.current.map((c) => c.id);
      const idx = currentIds.indexOf(id);
      if (idx === -1) return;
      const nextIds = [...currentIds];
      nextIds.splice(idx, 1);
      if (direction === 'top') {
        nextIds.unshift(id);
      } else if (direction === 'bottom') {
        nextIds.push(id);
      } else if (direction === 'up') {
        nextIds.splice(Math.max(0, idx - 1), 0, id);
      } else {
        nextIds.splice(Math.min(nextIds.length, idx + 1), 0, id);
      }
      reorderCategories(nextIds);
    },
    [reorderCategories]
  );

  const resetCategoryOrder = useCallback(() => {
    inventoryStorage.saveCategoryOrder(null);
    const next = sortCategoriesByPreference(categoriesRef.current, []);
    setCategories(next);
    categoriesRef.current = next;
    inventoryStorage.saveCategories(next);
  }, []);

  const ensureDeliverySheetsCategory = useCallback((): Category => {
    const existing = categoriesRef.current.find(
      (c) => c.id === DELIVERY_SHEETS_CATEGORY_SEED.id || isDeliverySheetCategory(c)
    );
    if (existing) {
      inventoryStorage.markDeliveryCategoryEnsured();
      return existing;
    }
    const now = new Date().toISOString();
    const created: Category = {
      ...DELIVERY_SHEETS_CATEGORY_SEED,
      createdAt: now,
      updatedAt: now,
    };
    const next = sortCategoriesByPreference([...categoriesRef.current, created]);
    setCategories(next);
    categoriesRef.current = next;
    inventoryStorage.saveCategories(next);
    inventoryStorage.markDeliveryCategoryEnsured();
    enqueueSyncOperation({ kind: 'upsert_category', category: created });
    return created;
  }, [enqueueSyncOperation]);

  useEffect(() => {
    if (isConfigured && !authReady) return;
    if (migrationCandidate || migrationBusy || syncingNow) return;
    if (isConfigured && user && isVerified && liveSyncReadyForUid !== user.uid) return;
    if (inventoryStorage.getDataCleared() || inventoryStorage.isCategoriesExplicitlyEmpty()) return;
    if (inventoryStorage.isDeliveryCategoryEnsured()) return;

    const alreadyHas = categoriesRef.current.some(
      (c) => c.id === DELIVERY_SHEETS_CATEGORY_SEED.id || isDeliverySheetCategory(c)
    );
    if (alreadyHas) {
      inventoryStorage.markDeliveryCategoryEnsured();
      return;
    }

    ensureDeliverySheetsCategory();
  }, [
    authReady,
    categories.length,
    ensureDeliverySheetsCategory,
    isConfigured,
    isVerified,
    liveSyncReadyForUid,
    migrationBusy,
    migrationCandidate,
    syncingNow,
    user,
  ]);

  const addUnit = useCallback(
    (data: {
      code: string;
      name: string;
      dimensionType: UnitOfMeasurement['dimensionType'];
      description: string;
    }): UnitOfMeasurement => {
      const now = new Date().toISOString();
      const created: UnitOfMeasurement = {
        id: `unit-${Date.now().toString(36)}`,
        code: data.code.trim(),
        name: data.name.trim(),
        dimensionType: data.dimensionType,
        description: data.description.trim(),
        isDefault: false,
        createdAt: now,
        updatedAt: now,
      };
      inventoryStorage.saveDataCleared(false);
      const savedOrder = inventoryStorage.getUnitOrder();
      if (savedOrder.length > 0) {
        inventoryStorage.saveUnitOrder([...savedOrder, created.id]);
      }
      const next = sortUnitsByPreference([...unitsRef.current, created]);
      setUnits(next);
      unitsRef.current = next;
      inventoryStorage.saveUnits(next);
      enqueueSyncOperation({ kind: 'upsert_unit', unit: created });
      recordActivity(
        'unit',
        created.id,
        `${created.code} (${created.name})`,
        'created',
        'Added custom measurement unit'
      );
      return created;
    },
    [enqueueSyncOperation, recordActivity]
  );

  const updateUnit = useCallback(
    (
      id: string,
      data: {
        code: string;
        name: string;
        dimensionType: UnitOfMeasurement['dimensionType'];
        description: string;
      }
    ): UnitOfMeasurement | null => {
      const existing = unitsRef.current.find((u) => u.id === id);
      if (!existing) return null;

      const now = new Date().toISOString();
      const updated: UnitOfMeasurement = {
        ...existing,
        code: data.code.trim(),
        name: data.name.trim(),
        dimensionType: data.dimensionType,
        description: data.description.trim(),
        updatedAt: now,
      };
      const next = sortUnitsByPreference(
        unitsRef.current.map((u) => (u.id === id ? updated : u))
      );
      setUnits(next);
      unitsRef.current = next;
      inventoryStorage.saveUnits(next);
      enqueueSyncOperation({ kind: 'upsert_unit', unit: updated });
      recordActivity(
        'unit',
        updated.id,
        `${updated.code} (${updated.name})`,
        'updated',
        'Updated unit configuration'
      );
      return updated;
    },
    [enqueueSyncOperation, recordActivity]
  );

  const deleteUnit = useCallback(
    (id: string): { ok: boolean; reason?: string } => {
      const usedCount = materialsRef.current.filter((m) => m.unitId === id).length;
      if (usedCount > 0) {
        return {
          ok: false,
          reason: `Cannot remove this unit because ${usedCount} material${
            usedCount === 1 ? ' uses' : 's use'
          } it.`,
        };
      }
      const existing = unitsRef.current.find((u) => u.id === id);
      const next = unitsRef.current.filter((u) => u.id !== id);
      const savedOrder = inventoryStorage.getUnitOrder();
      if (savedOrder.length > 0) {
        inventoryStorage.saveUnitOrder(savedOrder.filter((itemId) => itemId !== id));
      }
      setUnits(next);
      unitsRef.current = next;
      inventoryStorage.saveUnits(next);
      enqueueSyncOperation({ kind: 'delete_unit', unitId: id });
      if (existing) {
        recordActivity(
          'unit',
          existing.id,
          `${existing.code} (${existing.name})`,
          'deleted',
          'Removed measurement unit'
        );
      }
      return { ok: true };
    },
    [enqueueSyncOperation, recordActivity]
  );

  const reorderUnits = useCallback((orderedIds: string[]) => {
    inventoryStorage.saveUnitOrder(orderedIds);
    const next = sortUnitsByPreference(unitsRef.current, orderedIds);
    setUnits(next);
    unitsRef.current = next;
    inventoryStorage.saveUnits(next);
  }, []);

  const moveUnit = useCallback(
    (id: string, direction: 'up' | 'down' | 'top' | 'bottom') => {
      const currentIds = unitsRef.current.map((u) => u.id);
      const idx = currentIds.indexOf(id);
      if (idx === -1) return;
      const nextIds = [...currentIds];
      nextIds.splice(idx, 1);
      if (direction === 'top') {
        nextIds.unshift(id);
      } else if (direction === 'bottom') {
        nextIds.push(id);
      } else if (direction === 'up') {
        nextIds.splice(Math.max(0, idx - 1), 0, id);
      } else {
        nextIds.splice(Math.min(nextIds.length, idx + 1), 0, id);
      }
      reorderUnits(nextIds);
    },
    [reorderUnits]
  );

  const resetUnitOrder = useCallback(() => {
    inventoryStorage.saveUnitOrder(null);
    const next = sortUnitsByPreference(unitsRef.current, []);
    setUnits(next);
    unitsRef.current = next;
    inventoryStorage.saveUnits(next);
  }, []);

  const syncCraftsmenFromUsageList = useCallback(
    (
      sourceTransactions: StockTransaction[],
      options?: { skipTrackedIds?: boolean }
    ): { addedCraftsmen: number; addedProjects: number; addedLogs: number } => {
      const trackedIds = inventoryStorage.getSyncedUsageTxIds();
      const derived = deriveCraftsmenFromUsageTransactions({
        transactions: sourceTransactions,
        materials: materialsRef.current,
        units: unitsRef.current,
        existingCraftsmen: craftsmenRef.current,
        existingProjects: craftsmanProjectsRef.current,
        existingLogs: craftsmanMaterialLogsRef.current,
        skipTxIds: options?.skipTrackedIds ? new Set(trackedIds) : undefined,
      });

      if (derived.newCraftsmen.length > 0) {
        const nextCraftsmen = [...craftsmenRef.current, ...derived.newCraftsmen].sort((a, b) =>
          a.name.localeCompare(b.name)
        );
        setCraftsmen(nextCraftsmen);
        craftsmenRef.current = nextCraftsmen;
        inventoryStorage.saveCraftsmen(nextCraftsmen);
        for (const c of derived.newCraftsmen) {
          enqueueSyncOperation({ kind: 'upsert_craftsman', craftsman: c });
        }
      }

      if (derived.newProjects.length > 0) {
        const nextProjects = [...derived.newProjects, ...craftsmanProjectsRef.current].sort(
          (a, b) => b.startDate.localeCompare(a.startDate) || b.createdAt.localeCompare(a.createdAt)
        );
        setCraftsmanProjects(nextProjects);
        craftsmanProjectsRef.current = nextProjects;
        inventoryStorage.saveCraftsmanProjects(nextProjects);
        for (const p of derived.newProjects) {
          enqueueSyncOperation({ kind: 'upsert_craftsman_project', project: p });
        }
      }

      if (derived.newLogs.length > 0) {
        const nextLogs = [...derived.newLogs, ...craftsmanMaterialLogsRef.current].sort(
          (a, b) => b.takenDate.localeCompare(a.takenDate) || b.createdAt.localeCompare(a.createdAt)
        );
        setCraftsmanMaterialLogs(nextLogs);
        craftsmanMaterialLogsRef.current = nextLogs;
        inventoryStorage.saveCraftsmanMaterialLogs(nextLogs);
        for (const l of derived.newLogs) {
          enqueueSyncOperation({ kind: 'upsert_craftsman_material_log', log: l });
        }
      }

      if (derived.processedTxIds.length > 0) {
        inventoryStorage.saveSyncedUsageTxIds([...trackedIds, ...derived.processedTxIds]);
      }

      return {
        addedCraftsmen: derived.newCraftsmen.length,
        addedProjects: derived.newProjects.length,
        addedLogs: derived.newLogs.length,
      };
    },
    [enqueueSyncOperation]
  );

  const syncCraftsmenFromDailyUsage = useCallback(
    (options?: { includePreviouslySynced?: boolean }) => {
      return syncCraftsmenFromUsageList(transactionsRef.current, {
        skipTrackedIds: options?.includePreviouslySynced ? false : true,
      });
    },
    [syncCraftsmenFromUsageList]
  );

  // Automatically derive craftsmen, works & date-wise logs from existing/synced Daily Usage records
  useEffect(() => {
    if (isConfigured && !authReady) return;
    if (migrationCandidate || migrationBusy || syncingNow) return;
    if (isConfigured && user && isVerified && liveSyncReadyForUid !== user.uid) return;
    if (inventoryStorage.getDataCleared()) return;

    const timer = window.setTimeout(() => {
      if (inventoryStorage.getDataCleared()) return;
      syncCraftsmenFromUsageList(transactionsRef.current, { skipTrackedIds: true });
    }, 450);

    return () => window.clearTimeout(timer);
  }, [
    authReady,
    isConfigured,
    isVerified,
    liveSyncReadyForUid,
    migrationBusy,
    migrationCandidate,
    syncCraftsmenFromUsageList,
    syncingNow,
    transactions,
    user,
  ]);

  const recordTransaction = useCallback(
    (
      input: CreateTransactionInput
    ): { ok: boolean; error?: string; transaction?: StockTransaction } => {
      const preCheck = executeStockTransaction(
        materialsRef.current,
        transactionsRef.current,
        input,
        new Date().toISOString(),
        { allowNegativeStock: workshopSettings.inventoryPrefs.allowNegativeStock }
      );
      if (!preCheck.ok) {
        return { ok: false, error: preCheck.error };
      }

      const assignedDocNumber =
        input.documentNumber?.trim() ||
        allocateLocalDocumentNumber(mapTransactionTypeToSeries(input.type));
      const { skipCraftsmanAutoLink, ...cleanInput } = input;
      const enrichedInput: CreateTransactionInput = {
        ...cleanInput,
        documentNumber: assignedDocNumber,
      };
      const transaction: StockTransaction = {
        ...preCheck.transaction,
        documentNumber: assignedDocNumber,
      };
      const updatedMaterial = preCheck.updatedMaterial;

      deferredCloudUpdatesRef.current.materials = undefined;
      const nextMaterials = materialsRef.current.map((m) =>
        m.id === updatedMaterial.id ? updatedMaterial : m
      );
      const nextTransactions = [transaction, ...transactionsRef.current];

      setMaterials(nextMaterials);
      materialsRef.current = nextMaterials;
      setTransactions(nextTransactions);
      transactionsRef.current = nextTransactions;
      inventoryStorage.saveMaterials(nextMaterials);
      inventoryStorage.saveTransactions(nextTransactions);

      enqueueSyncOperation({
        kind: 'record_transaction',
        transaction,
        input: enrichedInput,
        expectedPreviousStock: transaction.previousStock,
      });

      const unitCode = unitsRef.current.find((u) => u.id === updatedMaterial.unitId)?.code ?? 'Units';
      const sign =
        transaction.stockDelta > 0 ? `+${transaction.stockDelta}` : `${transaction.stockDelta}`;
      const typeLabel = TRANSACTION_LABELS[transaction.type];
      recordActivity(
        'transaction',
        transaction.id,
        `${updatedMaterial.materialCode} · ${updatedMaterial.materialName}`,
        TRANSACTION_ACTIVITY_ACTION[transaction.type],
        `${typeLabel} (${assignedDocNumber}): ${sign} ${unitCode} (${transaction.previousStock} → ${transaction.newStock} ${unitCode})${
          transaction.reference ? ` · ${transaction.reference}` : ''
        }`
      );

      if (transaction.type === 'usage' && !skipCraftsmanAutoLink) {
        syncCraftsmenFromUsageList([transaction], { skipTrackedIds: false });
      }

      return { ok: true, transaction };
    },
    [
      allocateLocalDocumentNumber,
      enqueueSyncOperation,
      recordActivity,
      syncCraftsmenFromUsageList,
      workshopSettings.inventoryPrefs.allowNegativeStock,
    ]
  );

  const reverseTransaction = useCallback(
    (transactionId: string): { ok: boolean; error?: string } => {
      const result = reverseStockTransaction(
        materialsRef.current,
        transactionsRef.current,
        transactionId
      );
      if (!result.ok) {
        return { ok: false, error: result.error };
      }

      const { updatedMaterial, removedTransaction } = result;
      deferredCloudUpdatesRef.current.materials = undefined;
      const nextMaterials = materialsRef.current.map((m) =>
        m.id === updatedMaterial.id ? updatedMaterial : m
      );
      const nextTransactions = transactionsRef.current.filter((t) => t.id !== transactionId);

      setMaterials(nextMaterials);
      materialsRef.current = nextMaterials;
      setTransactions(nextTransactions);
      inventoryStorage.saveMaterials(nextMaterials);
      inventoryStorage.saveTransactions(nextTransactions);

      enqueueSyncOperation({
        kind: 'reverse_transaction',
        transactionId: removedTransaction.id,
        materialId: updatedMaterial.id,
        revertedFromStock: removedTransaction.newStock,
      });

      const unitCode = unitsRef.current.find((u) => u.id === updatedMaterial.unitId)?.code ?? 'Units';
      recordActivity(
        'transaction',
        removedTransaction.id,
        `${updatedMaterial.materialCode} · ${updatedMaterial.materialName}`,
        'adjusted',
        `Reversed ${TRANSACTION_LABELS[removedTransaction.type]} (${removedTransaction.id}); stock restored to ${updatedMaterial.currentStock} ${unitCode}`
      );

      return { ok: true };
    },
    [enqueueSyncOperation, recordActivity]
  );

  const deleteTransaction = useCallback(
    (transactionId: string) => {
      const existing = transactionsRef.current.find((t) => t.id === transactionId);
      const nextTransactions = transactionsRef.current.filter((t) => t.id !== transactionId);
      setTransactions(nextTransactions);
      transactionsRef.current = nextTransactions;
      inventoryStorage.saveTransactions(nextTransactions);

      if (!existing) {
        enqueueSyncOperation({ kind: 'delete_transaction', transactionId });
        return;
      }

      const matchedMat = materialsRef.current.find((m) => m.id === existing.materialId);
      const hasUnflushedInsert =
        !flushingRef.current &&
        pendingQueueRef.current.some(
          (op) =>
            op.payload.kind === 'record_transaction' &&
            op.payload.transaction.id === existing.id
        );

      if (existing.type === 'usage' && matchedMat) {
        const nowIso = new Date().toISOString();
        const rawRestored = Math.round((matchedMat.currentStock - existing.stockDelta) * 10000) / 10000;
        const nextStock = workshopSettings.inventoryPrefs.allowNegativeStock
          ? rawRestored
          : Math.max(0, rawRestored);

        const updatedMaterial: Material = {
          ...matchedMat,
          currentStock: nextStock,
          updatedAt: nowIso,
        };
        deferredCloudUpdatesRef.current.materials = undefined;
        const nextMaterials = materialsRef.current.map((m) =>
          m.id === updatedMaterial.id ? updatedMaterial : m
        );
        setMaterials(nextMaterials);
        materialsRef.current = nextMaterials;
        inventoryStorage.saveMaterials(nextMaterials);

        if (hasUnflushedInsert) {
          updatePendingQueue((prev) =>
            prev.filter(
              (op) =>
                !(
                  op.payload.kind === 'record_transaction' &&
                  op.payload.transaction.id === existing.id
                )
            )
          );
        } else {
          enqueueSyncOperation({
            kind: 'reverse_transaction',
            transactionId: existing.id,
            materialId: updatedMaterial.id,
            revertedFromStock: existing.newStock,
          });
        }

        const unitCode = unitsRef.current.find((u) => u.id === updatedMaterial.unitId)?.code ?? 'Units';
        const restoredQty = Math.round(Math.abs(existing.stockDelta) * 10000) / 10000;
        recordActivity(
          'transaction',
          existing.id,
          `${updatedMaterial.materialCode} · ${updatedMaterial.materialName}`,
          'deleted',
          `Deleted ${TRANSACTION_LABELS[existing.type]} log (${existing.documentNumber || existing.id}); added ${restoredQty} ${unitCode} back to stock (${matchedMat.currentStock} → ${updatedMaterial.currentStock} ${unitCode})`
        );
        return;
      }

      if (hasUnflushedInsert) {
        updatePendingQueue((prev) =>
          prev.filter(
            (op) =>
              !(
                op.payload.kind === 'record_transaction' &&
                op.payload.transaction.id === existing.id
              )
          )
        );
      } else {
        enqueueSyncOperation({ kind: 'delete_transaction', transactionId });
      }

      recordActivity(
        'transaction',
        existing.id,
        matchedMat ? `${matchedMat.materialCode} · ${matchedMat.materialName}` : existing.materialId,
        'deleted',
        `Removed ${TRANSACTION_LABELS[existing.type]} log (${existing.documentNumber || existing.id})`
      );
    },
    [
      enqueueSyncOperation,
      recordActivity,
      updatePendingQueue,
      workshopSettings.inventoryPrefs.allowNegativeStock,
    ]
  );

  const computeOrderTotals = (items: PurchaseOrderItem[]) => {
    const normalized = items.map((item) => {
      const orderedQuantity = Math.max(0, Number(item.orderedQuantity) || 0);
      const receivedQuantity = Math.max(0, Number(item.receivedQuantity) || 0);
      const pendingQuantity = Math.max(0, Math.round((orderedQuantity - receivedQuantity) * 10000) / 10000);
      const unitPrice = Math.max(0, Number(item.unitPrice) || 0);
      const lineTotal = Math.round(orderedQuantity * unitPrice * 100) / 100;
      return {
        ...item,
        orderedQuantity,
        receivedQuantity,
        pendingQuantity,
        unitPrice,
        lineTotal,
      };
    });
    const totalOrderedQty =
      Math.round(normalized.reduce((s, i) => s + i.orderedQuantity, 0) * 10000) / 10000;
    const totalReceivedQty =
      Math.round(normalized.reduce((s, i) => s + i.receivedQuantity, 0) * 10000) / 10000;
    const totalPendingQty =
      Math.round(normalized.reduce((s, i) => s + i.pendingQuantity, 0) * 10000) / 10000;
    const totalAmount =
      Math.round(normalized.reduce((s, i) => s + i.lineTotal, 0) * 100) / 100;
    return {
      items: normalized,
      totalOrderedQty,
      totalReceivedQty,
      totalPendingQty,
      totalAmount,
    };
  };

  const createPurchaseOrder = useCallback(
    (
      input: Omit<
        PurchaseOrder,
        | 'id'
        | 'poNumber'
        | 'createdAt'
        | 'updatedAt'
        | 'totalOrderedQty'
        | 'totalReceivedQty'
        | 'totalPendingQty'
        | 'totalAmount'
      > & { poNumber?: string }
    ): PurchaseOrder => {
      const now = new Date().toISOString();
      const id = generateNextPurchaseOrderId(purchaseOrdersRef.current);
      const poNumber =
        input.poNumber?.trim() || allocateLocalDocumentNumber('purchaseOrder');
      const totals = computeOrderTotals(input.items);

      const created: PurchaseOrder = {
        id,
        poNumber,
        orderDate: input.orderDate,
        expectedDeliveryDate: input.expectedDeliveryDate ?? '',
        supplierName: input.supplierName.trim(),
        supplierContact: input.supplierContact?.trim() ?? '',
        status: input.status,
        items: totals.items,
        totalOrderedQty: totals.totalOrderedQty,
        totalReceivedQty: totals.totalReceivedQty,
        totalPendingQty: totals.totalPendingQty,
        totalAmount: totals.totalAmount,
        notes: input.notes?.trim() ?? '',
        preparedBy: input.preparedBy?.trim() ?? '',
        approvedBy: input.approvedBy?.trim() ?? '',
        createdAt: now,
        updatedAt: now,
      };

      const next = [created, ...purchaseOrdersRef.current];
      setPurchaseOrders(next);
      purchaseOrdersRef.current = next;
      inventoryStorage.savePurchaseOrders(next);
      enqueueSyncOperation({ kind: 'upsert_purchase_order', purchaseOrder: created });

      recordActivity(
        'purchase_order',
        created.id,
        `${created.poNumber} · ${created.supplierName}`,
        'created',
        `Created purchase order for ${created.items.length} line item(s) totaling ${created.totalAmount.toFixed(2)}`
      );
      return created;
    },
    [allocateLocalDocumentNumber, enqueueSyncOperation, recordActivity]
  );

  const updatePurchaseOrder = useCallback(
    (
      id: string,
      patch: Partial<Omit<PurchaseOrder, 'id' | 'createdAt' | 'updatedAt'>>
    ): PurchaseOrder | null => {
      const existing = purchaseOrdersRef.current.find((po) => po.id === id);
      if (!existing) return null;

      const now = new Date().toISOString();
      const nextItems = patch.items ?? existing.items;
      const totals = computeOrderTotals(nextItems);
      const updated: PurchaseOrder = {
        ...existing,
        ...patch,
        items: totals.items,
        totalOrderedQty: totals.totalOrderedQty,
        totalReceivedQty: totals.totalReceivedQty,
        totalPendingQty: totals.totalPendingQty,
        totalAmount: totals.totalAmount,
        updatedAt: now,
      };

      const next = purchaseOrdersRef.current.map((po) => (po.id === id ? updated : po));
      setPurchaseOrders(next);
      purchaseOrdersRef.current = next;
      inventoryStorage.savePurchaseOrders(next);
      enqueueSyncOperation({ kind: 'upsert_purchase_order', purchaseOrder: updated });

      recordActivity(
        'purchase_order',
        updated.id,
        `${updated.poNumber} · ${updated.supplierName}`,
        'updated',
        `Updated PO (${updated.status}, ${updated.totalReceivedQty}/${updated.totalOrderedQty} received)`
      );
      return updated;
    },
    [enqueueSyncOperation, recordActivity]
  );

  const deletePurchaseOrder = useCallback(
    (id: string) => {
      const existing = purchaseOrdersRef.current.find((po) => po.id === id);
      const next = purchaseOrdersRef.current.filter((po) => po.id !== id);
      setPurchaseOrders(next);
      purchaseOrdersRef.current = next;
      inventoryStorage.savePurchaseOrders(next);
      enqueueSyncOperation({ kind: 'delete_purchase_order', purchaseOrderId: id });
      if (existing) {
        recordActivity(
          'purchase_order',
          existing.id,
          `${existing.poNumber} · ${existing.supplierName}`,
          'deleted',
          'Removed purchase order record'
        );
      }
    },
    [enqueueSyncOperation, recordActivity]
  );

  const receivePurchaseOrderItems = useCallback(
    (params: {
      poId: string;
      receivedLines: Array<{
        materialId: string;
        receiveQty: number;
        unitCost?: number;
        storageLocation?: string;
      }>;
      receiveDate: string;
      receivedBy: string;
      grnNumber?: string;
      notes?: string;
    }): {
      ok: boolean;
      error?: string;
      transactions?: StockTransaction[];
      updatedOrder?: PurchaseOrder;
    } => {
      const po = purchaseOrdersRef.current.find((p) => p.id === params.poId);
      if (!po) {
        return { ok: false, error: 'Purchase order could not be found.' };
      }
      if (po.status === 'Cancelled') {
        return { ok: false, error: 'Cannot receive stock against a cancelled purchase order.' };
      }
      const validLines = params.receivedLines.filter((l) => l.receiveQty > 0);
      if (validLines.length === 0) {
        return { ok: false, error: 'Enter a received quantity greater than 0 for at least one line item.' };
      }
      if (!params.receivedBy.trim()) {
        return { ok: false, error: 'Please specify the receiver name.' };
      }

      const grnRef = params.grnNumber?.trim() || allocateLocalDocumentNumber('grn');
      const createdTxs: StockTransaction[] = [];

      for (const line of validLines) {
        const poItem = po.items.find((i) => i.materialId === line.materialId);
        const mat = materialsRef.current.find((m) => m.id === line.materialId);
        const res = recordTransaction({
          materialId: line.materialId,
          type: 'incoming',
          quantity: line.receiveQty,
          unitCost: line.unitCost ?? poItem?.unitPrice ?? mat?.purchasePrice,
          documentNumber: grnRef,
          reference: `${po.poNumber} (${grnRef})`,
          reasonOrDepartment: line.storageLocation?.trim() || mat?.storageLocation || 'Receiving Bay',
          counterparty: po.supplierName,
          performedBy: params.receivedBy.trim(),
          transactionDate: params.receiveDate,
          notes: params.notes?.trim() || `Goods received against ${po.poNumber}`,
          purchaseOrderId: po.id,
        });
        if (!res.ok) {
          return { ok: false, error: res.error ?? 'Failed while posting incoming stock receipt.' };
        }
        if (res.transaction) {
          createdTxs.push(res.transaction);
        }
      }

      const qtyByMaterial = new Map<string, number>();
      for (const line of validLines) {
        qtyByMaterial.set(
          line.materialId,
          (qtyByMaterial.get(line.materialId) ?? 0) + line.receiveQty
        );
      }

      const updatedItems = po.items.map((item) => {
        const addQty = qtyByMaterial.get(item.materialId) ?? 0;
        const nextReceived = Math.round((item.receivedQuantity + addQty) * 10000) / 10000;
        const nextPending = Math.max(0, Math.round((item.orderedQuantity - nextReceived) * 10000) / 10000);
        return {
          ...item,
          receivedQuantity: nextReceived,
          pendingQuantity: nextPending,
        };
      });

      const allComplete = updatedItems.every((i) => i.pendingQuantity <= 0);
      const anyReceived = updatedItems.some((i) => i.receivedQuantity > 0);
      const nextStatus: PurchaseOrder['status'] = allComplete
        ? 'Received'
        : anyReceived
        ? 'Partially Received'
        : po.status;

      const updatedOrder = updatePurchaseOrder(po.id, {
        items: updatedItems,
        status: nextStatus,
      });

      return {
        ok: true,
        transactions: createdTxs,
        updatedOrder: updatedOrder ?? undefined,
      };
    },
    [allocateLocalDocumentNumber, recordTransaction, updatePurchaseOrder]
  );

  // --- Craftsmen / Carpenters, Works / Projects & Date-Wise Material Logs ---

  const addCraftsman = useCallback(
    (input: {
      name: string;
      specialty: string;
      phone: string;
      dailyRate?: number;
      notes: string;
      status?: CraftsmanStatus;
    }): Craftsman => {
      const now = new Date().toISOString();
      const created: Craftsman = {
        id: generateNextCraftsmanId(craftsmenRef.current),
        name: input.name.trim(),
        specialty: input.specialty.trim(),
        phone: input.phone.trim(),
        dailyRate: Math.max(0, Number(input.dailyRate) || 0),
        notes: input.notes.trim(),
        status: input.status === 'Inactive' ? 'Inactive' : 'Active',
        createdAt: now,
        updatedAt: now,
      };

      const next = [...craftsmenRef.current, created].sort((a, b) => a.name.localeCompare(b.name));
      setCraftsmen(next);
      craftsmenRef.current = next;
      inventoryStorage.saveCraftsmen(next);
      enqueueSyncOperation({ kind: 'upsert_craftsman', craftsman: created });

      recordActivity(
        'craftsman',
        created.id,
        created.name,
        'created',
        `Added craftsman ${created.name}${created.specialty ? ` (${created.specialty})` : ''}`
      );
      return created;
    },
    [enqueueSyncOperation, recordActivity]
  );

  const updateCraftsman = useCallback(
    (
      id: string,
      patch: Partial<Omit<Craftsman, 'id' | 'createdAt' | 'updatedAt'>>
    ): Craftsman | null => {
      const existing = craftsmenRef.current.find((c) => c.id === id);
      if (!existing) return null;

      const now = new Date().toISOString();
      const updated: Craftsman = {
        ...existing,
        ...patch,
        name: (patch.name ?? existing.name).trim(),
        specialty: (patch.specialty ?? existing.specialty).trim(),
        phone: (patch.phone ?? existing.phone).trim(),
        dailyRate: Math.max(0, Number(patch.dailyRate ?? existing.dailyRate) || 0),
        notes: (patch.notes ?? existing.notes).trim(),
        status: (patch.status ?? existing.status) === 'Inactive' ? 'Inactive' : 'Active',
        updatedAt: now,
      };

      const next = craftsmenRef.current
        .map((c) => (c.id === id ? updated : c))
        .sort((a, b) => a.name.localeCompare(b.name));
      setCraftsmen(next);
      craftsmenRef.current = next;
      inventoryStorage.saveCraftsmen(next);
      enqueueSyncOperation({ kind: 'upsert_craftsman', craftsman: updated });

      recordActivity(
        'craftsman',
        updated.id,
        updated.name,
        'updated',
        `Updated craftsman profile (${updated.status})`
      );
      return updated;
    },
    [enqueueSyncOperation, recordActivity]
  );

  const deleteCraftsmanMaterialLog = useCallback(
    (id: string, options?: { restoreLinkedStock?: boolean }) => {
      const existing = craftsmanMaterialLogsRef.current.find((l) => l.id === id);
      if (!existing) return;

      const shouldRestore = options?.restoreLinkedStock !== false;
      if (
        shouldRestore &&
        existing.linkedTransactionId &&
        transactionsRef.current.some((t) => t.id === existing.linkedTransactionId)
      ) {
        deleteTransaction(existing.linkedTransactionId);
      }

      const next = craftsmanMaterialLogsRef.current.filter((l) => l.id !== id);
      setCraftsmanMaterialLogs(next);
      craftsmanMaterialLogsRef.current = next;
      inventoryStorage.saveCraftsmanMaterialLogs(next);
      enqueueSyncOperation({ kind: 'delete_craftsman_material_log', logId: id });

      const craftsmanName =
        craftsmenRef.current.find((c) => c.id === existing.craftsmanId)?.name ??
        existing.craftsmanId;
      recordActivity(
        'craftsman_material_log',
        existing.id,
        `${existing.materialCodeSnapshot || existing.materialId} · ${craftsmanName}`,
        'deleted',
        `Removed date-wise material entry (${existing.takenDate}, qty ${existing.quantity})`
      );
    },
    [deleteTransaction, enqueueSyncOperation, recordActivity]
  );

  const deleteCraftsmanProject = useCallback(
    (
      id: string,
      options?: { cascadeLogs?: boolean; restoreLinkedStock?: boolean }
    ): { ok: boolean; error?: string } => {
      const existing = craftsmanProjectsRef.current.find((p) => p.id === id);
      if (!existing) return { ok: false, error: 'Work/project could not be found.' };

      const linkedLogs = craftsmanMaterialLogsRef.current.filter((l) => l.projectId === id);
      if (linkedLogs.length > 0 && !options?.cascadeLogs) {
        return {
          ok: false,
          error: `This work has ${linkedLogs.length} material record(s). Confirm cascade deletion or remove those records first.`,
        };
      }

      if (linkedLogs.length > 0) {
        for (const log of linkedLogs) {
          deleteCraftsmanMaterialLog(log.id, {
            restoreLinkedStock: options?.restoreLinkedStock ?? false,
          });
        }
      }

      const next = craftsmanProjectsRef.current.filter((p) => p.id !== id);
      setCraftsmanProjects(next);
      craftsmanProjectsRef.current = next;
      inventoryStorage.saveCraftsmanProjects(next);
      enqueueSyncOperation({ kind: 'delete_craftsman_project', projectId: id });

      recordActivity(
        'craftsman_project',
        existing.id,
        `${existing.projectCode} · ${existing.title}`,
        'deleted',
        `Removed work/project${linkedLogs.length > 0 ? ` and ${linkedLogs.length} material record(s)` : ''}`
      );
      return { ok: true };
    },
    [deleteCraftsmanMaterialLog, enqueueSyncOperation, recordActivity]
  );

  const deleteCraftsman = useCallback(
    (
      id: string,
      options?: { cascade?: boolean; restoreLinkedStock?: boolean }
    ): { ok: boolean; error?: string } => {
      const existing = craftsmenRef.current.find((c) => c.id === id);
      if (!existing) return { ok: false, error: 'Craftsman could not be found.' };

      const assignedProjects = craftsmanProjectsRef.current.filter((p) => p.craftsmanId === id);
      if (assignedProjects.length > 0 && !options?.cascade) {
        return {
          ok: false,
          error: `${existing.name} has ${assignedProjects.length} assigned work/project(s). Confirm cascade deletion or reassign works first.`,
        };
      }

      for (const proj of assignedProjects) {
        deleteCraftsmanProject(proj.id, {
          cascadeLogs: true,
          restoreLinkedStock: options?.restoreLinkedStock ?? false,
        });
      }

      const orphanLogs = craftsmanMaterialLogsRef.current.filter((l) => l.craftsmanId === id);
      for (const log of orphanLogs) {
        deleteCraftsmanMaterialLog(log.id, {
          restoreLinkedStock: options?.restoreLinkedStock ?? false,
        });
      }

      const next = craftsmenRef.current.filter((c) => c.id !== id);
      setCraftsmen(next);
      craftsmenRef.current = next;
      inventoryStorage.saveCraftsmen(next);
      enqueueSyncOperation({ kind: 'delete_craftsman', craftsmanId: id });

      recordActivity(
        'craftsman',
        existing.id,
        existing.name,
        'deleted',
        `Removed craftsman ${existing.name}`
      );
      return { ok: true };
    },
    [deleteCraftsmanMaterialLog, deleteCraftsmanProject, enqueueSyncOperation, recordActivity]
  );

  const addCraftsmanProject = useCallback(
    (input: {
      craftsmanId: string;
      projectCode?: string;
      title: string;
      clientName: string;
      description: string;
      startDate: string;
      targetDate: string;
      completedDate?: string;
      status: CraftsmanWorkStatus;
      notes: string;
    }): { ok: boolean; error?: string; project?: CraftsmanProject } => {
      const craftsman = craftsmenRef.current.find((c) => c.id === input.craftsmanId);
      if (!craftsman) {
        return { ok: false, error: 'Please select a valid craftsman.' };
      }
      if (!input.title.trim()) {
        return { ok: false, error: 'Work / project title is required.' };
      }
      const now = new Date().toISOString();
      const created: CraftsmanProject = {
        id: generateNextCraftsmanProjectId(craftsmanProjectsRef.current),
        craftsmanId: input.craftsmanId,
        projectCode:
          input.projectCode?.trim().toUpperCase() ||
          generateNextProjectCode(craftsmanProjectsRef.current),
        title: input.title.trim(),
        clientName: input.clientName.trim(),
        description: input.description.trim(),
        startDate: input.startDate || now.slice(0, 10),
        targetDate: input.targetDate || '',
        completedDate:
          input.completedDate ||
          (input.status === 'Completed' ? now.slice(0, 10) : ''),
        status: input.status,
        notes: input.notes.trim(),
        createdAt: now,
        updatedAt: now,
      };

      const next = [created, ...craftsmanProjectsRef.current].sort(
        (a, b) => b.startDate.localeCompare(a.startDate) || b.createdAt.localeCompare(a.createdAt)
      );
      setCraftsmanProjects(next);
      craftsmanProjectsRef.current = next;
      inventoryStorage.saveCraftsmanProjects(next);
      enqueueSyncOperation({ kind: 'upsert_craftsman_project', project: created });

      recordActivity(
        'craftsman_project',
        created.id,
        `${created.projectCode} · ${created.title}`,
        'created',
        `Assigned work "${created.title}" to ${craftsman.name}`
      );
      return { ok: true, project: created };
    },
    [enqueueSyncOperation, recordActivity]
  );

  const updateCraftsmanProject = useCallback(
    (
      id: string,
      patch: Partial<Omit<CraftsmanProject, 'id' | 'createdAt' | 'updatedAt'>>
    ): CraftsmanProject | null => {
      const existing = craftsmanProjectsRef.current.find((p) => p.id === id);
      if (!existing) return null;

      const now = new Date().toISOString();
      const nextStatus = patch.status ?? existing.status;
      const updated: CraftsmanProject = {
        ...existing,
        ...patch,
        projectCode: (patch.projectCode ?? existing.projectCode).trim().toUpperCase(),
        title: (patch.title ?? existing.title).trim(),
        clientName: (patch.clientName ?? existing.clientName).trim(),
        description: (patch.description ?? existing.description).trim(),
        notes: (patch.notes ?? existing.notes).trim(),
        completedDate:
          patch.completedDate !== undefined
            ? patch.completedDate
            : nextStatus === 'Completed' && !existing.completedDate
            ? now.slice(0, 10)
            : existing.completedDate,
        updatedAt: now,
      };

      const next = craftsmanProjectsRef.current
        .map((p) => (p.id === id ? updated : p))
        .sort(
          (a, b) => b.startDate.localeCompare(a.startDate) || b.createdAt.localeCompare(a.createdAt)
        );
      setCraftsmanProjects(next);
      craftsmanProjectsRef.current = next;
      inventoryStorage.saveCraftsmanProjects(next);
      enqueueSyncOperation({ kind: 'upsert_craftsman_project', project: updated });

      recordActivity(
        'craftsman_project',
        updated.id,
        `${updated.projectCode} · ${updated.title}`,
        'updated',
        `Updated work status (${updated.status})`
      );
      return updated;
    },
    [enqueueSyncOperation, recordActivity]
  );

  const recordCraftsmanMaterialLog = useCallback(
    (input: {
      craftsmanId: string;
      projectId: string;
      materialId: string;
      takenDate: string;
      quantity: number;
      returnedQuantity?: number;
      unitCost?: number;
      deductFromStock: boolean;
      notes: string;
    }): {
      ok: boolean;
      error?: string;
      log?: CraftsmanMaterialLog;
      transaction?: StockTransaction;
    } => {
      const craftsman = craftsmenRef.current.find((c) => c.id === input.craftsmanId);
      const project = craftsmanProjectsRef.current.find((p) => p.id === input.projectId);
      const material = materialsRef.current.find((m) => m.id === input.materialId);

      if (!craftsman) return { ok: false, error: 'Please select a craftsman.' };
      if (!project) return { ok: false, error: 'Please select a work/project.' };
      if (!material) return { ok: false, error: 'Please select a material.' };
      if (!Number.isFinite(input.quantity) || input.quantity <= 0) {
        return { ok: false, error: 'Quantity taken must be greater than 0.' };
      }

      const returnedQty = Math.max(0, Number(input.returnedQuantity) || 0);
      const effectiveCost = Math.max(
        0,
        input.unitCost !== undefined && Number.isFinite(input.unitCost)
          ? input.unitCost
          : material.purchasePrice
      );
      const netQty = Math.max(0, input.quantity - returnedQty);
      const totalCost = Math.round(netQty * effectiveCost * 100) / 100;
      const unitCode = unitsRef.current.find((u) => u.id === material.unitId)?.code ?? '';

      let linkedTransaction: StockTransaction | undefined;
      if (input.deductFromStock) {
        const txRes = recordTransaction({
          materialId: material.id,
          type: 'usage',
          quantity: input.quantity,
          unitCost: effectiveCost,
          reference: project.projectCode,
          reasonOrDepartment: project.title,
          counterparty: craftsman.name,
          performedBy: craftsman.name,
          transactionDate: input.takenDate,
          notes:
            input.notes.trim() ||
            `Material taken by ${craftsman.name} for ${project.projectCode} · ${project.title}`,
          projectName: project.title,
          issuedQuantity: input.quantity,
          returnedQuantity: returnedQty > 0 ? returnedQty : undefined,
          skipCraftsmanAutoLink: true,
        });
        if (!txRes.ok || !txRes.transaction) {
          return { ok: false, error: txRes.error ?? 'Failed to deduct workshop inventory stock.' };
        }
        linkedTransaction = txRes.transaction;
      }

      const now = new Date().toISOString();
      const created: CraftsmanMaterialLog = {
        id: generateNextCraftsmanMaterialLogId(craftsmanMaterialLogsRef.current),
        craftsmanId: craftsman.id,
        projectId: project.id,
        materialId: material.id,
        materialCodeSnapshot: material.materialCode,
        materialNameSnapshot: material.materialName,
        unitCodeSnapshot: unitCode,
        takenDate: input.takenDate || now.slice(0, 10),
        quantity: Math.round(input.quantity * 10000) / 10000,
        returnedQuantity: Math.round(returnedQty * 10000) / 10000,
        unitCost: Math.round(effectiveCost * 100) / 100,
        totalCost,
        deductedFromStock: Boolean(input.deductFromStock),
        ...(linkedTransaction ? { linkedTransactionId: linkedTransaction.id } : {}),
        notes: input.notes.trim(),
        createdAt: now,
        updatedAt: now,
      };

      const next = [created, ...craftsmanMaterialLogsRef.current].sort(
        (a, b) => b.takenDate.localeCompare(a.takenDate) || b.createdAt.localeCompare(a.createdAt)
      );
      setCraftsmanMaterialLogs(next);
      craftsmanMaterialLogsRef.current = next;
      inventoryStorage.saveCraftsmanMaterialLogs(next);
      enqueueSyncOperation({ kind: 'upsert_craftsman_material_log', log: created });

      recordActivity(
        'craftsman_material_log',
        created.id,
        `${material.materialCode} · ${craftsman.name}`,
        'issued',
        `${craftsman.name} took ${created.quantity} ${unitCode || 'units'} of ${material.materialName} for ${project.projectCode} on ${created.takenDate}`
      );

      return { ok: true, log: created, transaction: linkedTransaction };
    },
    [enqueueSyncOperation, recordActivity, recordTransaction]
  );

  const updateCraftsmanMaterialLog = useCallback(
    (
      id: string,
      patch: {
        craftsmanId: string;
        projectId: string;
        materialId: string;
        takenDate: string;
        quantity: number;
        returnedQuantity?: number;
        unitCost: number;
        notes: string;
      }
    ): { ok: boolean; error?: string; log?: CraftsmanMaterialLog } => {
      const existing = craftsmanMaterialLogsRef.current.find((l) => l.id === id);
      if (!existing) return { ok: false, error: 'Material log entry could not be found.' };

      const craftsman = craftsmenRef.current.find((c) => c.id === patch.craftsmanId);
      const project = craftsmanProjectsRef.current.find((p) => p.id === patch.projectId);
      const material = materialsRef.current.find((m) => m.id === patch.materialId);
      if (!craftsman || !project || !material) {
        return { ok: false, error: 'Craftsman, work/project, or material selection is invalid.' };
      }
      if (!Number.isFinite(patch.quantity) || patch.quantity <= 0) {
        return { ok: false, error: 'Quantity taken must be greater than 0.' };
      }

      const returnedQty = Math.max(0, Number(patch.returnedQuantity) || 0);
      const unitCost = Math.max(0, Number(patch.unitCost) || 0);
      const netQty = Math.max(0, patch.quantity - returnedQty);
      const totalCost = Math.round(netQty * unitCost * 100) / 100;
      const unitCode = unitsRef.current.find((u) => u.id === material.unitId)?.code ?? '';

      let nextLinkedTxId = existing.linkedTransactionId;
      const stockAffectingChanged =
        existing.deductedFromStock &&
        (existing.materialId !== patch.materialId ||
          existing.quantity !== patch.quantity ||
          existing.takenDate !== patch.takenDate ||
          existing.unitCost !== unitCost);

      if (stockAffectingChanged && existing.linkedTransactionId) {
        if (transactionsRef.current.some((t) => t.id === existing.linkedTransactionId)) {
          deleteTransaction(existing.linkedTransactionId);
        }
        const reTx = recordTransaction({
          materialId: material.id,
          type: 'usage',
          quantity: patch.quantity,
          unitCost,
          reference: project.projectCode,
          reasonOrDepartment: project.title,
          counterparty: craftsman.name,
          performedBy: craftsman.name,
          transactionDate: patch.takenDate,
          notes:
            patch.notes.trim() ||
            `Material taken by ${craftsman.name} for ${project.projectCode} · ${project.title}`,
          projectName: project.title,
          issuedQuantity: patch.quantity,
          returnedQuantity: returnedQty > 0 ? returnedQty : undefined,
          skipCraftsmanAutoLink: true,
        });
        if (!reTx.ok || !reTx.transaction) {
          return { ok: false, error: reTx.error ?? 'Failed updating linked stock usage.' };
        }
        nextLinkedTxId = reTx.transaction.id;
      }

      const now = new Date().toISOString();
      const updated: CraftsmanMaterialLog = {
        ...existing,
        craftsmanId: craftsman.id,
        projectId: project.id,
        materialId: material.id,
        materialCodeSnapshot: material.materialCode,
        materialNameSnapshot: material.materialName,
        unitCodeSnapshot: unitCode,
        takenDate: patch.takenDate,
        quantity: Math.round(patch.quantity * 10000) / 10000,
        returnedQuantity: Math.round(returnedQty * 10000) / 10000,
        unitCost: Math.round(unitCost * 100) / 100,
        totalCost,
        ...(nextLinkedTxId ? { linkedTransactionId: nextLinkedTxId } : {}),
        notes: patch.notes.trim(),
        updatedAt: now,
      };

      const next = craftsmanMaterialLogsRef.current
        .map((l) => (l.id === id ? updated : l))
        .sort(
          (a, b) => b.takenDate.localeCompare(a.takenDate) || b.createdAt.localeCompare(a.createdAt)
        );
      setCraftsmanMaterialLogs(next);
      craftsmanMaterialLogsRef.current = next;
      inventoryStorage.saveCraftsmanMaterialLogs(next);
      enqueueSyncOperation({ kind: 'upsert_craftsman_material_log', log: updated });

      recordActivity(
        'craftsman_material_log',
        updated.id,
        `${material.materialCode} · ${craftsman.name}`,
        'updated',
        `Updated date-wise log (${updated.takenDate}, qty ${updated.quantity})`
      );
      return { ok: true, log: updated };
    },
    [deleteTransaction, enqueueSyncOperation, recordActivity, recordTransaction]
  );

  const syncNow = useCallback(async () => {
    if (!user || !isVerified) {
      setSyncError('Sign in with a verified email account to synchronize with cloud storage.');
      return;
    }
    if (!isOnlineRef.current) {
      setSyncError('Device is offline. Changes are safely queued locally until internet returns.');
      return;
    }
    setSyncingNow(true);
    setSyncError(null);
    setSyncNotice(null);
    try {
      const flushedOk = await flushQueueForUser(user.uid);
      const cloud = await fetchCloudSnapshot(user.uid);
      setCloudBackups(cloud.backups);

      const hasPending = pendingQueueRef.current.some(
        (op) => op.ownerId === user.uid && op.status === 'pending'
      );
      if (!hasPending) {
        applyLocalSnapshot({
          ...cloud.snapshot,
          categories:
            cloud.snapshot.categories.length > 0 || inventoryStorage.isCategoriesExplicitlyEmpty()
              ? cloud.snapshot.categories
              : DEFAULT_CATEGORIES,
          units:
            cloud.snapshot.units.length > 0 || inventoryStorage.isUnitsExplicitlyEmpty()
              ? cloud.snapshot.units
              : DEFAULT_UNITS,
        });
      }
      const nowIso = new Date().toISOString();
      setLastSyncAt(nowIso);
      inventoryStorage.saveLastSyncAt(nowIso);
      await upsertCloudSettings(user.uid, {
        theme,
        autoSyncEnabled: autoSyncRef.current,
        lastSyncAt: nowIso,
      });
      setLiveSyncReadyForUid(user.uid);
      if (flushedOk) {
        setSyncNotice('Cloud workspace is up to date across all devices.');
      }
    } catch (err) {
      setSyncError(formatFirestoreErrorForUser(err));
    } finally {
      setSyncingNow(false);
    }
  }, [applyLocalSnapshot, flushQueueForUser, isVerified, theme, user]);

  const runMigrationToCloud = useCallback(async (): Promise<boolean> => {
    if (!user || !isVerified) {
      setSyncError('Please verify your email address before migrating data to the cloud.');
      return false;
    }
    if (!isOnlineRef.current) {
      setSyncError('Internet connection is required to migrate local records to the cloud.');
      return false;
    }

    setMigrationBusy(true);
    setSyncError(null);
    setSyncNotice(null);
    try {
      const localSnapshot: InventorySnapshotData = {
        materials: materialsRef.current,
        categories: categoriesRef.current,
        units: unitsRef.current,
        transactions: transactionsRef.current,
        activities: activitiesRef.current,
        purchaseOrders: purchaseOrdersRef.current,
        craftsmen: craftsmenRef.current,
        craftsmanProjects: craftsmanProjectsRef.current,
        craftsmanMaterialLogs: craftsmanMaterialLogsRef.current,
      };
      const summary = await migrateLocalDataToCloud(user.uid, localSnapshot);
      setPreMigrationBackup(inventoryStorage.getPreMigrationBackup());
      setMigrationCandidate(null);
      setLiveSyncReadyForUid(user.uid);

      const cloud = await fetchCloudSnapshot(user.uid);
      applyLocalSnapshot(cloud.snapshot);
      const nowIso = new Date().toISOString();
      setLastSyncAt(nowIso);
      inventoryStorage.saveLastSyncAt(nowIso);
      await upsertCloudSettings(user.uid, {
        theme,
        autoSyncEnabled: autoSyncRef.current,
        lastSyncAt: nowIso,
      });

      setSyncNotice(
        `Migration verified: ${summary.migratedMaterials} materials and ${summary.migratedTransactions} transactions uploaded (Cloud total: ${summary.verifiedCloudCounts.materials} materials, ${summary.verifiedCloudCounts.transactions} transactions). Local backup retained.`
      );
      return true;
    } catch (err) {
      setSyncError(formatFirestoreErrorForUser(err));
      return false;
    } finally {
      setMigrationBusy(false);
    }
  }, [applyLocalSnapshot, isVerified, theme, user]);

  const dismissMigrationPrompt = useCallback(() => {
    if (!user) return;
    inventoryStorage.markMigrationDismissed(user.uid);
    setMigrationCandidate(null);
    setLiveSyncReadyForUid(user.uid);
    setSyncNotice('Using cloud workspace directly. Local pre-existing records were not merged.');
  }, [user]);

  const clearPreMigrationBackup = useCallback(() => {
    inventoryStorage.savePreMigrationBackup(null);
    setPreMigrationBackup(null);
    setSyncNotice('Local pre-migration safety backup cleared after confirmation.');
  }, []);

  const resolveConflictRetry = useCallback(
    async (opId: string): Promise<{ ok: boolean; error?: string }> => {
      if (!user || !isVerified || !isOnlineRef.current) {
        return { ok: false, error: 'Online verified session required to resolve conflict.' };
      }
      const op = pendingQueueRef.current.find((item) => item.opId === opId);
      if (!op) return { ok: false, error: 'Conflict item not found.' };

      setSyncingNow(true);
      setSyncError(null);
      try {
        if (op.payload.kind === 'record_transaction') {
          const res = await executeAtomicCloudTransaction(user.uid, {
            queuedTransactionId: op.payload.transaction.id,
            input: op.payload.input,
            allowUpdatedServerStock: true,
          });
          if (res.status === 'conflict') {
            updatePendingQueue((prev) =>
              prev.map((item) =>
                item.opId === opId
                  ? {
                      ...item,
                      conflictReason: res.reason,
                      serverStockAtConflict: res.serverStock,
                    }
                  : item
              )
            );
            return { ok: false, error: res.reason };
          }
          updatePendingQueue((prev) => prev.filter((item) => item.opId !== opId));
        } else if (op.payload.kind === 'upsert_material') {
          await pushMaterialToCloud(user.uid, op.payload.material, { forceOverwrite: true });
          updatePendingQueue((prev) => prev.filter((item) => item.opId !== opId));
        } else {
          updatePendingQueue((prev) =>
            prev.map((item) =>
              item.opId === opId ? { ...item, status: 'pending', conflictReason: undefined } : item
            )
          );
          await flushQueueForUser(user.uid);
        }

        const cloud = await fetchCloudSnapshot(user.uid);
        applyLocalSnapshot(cloud.snapshot);
        setSyncNotice('Conflict resolved and cloud inventory updated.');
        return { ok: true };
      } catch (err) {
        const msg = formatFirestoreErrorForUser(err);
        return { ok: false, error: msg };
      } finally {
        setSyncingNow(false);
      }
    },
    [applyLocalSnapshot, flushQueueForUser, isVerified, updatePendingQueue, user]
  );

  const resolveConflictDiscard = useCallback(
    async (opId: string) => {
      updatePendingQueue((prev) => prev.filter((item) => item.opId !== opId));
      if (user && isVerified && isOnlineRef.current) {
        try {
          const cloud = await fetchCloudSnapshot(user.uid);
          applyLocalSnapshot(cloud.snapshot);
          setSyncNotice('Discarded conflicting local edit and restored latest cloud record.');
        } catch (err) {
          setSyncError(formatFirestoreErrorForUser(err));
        }
      }
    },
    [applyLocalSnapshot, isVerified, updatePendingQueue, user]
  );

  const createManualBackup = useCallback(
    async (label: string): Promise<boolean> => {
      if (!user || !isVerified || !isOnlineRef.current) {
        setSyncError('Online verified account required to create a cloud backup.');
        return false;
      }
      setSyncingNow(true);
      setSyncError(null);
      try {
        const snapshot: InventorySnapshotData = {
          materials: materialsRef.current,
          categories: categoriesRef.current,
          units: unitsRef.current,
          transactions: transactionsRef.current,
          activities: activitiesRef.current,
          purchaseOrders: purchaseOrdersRef.current,
          craftsmen: craftsmenRef.current,
          craftsmanProjects: craftsmanProjectsRef.current,
          craftsmanMaterialLogs: craftsmanMaterialLogsRef.current,
        };
        const created = await createCloudBackup(user.uid, label, snapshot);
        setCloudBackups((prev) => [created, ...prev]);
        recordBackupTimestamp(created.createdAt);
        setSyncNotice(`Cloud backup "${created.label}" created.`);
        return true;
      } catch (err) {
        setSyncError(formatFirestoreErrorForUser(err));
        return false;
      } finally {
        setSyncingNow(false);
      }
    },
    [isVerified, recordBackupTimestamp, user]
  );

  const restoreFromBackup = useCallback(
    async (backupId: string, mode: 'merge' | 'replace'): Promise<boolean> => {
      if (!user || !isVerified || !isOnlineRef.current) {
        setSyncError('Online verified account required to restore a cloud backup.');
        return false;
      }
      const backup = cloudBackups.find((b) => b.id === backupId);
      if (!backup) {
        setSyncError('Selected backup could not be found.');
        return false;
      }
      setSyncingNow(true);
      setSyncError(null);
      try {
        const currentSnapshot: InventorySnapshotData = {
          materials: materialsRef.current,
          categories: categoriesRef.current,
          units: unitsRef.current,
          transactions: transactionsRef.current,
          activities: activitiesRef.current,
          purchaseOrders: purchaseOrdersRef.current,
          craftsmen: craftsmenRef.current,
          craftsmanProjects: craftsmanProjectsRef.current,
          craftsmanMaterialLogs: craftsmanMaterialLogsRef.current,
        };
        inventoryStorage.saveDataCleared(false);
        const res = await restoreCloudBackup(user.uid, backup, mode, currentSnapshot);
        const refreshed = await fetchCloudSnapshot(user.uid);
        applyLocalSnapshot(refreshed.snapshot);
        setCloudBackups(refreshed.backups);
        setSyncNotice(
          `Restored "${backup.label}" (${mode === 'merge' ? 'Merged non-duplicates' : 'Replaced with pre-restore snapshot'}): ${res.restoredMaterials} materials, ${res.restoredTransactions} transactions.`
        );
        return true;
      } catch (err) {
        setSyncError(formatFirestoreErrorForUser(err));
        return false;
      } finally {
        setSyncingNow(false);
      }
    },
    [applyLocalSnapshot, cloudBackups, isVerified, user]
  );

  const exportInventoryJson = useCallback(() => {
    const nowIso = new Date().toISOString();
    const bundle: InventoryExportBundle = {
      schemaVersion: 1,
      appName: 'TimberStock',
      exportedAt: nowIso,
      ...(user ? { exportedBy: { uid: user.uid, email: user.email ?? '' } } : {}),
      data: {
        materials: materialsRef.current,
        categories: categoriesRef.current,
        units: unitsRef.current,
        transactions: transactionsRef.current,
        activities: activitiesRef.current,
        purchaseOrders: purchaseOrdersRef.current,
        craftsmen: craftsmenRef.current,
        craftsmanProjects: craftsmanProjectsRef.current,
        craftsmanMaterialLogs: craftsmanMaterialLogsRef.current,
      },
      workshopSettings,
      workshopBranding,
      teamMembers,
    };
    const dateStamp = nowIso.slice(0, 10);
    triggerFileDownload(
      `workshop-backup-${dateStamp}.json`,
      JSON.stringify(bundle, null, 2),
      'application/json'
    );
    recordBackupTimestamp(nowIso);
    setSyncNotice('Complete workshop backup exported as JSON.');
  }, [recordBackupTimestamp, teamMembers, user, workshopBranding, workshopSettings]);

  const exportMaterialsData = useCallback((format: 'csv' | 'json') => {
    const dateStamp = new Date().toISOString().slice(0, 10);
    if (format === 'json') {
      triggerFileDownload(
        `materials-export-${dateStamp}.json`,
        JSON.stringify(materialsRef.current, null, 2),
        'application/json'
      );
      setSyncNotice('Materials catalog exported as JSON.');
      return;
    }

    const catMap = new Map(categoriesRef.current.map((c) => [c.id, c.name]));
    const unitMap = new Map(unitsRef.current.map((u) => [u.id, u.code]));
    const header = [
      'Material ID',
      'Material Code',
      'Material Name',
      'Category',
      'Subcategory',
      'Brand',
      'Grade',
      'Thickness',
      'Length',
      'Width',
      'Color',
      'Unit',
      'Current Stock',
      'Purchase Price',
      'Minimum Stock',
      'Maximum Stock',
      'Storage Location',
      'Supplier',
      'Status',
    ];
    const rows = materialsRef.current.map((m) =>
      [
        m.id,
        m.materialCode,
        m.materialName,
        catMap.get(m.categoryId) ?? m.categoryId,
        m.subcategory,
        m.brand,
        m.materialGrade,
        m.thickness,
        m.length,
        m.width,
        m.color,
        unitMap.get(m.unitId) ?? m.unitId,
        m.currentStock,
        m.purchasePrice,
        m.minimumStock,
        m.maximumStock,
        m.storageLocation,
        m.supplier,
        m.status,
      ]
        .map(escapeCsvCell)
        .join(',')
    );
    triggerFileDownload(
      `materials-export-${dateStamp}.csv`,
      [header.join(','), ...rows].join('\n'),
      'text/csv;charset=utf-8;'
    );
    setSyncNotice('Materials catalog exported as CSV.');
  }, []);

  const exportTransactionsData = useCallback((format: 'csv' | 'json') => {
    const dateStamp = new Date().toISOString().slice(0, 10);
    if (format === 'json') {
      triggerFileDownload(
        `transactions-export-${dateStamp}.json`,
        JSON.stringify(transactionsRef.current, null, 2),
        'application/json'
      );
      setSyncNotice('Stock transactions exported as JSON.');
      return;
    }

    const matMap = new Map(materialsRef.current.map((m) => [m.id, m]));
    const header = [
      'Transaction ID',
      'Document Number',
      'Date',
      'Type',
      'Material Code',
      'Material Name',
      'Quantity',
      'Stock Delta',
      'Previous Stock',
      'New Stock',
      'Unit Cost',
      'Total Value',
      'Reference',
      'Station / Reason',
      'Counterparty',
      'Performed By',
      'Notes',
    ];
    const rows = transactionsRef.current.map((t) => {
      const mat = matMap.get(t.materialId);
      return [
        t.id,
        t.documentNumber ?? '',
        t.transactionDate,
        t.type,
        mat?.materialCode ?? t.materialId,
        mat?.materialName ?? '',
        t.quantity,
        t.stockDelta,
        t.previousStock,
        t.newStock,
        t.unitCost,
        t.totalValue,
        t.reference,
        t.reasonOrDepartment,
        t.counterparty,
        t.performedBy,
        t.notes,
      ]
        .map(escapeCsvCell)
        .join(',');
    });
    triggerFileDownload(
      `transactions-export-${dateStamp}.csv`,
      [header.join(','), ...rows].join('\n'),
      'text/csv;charset=utf-8;'
    );
    setSyncNotice('Stock transactions exported as CSV.');
  }, []);

  const exportSuppliersData = useCallback((format: 'csv' | 'json') => {
    const dateStamp = new Date().toISOString().slice(0, 10);
    const bySupplier = new Map<
      string,
      { supplierName: string; materialCount: number; totalStockValue: number; incomingOrders: number }
    >();

    for (const m of materialsRef.current) {
      const key = m.supplier.trim();
      if (!key) continue;
      const existing = bySupplier.get(key) ?? {
        supplierName: key,
        materialCount: 0,
        totalStockValue: 0,
        incomingOrders: 0,
      };
      existing.materialCount += 1;
      existing.totalStockValue += Math.max(0, m.currentStock) * m.purchasePrice;
      bySupplier.set(key, existing);
    }

    for (const t of transactionsRef.current) {
      if (t.type !== 'incoming' || !t.counterparty.trim()) continue;
      const key = t.counterparty.trim();
      const existing = bySupplier.get(key) ?? {
        supplierName: key,
        materialCount: 0,
        totalStockValue: 0,
        incomingOrders: 0,
      };
      existing.incomingOrders += 1;
      bySupplier.set(key, existing);
    }

    const list = Array.from(bySupplier.values()).sort((a, b) =>
      a.supplierName.localeCompare(b.supplierName)
    );

    if (format === 'json') {
      triggerFileDownload(
        `suppliers-export-${dateStamp}.json`,
        JSON.stringify(list, null, 2),
        'application/json'
      );
      setSyncNotice('Suppliers summary exported as JSON.');
      return;
    }

    const header = ['Supplier Name', 'Supplied Materials', 'Current Stock Value', 'Incoming Deliveries'];
    const rows = list.map((s) =>
      [s.supplierName, s.materialCount, s.totalStockValue.toFixed(2), s.incomingOrders]
        .map(escapeCsvCell)
        .join(',')
    );
    triggerFileDownload(
      `suppliers-export-${dateStamp}.csv`,
      [header.join(','), ...rows].join('\n'),
      'text/csv;charset=utf-8;'
    );
    setSyncNotice('Suppliers summary exported as CSV.');
  }, []);

  const previewImportJson = useCallback((jsonText: string) => {
    try {
      const parsed = JSON.parse(jsonText);
      const validation = validateExportBundle(parsed);
      if (!validation.ok || !validation.bundle) {
        return { ok: false, error: validation.error ?? 'Invalid inventory JSON.' };
      }
      const plan = planNonOverwritingImport(
        {
          materials: materialsRef.current,
          categories: categoriesRef.current,
          units: unitsRef.current,
          transactions: transactionsRef.current,
          activities: activitiesRef.current,
          purchaseOrders: purchaseOrdersRef.current,
          craftsmen: craftsmenRef.current,
          craftsmanProjects: craftsmanProjectsRef.current,
          craftsmanMaterialLogs: craftsmanMaterialLogsRef.current,
        },
        validation.bundle.data
      );
      return { ok: true, bundle: validation.bundle, plan };
    } catch {
      return { ok: false, error: 'Could not parse JSON file. Please verify the file is valid JSON.' };
    }
  }, []);

  const confirmImportBundle = useCallback(
    async (
      bundle: InventoryExportBundle
    ): Promise<{ ok: boolean; summary?: string; error?: string }> => {
      try {
        const currentSnapshot: InventorySnapshotData = {
          materials: materialsRef.current,
          categories: categoriesRef.current,
          units: unitsRef.current,
          transactions: transactionsRef.current,
          activities: activitiesRef.current,
          purchaseOrders: purchaseOrdersRef.current,
          craftsmen: craftsmenRef.current,
          craftsmanProjects: craftsmanProjectsRef.current,
          craftsmanMaterialLogs: craftsmanMaterialLogsRef.current,
        };
        inventoryStorage.saveDataCleared(false);
        const plan = planNonOverwritingImport(currentSnapshot, bundle.data);
        applyLocalSnapshot(plan.merged);
        await applyImportedSettings(
          bundle.workshopSettings,
          bundle.workshopBranding,
          bundle.teamMembers
        );

        if (user && isVerified && isOnlineRef.current) {
          const cloudRes = await importNonOverwritingToCloud(
            user.uid,
            currentSnapshot,
            bundle.data
          );
          const summary = `Imported ${cloudRes.importedMaterials} materials, ${cloudRes.importedCategories} categories, ${cloudRes.importedUnits} units, and ${cloudRes.importedTransactions} transactions to cloud (${cloudRes.skippedCount} duplicate(s) safely skipped).`;
          setSyncNotice(summary);
          return { ok: true, summary };
        }

        const skippedTotal =
          plan.skippedCategories +
          plan.skippedUnits +
          plan.skippedMaterials.length +
          plan.skippedTransactions +
          plan.skippedActivities;
        const summary = `Imported ${plan.newMaterials.length} materials and ${plan.newTransactions.length} transactions locally (${skippedTotal} duplicate(s) skipped).`;
        setSyncNotice(summary);
        return { ok: true, summary };
      } catch (err) {
        const msg = formatFirestoreErrorForUser(err);
        setSyncError(msg);
        return { ok: false, error: msg };
      }
    },
    [applyImportedSettings, applyLocalSnapshot, isVerified, user]
  );

  const restoreAllData = useCallback(
    async (options?: {
      source?: 'latest_backup' | 'default_dataset';
    }): Promise<{ ok: boolean; summary?: string; error?: string }> => {
      setSyncingNow(true);
      setSyncError(null);
      setSyncNotice(null);
      try {
        inventoryStorage.saveDataCleared(false);
        if (user) {
          updatePendingQueue((prev) =>
            prev.filter((op) => op.ownerId !== user.uid && op.ownerId !== 'local')
          );
        } else {
          updatePendingQueue(() => []);
        }

        const latestBackup = cloudBackups[0];
        const useCloudBackup =
          options?.source === 'latest_backup' && Boolean(latestBackup);

        const targetSnapshot: InventorySnapshotData = useCloudBackup && latestBackup
          ? {
              materials: latestBackup.snapshot.materials,
              categories:
                latestBackup.snapshot.categories.length > 0
                  ? latestBackup.snapshot.categories
                  : DEFAULT_CATEGORIES,
              units:
                latestBackup.snapshot.units.length > 0
                  ? latestBackup.snapshot.units
                  : DEFAULT_UNITS,
              transactions: latestBackup.snapshot.transactions,
              activities: latestBackup.snapshot.activities,
              purchaseOrders: latestBackup.snapshot.purchaseOrders ?? [],
              craftsmen: latestBackup.snapshot.craftsmen ?? [],
              craftsmanProjects: latestBackup.snapshot.craftsmanProjects ?? [],
              craftsmanMaterialLogs: latestBackup.snapshot.craftsmanMaterialLogs ?? [],
            }
          : {
              materials: DEFAULT_MATERIALS,
              categories: DEFAULT_CATEGORIES,
              units: DEFAULT_UNITS,
              transactions: DEFAULT_TRANSACTIONS,
              activities: DEFAULT_ACTIVITIES,
              purchaseOrders: [],
              craftsmen: [],
              craftsmanProjects: [],
              craftsmanMaterialLogs: [],
            };

        if (!useCloudBackup) {
          inventoryStorage.saveCategoryOrder(null);
          inventoryStorage.saveUnitOrder(null);
          await restoreDefaultSettingsAndCounters();
        }

        if (user && isVerified && isOnlineRef.current) {
          const res = await restoreAllWorkshopDataCloud(user.uid, targetSnapshot);
          const refreshed = await fetchCloudSnapshot(user.uid);
          applyLocalSnapshot(refreshed.snapshot);
          setCloudBackups(refreshed.backups);
          const nowIso = new Date().toISOString();
          setLastSyncAt(nowIso);
          inventoryStorage.saveLastSyncAt(nowIso);
          await upsertCloudSettings(user.uid, {
            theme,
            autoSyncEnabled: autoSyncRef.current,
            lastSyncAt: nowIso,
          });
          setLiveSyncReadyForUid(user.uid);
          const summary = useCloudBackup && latestBackup
            ? `Restored all data from "${latestBackup.label}": ${res.restoredMaterials} materials, ${res.restoredCategories} categories, ${res.restoredUnits} units, and ${res.restoredTransactions} transactions.`
            : `Restored complete default workshop dataset: ${res.restoredMaterials} materials, ${res.restoredCategories} categories, ${res.restoredUnits} units, and ${res.restoredTransactions} transactions.`;
          setSyncNotice(summary);
          return { ok: true, summary };
        }

        applyLocalSnapshot(targetSnapshot);
        const summary = useCloudBackup && latestBackup
          ? `Restored all data locally from "${latestBackup.label}": ${targetSnapshot.materials.length} materials and ${targetSnapshot.transactions.length} transactions.`
          : `Restored complete default workshop dataset locally: ${targetSnapshot.materials.length} materials, ${targetSnapshot.categories.length} categories, ${targetSnapshot.units.length} units, and ${targetSnapshot.transactions.length} transactions.`;
        setSyncNotice(summary);
        return { ok: true, summary };
      } catch (err) {
        const msg = formatFirestoreErrorForUser(err);
        setSyncError(msg);
        return { ok: false, error: msg };
      } finally {
        setSyncingNow(false);
      }
    },
    [
      applyLocalSnapshot,
      cloudBackups,
      isVerified,
      restoreDefaultSettingsAndCounters,
      theme,
      updatePendingQueue,
      user,
    ]
  );

  const deleteAllData = useCallback(async (): Promise<{ ok: boolean; error?: string }> => {
    setSyncingNow(true);
    setSyncError(null);
    setSyncNotice(null);
    try {
      inventoryStorage.saveDataCleared(true);
      inventoryStorage.saveCategoryOrder(null);
      inventoryStorage.saveUnitOrder(null);
      if (user) {
        updatePendingQueue((prev) =>
          prev.filter((op) => op.ownerId !== user.uid && op.ownerId !== 'local')
        );
      } else {
        updatePendingQueue(() => []);
      }

      if (user && isVerified && isOnlineRef.current) {
        await deleteAllWorkshopDataCloud(user.uid);
      }

      applyLocalSnapshot({
        materials: [],
        categories: [],
        units: [],
        transactions: [],
        activities: [],
        purchaseOrders: [],
        craftsmen: [],
        craftsmanProjects: [],
        craftsmanMaterialLogs: [],
      });
      inventoryStorage.savePreMigrationBackup(null);
      setPreMigrationBackup(null);
      resetCountersAfterClear();
      setSyncNotice('All workshop inventory data has been deleted.');
      return { ok: true };
    } catch (err) {
      const msg = formatFirestoreErrorForUser(err);
      setSyncError(msg);
      return { ok: false, error: msg };
    } finally {
      setSyncingNow(false);
    }
  }, [applyLocalSnapshot, isVerified, resetCountersAfterClear, updatePendingQueue, user]);

  const deleteNavigationData = useCallback(
    async (
      target: NavigationTargetId,
      options?: { materialId?: string }
    ): Promise<{ ok: boolean; summary?: string; error?: string }> => {
      if (target === 'dashboard' || target === 'settings' || target === 'account') {
        const res = await deleteAllData();
        return res.ok
          ? { ok: true, summary: 'All workshop inventory data has been deleted.' }
          : res;
      }

      if (target === 'material-detail') {
        const matId = options?.materialId;
        if (!matId) {
          return { ok: false, error: 'Material could not be identified for deletion.' };
        }
        const existing = materialsRef.current.find((m) => m.id === matId);
        if (!existing) {
          return { ok: false, error: 'Material was already removed.' };
        }
        deleteMaterial(matId);
        const summary = `Deleted material ${existing.materialCode} · ${existing.materialName}.`;
        setSyncNotice(summary);
        return { ok: true, summary };
      }

      setSyncingNow(true);
      setSyncError(null);
      setSyncNotice(null);

      try {
        const cloudReady = Boolean(user && isVerified && isOnlineRef.current);

        if (target === 'materials') {
          const ids = materialsRef.current.map((m) => m.id);
          if (ids.length === 0) {
            return { ok: false, error: 'No materials exist to delete.' };
          }
          if (cloudReady && user) {
            await deleteDocumentsByIdsCloud(user.uid, 'materials', ids);
            const idSet = new Set(ids);
            updatePendingQueue((prev) =>
              prev.filter((op) => {
                if (op.payload.kind === 'upsert_material') return !idSet.has(op.payload.material.id);
                if (op.payload.kind === 'archive_material' || op.payload.kind === 'delete_material') {
                  return !idSet.has(op.payload.materialId);
                }
                return true;
              })
            );
          } else {
            for (const id of ids) {
              enqueueSyncOperation({ kind: 'delete_material', materialId: id });
            }
          }
          setMaterials([]);
          materialsRef.current = [];
          inventoryStorage.saveMaterials([]);
          recordActivity(
            'material',
            'BULK',
            'All Materials',
            'deleted',
            `Deleted ${ids.length} material record(s)`
          );
          const summary = `Deleted ${ids.length} material record(s).`;
          setSyncNotice(summary);
          return { ok: true, summary };
        }

        if (target === 'categories') {
          const usedCatIds = new Set(materialsRef.current.map((m) => m.categoryId));
          const removable = categoriesRef.current.filter((c) => !usedCatIds.has(c.id));
          if (removable.length === 0) {
            const msg =
              categoriesRef.current.length === 0
                ? 'No categories exist to delete.'
                : 'Cannot delete categories while materials remain assigned to them. Delete or reassign materials first.';
            setSyncError(msg);
            return { ok: false, error: msg };
          }
          const ids = removable.map((c) => c.id);
          const idSet = new Set(ids);
          if (cloudReady && user) {
            await deleteDocumentsByIdsCloud(user.uid, 'categories', ids);
            updatePendingQueue((prev) =>
              prev.filter((op) => {
                if (op.payload.kind === 'upsert_category') return !idSet.has(op.payload.category.id);
                if (op.payload.kind === 'delete_category') return !idSet.has(op.payload.categoryId);
                return true;
              })
            );
          } else {
            for (const id of ids) {
              enqueueSyncOperation({ kind: 'delete_category', categoryId: id });
            }
          }
          const next = categoriesRef.current.filter((c) => !idSet.has(c.id));
          setCategories(next);
          categoriesRef.current = next;
          inventoryStorage.saveCategories(next);
          recordActivity(
            'category',
            'BULK',
            'Unused Categories',
            'deleted',
            `Deleted ${ids.length} unused category record(s)`
          );
          const kept = categoriesRef.current.length;
          const summary =
            kept > 0
              ? `Deleted ${ids.length} unused category record(s); kept ${kept} in use by materials.`
              : `Deleted all ${ids.length} category record(s).`;
          setSyncNotice(summary);
          return { ok: true, summary };
        }

        if (target === 'units') {
          const usedUnitIds = new Set(materialsRef.current.map((m) => m.unitId));
          const removable = unitsRef.current.filter((u) => !usedUnitIds.has(u.id));
          if (removable.length === 0) {
            const msg =
              unitsRef.current.length === 0
                ? 'No units exist to delete.'
                : 'Cannot delete units while materials still reference them. Delete or reassign materials first.';
            setSyncError(msg);
            return { ok: false, error: msg };
          }
          const ids = removable.map((u) => u.id);
          const idSet = new Set(ids);
          if (cloudReady && user) {
            await deleteDocumentsByIdsCloud(user.uid, 'units', ids);
            updatePendingQueue((prev) =>
              prev.filter((op) => {
                if (op.payload.kind === 'upsert_unit') return !idSet.has(op.payload.unit.id);
                if (op.payload.kind === 'delete_unit') return !idSet.has(op.payload.unitId);
                return true;
              })
            );
          } else {
            for (const id of ids) {
              enqueueSyncOperation({ kind: 'delete_unit', unitId: id });
            }
          }
          const next = unitsRef.current.filter((u) => !idSet.has(u.id));
          setUnits(next);
          unitsRef.current = next;
          inventoryStorage.saveUnits(next);
          recordActivity(
            'unit',
            'BULK',
            'Unused Units',
            'deleted',
            `Deleted ${ids.length} unused unit record(s)`
          );
          const kept = unitsRef.current.length;
          const summary =
            kept > 0
              ? `Deleted ${ids.length} unused unit(s); kept ${kept} referenced by materials.`
              : `Deleted all ${ids.length} unit(s).`;
          setSyncNotice(summary);
          return { ok: true, summary };
        }

        if (target === 'purchases') {
          const ids = purchaseOrdersRef.current.map((po) => po.id);
          if (ids.length === 0) {
            return { ok: false, error: 'No purchase orders exist to delete.' };
          }
          const idSet = new Set(ids);
          if (cloudReady && user) {
            await deleteDocumentsByIdsCloud(user.uid, 'purchaseOrders', ids);
            updatePendingQueue((prev) =>
              prev.filter((op) => {
                if (op.payload.kind === 'upsert_purchase_order') {
                  return !idSet.has(op.payload.purchaseOrder.id);
                }
                if (op.payload.kind === 'delete_purchase_order') {
                  return !idSet.has(op.payload.purchaseOrderId);
                }
                return true;
              })
            );
          } else {
            for (const id of ids) {
              enqueueSyncOperation({ kind: 'delete_purchase_order', purchaseOrderId: id });
            }
          }
          setPurchaseOrders([]);
          purchaseOrdersRef.current = [];
          inventoryStorage.savePurchaseOrders([]);
          recordActivity(
            'purchase_order',
            'BULK',
            'All Purchase Orders',
            'deleted',
            `Deleted ${ids.length} purchase order(s)`
          );
          const summary = `Deleted ${ids.length} purchase order(s).`;
          setSyncNotice(summary);
          return { ok: true, summary };
        }

        if (target === 'craftsmen') {
          const logIds = craftsmanMaterialLogsRef.current.map((l) => l.id);
          const projIds = craftsmanProjectsRef.current.map((p) => p.id);
          const crIds = craftsmenRef.current.map((c) => c.id);
          const totalCount = logIds.length + projIds.length + crIds.length;
          if (totalCount === 0) {
            return { ok: false, error: 'No craftsman records exist to delete.' };
          }
          if (cloudReady && user) {
            await deleteDocumentsByIdsCloud(user.uid, 'craftsmanMaterialLogs', logIds);
            await deleteDocumentsByIdsCloud(user.uid, 'craftsmanProjects', projIds);
            await deleteDocumentsByIdsCloud(user.uid, 'craftsmen', crIds);
            const logSet = new Set(logIds);
            const projSet = new Set(projIds);
            const crSet = new Set(crIds);
            updatePendingQueue((prev) =>
              prev.filter((op) => {
                if (op.payload.kind === 'upsert_craftsman_material_log') return !logSet.has(op.payload.log.id);
                if (op.payload.kind === 'delete_craftsman_material_log') return !logSet.has(op.payload.logId);
                if (op.payload.kind === 'upsert_craftsman_project') return !projSet.has(op.payload.project.id);
                if (op.payload.kind === 'delete_craftsman_project') return !projSet.has(op.payload.projectId);
                if (op.payload.kind === 'upsert_craftsman') return !crSet.has(op.payload.craftsman.id);
                if (op.payload.kind === 'delete_craftsman') return !crSet.has(op.payload.craftsmanId);
                return true;
              })
            );
          } else {
            for (const id of logIds) {
              enqueueSyncOperation({ kind: 'delete_craftsman_material_log', logId: id });
            }
            for (const id of projIds) {
              enqueueSyncOperation({ kind: 'delete_craftsman_project', projectId: id });
            }
            for (const id of crIds) {
              enqueueSyncOperation({ kind: 'delete_craftsman', craftsmanId: id });
            }
          }
          setCraftsmanMaterialLogs([]);
          craftsmanMaterialLogsRef.current = [];
          inventoryStorage.saveCraftsmanMaterialLogs([]);
          setCraftsmanProjects([]);
          craftsmanProjectsRef.current = [];
          inventoryStorage.saveCraftsmanProjects([]);
          setCraftsmen([]);
          craftsmenRef.current = [];
          inventoryStorage.saveCraftsmen([]);
          recordActivity(
            'craftsman',
            'BULK',
            'All Craftsmen & Works',
            'deleted',
            `Deleted ${crIds.length} craftsman(men), ${projIds.length} work(s), and ${logIds.length} material log(s)`
          );
          const summary = `Deleted ${crIds.length} craftsman(men), ${projIds.length} work(s), and ${logIds.length} material record(s).`;
          setSyncNotice(summary);
          return { ok: true, summary };
        }

        // Stock ledger operations: incoming | usage | returns | wastage | adjustments
        const matchesMode = (type: StockTransaction['type']) => {
          if (target === 'incoming') return type === 'incoming';
          if (target === 'usage') return type === 'usage';
          if (target === 'returns') return type === 'return_to_stock' || type === 'return_to_supplier';
          if (target === 'wastage') return type === 'wastage';
          if (target === 'adjustments') return type === 'adjustment';
          return false;
        };

        const matching = transactionsRef.current.filter((t) => matchesMode(t.type));
        if (matching.length === 0) {
          return { ok: false, error: 'No entries exist in this ledger to delete.' };
        }

        const ids = matching.map((t) => t.id);
        const idSet = new Set(ids);
        const unpushedInsertIds = !flushingRef.current
          ? new Set(
              pendingQueueRef.current
                .filter(
                  (op) =>
                    op.payload.kind === 'record_transaction' &&
                    idSet.has(op.payload.transaction.id)
                )
                .map((op) =>
                  op.payload.kind === 'record_transaction' ? op.payload.transaction.id : ''
                )
            )
          : new Set<string>();

        if (cloudReady && user) {
          if (target === 'usage') {
            for (const tx of matching) {
              if (unpushedInsertIds.has(tx.id)) continue;
              const rev = await reverseCloudTransaction(user.uid, {
                transactionId: tx.id,
                materialId: tx.materialId,
              });
              if (!rev.ok) {
                await deleteTransactionFromCloud(user.uid, tx.id);
              }
            }
          } else {
            await deleteDocumentsByIdsCloud(user.uid, 'transactions', ids);
          }

          updatePendingQueue((prev) =>
            prev.filter((op) => {
              if (op.payload.kind === 'record_transaction') {
                return !idSet.has(op.payload.transaction.id);
              }
              if (
                op.payload.kind === 'reverse_transaction' ||
                op.payload.kind === 'delete_transaction'
              ) {
                return !idSet.has(op.payload.transactionId);
              }
              return true;
            })
          );
        } else {
          if (unpushedInsertIds.size > 0) {
            updatePendingQueue((prev) =>
              prev.filter(
                (op) =>
                  !(
                    op.payload.kind === 'record_transaction' &&
                    unpushedInsertIds.has(op.payload.transaction.id)
                  )
              )
            );
          }
          for (const tx of matching) {
            if (unpushedInsertIds.has(tx.id)) continue;
            if (
              target === 'usage' &&
              materialsRef.current.some((m) => m.id === tx.materialId)
            ) {
              enqueueSyncOperation({
                kind: 'reverse_transaction',
                transactionId: tx.id,
                materialId: tx.materialId,
                revertedFromStock: tx.newStock,
              });
            } else {
              enqueueSyncOperation({ kind: 'delete_transaction', transactionId: tx.id });
            }
          }
        }

        if (target === 'usage') {
          const restoreDeltaByMat = new Map<string, number>();
          for (const tx of matching) {
            restoreDeltaByMat.set(
              tx.materialId,
              (restoreDeltaByMat.get(tx.materialId) ?? 0) - tx.stockDelta
            );
          }
          const nowIso = new Date().toISOString();
          let updatedMatCount = 0;
          const nextMaterials = materialsRef.current.map((m) => {
            const restoreDelta = restoreDeltaByMat.get(m.id);
            if (!restoreDelta) return m;
            updatedMatCount += 1;
            const rawNext = Math.round((m.currentStock + restoreDelta) * 10000) / 10000;
            return {
              ...m,
              currentStock: workshopSettings.inventoryPrefs.allowNegativeStock
                ? rawNext
                : Math.max(0, rawNext),
              updatedAt: nowIso,
            };
          });
          if (updatedMatCount > 0) {
            setMaterials(nextMaterials);
            materialsRef.current = nextMaterials;
            inventoryStorage.saveMaterials(nextMaterials);
          }
        }

        const nextTransactions = transactionsRef.current.filter((t) => !idSet.has(t.id));
        setTransactions(nextTransactions);
        transactionsRef.current = nextTransactions;
        inventoryStorage.saveTransactions(nextTransactions);
        recordActivity(
          'transaction',
          'BULK',
          `${target} ledger`,
          'deleted',
          target === 'usage'
            ? `Deleted ${ids.length} usage transaction log(s) and restored quantities to inventory`
            : `Deleted ${ids.length} ${target} transaction log(s)`
        );
        const summary =
          target === 'usage'
            ? `Deleted ${ids.length} usage record(s) and added quantities back to material inventory.`
            : `Deleted ${ids.length} ${target} record(s).`;
        setSyncNotice(summary);
        return { ok: true, summary };
      } catch (err) {
        const msg = formatFirestoreErrorForUser(err);
        setSyncError(msg);
        return { ok: false, error: msg };
      } finally {
        setSyncingNow(false);
      }
    },
    [
      deleteAllData,
      deleteMaterial,
      enqueueSyncOperation,
      isVerified,
      recordActivity,
      updatePendingQueue,
      user,
      workshopSettings.inventoryPrefs.allowNegativeStock,
    ]
  );

  const clearSyncMessages = useCallback(() => {
    setSyncError(null);
    setBackgroundSyncError(null);
    setSyncNotice(null);
  }, []);

  const userPendingOps = useMemo(() => {
    if (!user) return [];
    return pendingQueue.filter((op) => op.ownerId === user.uid);
  }, [pendingQueue, user]);

  const conflicts = useMemo(
    () => userPendingOps.filter((op) => op.status === 'conflict'),
    [userPendingOps]
  );

  const syncStatus: SyncStatusState = useMemo(() => {
    if (!user) return 'disconnected';
    if (!isVerified) return 'unverified';
    if (conflicts.length > 0) return 'conflict';
    if (syncingNow || migrationBusy) return 'syncing';
    if (!isOnline) return 'offline';
    if (syncError) return 'error';
    const hasPending = userPendingOps.some((op) => op.status === 'pending');
    if (hasPending) {
      if (autoSyncPrefs.mode === 'realtime' && autoSyncPrefs.quietMode && !backgroundSyncError) {
        return 'synced';
      }
      return 'pending';
    }
    return 'synced';
  }, [
    autoSyncPrefs.mode,
    autoSyncPrefs.quietMode,
    backgroundSyncError,
    conflicts.length,
    isOnline,
    isVerified,
    migrationBusy,
    syncError,
    syncingNow,
    user,
    userPendingOps,
  ]);

  const value = useMemo<InventoryContextValue>(
    () => ({
      materials,
      categories,
      units,
      activities,
      transactions,
      purchaseOrders,
      theme,
      toggleTheme,
      addMaterial,
      updateMaterial,
      toggleArchiveMaterial,
      deleteMaterial,
      isMaterialCodeUnique,
      addCategory,
      updateCategory,
      deleteCategory,
      reorderCategories,
      moveCategory,
      resetCategoryOrder,
      ensureDeliverySheetsCategory,
      addUnit,
      updateUnit,
      deleteUnit,
      reorderUnits,
      moveUnit,
      resetUnitOrder,
      recordTransaction,
      reverseTransaction,
      deleteTransaction,
      createPurchaseOrder,
      updatePurchaseOrder,
      deletePurchaseOrder,
      receivePurchaseOrderItems,
      craftsmen,
      craftsmanProjects,
      craftsmanMaterialLogs,
      addCraftsman,
      updateCraftsman,
      deleteCraftsman,
      addCraftsmanProject,
      updateCraftsmanProject,
      deleteCraftsmanProject,
      recordCraftsmanMaterialLog,
      updateCraftsmanMaterialLog,
      deleteCraftsmanMaterialLog,
      syncCraftsmenFromDailyUsage,
      isOnline,
      autoSyncEnabled,
      setAutoSyncEnabled,
      autoSyncPrefs,
      updateAutoSyncPrefs,
      backgroundSyncing,
      backgroundSyncError,
      syncStatus,
      syncError,
      syncNotice,
      lastSyncAt,
      pendingQueue: userPendingOps,
      conflicts,
      cloudBackups,
      migrationCandidate,
      migrationBusy,
      preMigrationBackup,
      clearSyncMessages,
      syncNow,
      runMigrationToCloud,
      dismissMigrationPrompt,
      clearPreMigrationBackup,
      resolveConflictRetry,
      resolveConflictDiscard,
      createManualBackup,
      restoreFromBackup,
      exportInventoryJson,
      exportMaterialsData,
      exportTransactionsData,
      exportSuppliersData,
      previewImportJson,
      confirmImportBundle,
      restoreAllData,
      deleteAllData,
      deleteNavigationData,
    }),
    [
      activities,
      addCategory,
      addCraftsman,
      addCraftsmanProject,
      addMaterial,
      addUnit,
      autoSyncEnabled,
      autoSyncPrefs,
      backgroundSyncError,
      backgroundSyncing,
      categories,
      clearPreMigrationBackup,
      clearSyncMessages,
      cloudBackups,
      confirmImportBundle,
      conflicts,
      craftsmanMaterialLogs,
      craftsmanProjects,
      craftsmen,
      createManualBackup,
      createPurchaseOrder,
      deleteAllData,
      deleteCategory,
      deleteCraftsman,
      deleteCraftsmanMaterialLog,
      deleteCraftsmanProject,
      deleteMaterial,
      deleteNavigationData,
      deletePurchaseOrder,
      deleteTransaction,
      deleteUnit,
      dismissMigrationPrompt,
      ensureDeliverySheetsCategory,
      exportInventoryJson,
      exportMaterialsData,
      exportSuppliersData,
      exportTransactionsData,
      isMaterialCodeUnique,
      isOnline,
      lastSyncAt,
      materials,
      migrationBusy,
      migrationCandidate,
      moveCategory,
      moveUnit,
      preMigrationBackup,
      previewImportJson,
      purchaseOrders,
      receivePurchaseOrderItems,
      recordCraftsmanMaterialLog,
      recordTransaction,
      reorderCategories,
      reorderUnits,
      resetCategoryOrder,
      resetUnitOrder,
      resolveConflictDiscard,
      resolveConflictRetry,
      restoreAllData,
      restoreFromBackup,
      reverseTransaction,
      runMigrationToCloud,
      setAutoSyncEnabled,
      syncCraftsmenFromDailyUsage,
      syncError,
      syncNotice,
      syncNow,
      syncStatus,
      theme,
      toggleArchiveMaterial,
      toggleTheme,
      transactions,
      units,
      updateAutoSyncPrefs,
      updateCategory,
      updateCraftsman,
      updateCraftsmanMaterialLog,
      updateCraftsmanProject,
      updateMaterial,
      updatePurchaseOrder,
      updateUnit,
      userPendingOps,
    ]
  );

  return <InventoryContext.Provider value={value}>{children}</InventoryContext.Provider>;
};

export function useInventory() {
  const ctx = useContext(InventoryContext);
  if (!ctx) throw new Error('useInventory must be used within InventoryProvider');
  return ctx;
}
