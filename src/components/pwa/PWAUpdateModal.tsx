import React, { useEffect } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  DownloadCloud,
  RefreshCw,
  ShieldCheck,
  WifiOff,
  X,
} from 'lucide-react';
import { usePWA } from '../../context/PWAContext';
import { useSettings } from '../../context/SettingsContext';
import { formatDateTime } from '../../services/storage';

export const PWAUpdateModal: React.FC = () => {
  const {
    updateModalOpen,
    closeUpdateModal,
    appVersion,
    buildTimestamp,
    latestVersionInfo,
    needRefresh,
    updateChecking,
    isUpdating,
    updateStatus,
    lastUpdateCheckAt,
    updateNotice,
    checkForUpdates,
    applyUpdate,
  } = usePWA();
  const { workshopSettings } = useSettings();

  useEffect(() => {
    if (!updateModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isUpdating) {
        closeUpdateModal();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [closeUpdateModal, isUpdating, updateModalOpen]);

  if (!updateModalOpen) return null;

  const hasUpdate = needRefresh || updateStatus === 'available';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pwa-update-modal-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-md flex-col overflow-hidden rounded-t-2xl border border-stone-200 bg-white shadow-2xl sm:rounded-2xl dark:border-stone-800 dark:bg-[#1C1B19]">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-stone-200 px-5 py-4 sm:px-6 dark:border-stone-800">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                hasUpdate
                  ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                  : 'bg-[#9A5B25]/10 text-[#9A5B25] dark:bg-[#B46D30]/20 dark:text-[#D48B4B]'
              }`}
            >
              {updateChecking || isUpdating ? (
                <RefreshCw className="h-5 w-5 animate-spin" aria-hidden="true" />
              ) : hasUpdate ? (
                <DownloadCloud className="h-5 w-5" aria-hidden="true" />
              ) : updateStatus === 'offline' ? (
                <WifiOff className="h-5 w-5" aria-hidden="true" />
              ) : updateStatus === 'error' ? (
                <AlertCircle className="h-5 w-5" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
              )}
            </div>
            <div>
              <h2
                id="pwa-update-modal-title"
                className="font-display text-base font-bold text-stone-900 dark:text-stone-100"
              >
                Application Updates
              </h2>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                Installed Version: <span className="font-mono font-semibold">v{appVersion}</span>
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isUpdating}
            onClick={closeUpdateModal}
            className="min-h-[40px] min-w-[40px] rounded-lg p-2 text-stone-400 hover:bg-stone-100 hover:text-stone-700 disabled:opacity-40 dark:hover:bg-stone-800 dark:hover:text-stone-200 cursor-pointer"
            aria-label="Close update window"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="space-y-4 px-5 py-5 sm:px-6">
          {/* Status Banner */}
          <div
            className={`rounded-xl border p-4 text-xs ${
              isUpdating
                ? 'border-[#9A5B25]/40 bg-[#FAF4EC] text-stone-900 dark:border-[#D48B4B]/40 dark:bg-[#272019] dark:text-stone-100'
                : hasUpdate
                ? 'border-emerald-200 bg-emerald-50 text-emerald-950 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200'
                : updateStatus === 'offline' || updateStatus === 'error'
                ? 'border-amber-200 bg-amber-50 text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200'
                : 'border-stone-200 bg-stone-50/80 text-stone-800 dark:border-stone-800 dark:bg-[#171614] dark:text-stone-200'
            }`}
          >
            <div className="font-semibold text-sm">
              {isUpdating
                ? 'Installing Update...'
                : updateChecking
                ? 'Checking for Updates...'
                : hasUpdate
                ? 'New Update Detected'
                : updateStatus === 'offline'
                ? 'Offline Mode'
                : updateStatus === 'error'
                ? 'Update Check Failed'
                : 'You Are Up to Date'}
            </div>
            <p className="mt-1 leading-relaxed opacity-90">
              {isUpdating
                ? 'Applying the latest version and refreshing your workspace safely.'
                : updateChecking
                ? 'Contacting the server and checking service worker assets for a newer release.'
                : updateNotice ||
                  (hasUpdate
                    ? 'A newer release is ready to install.'
                    : `Furniture Workshop Inventory v${appVersion} is the latest available version.`)}
            </p>
          </div>

          {/* Version Metadata */}
          <dl className="space-y-2 rounded-xl border border-stone-200 bg-stone-50/60 p-3.5 text-xs dark:border-stone-800 dark:bg-[#171614]">
            <div className="flex items-center justify-between gap-2">
              <dt className="text-stone-500 dark:text-stone-400">Current Build</dt>
              <dd className="font-mono text-stone-800 dark:text-stone-200">
                {buildTimestamp
                  ? formatDateTime(buildTimestamp, workshopSettings)
                  : `v${appVersion}`}
              </dd>
            </div>
            {latestVersionInfo && (
              <div className="flex items-center justify-between gap-2">
                <dt className="text-stone-500 dark:text-stone-400">Server Release</dt>
                <dd className="font-mono text-stone-800 dark:text-stone-200">
                  v{latestVersionInfo.version} ·{' '}
                  {formatDateTime(latestVersionInfo.buildTimestamp, workshopSettings)}
                </dd>
              </div>
            )}
            <div className="flex items-center justify-between gap-2">
              <dt className="text-stone-500 dark:text-stone-400">Last Checked</dt>
              <dd className="font-mono text-stone-700 dark:text-stone-300">
                {lastUpdateCheckAt
                  ? formatDateTime(lastUpdateCheckAt, workshopSettings)
                  : 'Just now'}
              </dd>
            </div>
          </dl>

          {/* Data Safety Guarantee */}
          <div className="flex items-start gap-2.5 text-[11px] text-stone-500 dark:text-stone-400">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>
              Updating only refreshes application code and interface assets. Your inventory records, workshop settings, and pending offline transactions are preserved.
            </span>
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-stone-200 bg-stone-50 px-5 py-3.5 sm:px-6 dark:border-stone-800 dark:bg-[#171614]">
          <button
            type="button"
            disabled={updateChecking || isUpdating}
            onClick={() => void checkForUpdates()}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-xs font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-50 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-200 dark:hover:bg-stone-800 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${updateChecking ? 'animate-spin' : ''}`} />
            <span>{updateChecking ? 'Checking...' : 'Check Again'}</span>
          </button>

          {hasUpdate ? (
            <button
              type="button"
              disabled={isUpdating}
              onClick={() => void applyUpdate()}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
            >
              <DownloadCloud className="h-4 w-4" />
              <span>{isUpdating ? 'Updating...' : 'Update Now'}</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={isUpdating}
              onClick={closeUpdateModal}
              className="min-h-[40px] rounded-lg bg-[#9A5B25] px-4 py-2 text-xs font-semibold text-white hover:bg-[#824B1D] disabled:opacity-50 cursor-pointer"
            >
              Done
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
