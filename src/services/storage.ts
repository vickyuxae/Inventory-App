import {
  DEFAULT_ACTIVITIES,
  DEFAULT_CATEGORIES,
  DEFAULT_MATERIALS,
  DEFAULT_TRANSACTIONS,
  DEFAULT_UNITS,
} from '../data/seedData';
import {
  DEFAULT_DOC_COUNTERS,
  DEFAULT_TEAM_MEMBERS,
  DEFAULT_WORKSHOP_BRANDING,
  DEFAULT_WORKSHOP_SETTINGS,
} from '../data/defaultSettings';
import {
  ActivityLog,
  AutoSyncPreferences,
  Category,
  Craftsman,
  CraftsmanMaterialLog,
  CraftsmanProject,
  DocumentCounterState,
  DocumentSeriesKey,
  InventorySnapshotData,
  Material,
  PendingSyncOperation,
  PurchaseOrder,
  StockHealth,
  StockTransaction,
  TeamMember,
  ThemeMode,
  UnitOfMeasurement,
  WorkshopBrandingAsset,
  WorkshopSettings,
} from '../types/inventory';
import {
  formatCurrencyWithSettings,
  formatDateTimeWithSettings,
  formatDateWithSettings,
  mergeWorkshopSettingsWithDefaults,
} from './formatting';

const KEYS = {
  MATERIALS: 'fwim_v1_materials',
  CATEGORIES: 'fwim_v1_categories',
  UNITS: 'fwim_v1_units',
  ACTIVITIES: 'fwim_v1_activities',
  TRANSACTIONS: 'fwim_v1_transactions',
  THEME: 'fwim_v1_theme',
  PENDING_QUEUE: 'fwim_v1_pending_queue',
  LAST_SYNC: 'fwim_v1_last_sync',
  PRE_MIGRATION_BACKUP: 'fwim_v1_pre_migration_backup',
  MIGRATED_UIDS: 'fwim_v1_migrated_uids',
  DISMISSED_MIGRATION_UIDS: 'fwim_v1_dismissed_migration_uids',
  WORKSHOP_SETTINGS: 'fwim_v1_workshop_settings',
  WORKSHOP_BRANDING: 'fwim_v1_workshop_branding',
  DOC_COUNTERS: 'fwim_v1_doc_counters',
  TEAM_MEMBERS: 'fwim_v1_team_members',
  LAST_BACKUP_AT: 'fwim_v1_last_backup_at',
  PURCHASE_ORDERS: 'fwim_v1_purchase_orders',
  DATA_CLEARED: 'fwim_v1_data_cleared',
  AUTO_SYNC_PREFS: 'fwim_v1_auto_sync_prefs',
  CATEGORY_ORDER: 'fwim_v1_category_order',
  UNIT_ORDER: 'fwim_v1_unit_order',
  CRAFTSMEN: 'fwim_v1_craftsmen',
  CRAFTSMAN_PROJECTS: 'fwim_v1_craftsman_projects',
  CRAFTSMAN_MATERIAL_LOGS: 'fwim_v1_craftsman_material_logs',
  SYNCED_USAGE_TX_IDS: 'fwim_v1_synced_usage_tx_ids',
  DELIVERY_CAT_ENSURED: 'fwim_v1_delivery_cat_ensured',
} as const;

export const DEFAULT_AUTO_SYNC_PREFS: AutoSyncPreferences = {
  mode: 'realtime',
  intervalSeconds: 60,
  quietMode: true,
  syncOnReconnect: true,
  deferRemoteUpdatesWhileEditing: true,
};

