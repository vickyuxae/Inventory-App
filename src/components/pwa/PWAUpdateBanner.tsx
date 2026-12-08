import React from 'react';
import { RefreshCw, X } from 'lucide-react';
import { usePWA } from '../../context/PWAContext';

export const PWAUpdateBanner: React.FC = () => {
  const { needRefresh, updateBannerDismissed, applyUpdate, dismissUpdateBanner } = usePWA();

  if (!needRefresh || updateBannerDismissed) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="no-print border-b border-[#9A5B25]/30 bg-[#FAF4EC] px-4 py-2.5 text-xs text-stone-800 sm:px-6 dark:border-[#D48B4B]/30 dark:bg-[#272019] dark:text-stone-100"
    >
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <RefreshCw className="h-4 w-4 shrink-0 text-[#9A5B25] dark:text-[#D48B4B]" aria-hidden="true" />
          <div>
            <span className="font-semibold">Update Available:</span>{' '}
            <span className="text-stone-600 dark:text-stone-300">
              A newer version is ready. Local inventory and pending offline transactions are preserved.
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void applyUpdate()}
            className="min-h-[34px] rounded-lg bg-[#9A5B25] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#824B1D] cursor-pointer"
          >
            Update Now
          </button>
          <button
            type="button"
            onClick={dismissUpdateBanner}
            className="rounded-lg p-1.5 text-stone-500 hover:bg-stone-200/70 dark:text-stone-400 dark:hover:bg-stone-800 cursor-pointer"
            aria-label="Dismiss update notification"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
