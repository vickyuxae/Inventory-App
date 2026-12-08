import React from 'react';
import { CloudUpload, Database, ShieldCheck } from 'lucide-react';
import { useInventory } from '../../context/InventoryContext';

export const MigrationModal: React.FC = () => {
  const {
    migrationCandidate,
    migrationBusy,
    runMigrationToCloud,
    dismissMigrationPrompt,
  } = useInventory();

  if (!migrationCandidate) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="migration-modal-title"
    >
      <div className="w-full max-w-lg rounded-xl border border-stone-200 bg-white p-6 shadow-xl dark:border-stone-800 dark:bg-[#1C1B19]">
        <div className="flex items-start gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-[#9A5B25]/15 text-[#9A5B25] dark:bg-amber-900/30 dark:text-amber-400">
            <CloudUpload className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <h2
              id="migration-modal-title"
              className="font-display text-lg font-semibold text-stone-900 dark:text-stone-100"
            >
              Local Inventory Data Detected
            </h2>
            <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">
              Existing workshop records are stored in this browser. Would you like to migrate them
              to your cloud account?
            </p>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-lg border border-stone-200 bg-stone-50 p-3 dark:border-stone-800 dark:bg-[#252320]">
            <div className="text-[11px] font-medium text-stone-500 dark:text-stone-400">
              Materials
            </div>
            <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-stone-900 dark:text-stone-100">
              {migrationCandidate.materialsCount}
            </div>
          </div>
          <div className="rounded-lg border border-stone-200 bg-stone-50 p-3 dark:border-stone-800 dark:bg-[#252320]">
            <div className="text-[11px] font-medium text-stone-500 dark:text-stone-400">
              Categories
            </div>
            <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-stone-900 dark:text-stone-100">
              {migrationCandidate.categoriesCount}
            </div>
          </div>
          <div className="rounded-lg border border-stone-200 bg-stone-50 p-3 dark:border-stone-800 dark:bg-[#252320]">
            <div className="text-[11px] font-medium text-stone-500 dark:text-stone-400">Units</div>
            <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-stone-900 dark:text-stone-100">
              {migrationCandidate.unitsCount}
            </div>
          </div>
          <div className="rounded-lg border border-stone-200 bg-stone-50 p-3 dark:border-stone-800 dark:bg-[#252320]">
            <div className="text-[11px] font-medium text-stone-500 dark:text-stone-400">
              Transactions
            </div>
            <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-stone-900 dark:text-stone-100">
              {migrationCandidate.transactionsCount}
            </div>
          </div>
        </div>

        {migrationCandidate.cloudMaterialsCount > 0 && (
          <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-300">
            <Database className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              Your cloud account already contains{' '}
              <strong className="font-mono tabular-nums">
                {migrationCandidate.cloudMaterialsCount}
              </strong>{' '}
              materials and{' '}
              <strong className="font-mono tabular-nums">
                {migrationCandidate.cloudTransactionsCount}
              </strong>{' '}
              transactions. Duplicate IDs and material codes will be safely skipped without
              overwriting existing cloud records.
            </span>
          </div>
        )}

        <ul className="mt-4 space-y-1.5 text-xs text-stone-600 dark:text-stone-400">
          <li className="flex items-center gap-2">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
            Preserves all Material IDs, Codes, and Transaction History
          </li>
          <li className="flex items-center gap-2">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
            Verifies uploaded record counts after migration
          </li>
          <li className="flex items-center gap-2">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
            Keeps a local pre-migration safety backup until you confirm
          </li>
        </ul>

        <div className="mt-6 flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
          <button
            type="button"
            disabled={migrationBusy}
            onClick={dismissMigrationPrompt}
            className="rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-50 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-200 dark:hover:bg-stone-800 cursor-pointer"
          >
            Skip &amp; Use Cloud Data Only
          </button>
          <button
            type="button"
            disabled={migrationBusy}
            onClick={() => void runMigrationToCloud()}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#9A5B25] px-4 py-2 text-sm font-medium text-white hover:bg-[#824B1D] disabled:opacity-60 cursor-pointer"
          >
            <CloudUpload className="h-4 w-4" aria-hidden="true" />
            <span>{migrationBusy ? 'Migrating & Verifying...' : 'Migrate to Cloud'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