function readJSON<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) {
      window.localStorage.setItem(key, JSON.stringify(fallback));
      return fallback;
    }
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function readJSONOptional<T>(key: string): T | null {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function writeJSON<T>(key: string, value: T): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

const DEFAULT_CATEGORY_INDEX = new Map(DEFAULT_CATEGORIES.map((c, idx) => [c.id, idx]));
const DEFAULT_UNIT_INDEX = new Map(DEFAULT_UNITS.map((u, idx) => [u.id, idx]));

export function sortCategoriesByPreference(
  categories: Category[],
  savedOrderOverride?: string[]
): Category[] {
  const savedOrder =
    savedOrderOverride ??
    (typeof window !== 'undefined'
      ? readJSONOptional<string[]>(KEYS.CATEGORY_ORDER) ?? []
      : []);

  const savedIdxMap = new Map(savedOrder.map((id, idx) => [id, idx]));

  const defaultRank = (cat: Category): number => {
    const lower = cat.name.trim().toLowerCase();
    if (lower === 'sheets' || cat.id === 'cat-sheets') return 0;
    if (lower.startsWith('sheets') || lower.includes('sheet')) return 1;
    if (cat.id === 'cat-other-materials' || lower === 'other' || lower.startsWith('other ')) {
      return 4;
    }
    if (DEFAULT_CATEGORY_INDEX.has(cat.id)) return 2;
    return 3;
  };

  return [...categories].sort((a, b) => {
    if (savedOrder.length > 0) {
      const idxA = savedIdxMap.get(a.id);
      const idxB = savedIdxMap.get(b.id);
      if (idxA !== undefined && idxB !== undefined) return idxA - idxB;
      if (idxA !== undefined) return -1;
      if (idxB !== undefined) return 1;
    }

    const rankA = defaultRank(a);
    const rankB = defaultRank(b);
    if (rankA !== rankB) return rankA - rankB;

    if (rankA === 2) {
      return (DEFAULT_CATEGORY_INDEX.get(a.id) ?? 999) - (DEFAULT_CATEGORY_INDEX.get(b.id) ?? 999);
    }
    return a.name.localeCompare(b.name);
  });
}

export function sortUnitsByPreference(
  units: UnitOfMeasurement[],
  savedOrderOverride?: string[]
): UnitOfMeasurement[] {
  const savedOrder =
    savedOrderOverride ??
    (typeof window !== 'undefined'
      ? readJSONOptional<string[]>(KEYS.UNIT_ORDER) ?? []
      : []);

  const savedIdxMap = new Map(savedOrder.map((id, idx) => [id, idx]));

  const defaultRank = (unit: UnitOfMeasurement): number => {
    const codeLower = unit.code.trim().toLowerCase();
    const nameLower = unit.name.trim().toLowerCase();
    if (codeLower === 'sheets' || nameLower === 'sheets' || unit.id === 'unit-sheets') return 0;
    if (codeLower.includes('sheet') || nameLower.includes('sheet')) return 1;
    if (DEFAULT_UNIT_INDEX.has(unit.id)) return 2;
    return 3;
  };

  return [...units].sort((a, b) => {
    if (savedOrder.length > 0) {
      const idxA = savedIdxMap.get(a.id);
      const idxB = savedIdxMap.get(b.id);
      if (idxA !== undefined && idxB !== undefined) return idxA - idxB;
      if (idxA !== undefined) return -1;
      if (idxB !== undefined) return 1;
    }

    const rankA = defaultRank(a);
    const rankB = defaultRank(b);
    if (rankA !== rankB) return rankA - rankB;

    if (rankA === 2) {
      return (DEFAULT_UNIT_INDEX.get(a.id) ?? 999) - (DEFAULT_UNIT_INDEX.get(b.id) ?? 999);
    }
    return a.code.localeCompare(b.code);
  });
}

export interface PreMigrationBackupRecord {
  createdAt: string;
  uid: string;
  verifiedCloudCounts?: {
    materials: number;
    categories: number;
    units: number;
    transactions: number;
    activities: number;
  };
  snapshot: InventorySnapshotData;
}

export const inventoryStorage = {
  getMaterials(): Material[] {
    return readJSON<Material[]>(KEYS.MATERIALS, DEFAULT_MATERIALS);
  },
  saveMaterials(materials: Material[]): void {
    writeJSON(KEYS.MATERIALS, materials);
  },

  getCategories(): Category[] {
    return sortCategoriesByPreference(readJSON<Category[]>(KEYS.CATEGORIES, DEFAULT_CATEGORIES));
  },
  saveCategories(categories: Category[]): void {
    writeJSON(KEYS.CATEGORIES, categories);
  },

  getCategoryOrder(): string[] {
    if (typeof window === 'undefined') return [];
    const raw = readJSONOptional<string[]>(KEYS.CATEGORY_ORDER);
    return Array.isArray(raw) ? raw.filter((v) => typeof v === 'string') : [];
  },
  saveCategoryOrder(orderedIds: string[] | null): void {
    if (typeof window === 'undefined') return;
    if (!orderedIds || orderedIds.length === 0) {
      window.localStorage.removeItem(KEYS.CATEGORY_ORDER);
      return;
    }
    writeJSON(KEYS.CATEGORY_ORDER, orderedIds);
  },

  getUnits(): UnitOfMeasurement[] {
    return sortUnitsByPreference(readJSON<UnitOfMeasurement[]>(KEYS.UNITS, DEFAULT_UNITS));
  },
  saveUnits(units: UnitOfMeasurement[]): void {
    writeJSON(KEYS.UNITS, units);
  },

  getUnitOrder(): string[] {
    if (typeof window === 'undefined') return [];
    const raw = readJSONOptional<string[]>(KEYS.UNIT_ORDER);
    return Array.isArray(raw) ? raw.filter((v) => typeof v === 'string') : [];
  },
  saveUnitOrder(orderedIds: string[] | null): void {
    if (typeof window === 'undefined') return;
    if (!orderedIds || orderedIds.length === 0) {
      window.localStorage.removeItem(KEYS.UNIT_ORDER);
      return;
    }
    writeJSON(KEYS.UNIT_ORDER, orderedIds);
  },

  getActivities(): ActivityLog[] {
    return readJSON<ActivityLog[]>(KEYS.ACTIVITIES, DEFAULT_ACTIVITIES);
  },
  saveActivities(activities: ActivityLog[]): void {
    writeJSON(KEYS.ACTIVITIES, activities);
  },

  getTransactions(): StockTransaction[] {
    return readJSON<StockTransaction[]>(KEYS.TRANSACTIONS, DEFAULT_TRANSACTIONS);
  },
  saveTransactions(transactions: StockTransaction[]): void {
    writeJSON(KEYS.TRANSACTIONS, transactions);
  },

  getPurchaseOrders(): PurchaseOrder[] {
    return readJSON<PurchaseOrder[]>(KEYS.PURCHASE_ORDERS, []);
  },
  savePurchaseOrders(orders: PurchaseOrder[]): void {
    writeJSON(KEYS.PURCHASE_ORDERS, orders);
  },

  getCraftsmen(): Craftsman[] {
    return readJSON<Craftsman[]>(KEYS.CRAFTSMEN, []);
  },
  saveCraftsmen(craftsmen: Craftsman[]): void {
    writeJSON(KEYS.CRAFTSMEN, craftsmen);
  },

  getCraftsmanProjects(): CraftsmanProject[] {
    return readJSON<CraftsmanProject[]>(KEYS.CRAFTSMAN_PROJECTS, []);
  },
  saveCraftsmanProjects(projects: CraftsmanProject[]): void {
    writeJSON(KEYS.CRAFTSMAN_PROJECTS, projects);
  },

  getCraftsmanMaterialLogs(): CraftsmanMaterialLog[] {
    return readJSON<CraftsmanMaterialLog[]>(KEYS.CRAFTSMAN_MATERIAL_LOGS, []);
  },
  saveCraftsmanMaterialLogs(logs: CraftsmanMaterialLog[]): void {
    writeJSON(KEYS.CRAFTSMAN_MATERIAL_LOGS, logs);
  },

  getTheme(): ThemeMode {
    try {
      const saved = window.localStorage.getItem(KEYS.THEME);
      if (saved === 'dark' || saved === 'light') return saved;
      return 'light';
    } catch {
      return 'light';
    }
  },
  saveTheme(theme: ThemeMode): void {
    try {
      window.localStorage.setItem(KEYS.THEME, theme);
    } catch {
      // Ignore
    }
  },

  getPendingQueue(): PendingSyncOperation[] {
    return readJSON<PendingSyncOperation[]>(KEYS.PENDING_QUEUE, []);
  },
  savePendingQueue(queue: PendingSyncOperation[]): void {
    writeJSON(KEYS.PENDING_QUEUE, queue);
  },

  getAutoSyncPrefs(): AutoSyncPreferences {
    if (typeof window === 'undefined') return DEFAULT_AUTO_SYNC_PREFS;
    const stored = readJSONOptional<Partial<AutoSyncPreferences>>(KEYS.AUTO_SYNC_PREFS);
    const mode =
      stored?.mode === 'realtime' || stored?.mode === 'interval' || stored?.mode === 'manual'
        ? stored.mode
        : DEFAULT_AUTO_SYNC_PREFS.mode;
    const intervalSeconds =
      stored?.intervalSeconds === 30 ||
      stored?.intervalSeconds === 60 ||
      stored?.intervalSeconds === 300
        ? stored.intervalSeconds
        : DEFAULT_AUTO_SYNC_PREFS.intervalSeconds;
    return {
      mode,
      intervalSeconds,
      quietMode: stored?.quietMode !== false,
      syncOnReconnect: stored?.syncOnReconnect !== false,
      deferRemoteUpdatesWhileEditing: stored?.deferRemoteUpdatesWhileEditing !== false,
    };
  },
  saveAutoSyncPrefs(prefs: AutoSyncPreferences): void {
    if (typeof window === 'undefined') return;
    writeJSON(KEYS.AUTO_SYNC_PREFS, prefs);
  },

  getLastSyncAt(): string | null {
    try {
      return window.localStorage.getItem(KEYS.LAST_SYNC);
    } catch {
      return null;
    }
  },
  saveLastSyncAt(iso: string | null): void {
    try {
      if (!iso) {
        window.localStorage.removeItem(KEYS.LAST_SYNC);
      } else {
        window.localStorage.setItem(KEYS.LAST_SYNC, iso);
      }
    } catch {
      // Ignore
    }
  },

  getPreMigrationBackup(): PreMigrationBackupRecord | null {
    return readJSONOptional<PreMigrationBackupRecord>(KEYS.PRE_MIGRATION_BACKUP);
  },
  savePreMigrationBackup(backup: PreMigrationBackupRecord | null): void {
    try {
      if (!backup) {
        window.localStorage.removeItem(KEYS.PRE_MIGRATION_BACKUP);
      } else {
        window.localStorage.setItem(KEYS.PRE_MIGRATION_BACKUP, JSON.stringify(backup));
      }
    } catch {
      // Ignore
    }
  },

  getMigratedUids(): string[] {
    return readJSON<string[]>(KEYS.MIGRATED_UIDS, []);
  },
  markUidMigrated(uid: string): void {
    const existing = readJSON<string[]>(KEYS.MIGRATED_UIDS, []);
    if (!existing.includes(uid)) {
      writeJSON(KEYS.MIGRATED_UIDS, [...existing, uid]);
    }
  },

  getDismissedMigrationUids(): string[] {
    return readJSON<string[]>(KEYS.DISMISSED_MIGRATION_UIDS, []);
  },
  markMigrationDismissed(uid: string): void {
    const existing = readJSON<string[]>(KEYS.DISMISSED_MIGRATION_UIDS, []);
    if (!existing.includes(uid)) {
      writeJSON(KEYS.DISMISSED_MIGRATION_UIDS, [...existing, uid]);
    }
  },
  clearMigrationFlagsForUid(uid: string): void {
    const migrated = readJSON<string[]>(KEYS.MIGRATED_UIDS, []).filter((id) => id !== uid);
    const dismissed = readJSON<string[]>(KEYS.DISMISSED_MIGRATION_UIDS, []).filter((id) => id !== uid);
    writeJSON(KEYS.MIGRATED_UIDS, migrated);
    writeJSON(KEYS.DISMISSED_MIGRATION_UIDS, dismissed);
  },

  getWorkshopSettings(): WorkshopSettings {
    if (typeof window === 'undefined') return DEFAULT_WORKSHOP_SETTINGS;
    const stored = readJSONOptional<Partial<WorkshopSettings>>(KEYS.WORKSHOP_SETTINGS);
    const merged = mergeWorkshopSettingsWithDefaults(stored);
    if (!stored) {
      writeJSON(KEYS.WORKSHOP_SETTINGS, merged);
    }
    return merged;
  },
  saveWorkshopSettings(settings: WorkshopSettings): void {
    if (typeof window === 'undefined') return;
    writeJSON(KEYS.WORKSHOP_SETTINGS, mergeWorkshopSettingsWithDefaults(settings));
  },

  getWorkshopBranding(): WorkshopBrandingAsset {
    if (typeof window === 'undefined') return DEFAULT_WORKSHOP_BRANDING;
    const stored = readJSONOptional<Partial<WorkshopBrandingAsset>>(KEYS.WORKSHOP_BRANDING);
    return {
      ...DEFAULT_WORKSHOP_BRANDING,
      ...(stored ?? {}),
      id: 'logo',
    };
  },
  saveWorkshopBranding(asset: WorkshopBrandingAsset): void {
    if (typeof window === 'undefined') return;
    writeJSON(KEYS.WORKSHOP_BRANDING, asset);
  },

  getDocCounters(): Record<DocumentSeriesKey, DocumentCounterState> {
    if (typeof window === 'undefined') return DEFAULT_DOC_COUNTERS;
    const stored = readJSONOptional<Partial<Record<DocumentSeriesKey, DocumentCounterState>>>(
      KEYS.DOC_COUNTERS
    );
    return { ...DEFAULT_DOC_COUNTERS, ...(stored ?? {}) };
  },
  saveDocCounters(counters: Record<DocumentSeriesKey, DocumentCounterState>): void {
    if (typeof window === 'undefined') return;
    writeJSON(KEYS.DOC_COUNTERS, counters);
  },

  getTeamMembers(): TeamMember[] {
    if (typeof window === 'undefined') return DEFAULT_TEAM_MEMBERS;
    return readJSON<TeamMember[]>(KEYS.TEAM_MEMBERS, DEFAULT_TEAM_MEMBERS);
  },
  saveTeamMembers(members: TeamMember[]): void {
    if (typeof window === 'undefined') return;
    writeJSON(KEYS.TEAM_MEMBERS, members);
  },

  getLastBackupAt(): string | null {
    if (typeof window === 'undefined') return null;
    try {
      return window.localStorage.getItem(KEYS.LAST_BACKUP_AT);
    } catch {
      return null;
    }
  },
  saveLastBackupAt(iso: string | null): void {
    if (typeof window === 'undefined') return;
    try {
      if (!iso) {
        window.localStorage.removeItem(KEYS.LAST_BACKUP_AT);
      } else {
        window.localStorage.setItem(KEYS.LAST_BACKUP_AT, iso);
      }
    } catch {
      // Ignore
    }
  },

  getDataCleared(): boolean {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem(KEYS.DATA_CLEARED) === 'true';
    } catch {
      return false;
    }
  },
  isCategoriesExplicitlyEmpty(): boolean {
    if (typeof window === 'undefined') return false;
    try {
      return (
        window.localStorage.getItem(KEYS.DATA_CLEARED) === 'true' ||
        window.localStorage.getItem(KEYS.CATEGORIES) === '[]'
      );
    } catch {
      return false;
    }
  },
  isUnitsExplicitlyEmpty(): boolean {
    if (typeof window === 'undefined') return false;
    try {
      return (
        window.localStorage.getItem(KEYS.DATA_CLEARED) === 'true' ||
        window.localStorage.getItem(KEYS.UNITS) === '[]'
      );
    } catch {
      return false;
    }
  },
  saveDataCleared(cleared: boolean): void {
    if (typeof window === 'undefined') return;
    try {
      if (cleared) {
        window.localStorage.setItem(KEYS.DATA_CLEARED, 'true');
      } else {
        window.localStorage.removeItem(KEYS.DATA_CLEARED);
      }
    } catch {
      // Ignore
    }
  },

  clearWorkshopSessionCache(): void {
    if (typeof window === 'undefined') return;
    try {
      const keysToClear = [
        KEYS.MATERIALS,
        KEYS.CATEGORIES,
        KEYS.UNITS,
        KEYS.ACTIVITIES,
        KEYS.TRANSACTIONS,
        KEYS.PURCHASE_ORDERS,
        KEYS.LAST_SYNC,
        KEYS.PRE_MIGRATION_BACKUP,
        KEYS.WORKSHOP_SETTINGS,
        KEYS.WORKSHOP_BRANDING,
        KEYS.DOC_COUNTERS,
        KEYS.TEAM_MEMBERS,
        KEYS.LAST_BACKUP_AT,
        KEYS.DATA_CLEARED,
        KEYS.CRAFTSMEN,
        KEYS.CRAFTSMAN_PROJECTS,
        KEYS.CRAFTSMAN_MATERIAL_LOGS,
        KEYS.SYNCED_USAGE_TX_IDS,
      ];
      for (const key of keysToClear) {
        window.localStorage.removeItem(key);
      }
    } catch {
      // Ignore storage access errors
    }
  },

  getSyncedUsageTxIds(): string[] {
    if (typeof window === 'undefined') return [];
    return readJSONOptional<string[]>(KEYS.SYNCED_USAGE_TX_IDS) ?? [];
  },

  saveSyncedUsageTxIds(ids: string[]): void {
    if (typeof window === 'undefined') return;
    writeJSON(KEYS.SYNCED_USAGE_TX_IDS, Array.from(new Set(ids)));
  },

  isDeliveryCategoryEnsured(): boolean {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem(KEYS.DELIVERY_CAT_ENSURED) === 'true';
    } catch {
      return false;
    }
  },
  markDeliveryCategoryEnsured(): void {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(KEYS.DELIVERY_CAT_ENSURED, 'true');
    } catch {
      // Ignore
    }
  },
};

