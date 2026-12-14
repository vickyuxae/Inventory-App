import { useEffect, useMemo, useState } from 'react';
import { AccountCloudView } from './components/account/AccountCloudView';
import { MigrationModal } from './components/account/MigrationModal';
import { CategoryManagerView } from './components/categories/CategoryManagerView';
import { BarcodeScannerModal } from './components/common/BarcodeScannerModal';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { CraftsmenWorkspaceView } from './components/craftsmen/CraftsmenWorkspaceView';
import { DashboardView } from './components/dashboard/DashboardView';
import { AppShell } from './components/layout/AppShell';
import { MaterialDetailView } from './components/materials/MaterialDetailView';
import { MaterialFormModal } from './components/materials/MaterialFormModal';
import { MaterialListView } from './components/materials/MaterialListView';
import { MobileQuickActionFab } from './components/mobile/MobileQuickActionFab';
import { StockOperationView } from './components/operations/StockOperationView';
import { OperationModalMode, StockTransactionModal } from './components/operations/StockTransactionModal';
import { PurchaseManagementView } from './components/purchases/PurchaseManagementView';
import { DocumentCenterModal, DocumentCenterTab } from './components/reports/DocumentCenterModal';
import { ReportExportProvider } from './components/reports/ReportExportContext';
import { SettingsWorkspaceView } from './components/settings/SettingsWorkspaceView';
import { UnitManagerView } from './components/units/UnitManagerView';
import { AuthProvider } from './context/AuthContext';
import { InventoryProvider, useInventory } from './context/InventoryContext';
import { PWAProvider } from './context/PWAContext';
import { SettingsProvider, useSettings } from './context/SettingsContext';
import { ActiveRoute, Material, SettingsSectionId } from './types/inventory';

type ReturnView =
  | 'dashboard'
  | 'materials'
  | 'incoming'
  | 'usage'
  | 'returns'
  | 'wastage'
  | 'adjustments';

const VALID_VIEWS = new Set([
  'dashboard',
  'materials',
  'categories',
  'units',
  'purchases',
  'incoming',
  'usage',
  'returns',
  'wastage',
  'adjustments',
  'craftsmen',
  'account',
  'settings',
]);

const VALID_SECTIONS = new Set<SettingsSectionId>([
  'workshop-profile',
  'logo-branding',
  'pdf-settings',
  'general-settings',
  'inventory-settings',
  'document-numbering',
  'user-profile',
  'user-management',
  'cloud-sync',
  'backup-restore',
  'app-pwa',
]);

function getInitialShortcutRoute(): ActiveRoute {
  if (typeof window === 'undefined') return { view: 'dashboard' };
  const params = new URLSearchParams(window.location.search);
  const view = params.get('view');
  if (!view || !VALID_VIEWS.has(view)) {
    return { view: 'dashboard' };
  }
  if (view === 'settings') {
    const rawSection = params.get('section') as SettingsSectionId | null;
    const section = rawSection && VALID_SECTIONS.has(rawSection) ? rawSection : 'workshop-profile';
    return { view: 'settings', section };
  }
  return { view } as ActiveRoute;
}

