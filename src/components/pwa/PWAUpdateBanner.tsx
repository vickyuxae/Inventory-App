import React from 'react';
import { DownloadCloud, RefreshCw, X } from 'lucide-react';
import { usePWA } from '../../context/PWAContext';

export const PWAUpdateBanner: React.FC = () => {
  const {
    needRefresh,
    isUpdating,
    latestVersionInfo,
    updateBannerDismissed,
    applyUpdate,
    dismissUpdateBanner,
  } = usePWA();

  if (!needRefresh || updateBannerDismissed) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="no-print border-b border-[#9A5B25]/30 bg-[#FAF4EC] px-4 py-2.5 text-xs text-stone-800 sm:px-6 dark:border-[#D48B4B]/30 dark:bg-[#272019] dark:text-stone-100"
    >
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          {isUpdating ? (
            <RefreshCw className="h-4 w-4 shrink-0 animate-spin text-[#9A5B25] dark:text-[#D48B4B]" aria-hidden="true" />
          ) : (
            <DownloadCloud className="h-4 w-4 shrink-0 text-[#9A5B25] dark:text-[#D48B4B]" aria-hidden="true" />
          )}
          <div>
            <span className="font-semibold">
              Update Available{latestVersionInfo?.version ? ` (v${latestVersionInfo.version})` : ''}:
            </span>{' '}
            <span className="text-stone-600 dark:text-stone-300">
              A newer version is ready. Local inventory and pending offline transactions are preserved.
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={isUpdating}
            onClick={() => void applyUpdate()}
            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-[#9A5B25] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#824B1D] disabled:opacity-60 cursor-pointer"
          >
            {isUpdating && <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
            <span>{isUpdating ? 'Updating...' : 'Update Now'}</span>
          </button>
          <button
            type="button"
            disabled={isUpdating}
            onClick={dismissUpdateBanner}
            className="rounded-lg p-1.5 text-stone-500 hover:bg-stone-200/70 disabled:opacity-40 dark:text-stone-400 dark:hover:bg-stone-800 cursor-pointer"
            aria-label="Dismiss update notification"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