export function getStockHealth(material: Pick<Material, 'currentStock' | 'minimumStock'>): StockHealth {
  if (material.currentStock <= 0) return 'Out of Stock';
  if (material.currentStock <= material.minimumStock) return 'Low Stock';
  return 'In Stock';
}

export function generateNextMaterialId(materials: Material[]): string {
  let maxNum = 0;
  for (const m of materials) {
    const match = m.id.match(/^MAT-(\d+)$/);
    if (match) {
      const num = parseInt(match[1], 10);
      if (num > maxNum) maxNum = num;
    }
  }
  return `MAT-${String(maxNum + 1).padStart(4, '0')}`;
}

export function generateNextTransactionId(transactions: StockTransaction[]): string {
  let maxNum = 0;
  for (const t of transactions) {
    const match = t.id.match(/^TXN-(\d+)$/);
    if (match) {
      const num = parseInt(match[1], 10);
      if (num > maxNum) maxNum = num;
    }
  }
  return `TXN-${String(maxNum + 1).padStart(4, '0')}`;
}

export function generateNextPurchaseOrderId(orders: PurchaseOrder[]): string {
  let maxNum = 0;
  for (const po of orders) {
    const match = po.id.match(/^PO-REC-(\d+)$/);
    if (match) {
      const num = parseInt(match[1], 10);
      if (num > maxNum) maxNum = num;
    }
  }
  return `PO-REC-${String(maxNum + 1).padStart(4, '0')}`;
}