function InventoryWorkspace() {
  const { materials } = useInventory();
  const { workshopSettings } = useSettings();
  const [route, setRoute] = useState<ActiveRoute>(getInitialShortcutRoute);
  const [materialReturnView, setMaterialReturnView] = useState<ReturnView>('materials');

  const [presetCategoryFilter, setPresetCategoryFilter] = useState<string>('all');
  const [presetStockFilter, setPresetStockFilter] = useState<'all' | 'low' | 'out'>('all');

  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingMaterial, setEditingMaterial] = useState<Material | null>(null);
  const [docCenterOpen, setDocCenterOpen] = useState(false);
  const [docCenterTab, setDocCenterTab] = useState<DocumentCenterTab>('purchase-order');
  const [quickOpMode, setQuickOpMode] = useState<OperationModalMode | null>(null);
  const [quickOpDefaultMaterialId, setQuickOpDefaultMaterialId] = useState<string | undefined>(undefined);
  const [scannerOpen, setScannerOpen] = useState(false);

  // Clean up PWA shortcut query params (?view=...&section=...) without touching Firebase Auth action params (?mode=...&oobCode=...)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    if (!url.searchParams.has('view') && !url.searchParams.has('section')) return;
    url.searchParams.delete('view');
    url.searchParams.delete('section');
    const nextSearch = url.searchParams.toString();
    const cleanUrl = `${url.pathname}${nextSearch ? `?${nextSearch}` : ''}${url.hash}`;
    window.history.replaceState({}, document.title, cleanUrl);
  }, []);

  const openAddMaterial = () => {
    setEditingMaterial(null);
    setFormModalOpen(true);
  };

  const openEditMaterial = (material: Material) => {
    setEditingMaterial(material);
    setFormModalOpen(true);
  };

  const openDocumentCenter = (tab: DocumentCenterTab = 'purchase-order') => {
    setDocCenterTab(tab);
    setDocCenterOpen(true);
  };

  const handleNavigateMaterials = (preset?: { categoryId?: string; stockFilter?: 'all' | 'low' | 'out' }) => {
    setPresetCategoryFilter(preset?.categoryId ?? 'all');
    setPresetStockFilter(preset?.stockFilter ?? 'all');
    setRoute({ view: 'materials' });
  };

  const handleSelectMaterial = (materialId: string, from: ReturnView) => {
    setMaterialReturnView(from);
    setRoute({ view: 'material-detail', materialId });
  };

  const breadcrumb = useMemo(() => {
    const root = workshopSettings.profile.workshopName || 'Furniture Workshop';
    if (route.view === 'dashboard') return [root, 'Dashboard'];
    if (route.view === 'materials') return [root, 'Materials'];
    if (route.view === 'categories') return [root, 'Categories'];
    if (route.view === 'units') return [root, 'Units'];
    if (route.view === 'purchases') return [root, 'Stock Operations', 'Purchase Orders'];
    if (route.view === 'incoming') return [root, 'Stock Operations', 'Incoming Stock'];
    if (route.view === 'usage') return [root, 'Stock Operations', 'Daily Usage'];
    if (route.view === 'returns') return [root, 'Stock Operations', 'Material Returns'];
    if (route.view === 'wastage') return [root, 'Stock Operations', 'Wastage'];
    if (route.view === 'adjustments') return [root, 'Stock Operations', 'Stock Adjustments'];
    if (route.view === 'craftsmen') return [root, 'Craftsmen & Works'];
    if (route.view === 'account') return [root, 'Account & Cloud Sync'];
    if (route.view === 'settings') return [root, 'Workshop Settings'];
    const mat = materials.find((m) => m.id === route.materialId);
    return [root, 'Materials', mat ? mat.materialCode : route.materialId];
  }, [materials, route, workshopSettings.profile.workshopName]);

  return (
    <AppShell
      route={route}
      breadcrumb={breadcrumb}
      onOpenDocumentCenter={() => openDocumentCenter('purchase-order')}
      onNavigate={(nextRoute) => {
        if (nextRoute.view === 'materials') {
          setPresetCategoryFilter('all');
          setPresetStockFilter('all');
        }
        setRoute(nextRoute);
      }}
    >
      {route.view === 'dashboard' && (
        <DashboardView
          onNavigateMaterials={handleNavigateMaterials}
          onNavigateCategories={() => setRoute({ view: 'categories' })}
          onNavigateOperation={(view) => setRoute({ view })}
          onSelectMaterial={(id) => handleSelectMaterial(id, 'dashboard')}
          onOpenAddMaterial={openAddMaterial}
          onOpenDocumentCenter={() => openDocumentCenter('purchase-order')}
        />
      )}

      {route.view === 'materials' && (
        <MaterialListView
          initialCategoryFilter={presetCategoryFilter}
          initialStockFilter={presetStockFilter}
          onSelectMaterial={(id) => handleSelectMaterial(id, 'materials')}
          onOpenAddMaterial={openAddMaterial}
          onOpenEditMaterial={openEditMaterial}
        />
      )}

      {route.view === 'material-detail' && (
        <MaterialDetailView
          materialId={route.materialId}
          onBack={() => setRoute({ view: materialReturnView })}
          onEdit={openEditMaterial}
        />
      )}

      {route.view === 'categories' && (
        <CategoryManagerView
          onNavigateCategoryMaterials={(categoryId) =>
            handleNavigateMaterials({ categoryId, stockFilter: 'all' })
          }
        />
      )}

      {route.view === 'units' && <UnitManagerView />}

      {route.view === 'purchases' && <PurchaseManagementView />}

      {(route.view === 'incoming' ||
        route.view === 'usage' ||
        route.view === 'returns' ||
        route.view === 'wastage' ||
        route.view === 'adjustments') && (
        <StockOperationView
          key={route.view}
          mode={route.view}
          onSelectMaterial={(id) => handleSelectMaterial(id, route.view as ReturnView)}
        />
      )}

      {route.view === 'craftsmen' && <CraftsmenWorkspaceView />}

      {route.view === 'account' && <AccountCloudView />}

      {route.view === 'settings' && (
        <SettingsWorkspaceView
          activeSection={route.section ?? 'workshop-profile'}
          onSelectSection={(section) => setRoute({ view: 'settings', section })}
        />
      )}

      <MaterialFormModal
        isOpen={formModalOpen}
        editingMaterial={editingMaterial}
        onClose={() => setFormModalOpen(false)}
      />

      <StockTransactionModal
        isOpen={Boolean(quickOpMode)}
        mode={quickOpMode ?? 'usage'}
        defaultMaterialId={quickOpDefaultMaterialId}
        onClose={() => {
          setQuickOpMode(null);
          setQuickOpDefaultMaterialId(undefined);
        }}
      />

      <BarcodeScannerModal
        isOpen={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onSelectMaterial={(mat) => handleSelectMaterial(mat.id, 'materials')}
      />

      <DocumentCenterModal
        isOpen={docCenterOpen}
        initialTab={docCenterTab}
        onClose={() => setDocCenterOpen(false)}
      />

      <MobileQuickActionFab
        onOpenOperationModal={(mode) => {
          setQuickOpDefaultMaterialId(undefined);
          setQuickOpMode(mode);
        }}
        onOpenAddMaterial={openAddMaterial}
        onOpenScanner={() => setScannerOpen(true)}
      />

      <MigrationModal />
    </AppShell>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <PWAProvider>
        <AuthProvider>
          <SettingsProvider>
            <InventoryProvider>
              <ReportExportProvider>
                <InventoryWorkspace />
              </ReportExportProvider>
            </InventoryProvider>
          </SettingsProvider>
        </AuthProvider>
      </PWAProvider>
    </ErrorBoundary>
  );
}
