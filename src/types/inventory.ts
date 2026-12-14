export type MaterialStatus = 'Active' | 'Archived';

export type StockHealth = 'In Stock' | 'Low Stock' | 'Out of Stock';

export type ThemeMode = 'light' | 'dark';

export type TransactionType =
  | 'incoming'
  | 'usage'
  | 'return_to_stock'
  | 'return_to_supplier'
  | 'wastage'
  | 'adjustment';

export type SettingsSectionId =
  | 'workshop-profile'
  | 'logo-branding'
  | 'pdf-settings'
  | 'general-settings'
  | 'inventory-settings'
  | 'document-numbering'
  | 'user-profile'
  | 'user-management'
  | 'cloud-sync'
  | 'backup-restore'
  | 'app-pwa';

export type ActiveRoute =
  | { view: 'dashboard' }
  | { view: 'materials' }
  | { view: 'material-detail'; materialId: string }
  | { view: 'categories' }
  | { view: 'units' }
  | { view: 'incoming' }
  | { view: 'usage' }
  | { view: 'returns' }
  | { view: 'wastage' }
  | { view: 'adjustments' }
  | { view: 'purchases' }
  | { view: 'craftsmen' }
  | { view: 'account' }
  | { view: 'settings'; section?: SettingsSectionId };

export interface Category {
  id: string;
  name: string;
  description: string;
  subcategories: string[];
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface UnitOfMeasurement {
  id: string;
  code: string;
  name: string;
  dimensionType: 'Count' | 'Area' | 'Volume' | 'Length' | 'Weight' | 'Liquid' | 'Packaging' | 'Custom';
  description: string;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Material {
  id: string; // e.g., MAT-0001
  materialCode: string; // Unique SKU/code e.g., WD-OAK-018
  materialName: string;
  categoryId: string;
  subcategory: string;
  description: string;
  brand: string;
  materialGrade: string;
  thickness: string;
  length: string;
  width: string;
  color: string;
  unitId: string;
  currentStock: number;
  purchasePrice: number;
  minimumStock: number;
  maximumStock: number;
  storageLocation: string;
  supplier: string;
  notes: string;
  status: MaterialStatus;
  createdAt: string;
  updatedAt: string;
}

export type ActivityEntityType =
  | 'material'
  | 'category'
  | 'unit'
  | 'transaction'
  | 'purchase_order'
  | 'craftsman'
  | 'craftsman_project'
  | 'craftsman_material_log';
export type ActivityActionType =
  | 'created'
  | 'updated'
  | 'archived'
  | 'restored'
  | 'deleted'
  | 'received'
  | 'issued'
  | 'returned'
  | 'wasted'
  | 'adjusted';

export interface ActivityLog {
  id: string;
  entityType: ActivityEntityType;
  entityId: string;
  entityLabel: string;
  action: ActivityActionType;
  summary: string;
  timestamp: string;
}

export interface MaterialFormValues {
  materialCode: string;
  materialName: string;
  categoryId: string;
  subcategory: string;
  description: string;
  brand: string;
  materialGrade: string;
  thickness: string;
  length: string;
  width: string;
  color: string;
  unitId: string;
  currentStock: string;
  purchasePrice: string;
  minimumStock: string;
  maximumStock: string;
  storageLocation: string;
  supplier: string;
  notes: string;
  status: MaterialStatus;
}

export interface StockTransaction {
  id: string; // e.g. TXN-0001
  documentNumber?: string; // e.g. GRN-2026-00001
  materialId: string;
  type: TransactionType;
  quantity: number; // Always positive magnitude
  stockDelta: number; // Signed change applied to currentStock (+ or -)
  previousStock: number;
  newStock: number;
  unitCost: number;
  totalValue: number; // quantity * unitCost
  reference: string; // PO#, Job#, RMA#, Audit#
  reasonOrDepartment: string; // Workstation, wastage reason, return reason, adjustment reason
  counterparty: string; // Supplier, craftsman, or operator
  performedBy: string;
  transactionDate: string; // YYYY-MM-DD
  notes: string;
  projectName?: string;
  purchaseOrderId?: string;
  issuedQuantity?: number;
  returnedQuantity?: number;
  wastageQuantity?: number;
  approvedBy?: string;
  createdAt: string;
}

export interface CreateTransactionInput {
  materialId: string;
  type: TransactionType;
  quantity: number;
  unitCost?: number;
  updateMaterialPrice?: boolean;
  documentNumber?: string;
  reference: string;
  reasonOrDepartment: string;
  counterparty: string;
  performedBy: string;
  transactionDate: string;
  notes: string;
  projectName?: string;
  purchaseOrderId?: string;
  issuedQuantity?: number;
  returnedQuantity?: number;
  wastageQuantity?: number;
  approvedBy?: string;
  /** Used for 'adjustment' when operator enters exact physical count instead of relative delta */
  adjustmentDirection?: 'increase' | 'decrease' | 'set';
  /** Internal flag to avoid recursive auto-linking when called from craftsman material logger */
  skipCraftsmanAutoLink?: boolean;
}

export type PurchaseOrderStatus =
  | 'Draft'
  | 'Ordered'
  | 'Partially Received'
  | 'Received'
  | 'Cancelled';

export interface PurchaseOrderItem {
  materialId: string;
  materialCode: string;
  materialName: string;
  unitCode: string;
  orderedQuantity: number;
  receivedQuantity: number;
  pendingQuantity: number;
  unitPrice: number;
  lineTotal: number;
}

export interface PurchaseOrder {
  id: string; // e.g. PO-REC-0001
  poNumber: string; // e.g. PO-2026-00001
  orderDate: string; // YYYY-MM-DD
  expectedDeliveryDate: string;
  supplierName: string;
  supplierContact: string;
  status: PurchaseOrderStatus;
  items: PurchaseOrderItem[];
  totalOrderedQty: number;
  totalReceivedQty: number;
  totalPendingQty: number;
  totalAmount: number;
  notes: string;
  preparedBy: string;
  approvedBy: string;
  createdAt: string;
  updatedAt: string;
}

export type UserRole = 'owner' | 'admin' | 'manager' | 'staff';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  workshopName: string;
  phoneNumber: string;
  photoURL: string;
  role: UserRole;
  lastLoginAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface SupplierRecord {
  id: string;
  name: string;
  contactName: string;
  email: string;
  phone: string;
  notes: string;
}

export type CraftsmanStatus = 'Active' | 'Inactive';

export type CraftsmanWorkStatus = 'Planned' | 'In Progress' | 'Completed' | 'On Hold';

export interface Craftsman {
  id: string; // e.g. CRF-0001
  name: string;
  specialty: string;
  phone: string;
  dailyRate: number;
  notes: string;
  status: CraftsmanStatus;
  createdAt: string;
  updatedAt: string;
}

export interface CraftsmanProject {
  id: string; // e.g. WRK-0001
  craftsmanId: string;
  projectCode: string; // e.g. JOB-0001
  title: string;
  clientName: string;
  description: string;
  startDate: string; // YYYY-MM-DD
  targetDate: string; // YYYY-MM-DD or ''
  completedDate: string; // YYYY-MM-DD or ''
  status: CraftsmanWorkStatus;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface CraftsmanMaterialLog {
  id: string; // e.g. CML-0001
  craftsmanId: string;
  projectId: string;
  materialId: string;
  materialCodeSnapshot?: string;
  materialNameSnapshot?: string;
  unitCodeSnapshot?: string;
  takenDate: string; // YYYY-MM-DD
  quantity: number;
  returnedQuantity: number;
  unitCost: number;
  totalCost: number;
  deductedFromStock: boolean;
  linkedTransactionId?: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface InventorySnapshotData {
  materials: Material[];
  categories: Category[];
  units: UnitOfMeasurement[];
  transactions: StockTransaction[];
  activities: ActivityLog[];
  purchaseOrders?: PurchaseOrder[];
  craftsmen?: Craftsman[];
  craftsmanProjects?: CraftsmanProject[];
  craftsmanMaterialLogs?: CraftsmanMaterialLog[];
}

export interface CloudBackupRecord {
  id: string;
  label: string;
  summaryCounts: {
    materials: number;
    categories: number;
    units: number;
    transactions: number;
    activities: number;
    purchaseOrders?: number;
    craftsmen?: number;
    craftsmanProjects?: number;
    craftsmanMaterialLogs?: number;
  };
  snapshot: InventorySnapshotData;
  createdAt: string;
}

export interface AppCloudSettings {
  id: string;
  theme: ThemeMode;
  autoSyncEnabled: boolean;
  lastSyncAt: string;
}

export type AutoSyncMode = 'realtime' | 'interval' | 'manual';

export interface AutoSyncPreferences {
  mode: AutoSyncMode;
  intervalSeconds: 30 | 60 | 300;
  quietMode: boolean;
  syncOnReconnect: boolean;
  deferRemoteUpdatesWhileEditing: boolean;
}

export type SyncStatusState =
  | 'disconnected'
  | 'unverified'
  | 'offline'
  | 'syncing'
  | 'synced'
  | 'pending'
  | 'conflict'
  | 'error';

export type PendingSyncOperationPayload =
  | { kind: 'upsert_material'; material: Material; baseUpdatedAt?: string }
  | { kind: 'archive_material'; materialId: string; status: MaterialStatus; updatedAt: string }
  | { kind: 'delete_material'; materialId: string }
  | { kind: 'upsert_category'; category: Category }
  | { kind: 'delete_category'; categoryId: string }
  | { kind: 'upsert_unit'; unit: UnitOfMeasurement }
  | { kind: 'delete_unit'; unitId: string }
  | {
      kind: 'record_transaction';
      transaction: StockTransaction;
      input: CreateTransactionInput;
      expectedPreviousStock: number;
    }
  | { kind: 'reverse_transaction'; transactionId: string; materialId: string; revertedFromStock: number }
  | { kind: 'delete_transaction'; transactionId: string }
  | { kind: 'upsert_purchase_order'; purchaseOrder: PurchaseOrder }
  | { kind: 'delete_purchase_order'; purchaseOrderId: string }
  | { kind: 'upsert_craftsman'; craftsman: Craftsman }
  | { kind: 'delete_craftsman'; craftsmanId: string }
  | { kind: 'upsert_craftsman_project'; project: CraftsmanProject }
  | { kind: 'delete_craftsman_project'; projectId: string }
  | { kind: 'upsert_craftsman_material_log'; log: CraftsmanMaterialLog }
  | { kind: 'delete_craftsman_material_log'; logId: string }
  | { kind: 'record_activity'; activity: ActivityLog };

export type NavigationTargetId =
  | 'dashboard'
  | 'materials'
  | 'material-detail'
  | 'categories'
  | 'units'
  | 'purchases'
  | 'craftsmen'
  | 'incoming'
  | 'usage'
  | 'returns'
  | 'wastage'
  | 'adjustments'
  | 'settings'
  | 'account';

export interface PendingSyncOperation {
  opId: string;
  ownerId: string;
  createdAt: string;
  status: 'pending' | 'conflict';
  conflictReason?: string;
  serverStockAtConflict?: number;
  payload: PendingSyncOperationPayload;
}

export interface MigrationCandidate {
  uid: string;
  materialsCount: number;
  categoriesCount: number;
  unitsCount: number;
  transactionsCount: number;
  activitiesCount: number;
  cloudMaterialsCount: number;
  cloudTransactionsCount: number;
  hasPreMigrationBackup: boolean;
}

export interface InventoryExportBundle {
  schemaVersion: 1;
  appName: 'TimberStock';
  exportedAt: string;
  exportedBy?: {
    uid: string;
    email: string;
  };
  data: InventorySnapshotData;
  workshopSettings?: WorkshopSettings;
  workshopBranding?: WorkshopBrandingAsset;
  teamMembers?: TeamMember[];
}

export interface WorkshopProfileSettings {
  workshopName: string;
  businessDisplayName: string;
  businessType: string;
  registrationNumber: string;
  taxNumber: string;
  description: string;
  establishedYear: string;
  primaryPhone: string;
  secondaryPhone: string;
  whatsappNumber: string;
  email: string;
  website: string;
  contactPerson: string;
  managerName: string;
  completeAddress: string;
  areaSector: string;
  city: string;
  stateProvince: string;
  country: string;
  postalCode: string;
  googleMapsUrl: string;
}

export interface PdfBrandingSettings {
  logoPosition: 'left' | 'center' | 'right';
  workshopNameFontSize: number;
  headerBackground: string;
  headerTextColor: string;
  accentColor: string;
  footerText: string;
  showLogo: boolean;
  showAddress: boolean;
  showContactInfo: boolean;
  showTaxNumber: boolean;
  preparedByLabel: string;
  approvedByLabel: string;
  watermarkText: string;
}

export interface GeneralAppSettings {
  currencyCode: string;
  currencySymbol: string;
  currencyDisplayFormat: 'symbol_before' | 'symbol_after' | 'code_before';
  decimalPlaces: 0 | 2;
  dateFormat: 'YYYY-MM-DD' | 'DD/MM/YYYY' | 'MM/DD/YYYY' | 'DD MMM YYYY';
  timeFormat: '12h' | '24h';
  timeZone: string;
  weekStartDay: 'Monday' | 'Saturday' | 'Sunday';
  financialYearStart: string; // MM-DD
}

export type StockValuationMethod = 'Weighted Average' | 'FIFO' | 'Standard Cost';

export interface InventoryPreferenceSettings {
  defaultUnitId: string;
  stockValuationMethod: StockValuationMethod;
  defaultMinimumStockAlert: number;
  allowNegativeStock: boolean;
  autoStockCalculation: boolean;
}

export type DocumentSeriesKey =
  | 'material'
  | 'purchaseOrder'
  | 'incoming'
  | 'grn'
  | 'usage'
  | 'return'
  | 'wastage'
  | 'adjustment';

export interface DocumentNumberingSettings {
  materialPrefix: string;
  materialIncludeYear: boolean;
  materialPadding: number;
  purchaseOrderPrefix: string;
  purchaseOrderIncludeYear: boolean;
  purchaseOrderPadding: number;
  incomingPrefix: string;
  incomingIncludeYear: boolean;
  incomingPadding: number;
  grnPrefix: string;
  grnIncludeYear: boolean;
  grnPadding: number;
  usagePrefix: string;
  usageIncludeYear: boolean;
  usagePadding: number;
  returnPrefix: string;
  returnIncludeYear: boolean;
  returnPadding: number;
  wastagePrefix: string;
  wastageIncludeYear: boolean;
  wastagePadding: number;
  adjustmentPrefix: string;
  adjustmentIncludeYear: boolean;
  adjustmentPadding: number;
}

export interface WorkshopSettings {
  id: string;
  profile: WorkshopProfileSettings;
  pdfBranding: PdfBrandingSettings;
  general: GeneralAppSettings;
  inventoryPrefs: InventoryPreferenceSettings;
  numbering: DocumentNumberingSettings;
  updatedAt: string;
}

export interface WorkshopBrandingAsset {
  id: string;
  logoDataUrl: string;
  logoMimeType: string;
  logoWidth: number;
  logoHeight: number;
  updatedAt: string;
}

export interface DocumentCounterState {
  id: DocumentSeriesKey;
  prefix: string;
  lastSequence: number;
  year: number;
  updatedAt: string;
}

export type TeamMemberRole = 'admin' | 'manager' | 'operator' | 'viewer';

export interface TeamMember {
  id: string;
  fullName: string;
  email: string;
  phoneNumber: string;
  role: TeamMemberRole;
  department: string;
  status: 'Active' | 'Inactive';
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export type ExportDatePreset =
  | 'all'
  | 'today'
  | 'yesterday'
  | 'this_week'
  | 'this_month'
  | 'last_month'
  | 'this_year'
  | 'custom';

export interface ReportFilterState {
  datePreset: ExportDatePreset;
  startDate: string;
  endDate: string;
  materialId: string;
  categoryId: string;
  supplier: string;
  project: string;
  department: string;
  status: string;
  searchQuery: string;
}

export type InventoryExportColumnKey =
  | 'serial'
  | 'materialCode'
  | 'materialName'
  | 'category'
  | 'unit'
  | 'openingStock'
  | 'totalIncoming'
  | 'totalReturns'
  | 'totalUsage'
  | 'totalWastage'
  | 'adjustments'
  | 'availableStock'
  | 'unitCost'
  | 'totalStockValue'
  | 'stockStatus';

export interface PdfGenerationResult {
  filename: string;
  blobUrl: string;
  dataUri: string;
}


