import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  BellOff,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Cloud,
  CloudOff,
  DownloadCloud,
  FileText,
  FolderTree,
  Hammer,
  LayoutDashboard,
  LogOut,
  LucideIcon,
  Menu,
  Moon,
  MoreHorizontal,
  Package,
  RefreshCw,
  RotateCcw,
  Ruler,
  Settings,
  ShoppingCart,
  Smartphone,
  Sun,
  Trash2,
  UserCircle2,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useInventory } from '../../context/InventoryContext';
import { usePWA } from '../../context/PWAContext';
import { useSettings } from '../../context/SettingsContext';
import { formatDateTime } from '../../services/storage';
import { ActiveRoute, AutoSyncMode } from '../../types/inventory';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { InstallGuideModal } from '../pwa/InstallGuideModal';
import { OfflineIndicator } from '../pwa/OfflineIndicator';
import { PWAInstallButton } from '../pwa/PWAInstallButton';
import { PWAUpdateBanner } from '../pwa/PWAUpdateBanner';
import { PWAUpdateModal } from '../pwa/PWAUpdateModal';
import { NavigationDeleteSpec, NavigationOptionsMenu } from './NavigationOptionsMenu';

interface AppShellProps {
  route: ActiveRoute;
  breadcrumb: string[];
  onNavigate: (route: ActiveRoute) => void;
  onOpenDocumentCenter?: () => void;
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({
  route,
  breadcrumb,
  onNavigate,
  onOpenDocumentCenter,
  children,
}) => {
  const { user, profile, isVerified, authError, clearAuthMessages, logout } = useAuth();
  const {
    theme,
    toggleTheme,
    materials,
    categories,
    units,
    transactions,
    purchaseOrders,
    craftsmen,
    isOnline,
    autoSyncPrefs,
    updateAutoSyncPrefs,
    backgroundSyncing,
    backgroundSyncError,
    lastSyncAt,
    syncStatus,
    syncError,
    syncNow,
    clearSyncMessages,
    deleteNavigationData,
    pendingQueue,
    conflicts,
  } = useInventory();
  const {
    workshopSettings,
    workshopBranding,
    settingsError,
    clearSettingsMessages,
  } = useSettings();
  const {
    appVersion,
    needRefresh,
    isUpdating,
    updateChecking,
    checkForUpdates,
    openUpdateModal,
  } = usePWA();
  const activeCloudError =
    authError || (!autoSyncPrefs.quietMode ? syncError : null) || settingsError;
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [syncPopoverOpen, setSyncPopoverOpen] = useState(false);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [deleteTargetSpec, setDeleteTargetSpec] = useState<NavigationDeleteSpec | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [navDeleteFeedback, setNavDeleteFeedback] = useState<{
    type: 'success' | 'info';
    message: string;
  } | null>(null);
  const profileMenuRef = useRef<HTMLDivElement | null>(null);
  const syncPopoverRef = useRef<HTMLDivElement | null>(null);

  const handleTopRightRefresh = async () => {
    if (isRefreshing || syncStatus === 'syncing') return;
    setIsRefreshing(true);
    const minSpin = new Promise((resolve) => window.setTimeout(resolve, 450));
    try {
      if (isOnline) {
        void checkForUpdates({ silent: true });
      }
      if (user && isVerified && isOnline) {
        await syncNow();
      }
    } finally {
      await minSpin;
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    if (!profileMenuOpen) return;
    const onOutside = (e: MouseEvent | TouchEvent) => {
      if (profileMenuRef.current && !profileMenuRef.current.contains(e.target as Node)) {
        setProfileMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setProfileMenuOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('touchstart', onOutside);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('touchstart', onOutside);
      window.removeEventListener('keydown', onKey);
    };
  }, [profileMenuOpen]);

  useEffect(() => {
    if (!syncPopoverOpen) return;
    const onOutside = (e: MouseEvent | TouchEvent) => {
      if (syncPopoverRef.current && !syncPopoverRef.current.contains(e.target as Node)) {
        setSyncPopoverOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSyncPopoverOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('touchstart', onOutside);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('touchstart', onOutside);
      window.removeEventListener('keydown', onKey);
    };
  }, [syncPopoverOpen]);

  const activeCount = materials.filter((m) => m.status === 'Active').length;

  const txCounts = {
    incoming: transactions.filter((t) => t.type === 'incoming').length,
    usage: transactions.filter((t) => t.type === 'usage').length,
    returns: transactions.filter((t) => t.type === 'return_to_stock' || t.type === 'return_to_supplier').length,
    wastage: transactions.filter((t) => t.type === 'wastage').length,
    adjustments: transactions.filter((t) => t.type === 'adjustment').length,
    purchases: purchaseOrders.length,
  };

  type NavItem = {
    id:
      | 'dashboard'
      | 'materials'
      | 'categories'
      | 'units'
      | 'purchases'
      | 'incoming'
      | 'usage'
      | 'returns'
      | 'wastage'
      | 'adjustments'
      | 'craftsmen'
      | 'account'
      | 'settings';
    label: string;
    icon: LucideIcon;
    isActive: boolean;
    count?: number;
  };

  const catalogNavItems: NavItem[] = [
    {
      id: 'dashboard',
      label: 'Dashboard',
      icon: LayoutDashboard,
      isActive: route.view === 'dashboard',
    },
    {
      id: 'materials',
      label: 'Materials',
      icon: Package,
      isActive: route.view === 'materials' || route.view === 'material-detail',
      count: activeCount,
    },
    {
      id: 'categories',
      label: 'Categories',
      icon: FolderTree,
      isActive: route.view === 'categories',
    },
    {
      id: 'units',
      label: 'Units',
      icon: Ruler,
      isActive: route.view === 'units',
    },
  ];

  const operationNavItems: NavItem[] = [
    {
      id: 'purchases',
      label: 'Purchase Orders',
      icon: ShoppingCart,
      isActive: route.view === 'purchases',
      count: txCounts.purchases,
    },
    {
      id: 'incoming',
      label: 'Incoming Stock',
      icon: ArrowDownLeft,
      isActive: route.view === 'incoming',
      count: txCounts.incoming,
    },
    {
      id: 'usage',
      label: 'Daily Usage',
      icon: Hammer,
      isActive: route.view === 'usage',
      count: txCounts.usage,
    },
    {
      id: 'returns',
      label: 'Material Returns',
      icon: RotateCcw,
      isActive: route.view === 'returns',
      count: txCounts.returns,
    },
    {
      id: 'wastage',
      label: 'Wastage',
      icon: Trash2,
      isActive: route.view === 'wastage',
      count: txCounts.wastage,
    },
    {
      id: 'adjustments',
      label: 'Stock Adjustments',
      icon: ClipboardCheck,
      isActive: route.view === 'adjustments',
      count: txCounts.adjustments,
    },
    {
      id: 'craftsmen',
      label: 'Craftsmen & Works',
      icon: Users,
      isActive: route.view === 'craftsmen',
      count: craftsmen.length,
    },
  ];

  const accountNavItems: NavItem[] = [
    {
      id: 'settings',
      label: 'Workshop Settings',
      icon: Settings,
      isActive: route.view === 'settings',
    },
    {
      id: 'account',
      label: 'Account & Cloud Sync',
      icon: user ? Cloud : UserCircle2,
      isActive: route.view === 'account',
      count: conflicts.length > 0 ? conflicts.length : pendingQueue.length > 0 ? pendingQueue.length : undefined,
    },
  ];

  const renderSyncIcon = (className = 'h-3.5 w-3.5 shrink-0') => {
    switch (syncStatus) {
      case 'synced':
        return <CheckCircle2 className={`${className} text-emerald-600 dark:text-emerald-400`} aria-hidden="true" />;
      case 'syncing':
        return <RefreshCw className={`${className} animate-spin text-[#9A5B25] dark:text-[#D48B4B]`} aria-hidden="true" />;
      case 'conflict':
      case 'error':
        return <AlertTriangle className={`${className} text-red-600 dark:text-red-400`} aria-hidden="true" />;
      case 'pending':
      case 'unverified':
        return <Clock className={`${className} text-amber-600 dark:text-amber-400`} aria-hidden="true" />;
      case 'offline':
        return <WifiOff className={`${className} text-stone-400`} aria-hidden="true" />;
      default:
        return <CloudOff className={`${className} text-stone-400`} aria-hidden="true" />;
    }
  };

  const syncShortLabel =
    syncStatus === 'synced'
      ? 'Synced'
      : syncStatus === 'syncing'
      ? 'Syncing'
      : syncStatus === 'pending'
      ? `Queued (${pendingQueue.length})`
      : syncStatus === 'conflict'
      ? `Conflicts (${conflicts.length})`
      : syncStatus === 'offline'
      ? 'Offline'
      : syncStatus === 'unverified'
      ? 'Verify Email'
      : syncStatus === 'error'
      ? 'Sync Error'
      : 'Sign In';

  const handleSelectNav = (id: NavItem['id']) => {
    if (id === 'settings') {
      onNavigate({ view: 'settings', section: 'workshop-profile' });
    } else {
      onNavigate({ view: id });
    }
    setMobileMenuOpen(false);
    setProfileMenuOpen(false);
  };

  const handleRequestLogout = () => {
    setProfileMenuOpen(false);
    if (pendingQueue.length > 0) {
      setLogoutConfirmOpen(true);
      return;
    }
    void logout();
  };

  const userInitials = (profile?.displayName || user?.displayName || user?.email || 'WS')
    .slice(0, 2)
    .toUpperCase();

  const handleRequestNavDelete = (spec: NavigationDeleteSpec) => {
    setMobileMenuOpen(false);
    if (!spec.hasAnyData) {
      if (spec.target === 'categories' && categories.length > 0) {
        setNavDeleteFeedback({
          type: 'info',
          message:
            'All existing categories are currently assigned to materials. Delete or reassign materials first.',
        });
      } else if (spec.target === 'units' && units.length > 0) {
        setNavDeleteFeedback({
          type: 'info',
          message:
            'All existing units are currently used by materials. Delete or reassign materials first.',
        });
      } else {
        setNavDeleteFeedback({
          type: 'info',
          message: `No records in ${spec.navLabel} to delete.`,
        });
      }
      return;
    }
    setNavDeleteFeedback(null);
    setDeleteTargetSpec(spec);
  };

  const handleConfirmNavDelete = async () => {
    if (!deleteTargetSpec || deleteBusy) return;
    setDeleteBusy(true);
    try {
      const res = await deleteNavigationData(deleteTargetSpec.target, {
        materialId: deleteTargetSpec.materialId,
      });
      const wasMaterialDetail = deleteTargetSpec.target === 'material-detail';
      setDeleteTargetSpec(null);
      if (res.ok) {
        if (wasMaterialDetail) {
          onNavigate({ view: 'materials' });
        }
        if (res.summary) {
          setNavDeleteFeedback({ type: 'success', message: res.summary });
        }
      }
    } finally {
      setDeleteBusy(false);
    }
  };

  const renderNavButton = (item: NavItem) => {
    const Icon = item.icon;
    return (
      <div
        key={item.id}
        className={`group flex min-h-[40px] w-full items-center gap-1 rounded-lg pr-1 transition-colors ${
          item.isActive
            ? 'bg-[#9A5B25] text-white'
            : 'text-stone-300 hover:bg-stone-800/80 hover:text-white'
        }`}
      >
        <button
          type="button"
          onClick={() => handleSelectNav(item.id)}
          aria-current={item.isActive ? 'page' : undefined}
          className="flex min-h-[40px] min-w-0 flex-1 items-center justify-between gap-2 pl-3 pr-1 py-1.5 text-left text-[13px] font-medium cursor-pointer whitespace-nowrap"
        >
          <span className="flex min-w-0 items-center gap-2.5">
            <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="truncate">{item.label}</span>
          </span>
          {typeof item.count === 'number' && (
            <span
              className={`font-mono text-[11px] tabular-nums ${
                item.isActive ? 'text-amber-100' : 'text-stone-500'
              }`}
            >
              {item.count}
            </span>
          )}
        </button>
        <NavigationOptionsMenu
          target={item.id}
          variant="sidebar"
          isActive={item.isActive}
          onOpenNav={() => handleSelectNav(item.id)}
          onRequestDelete={handleRequestNavDelete}
        />
      </div>
    );
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#1C1B19] pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] text-stone-100">
      {/* Brand Header */}
      <div className="flex items-center justify-between border-b border-stone-800 px-5 py-4">
        <button
          type="button"
          onClick={() => handleSelectNav('dashboard')}
          className="flex min-w-0 items-center gap-3 text-left cursor-pointer"
        >
          {workshopBranding.logoDataUrl ? (
            <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white p-1">
              <img
                src={workshopBranding.logoDataUrl}
                alt={workshopSettings.profile.workshopName || 'Workshop logo'}
                className="max-h-full max-w-full object-contain"
              />
            </div>
          ) : (
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#9A5B25] text-white">
              <Hammer className="h-5 w-5" aria-hidden="true" />
            </div>
          )}
          <div className="min-w-0">
            <div className="truncate font-display text-sm font-bold tracking-tight text-white">
              {workshopSettings.profile.workshopName || 'TimberStock'}
            </div>
            <div className="truncate text-[11px] text-stone-400">
              {workshopSettings.profile.businessDisplayName ||
                profile?.workshopName ||
                'Workshop Inventory'}
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="min-h-[40px] min-w-[40px] rounded-md p-2 text-stone-400 hover:bg-stone-800 hover:text-white lg:hidden cursor-pointer"
          aria-label="Close navigation menu"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Primary Navigation */}
      <nav aria-label="Primary navigation" className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
        <div className="space-y-0.5">
          <div className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-stone-500">
            Overview &amp; Catalog
          </div>
          {catalogNavItems.map(renderNavButton)}
        </div>

        <div className="space-y-0.5 border-t border-stone-800/80 pt-4">
          <div className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-stone-500">
            Stock Operations
          </div>
          {operationNavItems.map(renderNavButton)}
        </div>

        <div className="space-y-0.5 border-t border-stone-800/80 pt-4">
          <div className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-stone-500">
            Settings &amp; Cloud
          </div>
          {accountNavItems.map(renderNavButton)}
          <div
            className={`group flex min-h-[40px] w-full items-center gap-1 rounded-lg pr-1 transition-colors ${
              route.view === 'settings' && route.section === 'app-pwa'
                ? 'bg-[#9A5B25] text-white'
                : 'text-stone-300 hover:bg-stone-800/80 hover:text-white'
            }`}
          >
            <button
              type="button"
              onClick={() => {
                onNavigate({ view: 'settings', section: 'app-pwa' });
                setMobileMenuOpen(false);
              }}
              className="flex min-h-[40px] min-w-0 flex-1 items-center gap-2.5 pl-3 pr-1 py-1.5 text-left text-[13px] font-medium cursor-pointer whitespace-nowrap"
            >
              <Smartphone
                className={`h-4 w-4 shrink-0 ${
                  route.view === 'settings' && route.section === 'app-pwa'
                    ? 'text-white'
                    : 'text-[#D48B4B]'
                }`}
                aria-hidden="true"
              />
              <span className="truncate">Install &amp; PWA App</span>
            </button>
            <NavigationOptionsMenu
              target="settings"
              variant="sidebar"
              isActive={route.view === 'settings' && route.section === 'app-pwa'}
              onOpenNav={() => {
                onNavigate({ view: 'settings', section: 'app-pwa' });
                setMobileMenuOpen(false);
              }}
              onRequestDelete={handleRequestNavDelete}
            />
          </div>
          {onOpenDocumentCenter && (
            <button
              type="button"
              onClick={() => {
                onOpenDocumentCenter();
                setMobileMenuOpen(false);
              }}
              className="flex min-h-[40px] w-full items-center gap-2.5 rounded-lg px-3 py-1.5 text-[13px] font-medium text-stone-300 hover:bg-stone-800/80 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              <FileText className="h-4 w-4 shrink-0 text-[#D48B4B]" aria-hidden="true" />
              <span>Reports &amp; Documents</span>
            </button>
          )}
        </div>
      </nav>

      {/* Sidebar Footer: Account Status + Theme Switcher */}
      <div className="space-y-1 border-t border-stone-800 p-3">
        <button
          type="button"
          onClick={() => handleSelectNav('account')}
          className="flex min-h-[38px] w-full items-center justify-between gap-2 rounded-lg px-3 py-1.5 text-xs text-stone-300 hover:bg-stone-800/80 hover:text-white transition-colors cursor-pointer"
        >
          <span className="flex min-w-0 items-center gap-2">
            {user ? (
              <Cloud className="h-3.5 w-3.5 shrink-0 text-amber-400" aria-hidden="true" />
            ) : (
              <CloudOff className="h-3.5 w-3.5 shrink-0 text-stone-400" aria-hidden="true" />
            )}
            <span className="truncate font-medium">
              {user ? profile?.displayName || user.email : 'Local Mode Only'}
            </span>
          </span>
          {renderSyncIcon('h-3.5 w-3.5 shrink-0')}
        </button>

        <button
          type="button"
          onClick={toggleTheme}
          className="flex min-h-[40px] w-full items-center justify-between rounded-lg px-3.5 py-2 text-xs font-medium text-stone-300 hover:bg-stone-800/80 hover:text-white transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-2.5">
            {theme === 'dark' ? (
              <Sun className="h-4 w-4 text-amber-400" aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4 text-stone-400" aria-hidden="true" />
            )}
            <span>{theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}</span>
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            setMobileMenuOpen(false);
            void checkForUpdates({ openModal: true });
          }}
          className={`flex min-h-[38px] w-full items-center justify-between gap-2 rounded-lg px-3.5 py-1.5 text-xs transition-colors cursor-pointer ${
            needRefresh
              ? 'bg-emerald-950/60 text-emerald-300 hover:bg-emerald-900/60'
              : 'text-stone-400 hover:bg-stone-800/80 hover:text-stone-200'
          }`}
        >
          <span className="flex items-center gap-2">
            {needRefresh ? (
              <DownloadCloud className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
            ) : (
              <RefreshCw
                className={`h-3.5 w-3.5 ${updateChecking ? 'animate-spin text-[#D48B4B]' : ''}`}
                aria-hidden="true"
              />
            )}
            <span className="font-medium">
              {needRefresh ? 'Update Available' : 'Check for Updates'}
            </span>
          </span>
          <span className="font-mono text-[10px] opacity-80">
            {needRefresh ? 'Ready' : `v${appVersion}`}
          </span>
        </button>
      </div>
    </div>
  );

  const mobileBottomItems = [
    {
      id: 'dashboard' as const,
      label: 'Home',
      icon: LayoutDashboard,
      active: route.view === 'dashboard',
    },
    {
      id: 'materials' as const,
      label: 'Materials',
      icon: Package,
      active: route.view === 'materials' || route.view === 'material-detail',
    },
    {
      id: 'usage' as const,
      label: 'Usage',
      icon: Hammer,
      active: route.view === 'usage',
    },
    {
      id: 'incoming' as const,
      label: 'Incoming',
      icon: ArrowDownLeft,
      active: route.view === 'incoming',
    },
  ];

  return (
    <div className="min-h-screen bg-[#F6F5F3] text-stone-900 dark:bg-[#121110] dark:text-stone-100">
      {/* Desktop Fixed Charcoal Sidebar */}
      <aside className="no-print fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-stone-800 lg:block">
        {sidebarContent}
      </aside>

      {/* Mobile Slide-Over Sidebar */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true" aria-label="Mobile navigation">
          <div
            className="fixed inset-0 bg-black/60"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-72 max-w-[84vw] border-r border-stone-800">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-h-screen flex-col lg:pl-64">
        {/* Top Bar */}
        <header className="no-print sticky top-0 z-20 flex min-h-16 items-center justify-between gap-3 border-b border-stone-200 bg-white/95 px-4 pt-[env(safe-area-inset-top)] backdrop-blur-sm sm:px-6 dark:border-stone-800 dark:bg-[#181715]/95">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg p-2 text-stone-600 hover:bg-stone-100 hover:text-stone-900 lg:hidden dark:text-stone-300 dark:hover:bg-stone-800 cursor-pointer"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>

            <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 sm:gap-2 text-xs sm:text-sm">
              {breadcrumb.map((crumb, idx) => (
                <React.Fragment key={`${crumb}-${idx}`}>
                  {idx > 0 && (
                    <span className="text-stone-400 dark:text-stone-600" aria-hidden="true">
                      /
                    </span>
                  )}
                  <span
                    className={`truncate ${
                      idx === breadcrumb.length - 1
                        ? 'font-semibold text-stone-900 dark:text-stone-100'
                        : 'hidden sm:inline text-stone-500 dark:text-stone-400'
                    }`}
                  >
                    {crumb}
                  </span>
                </React.Fragment>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Quick Auto-Sync Options Popover */}
            <div ref={syncPopoverRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setProfileMenuOpen(false);
                  setSyncPopoverOpen((prev) => !prev);
                }}
                aria-expanded={syncPopoverOpen}
                aria-haspopup="dialog"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-2.5 sm:px-3 text-xs font-medium text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-200 dark:hover:bg-stone-800 cursor-pointer whitespace-nowrap"
                title="Auto-Sync Options & Cloud Status"
              >
                {renderSyncIcon('h-3.5 w-3.5 shrink-0')}
                <span className="hidden sm:inline">{syncShortLabel}</span>
                {autoSyncPrefs.mode !== 'manual' && autoSyncPrefs.quietMode && (
                  <BellOff className="hidden md:inline h-3 w-3 text-stone-400" aria-hidden="true" />
                )}
              </button>

              {syncPopoverOpen && (
                <div
                  role="dialog"
                  aria-label="Auto-Sync Options"
                  className="fixed left-3 right-3 top-16 z-50 rounded-xl border border-stone-200 bg-white p-4 shadow-xl sm:absolute sm:left-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-80 dark:border-stone-700 dark:bg-[#1C1B19]"
                >
                  <div className="flex items-center justify-between gap-2 border-b border-stone-100 pb-2.5 dark:border-stone-800">
                    <div className="flex items-center gap-2">
                      {renderSyncIcon('h-3.5 w-3.5 shrink-0')}
                      <span className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                        Auto-Sync Options
                      </span>
                    </div>
                    <span className="font-mono text-[11px] text-stone-500 dark:text-stone-400">
                      {backgroundSyncing || syncStatus === 'syncing'
                        ? 'Syncing quietly...'
                        : syncShortLabel}
                    </span>
                  </div>

                  {/* Mode Selector */}
                  <div className="mt-3 space-y-1.5">
                    <div className="text-[11px] font-medium text-stone-500 dark:text-stone-400">
                      Sync Schedule
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          { id: 'realtime', label: 'Real-Time' },
                          { id: 'interval', label: 'Interval' },
                          { id: 'manual', label: 'Manual' },
                        ] as Array<{ id: AutoSyncMode; label: string }>
                      ).map((opt) => {
                        const active = autoSyncPrefs.mode === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => updateAutoSyncPrefs({ mode: opt.id })}
                            className={`flex items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-[11px] font-medium transition-colors cursor-pointer ${
                              active
                                ? 'border-[#9A5B25] bg-[#9A5B25]/10 text-[#9A5B25] dark:border-[#D48B4B] dark:bg-[#9A5B25]/20 dark:text-[#D48B4B]'
                                : 'border-stone-200 text-stone-600 hover:bg-stone-50 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800'
                            }`}
                          >
                            {active && <Check className="h-3 w-3 shrink-0" />}
                            <span>{opt.label}</span>
                          </button>
                        );
                      })}
                    </div>

                    {autoSyncPrefs.mode === 'interval' && (
                      <div className="flex items-center justify-between gap-2 pt-1">
                        <span className="text-[11px] text-stone-500 dark:text-stone-400">
                          Every
                        </span>
                        <div className="flex items-center gap-1">
                          {([30, 60, 300] as const).map((sec) => (
                            <button
                              key={sec}
                              type="button"
                              onClick={() => updateAutoSyncPrefs({ intervalSeconds: sec })}
                              className={`rounded-md border px-2 py-1 text-[11px] font-mono cursor-pointer ${
                                autoSyncPrefs.intervalSeconds === sec
                                  ? 'border-[#9A5B25] bg-[#9A5B25] text-white'
                                  : 'border-stone-200 text-stone-600 hover:bg-stone-50 dark:border-stone-700 dark:text-stone-300 dark:hover:bg-stone-800'
                              }`}
                            >
                              {sec < 60 ? `${sec}s` : `${sec / 60}m`}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Non-intrusive Behavior Toggles */}
                  <div className="mt-3 space-y-2 border-t border-stone-100 pt-3 dark:border-stone-800">
                    <label className="flex items-start justify-between gap-3 cursor-pointer">
                      <div>
                        <div className="text-xs font-medium text-stone-800 dark:text-stone-200">
                          Silent / Do Not Disturb
                        </div>
                        <div className="text-[11px] text-stone-500 dark:text-stone-400">
                          No popups, alerts, or toolbar flicker while working
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={autoSyncPrefs.quietMode}
                        onChange={(e) => updateAutoSyncPrefs({ quietMode: e.target.checked })}
                        className="mt-0.5 h-4 w-4 shrink-0 rounded border-stone-300 accent-[#9A5B25]"
                      />
                    </label>

                    <label className="flex items-start justify-between gap-3 cursor-pointer">
                      <div>
                        <div className="text-xs font-medium text-stone-800 dark:text-stone-200">
                          Pause updates while typing
                        </div>
                        <div className="text-[11px] text-stone-500 dark:text-stone-400">
                          Wait until forms &amp; dialogs close before applying updates
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={autoSyncPrefs.deferRemoteUpdatesWhileEditing}
                        onChange={(e) =>
                          updateAutoSyncPrefs({
                            deferRemoteUpdatesWhileEditing: e.target.checked,
                          })
                        }
                        className="mt-0.5 h-4 w-4 shrink-0 rounded border-stone-300 accent-[#9A5B25]"
                      />
                    </label>
                  </div>

                  {backgroundSyncError && (
                    <div className="mt-2.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2 text-[11px] text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
                      {backgroundSyncError}
                    </div>
                  )}

                  <div className="mt-3 flex items-center justify-between gap-2 border-t border-stone-100 pt-3 dark:border-stone-800">
                    <span className="truncate text-[11px] text-stone-500 dark:text-stone-400">
                      {lastSyncAt
                        ? `Last: ${formatDateTime(lastSyncAt, workshopSettings)}`
                        : pendingQueue.length > 0
                        ? `${pendingQueue.length} queued`
                        : 'Not synced yet'}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {user && isVerified && isOnline && (
                        <button
                          type="button"
                          disabled={syncStatus === 'syncing'}
                          onClick={() => {
                            void syncNow();
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-50 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-200 dark:hover:bg-stone-800 cursor-pointer"
                        >
                          <RefreshCw
                            className={`h-3 w-3 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`}
                          />
                          <span>Sync Now</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setSyncPopoverOpen(false);
                          handleSelectNav('account');
                        }}
                        className="rounded-lg bg-[#9A5B25] px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-[#824B1D] cursor-pointer"
                      >
                        Settings
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {needRefresh && (
              <button
                type="button"
                onClick={openUpdateModal}
                disabled={isUpdating}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-2.5 sm:px-3 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 cursor-pointer whitespace-nowrap"
                title="A new app version is available — click to update"
              >
                {isUpdating ? (
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <DownloadCloud className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span className="hidden sm:inline">{isUpdating ? 'Updating...' : 'Update Ready'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={toggleTheme}
              className="hidden sm:inline-flex h-9 w-9 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-600 hover:bg-stone-50 hover:text-stone-900 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-300 dark:hover:bg-stone-800 cursor-pointer"
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={() => void handleTopRightRefresh()}
              disabled={isRefreshing || syncStatus === 'syncing'}
              aria-label="Refresh workshop data"
              title={
                user && isVerified && isOnline
                  ? 'Refresh & sync cloud inventory'
                  : 'Refresh workspace'
              }
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-600 hover:bg-stone-50 hover:text-stone-900 disabled:opacity-60 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-300 dark:hover:bg-stone-800 cursor-pointer"
            >
              <RefreshCw
                className={`h-4 w-4 ${
                  isRefreshing || syncStatus === 'syncing'
                    ? 'animate-spin text-[#9A5B25] dark:text-[#D48B4B]'
                    : ''
                }`}
                aria-hidden="true"
              />
            </button>

            <NavigationOptionsMenu
              target={route.view}
              materialId={route.view === 'material-detail' ? route.materialId : undefined}
              variant="header"
              canSyncNow={Boolean(user && isVerified && isOnline)}
              onSyncNow={() => void syncNow()}
              onRequestDelete={handleRequestNavDelete}
            />

            {/* User Profile Menu */}
            <div ref={profileMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setProfileMenuOpen((prev) => !prev)}
                aria-expanded={profileMenuOpen}
                aria-haspopup="menu"
                aria-label="User profile and app menu"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-stone-200 bg-white pl-1.5 pr-2 text-xs font-medium text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-200 dark:hover:bg-stone-800 cursor-pointer"
              >
                {profile?.photoURL || user?.photoURL ? (
                  <img
                    src={profile?.photoURL || user?.photoURL || ''}
                    alt={profile?.displayName || user?.email || 'User'}
                    className="h-6 w-6 rounded-md object-cover"
                  />
                ) : (
                  <span className="flex h-6 w-6 items-center justify-center rounded-md bg-[#9A5B25] font-mono text-[11px] font-bold text-white">
                    {userInitials}
                  </span>
                )}
                <span className="hidden md:inline max-w-[110px] truncate text-xs font-medium text-stone-700 dark:text-stone-200">
                  {user ? profile?.displayName || user.displayName || 'Account' : 'Local'}
                </span>
              </button>

              {profileMenuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 z-50 mt-2 w-64 overflow-hidden rounded-xl border border-stone-200 bg-white shadow-xl dark:border-stone-700 dark:bg-[#1C1B19]"
                >
                  <div className="border-b border-stone-100 px-3.5 py-3 dark:border-stone-800">
                    <div className="truncate text-xs font-semibold text-stone-900 dark:text-stone-100">
                      {user ? profile?.displayName || user.displayName || 'Workshop Account' : 'Guest / Local Mode'}
                    </div>
                    <div className="truncate text-[11px] text-stone-500 dark:text-stone-400">
                      {user?.email || 'Sign in to sync across devices'}
                    </div>
                  </div>

                  <div className="space-y-0.5 p-1.5">
                    <PWAInstallButton
                      variant="menu"
                      showInstalledStatus
                      onActionComplete={() => setProfileMenuOpen(false)}
                    />

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setProfileMenuOpen(false);
                        void checkForUpdates({ openModal: true });
                      }}
                      className="flex w-full min-h-[38px] items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-stone-700 hover:bg-stone-100 dark:text-stone-200 dark:hover:bg-stone-800 cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        {needRefresh ? (
                          <DownloadCloud className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          <RefreshCw
                            className={`h-3.5 w-3.5 text-[#9A5B25] ${updateChecking ? 'animate-spin' : ''}`}
                          />
                        )}
                        <span>{needRefresh ? 'Update Available' : 'Check for Updates'}</span>
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                          needRefresh
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'text-stone-400 dark:text-stone-500'
                        }`}
                      >
                        {needRefresh ? 'Update' : `v${appVersion}`}
                      </span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        onNavigate({ view: 'settings', section: 'app-pwa' });
                        setProfileMenuOpen(false);
                      }}
                      className="flex w-full min-h-[38px] items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-stone-700 hover:bg-stone-100 dark:text-stone-200 dark:hover:bg-stone-800 cursor-pointer"
                    >
                      <Smartphone className="h-3.5 w-3.5 text-[#9A5B25]" />
                      <span>Settings &gt; Install Application</span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => handleSelectNav('settings')}
                      className="flex w-full min-h-[38px] items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-stone-700 hover:bg-stone-100 dark:text-stone-200 dark:hover:bg-stone-800 cursor-pointer"
                    >
                      <Settings className="h-3.5 w-3.5 text-stone-500" />
                      <span>Workshop Settings</span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => handleSelectNav('account')}
                      className="flex w-full min-h-[38px] items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-stone-700 hover:bg-stone-100 dark:text-stone-200 dark:hover:bg-stone-800 cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        <Cloud className="h-3.5 w-3.5 text-stone-500" />
                        <span>Account &amp; Cloud Sync</span>
                      </span>
                      {renderSyncIcon('h-3.5 w-3.5 shrink-0')}
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        toggleTheme();
                        setProfileMenuOpen(false);
                      }}
                      className="flex w-full min-h-[38px] items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-stone-700 hover:bg-stone-100 dark:text-stone-200 dark:hover:bg-stone-800 sm:hidden cursor-pointer"
                    >
                      {theme === 'dark' ? (
                        <Sun className="h-3.5 w-3.5 text-amber-500" />
                      ) : (
                        <Moon className="h-3.5 w-3.5 text-stone-500" />
                      )}
                      <span>{theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}</span>
                    </button>
                  </div>

                  {user && (
                    <div className="border-t border-stone-100 p-1.5 dark:border-stone-800">
                      <button
                        type="button"
                        role="menuitem"
                        onClick={handleRequestLogout}
                        className="flex w-full min-h-[38px] items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/30 cursor-pointer"
                      >
                        <LogOut className="h-3.5 w-3.5" />
                        <span>Sign Out &amp; Clear Device Cache</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </header>

        <PWAUpdateBanner />

        {activeCloudError && (
          <div
            role="alert"
            className="no-print mx-auto mt-4 w-full max-w-7xl px-4 sm:px-6 lg:px-8"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-900 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200">
              <div className="flex min-w-0 flex-1 items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                <span className="break-words font-medium">{activeCloudError}</span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {route.view !== 'account' && (
                  <button
                    type="button"
                    onClick={() => handleSelectNav('account')}
                    className="rounded-lg border border-red-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-red-800 hover:bg-red-100 dark:border-red-800 dark:bg-[#252320] dark:text-red-200 dark:hover:bg-red-900/40 cursor-pointer"
                  >
                    Open Sync Details
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    clearAuthMessages();
                    clearSyncMessages();
                    clearSettingsMessages();
                  }}
                  aria-label="Dismiss synchronization error"
                  className="rounded-lg p-1 text-red-600 hover:bg-red-100 dark:text-red-300 dark:hover:bg-red-900/40 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        )}

        {navDeleteFeedback && (
          <div
            role="status"
            className="no-print mx-auto mt-4 w-full max-w-7xl px-4 sm:px-6 lg:px-8"
          >
            <div
              className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs ${
                navDeleteFeedback.type === 'success'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200'
                  : 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200'
              }`}
            >
              <span className="font-medium">{navDeleteFeedback.message}</span>
              <button
                type="button"
                onClick={() => setNavDeleteFeedback(null)}
                aria-label="Dismiss notification"
                className="rounded-lg p-1 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Main Viewport */}
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 pt-5 pb-[calc(5.25rem+env(safe-area-inset-bottom))] sm:px-6 lg:px-8 lg:py-6">
          {children}
        </main>
      </div>

      {/* Dedicated Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile quick navigation"
        className="no-print fixed bottom-0 inset-x-0 z-30 border-t border-stone-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden dark:border-stone-800 dark:bg-[#181715]/95"
      >
        <div className="grid grid-cols-5">
          {mobileBottomItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectNav(item.id)}
                aria-current={item.active ? 'page' : undefined}
                className={`flex min-h-[56px] flex-col items-center justify-center gap-1 px-1 py-1.5 text-[11px] font-medium cursor-pointer ${
                  item.active
                    ? 'text-[#9A5B25] dark:text-[#D48B4B]'
                    : 'text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-200'
                }`}
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="flex min-h-[56px] flex-col items-center justify-center gap-1 px-1 py-1.5 text-[11px] font-medium text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-200 cursor-pointer"
          >
            <MoreHorizontal className="h-5 w-5" aria-hidden="true" />
            <span>More</span>
          </button>
        </div>
      </nav>

      <OfflineIndicator onOpenSyncView={() => onNavigate({ view: 'account' })} />
      <InstallGuideModal />
      <PWAUpdateModal />

      <ConfirmDialog
        isOpen={logoutConfirmOpen}
        tone="warning"
        title="Unsynced Offline Changes Pending"
        message={`You have ${pendingQueue.length} offline transaction(s) waiting for cloud synchronization. Cached workshop records will be cleared on sign out while your queued items remain safely associated with your account until you sign back in. Continue signing out?`}
        confirmLabel="Sign Out Anyway"
        onConfirm={() => {
          setLogoutConfirmOpen(false);
          void logout();
        }}
        onCancel={() => setLogoutConfirmOpen(false)}
      />

      <ConfirmDialog
        isOpen={Boolean(deleteTargetSpec)}
        tone="danger"
        title={deleteTargetSpec?.confirmTitle ?? 'Delete Data'}
        message={deleteTargetSpec?.confirmMessage ?? ''}
        confirmLabel={deleteTargetSpec?.confirmLabel ?? 'Delete'}
        cancelLabel="Cancel"
        confirmDelaySeconds={3}
        busy={deleteBusy}
        onConfirm={() => void handleConfirmNavDelete()}
        onCancel={() => {
          if (!deleteBusy) setDeleteTargetSpec(null);
        }}
      />
    </div>
  );
};
