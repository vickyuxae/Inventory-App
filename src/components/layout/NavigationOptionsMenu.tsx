import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowUpRight, MoreVertical, RefreshCw, Trash2 } from 'lucide-react';
import { useInventory } from '../../context/InventoryContext';
import { NavigationTargetId } from '../../types/inventory';

export interface NavigationDeleteSpec {
  target: NavigationTargetId;
  navLabel: string;
  deleteMenuLabel: string;
  confirmTitle: string;
  confirmMessage: string;
  confirmLabel: string;
  itemCount: number;
  hasAnyData: boolean;
  materialId?: string;
}

export function useNavigationDeleteSpec(
  target: NavigationTargetId,
  materialId?: string
): NavigationDeleteSpec {
  const {
    materials,
    categories,
    units,
    transactions,
    purchaseOrders,
    craftsmen,
    craftsmanProjects,
    craftsmanMaterialLogs,
  } = useInventory();

  const usedCategoryIds = new Set(materials.map((m) => m.categoryId));
  const unusedCategoriesCount = categories.filter((c) => !usedCategoryIds.has(c.id)).length;

  const usedUnitIds = new Set(materials.map((m) => m.unitId));
  const unusedUnitsCount = units.filter((u) => !usedUnitIds.has(u.id)).length;

  const incomingCount = transactions.filter((t) => t.type === 'incoming').length;
  const usageCount = transactions.filter((t) => t.type === 'usage').length;
  const returnsCount = transactions.filter(
    (t) => t.type === 'return_to_stock' || t.type === 'return_to_supplier'
  ).length;
  const wastageCount = transactions.filter((t) => t.type === 'wastage').length;
  const adjustmentsCount = transactions.filter((t) => t.type === 'adjustment').length;

  const craftsmenTotalCount =
    craftsmen.length + craftsmanProjects.length + craftsmanMaterialLogs.length;

  const totalAllCount =
    materials.length +
    categories.length +
    units.length +
    transactions.length +
    purchaseOrders.length +
    craftsmenTotalCount;

  switch (target) {
    case 'dashboard':
      return {
        target,
        navLabel: 'Dashboard',
        deleteMenuLabel: 'Delete All Data',
        confirmTitle: 'Delete All Workshop Data',
        confirmMessage: `Are you sure you want to permanently delete all workshop data across Dashboard, Materials (${materials.length}), Categories (${categories.length}), Units (${units.length}), Purchase Orders (${purchaseOrders.length}), and Stock Ledgers (${transactions.length})? You can restore data later from Settings > Restore All Data.`,
        confirmLabel: 'Delete',
        itemCount: totalAllCount,
        hasAnyData: totalAllCount > 0,
      };
    case 'materials':
      return {
        target,
        navLabel: 'Materials',
        deleteMenuLabel: 'Delete All Materials',
        confirmTitle: 'Delete All Materials',
        confirmMessage: `Delete all ${materials.length} material record(s) from local storage and cloud sync? Existing stock ledger entries will remain in history until cleared.`,
        confirmLabel: 'Delete',
        itemCount: materials.length,
        hasAnyData: materials.length > 0,
      };
    case 'material-detail': {
      const mat = materials.find((m) => m.id === materialId);
      return {
        target,
        navLabel: mat ? `${mat.materialCode}` : 'Material Detail',
        deleteMenuLabel: 'Delete Material',
        confirmTitle: 'Delete Material Record',
        confirmMessage: mat
          ? `Permanently delete ${mat.materialCode} · ${mat.materialName} from local storage and cloud sync?`
          : 'Permanently delete this material record from local storage and cloud sync?',
        confirmLabel: 'Delete',
        itemCount: mat ? 1 : 0,
        hasAnyData: Boolean(mat),
        materialId,
      };
    }
    case 'categories':
      return {
        target,
        navLabel: 'Categories',
        deleteMenuLabel: 'Delete Categories',
        confirmTitle: 'Delete Unused Categories',
        confirmMessage:
          unusedCategoriesCount === categories.length
            ? `Delete all ${categories.length} category record(s) from local storage and cloud sync?`
            : `Delete ${unusedCategoriesCount} unused category record(s)? Categories still assigned to existing materials (${categories.length - unusedCategoriesCount}) will be preserved.`,
        confirmLabel: 'Delete',
        itemCount: unusedCategoriesCount,
        hasAnyData: unusedCategoriesCount > 0,
      };
    case 'units':
      return {
        target,
        navLabel: 'Units',
        deleteMenuLabel: 'Delete Units',
        confirmTitle: 'Delete Unused Units',
        confirmMessage:
          unusedUnitsCount === units.length
            ? `Delete all ${units.length} measurement unit(s) from local storage and cloud sync?`
            : `Delete ${unusedUnitsCount} unused unit(s)? Units currently used by materials (${units.length - unusedUnitsCount}) will be preserved.`,
        confirmLabel: 'Delete',
        itemCount: unusedUnitsCount,
        hasAnyData: unusedUnitsCount > 0,
      };
    case 'purchases':
      return {
        target,
        navLabel: 'Purchase Orders',
        deleteMenuLabel: 'Delete Purchase Orders',
        confirmTitle: 'Delete All Purchase Orders',
        confirmMessage: `Delete all ${purchaseOrders.length} purchase order(s) from local storage and cloud sync? Previously posted incoming stock receipts are kept in the Incoming Stock ledger.`,
        confirmLabel: 'Delete',
        itemCount: purchaseOrders.length,
        hasAnyData: purchaseOrders.length > 0,
      };
    case 'incoming':
      return {
        target,
        navLabel: 'Incoming Stock',
        deleteMenuLabel: 'Delete Incoming Stock',
        confirmTitle: 'Delete Incoming Stock Records',
        confirmMessage: `Delete all ${incomingCount} incoming stock entry log(s) from local storage and cloud sync? Current material stock balances will not be altered.`,
        confirmLabel: 'Delete',
        itemCount: incomingCount,
        hasAnyData: incomingCount > 0,
      };
    case 'usage':
      return {
        target,
        navLabel: 'Daily Usage',
        deleteMenuLabel: 'Delete Usage Records',
        confirmTitle: 'Delete Daily Usage Records',
        confirmMessage: `Delete all ${usageCount} daily usage log(s) from local storage and cloud sync? Deducted quantities will be added back to each material's available inventory.`,
        confirmLabel: 'Delete',
        itemCount: usageCount,
        hasAnyData: usageCount > 0,
      };
    case 'returns':
      return {
        target,
        navLabel: 'Material Returns',
        deleteMenuLabel: 'Delete Return Records',
        confirmTitle: 'Delete Material Return Records',
        confirmMessage: `Delete all ${returnsCount} material return log(s) from local storage and cloud sync? Current material stock balances will not be altered.`,
        confirmLabel: 'Delete',
        itemCount: returnsCount,
        hasAnyData: returnsCount > 0,
      };
    case 'wastage':
      return {
        target,
        navLabel: 'Wastage',
        deleteMenuLabel: 'Delete Wastage Records',
        confirmTitle: 'Delete Wastage Records',
        confirmMessage: `Delete all ${wastageCount} wastage log(s) from local storage and cloud sync? Current material stock balances will not be altered.`,
        confirmLabel: 'Delete',
        itemCount: wastageCount,
        hasAnyData: wastageCount > 0,
      };
    case 'adjustments':
      return {
        target,
        navLabel: 'Stock Adjustments',
        deleteMenuLabel: 'Delete Adjustment Records',
        confirmTitle: 'Delete Stock Adjustment Records',
        confirmMessage: `Delete all ${adjustmentsCount} stock adjustment log(s) from local storage and cloud sync? Current material stock balances will not be altered.`,
        confirmLabel: 'Delete',
        itemCount: adjustmentsCount,
        hasAnyData: adjustmentsCount > 0,
      };
    case 'craftsmen':
      return {
        target,
        navLabel: 'Craftsmen & Works',
        deleteMenuLabel: 'Delete Craftsmen Data',
        confirmTitle: 'Delete All Craftsmen, Works & Date Logs',
        confirmMessage: `Delete ${craftsmen.length} craftsman record(s), ${craftsmanProjects.length} assigned work(s), and ${craftsmanMaterialLogs.length} date-wise material log(s)? Existing materials and categories will not be removed.`,
        confirmLabel: 'Delete',
        itemCount: craftsmenTotalCount,
        hasAnyData: craftsmenTotalCount > 0,
      };
    case 'settings':
      return {
        target,
        navLabel: 'Workshop Settings',
        deleteMenuLabel: 'Delete All Data',
        confirmTitle: 'Delete All Workshop Data',
        confirmMessage: `Delete all ${materials.length} materials, ${categories.length} categories, ${units.length} units, ${purchaseOrders.length} purchase orders, and ${transactions.length} stock transactions from local storage and cloud sync?`,
        confirmLabel: 'Delete',
        itemCount: totalAllCount,
        hasAnyData: totalAllCount > 0,
      };
    case 'account':
      return {
        target,
        navLabel: 'Account & Cloud Sync',
        deleteMenuLabel: 'Delete All Data',
        confirmTitle: 'Delete All Workshop Data',
        confirmMessage: `Delete all ${materials.length} materials, ${categories.length} categories, ${units.length} units, ${purchaseOrders.length} purchase orders, and ${transactions.length} stock transactions from local storage and cloud sync?`,
        confirmLabel: 'Delete',
        itemCount: totalAllCount,
        hasAnyData: totalAllCount > 0,
      };
  }
}

