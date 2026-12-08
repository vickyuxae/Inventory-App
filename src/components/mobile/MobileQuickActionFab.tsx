import React, { useState } from 'react';
import { ArrowDownLeft, Hammer, PackagePlus, Plus, QrCode, Trash2, X } from 'lucide-react';
import { OperationModalMode } from '../operations/StockTransactionModal';

interface MobileQuickActionFabProps {
  onOpenOperationModal: (mode: OperationModalMode) => void;
  onOpenAddMaterial: () => void;
  onOpenScanner: () => void;
}

export const MobileQuickActionFab: React.FC<MobileQuickActionFabProps> = ({
  onOpenOperationModal,
  onOpenAddMaterial,
  onOpenScanner,
}) => {
  const [open, setOpen] = useState(false);

  const actions = [
    {
      id: 'usage',
      label: 'Log Daily Usage',
      icon: Hammer,
      onClick: () => onOpenOperationModal('usage'),
    },
    {
      id: 'incoming',
      label: 'Record Incoming Stock',
      icon: ArrowDownLeft,
      onClick: () => onOpenOperationModal('incoming'),
    },
    {
      id: 'wastage',
      label: 'Log Wastage',
      icon: Trash2,
      onClick: () => onOpenOperationModal('wastage'),
    },
    {
      id: 'scanner',
      label: 'Scan Barcode / SKU',
      icon: QrCode,
      onClick: onOpenScanner,
    },
    {
      id: 'material',
      label: 'Add New Material',
      icon: PackagePlus,
      onClick: onOpenAddMaterial,
    },
  ];

  return (
    <div className="no-print lg:hidden">
      {open && (
        <div
          className="fixed inset-0 z-30 bg-black/40 backdrop-blur-[1px]"
          onClick={() => setOpen(false)}
          aria-hidden="true"
        />
      )}

      <div className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] right-4 z-40 flex flex-col items-end gap-2.5">
        {open && (
          <div
            role="menu"
            aria-label="Workshop quick actions"
            className="flex flex-col items-end gap-2"
          >
            {actions.map((action) => {
              const Icon = action.icon;
              return (
                <button
                  key={action.id}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOpen(false);
                    action.onClick();
                  }}
                  className="flex min-h-[44px] items-center gap-2.5 rounded-xl border border-stone-200 bg-white px-4 py-2.5 text-xs font-semibold text-stone-900 shadow-lg hover:bg-stone-50 dark:border-stone-700 dark:bg-[#1C1B19] dark:text-stone-100 cursor-pointer"
                >
                  <span>{action.label}</span>
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#9A5B25]/15 text-[#9A5B25] dark:text-[#D48B4B]">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                </button>
              );
            })}
          </div>
        )}

        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          aria-expanded={open}
          aria-label={open ? 'Close quick actions menu' : 'Open quick actions menu'}
          className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#9A5B25] text-white shadow-xl hover:bg-[#824B1D] active:scale-95 transition-transform cursor-pointer"
        >
          {open ? <X className="h-6 w-6" /> : <Plus className="h-6 w-6" />}
        </button>
      </div>
    </div>
  );
};