export function generateNextCraftsmanId(craftsmen: Craftsman[]): string {
  let maxNum = 0;
  for (const c of craftsmen) {
    const match = c.id.match(/^CRF-(\d+)$/);
    if (match) {
      const num = parseInt(match[1], 10);
      if (num > maxNum) maxNum = num;
    }
  }
  return `CRF-${String(maxNum + 1).padStart(4, '0')}`;
}

export function generateNextCraftsmanProjectId(projects: CraftsmanProject[]): string {
  let maxNum = 0;
  for (const p of projects) {
    const match = p.id.match(/^WRK-(\d+)$/);
    if (match) {
      const num = parseInt(match[1], 10);
      if (num > maxNum) maxNum = num;
    }
  }
  return `WRK-${String(maxNum + 1).padStart(4, '0')}`;
}

export function generateNextProjectCode(projects: CraftsmanProject[]): string {
  let maxNum = 0;
  for (const p of projects) {
    const match = p.projectCode.match(/^JOB-(\d+)$/);
    if (match) {
      const num = parseInt(match[1], 10);
      if (num > maxNum) maxNum = num;
    }
  }
  return `JOB-${String(maxNum + 1).padStart(4, '0')}`;
}

export function generateNextCraftsmanMaterialLogId(logs: CraftsmanMaterialLog[]): string {
  let maxNum = 0;
  for (const l of logs) {
    const match = l.id.match(/^CML-(\d+)$/);
    if (match) {
      const num = parseInt(match[1], 10);
      if (num > maxNum) maxNum = num;
    }
  }
  return `CML-${String(maxNum + 1).padStart(4, '0')}`;
}

export function formatCurrency(value: number, settingsOverride?: WorkshopSettings): string {
  const settings = settingsOverride ?? inventoryStorage.getWorkshopSettings();
  return formatCurrencyWithSettings(value, settings.general);
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat('en-US', {
    maximumFractionDigits: 2,
  }).format(value);
}

export function formatRelativeDate(isoDate: string, settingsOverride?: WorkshopSettings): string {
  const settings = settingsOverride ?? inventoryStorage.getWorkshopSettings();
  return formatDateWithSettings(isoDate, settings.general);
}

export function formatDateTime(isoDate: string, settingsOverride?: WorkshopSettings): string {
  const settings = settingsOverride ?? inventoryStorage.getWorkshopSettings();
  return formatDateTimeWithSettings(isoDate, settings.general);
}