interface NavigationOptionsMenuProps {
  target: NavigationTargetId;
  materialId?: string;
  variant: 'sidebar' | 'header';
  isActive?: boolean;
  onOpenNav?: () => void;
  onSyncNow?: () => void;
  canSyncNow?: boolean;
  onRequestDelete: (spec: NavigationDeleteSpec) => void;
}

export const NavigationOptionsMenu: React.FC<NavigationOptionsMenuProps> = ({
  target,
  materialId,
  variant,
  isActive = false,
  onOpenNav,
  onSyncNow,
  canSyncNow = false,
  onRequestDelete,
}) => {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const spec = useNavigationDeleteSpec(target, materialId);

  const updateMenuPosition = useCallback(() => {
    const btn = triggerRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const menuWidth = 224;
    const estimatedHeight = 140;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    let left = variant === 'header' ? rect.right - menuWidth : rect.right + 6;
    if (left + menuWidth > vw - 12) {
      left = Math.max(12, rect.right - menuWidth);
    }
    if (left < 12) left = 12;

    let top = variant === 'header' ? rect.bottom + 6 : rect.top;
    if (top + estimatedHeight > vh - 12) {
      top = Math.max(12, rect.bottom - estimatedHeight);
    }

    setCoords({ top, left });
  }, [variant]);

  useEffect(() => {
    if (!open) return;
    updateMenuPosition();

    const onOutside = (e: MouseEvent | TouchEvent) => {
      const node = e.target as Node;
      if (triggerRef.current?.contains(node) || menuRef.current?.contains(node)) {
        return;
      }
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onScrollOrResize = () => updateMenuPosition();

    document.addEventListener('mousedown', onOutside);
    document.addEventListener('touchstart', onOutside);
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', onScrollOrResize);
    window.addEventListener('scroll', onScrollOrResize, true);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('touchstart', onOutside);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onScrollOrResize);
      window.removeEventListener('scroll', onScrollOrResize, true);
    };
  }, [open, updateMenuPosition]);

  const handleToggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!open) {
      updateMenuPosition();
    }
    setOpen((prev) => !prev);
  };

  const triggerClass =
    variant === 'sidebar'
      ? `flex h-8 w-8 shrink-0 items-center justify-center rounded-md transition-opacity transition-colors cursor-pointer ${
          isActive
            ? 'text-amber-100 hover:bg-black/20 hover:text-white opacity-100'
            : 'text-stone-400 hover:bg-stone-800 hover:text-white lg:opacity-0 lg:group-hover:opacity-100 lg:group-focus-within:opacity-100 focus:opacity-100'
        }`
      : 'inline-flex h-9 w-9 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-600 hover:bg-stone-50 hover:text-stone-900 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-300 dark:hover:bg-stone-800 cursor-pointer';

  const menuContent = open ? (
    <div
      ref={menuRef}
      role="menu"
      style={{ top: `${coords.top}px`, left: `${coords.left}px` }}
      className="fixed z-[80] w-56 overflow-hidden rounded-xl border border-stone-200 bg-white p-1.5 shadow-xl dark:border-stone-700 dark:bg-[#1C1B19]"
    >
      <div className="border-b border-stone-100 px-2.5 py-1.5 text-[11px] font-medium text-stone-500 dark:border-stone-800 dark:text-stone-400">
        {spec.navLabel} Options
      </div>

      <div className="mt-1 space-y-0.5">
        {onOpenNav && (
          <button
            type="button"
            role="menuitem"
            onClick={(e) => {
              e.stopPropagation();
              setOpen(false);
              onOpenNav();
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-stone-700 hover:bg-stone-100 dark:text-stone-200 dark:hover:bg-stone-800 cursor-pointer"
          >
            <ArrowUpRight className="h-3.5 w-3.5 text-stone-400" aria-hidden="true" />
            <span>Open {spec.navLabel}</span>
          </button>
        )}

        {onSyncNow && canSyncNow && (
          <button
            type="button"
            role="menuitem"
            onClick={(e) => {
              e.stopPropagation();
              setOpen(false);
              onSyncNow();
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-stone-700 hover:bg-stone-100 dark:text-stone-200 dark:hover:bg-stone-800 cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5 text-stone-400" aria-hidden="true" />
            <span>Sync Cloud Data</span>
          </button>
        )}

        <button
          type="button"
          role="menuitem"
          onClick={(e) => {
            e.stopPropagation();
            setOpen(false);
            onRequestDelete(spec);
          }}
          className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/30 cursor-pointer"
        >
          <span className="flex items-center gap-2">
            <Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{spec.deleteMenuLabel}</span>
          </span>
          {spec.itemCount > 0 && (
            <span className="font-mono text-[10px] text-red-500/80 dark:text-red-400/80">
              {spec.itemCount}
            </span>
          )}
        </button>
      </div>
    </div>
  ) : null;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={handleToggle}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={`${spec.navLabel} options`}
        title={`${spec.navLabel} options`}
        className={triggerClass}
      >
        <MoreVertical className="h-4 w-4" aria-hidden="true" />
      </button>
      {menuContent && typeof document !== 'undefined' ? createPortal(menuContent, document.body) : null}
    </>
  );
};
