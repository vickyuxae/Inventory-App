import React, { useEffect, useState } from 'react';
import { AlertTriangle, CloudUpload, RefreshCw, WifiOff, X } from 'lucide-react';
import { useInventory } from '../../context/InventoryContext';

interface OfflineIndicatorProps {
  onOpenSyncView?: () => void;
}

export const OfflineIndicator: React.FC<OfflineIndicatorProps> = ({ onOpenSyncView }) => {
  const { isOnline, pendingQueue, conflicts, syncStatus, syncNow, autoSyncPrefs } = useInventory();
  const [dismissedOffline, setDismissedOffline] = useState(false);

  const pendingCount = pendingQueue.filter((op) => op.status === 'pending').length;
  const conflictCount = conflicts.length;

  useEffect(() => {
    if (isOnline) {
      setDismissedOffline(false);
    }
  }, [isOnline]);

  // Never flash pending-sync popups while online in quiet auto-sync mode
  if (isOnline && conflictCount === 0) {
    if (pendingCount === 0 || (autoSyncPrefs.mode !== 'manual' && autoSyncPrefs.quietMode)) {
      return null;
    }
  }

  if (!isOnline && conflictCount === 0 && dismissedOffline) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className={`no-print fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] left-3 right-3 z-40 flex flex-wrap items-center justify-between gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs font-medium shadow-lg sm:left-auto sm:right-4 lg:bottom-4 ${
        conflictCount > 0
          ? 'border-red-700/40 bg-red-600 text-white'
          : !isOnline
          ? 'border-amber-700/40 bg-[#1C1B19] text-stone-100'
          : 'border-amber-600/40 bg-amber-600 text-white'
      }`}
    >
      <div className="flex items-center gap-2 min-w-0">
        {conflictCount > 0 ? (
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-200" aria-hidden="true" />
        ) : !isOnline ? (
          <WifiOff className="h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
        ) : (
          <CloudUpload className="h-4 w-4 shrink-0" aria-hidden="true" />
        )}
        <span className="truncate">
          {conflictCount > 0
            ? `${conflictCount} sync conflict${conflictCount === 1 ? '' : 's'} · Review required`
            : !isOnline
            ? pendingCount > 0
              ? `Offline Mode · ${pendingCount} pending sync (queued locally)`
              : 'Offline Mode · Cached workshop data active'
            : `${pendingCount} offline change${pendingCount === 1 ? '' : 's'} pending server sync`}
        </span>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {isOnline && pendingCount > 0 && conflictCount === 0 && (
          <button
            type="button"
            disabled={syncStatus === 'syncing'}
            onClick={() => void syncNow()}
            className="inline-flex items-center gap-1 rounded-lg bg-white/20 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-white/30 disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`h-3 w-3 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`} />
            <span>{syncStatus === 'syncing' ? 'Syncing...' : 'Sync Now'}</span>
          </button>
        )}
        {onOpenSyncView && (
          <button
            type="button"
            onClick={onOpenSyncView}
            className="rounded-lg bg-white/15 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-white/25 cursor-pointer"
          >
            {conflictCount > 0 ? 'Resolve' : 'Details'}
          </button>
        )}
        {!isOnline && conflictCount === 0 && (
          <button
            type="button"
            onClick={() => setDismissedOffline(true)}
            aria-label="Dismiss offline banner"
            className="rounded-lg p-1 text-stone-300 hover:bg-white/15 hover:text-white cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </div>
  );
};
