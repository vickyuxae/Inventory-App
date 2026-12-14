import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArchiveRestore,
  CheckCircle2,
  Clock,
  Cloud,
  CloudOff,
  Download,
  HardDriveUpload,
  KeyRound,
  LogOut,
  MailCheck,
  RefreshCw,
  Save,
  ShieldCheck,
  Trash2,
  Upload,
  UserCheck,
  WifiOff,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useInventory } from '../../context/InventoryContext';
import { firebaseProjectConfig } from '../../lib/firebase';
import { formatDateTime } from '../../services/storage';
import { ImportMergePlan } from '../../services/syncValidation';
import {
  AutoSyncMode,
  CloudBackupRecord,
  InventoryExportBundle,
  PendingSyncOperation,
} from '../../types/inventory';
import { AuthFormPanel } from '../auth/AuthFormPanel';
import { ConfirmDialog } from '../common/ConfirmDialog';

function describePendingOperation(op: PendingSyncOperation): string {
  const p = op.payload;
  switch (p.kind) {
    case 'record_transaction':
      return `Stock ${p.transaction.type.replace(/_/g, ' ')}: ${p.transaction.id} (${p.transaction.stockDelta > 0 ? `+${p.transaction.stockDelta}` : p.transaction.stockDelta} units)`;
    case 'reverse_transaction':
      return `Reverse stock transaction ${p.transactionId}`;
    case 'delete_transaction':
      return `Delete stock transaction ${p.transactionId}`;
    case 'upsert_material':
      return `Save material ${p.material.materialCode} (${p.material.materialName})`;
    case 'archive_material':
      return `${p.status === 'Archived' ? 'Archive' : 'Restore'} material ${p.materialId}`;
    case 'delete_material':
      return `Delete material ${p.materialId}`;
    case 'upsert_category':
      return `Save category ${p.category.name}`;
    case 'delete_category':
      return `Delete category ${p.categoryId}`;
    case 'upsert_unit':
      return `Save unit ${p.unit.code}`;
    case 'delete_unit':
      return `Delete unit ${p.unitId}`;
    case 'upsert_purchase_order':
      return `Save purchase order ${p.purchaseOrder.poNumber} (${p.purchaseOrder.supplierName})`;
    case 'delete_purchase_order':
      return `Delete purchase order ${p.purchaseOrderId}`;
    case 'upsert_craftsman':
      return `Save craftsman ${p.craftsman.name} (${p.craftsman.id})`;
    case 'delete_craftsman':
      return `Delete craftsman ${p.craftsmanId}`;
    case 'upsert_craftsman_project':
      return `Save work ${p.project.projectCode} (${p.project.title})`;
    case 'delete_craftsman_project':
      return `Delete work ${p.projectId}`;
    case 'upsert_craftsman_material_log':
      return `Save material issue log ${p.log.id} (${p.log.takenDate})`;
    case 'delete_craftsman_material_log':
      return `Delete material issue log ${p.logId}`;
    case 'record_activity':
      return `Audit log: ${p.activity.summary}`;
  }
}

export const AccountCloudView: React.FC = () => {
  const {
    isConfigured,
    user,
    profile,
    isVerified,
    authBusy,
    authError,
    authNotice,
    logout,
    resendVerification,
    refreshVerificationStatus,
    updateProfile,
    changePassword,
    deleteAccount,
    clearAuthMessages,
  } = useAuth();

  const {
    materials,
    categories,
    units,
    transactions,
    isOnline,
    autoSyncPrefs,
    updateAutoSyncPrefs,
    syncStatus,
    syncError,
    syncNotice,
    backgroundSyncing,
    backgroundSyncError,
    lastSyncAt,
    pendingQueue,
    conflicts,
    cloudBackups,
    preMigrationBackup,
    clearSyncMessages,
    syncNow,
    clearPreMigrationBackup,
    resolveConflictRetry,
    resolveConflictDiscard,
    createManualBackup,
    restoreFromBackup,
    exportInventoryJson,
    previewImportJson,
    confirmImportBundle,
  } = useInventory();

  // Profile form state
  const [displayName, setDisplayName] = useState(profile?.displayName ?? user?.displayName ?? '');
  const [workshopName, setWorkshopName] = useState(profile?.workshopName ?? '');
  const [photoURL, setPhotoURL] = useState(profile?.photoURL ?? user?.photoURL ?? '');

  useEffect(() => {
    setDisplayName(profile?.displayName ?? user?.displayName ?? '');
    setWorkshopName(profile?.workshopName ?? '');
    setPhotoURL(profile?.photoURL ?? user?.photoURL ?? '');
  }, [profile, user]);

  // Password change state
  const [currentPwd, setCurrentPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [confirmNewPwd, setConfirmNewPwd] = useState('');
  const [pwdFormError, setPwdFormError] = useState<string | null>(null);

  // Backup form state
  const [backupLabel, setBackupLabel] = useState('');
  const [restoreTarget, setRestoreTarget] = useState<{
    backup: CloudBackupRecord;
    mode: 'merge' | 'replace';
  } | null>(null);

  // Import state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importPreview, setImportPreview] = useState<{
    fileName: string;
    bundle: InventoryExportBundle;
    plan: ImportMergePlan;
  } | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [importBusy, setImportBusy] = useState(false);

  // Delete account state
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');

  // Clear local pre-migration backup confirmation
  const [clearBackupConfirmOpen, setClearBackupConfirmOpen] = useState(false);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);

  const hasPasswordProvider = Boolean(user?.providerIds.includes('password'));

  const syncStatusDisplay = (() => {
    switch (syncStatus) {
      case 'synced':
        return {
          label: 'Synchronized',
          icon: <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />,
          text: 'text-emerald-700 dark:text-emerald-400',
        };
      case 'syncing':
        return {
          label: 'Synchronizing...',
          icon: <RefreshCw className="h-4 w-4 animate-spin text-[#9A5B25] dark:text-[#D48B4B]" aria-hidden="true" />,
          text: 'text-[#9A5B25] dark:text-[#D48B4B]',
        };
      case 'pending':
        return {
          label: `Pending Sync (${pendingQueue.length})`,
          icon: <Clock className="h-4 w-4 text-amber-600 dark:text-amber-400" aria-hidden="true" />,
          text: 'text-amber-700 dark:text-amber-400',
        };
      case 'conflict':
        return {
          label: `Conflicts Detected (${conflicts.length})`,
          icon: <AlertTriangle className="h-4 w-4 text-red-600 dark:text-red-400" aria-hidden="true" />,
          text: 'text-red-700 dark:text-red-400',
        };
      case 'offline':
        return {
          label: 'Offline (Local Queue Active)',
          icon: <WifiOff className="h-4 w-4 text-stone-500 dark:text-stone-400" aria-hidden="true" />,
          text: 'text-stone-600 dark:text-stone-400',
        };
      case 'unverified':
        return {
          label: 'Paused (Email Verification Required)',
          icon: <AlertCircle className="h-4 w-4 text-amber-600 dark:text-amber-400" aria-hidden="true" />,
          text: 'text-amber-700 dark:text-amber-400',
        };
      case 'error':
        return {
          label: 'Sync Attention Needed',
          icon: <AlertTriangle className="h-4 w-4 text-red-600 dark:text-red-400" aria-hidden="true" />,
          text: 'text-red-700 dark:text-red-400',
        };
      default:
        return {
          label: 'Disconnected · Local Only',
          icon: <CloudOff className="h-4 w-4 text-stone-500 dark:text-stone-400" aria-hidden="true" />,
          text: 'text-stone-600 dark:text-stone-400',
        };
    }
  })();

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAuthMessages();
    if (!displayName.trim()) return;
    await updateProfile({
      displayName: displayName.trim(),
      workshopName: workshopName.trim(),
      photoURL: photoURL.trim(),
    });
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdFormError(null);
    clearAuthMessages();
    if (!currentPwd) {
      setPwdFormError('Please enter your current password.');
      return;
    }
    if (newPwd.length < 6) {
      setPwdFormError('New password must be at least 6 characters long.');
      return;
    }
    if (newPwd !== confirmNewPwd) {
      setPwdFormError('New passwords do not match.');
      return;
    }
    const ok = await changePassword(currentPwd, newPwd);
    if (ok) {
      setCurrentPwd('');
      setNewPwd('');
      setConfirmNewPwd('');
    }
  };

  const handleCreateBackup = async (e: React.FormEvent) => {
    e.preventDefault();
    clearSyncMessages();
    const label =
      backupLabel.trim() || `Workshop Snapshot (${new Date().toLocaleDateString('en-US')})`;
    const ok = await createManualBackup(label);
    if (ok) {
      setBackupLabel('');
    }
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setImportError(null);
    setImportPreview(null);
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const text = await file.text();
      const result = previewImportJson(text);
      if (!result.ok || !result.bundle || !result.plan) {
        setImportError(result.error ?? 'Invalid inventory file.');
        return;
      }
      setImportPreview({
        fileName: file.name,
        bundle: result.bundle,
        plan: result.plan,
      });
    } catch {
      setImportError('Failed to read selected file.');
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleConfirmImport = async () => {
    if (!importPreview) return;
    setImportBusy(true);
    setImportError(null);
    const res = await confirmImportBundle(importPreview.bundle);
    setImportBusy(false);
    if (res.ok) {
      setImportPreview(null);
    } else {
      setImportError(res.error ?? 'Import failed.');
    }
  };

  const avatarInitials = (profile?.displayName || user?.displayName || user?.email || 'WS')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-stone-900 dark:text-stone-100">
            Account &amp; Cloud Sync
          </h1>
          <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
            Manage your workshop account, cloud storage connection, multi-device sync, and backups.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center gap-2 text-xs font-medium text-stone-700 dark:text-stone-300">
            {syncStatusDisplay.icon}
            <span className={syncStatusDisplay.text}>{syncStatusDisplay.label}</span>
          </span>
        </div>
      </div>

      {/* Global Sync / Auth Alerts */}
      {(syncError || backgroundSyncError || authError) && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{syncError || backgroundSyncError || authError}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              clearSyncMessages();
              clearAuthMessages();
            }}
            className="text-xs font-medium underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {(syncNotice || authNotice) && (
        <div className="flex items-start justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300">
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{syncNotice || authNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              clearSyncMessages();
              clearAuthMessages();
            }}
            className="text-xs font-medium underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Signed-Out State */}
      {!user ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <AuthFormPanel />
          </div>

          <div className="space-y-6 lg:col-span-5">
            <div className="rounded-xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#1C1B19]">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-stone-100 text-stone-600 dark:bg-stone-800 dark:text-stone-300">
                  <CloudOff className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="font-display text-base font-semibold text-stone-900 dark:text-stone-100">
                    Cloud Connection Status
                  </h2>
                  <p className="text-xs text-stone-500 dark:text-stone-400">
                    {isConfigured
                      ? 'Disconnected · Running on Local Browser Storage'
                      : 'Configuration Missing · Local Only'}
                  </p>
                </div>
              </div>

              <dl className="mt-4 space-y-2.5 border-t border-stone-200 pt-4 text-xs dark:border-stone-800">
                <div className="flex items-center justify-between">
                  <dt className="text-stone-500 dark:text-stone-400">Local Materials</dt>
                  <dd className="font-mono font-semibold tabular-nums text-stone-900 dark:text-stone-100">
                    {materials.length}
                  </dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-stone-500 dark:text-stone-400">Local Categories / Units</dt>
                  <dd className="font-mono font-semibold tabular-nums text-stone-900 dark:text-stone-100">
                    {categories.length} / {units.length}
                  </dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-stone-500 dark:text-stone-400">Local Transactions</dt>
                  <dd className="font-mono font-semibold tabular-nums text-stone-900 dark:text-stone-100">
                    {transactions.length}
                  </dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-stone-500 dark:text-stone-400">Cloud Backend Project</dt>
                  <dd className="font-mono text-stone-700 dark:text-stone-300">
                    {isConfigured ? firebaseProjectConfig.projectId : 'Not Configured'}
                  </dd>
                </div>
              </dl>
            </div>

            {/* Auto-Sync Preferences (configured anytime) */}
            <div className="rounded-xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#1C1B19]">
              <h2 className="font-display text-base font-semibold text-stone-900 dark:text-stone-100">
                Auto-Sync Options
              </h2>
              <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
                Configure how cloud sync behaves once signed in so background syncing never
                interrupts your work.
              </p>

              <div className="mt-4 grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'realtime', label: 'Real-Time' },
                    { id: 'interval', label: 'Interval' },
                    { id: 'manual', label: 'Manual Only' },
                  ] as { id: AutoSyncMode; label: string }[]
                ).map((opt) => {
                  const active = autoSyncPrefs.mode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => updateAutoSyncPrefs({ mode: opt.id })}
                      className={`rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
                        active
                          ? 'border-[#9A5B25] bg-[#9A5B25]/10 text-[#9A5B25] dark:border-amber-600 dark:bg-amber-900/20 dark:text-amber-300'
                          : 'border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-300 dark:hover:bg-stone-800'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              {autoSyncPrefs.mode === 'interval' && (
                <div className="mt-3 flex items-center justify-between gap-2 text-xs">
                  <span className="text-stone-500 dark:text-stone-400">Sync Frequency</span>
                  <div className="flex items-center gap-1">
                    {([30, 60, 300] as const).map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        onClick={() => updateAutoSyncPrefs({ intervalSeconds: sec })}
                        className={`rounded-md px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                          autoSyncPrefs.intervalSeconds === sec
                            ? 'bg-[#9A5B25] text-white'
                            : 'bg-stone-100 text-stone-600 hover:bg-stone-200 dark:bg-stone-800 dark:text-stone-300'
                        }`}
                      >
                        {sec < 60 ? `${sec}s` : `${sec / 60}m`}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="mt-3.5 space-y-2 border-t border-stone-200 pt-3.5 text-xs dark:border-stone-800">
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoSyncPrefs.quietMode}
                    onChange={(e) => updateAutoSyncPrefs({ quietMode: e.target.checked })}
                    className="mt-0.5 h-3.5 w-3.5 rounded border-stone-300 accent-[#9A5B25]"
                  />
                  <span>
                    <span className="font-medium text-stone-800 dark:text-stone-200">
                      Silent / Do Not Disturb mode
                    </span>
                    <span className="block text-[11px] text-stone-500 dark:text-stone-400">
                      Sync quietly in the background without popups or toolbar flicker
                    </span>
                  </span>
                </label>

                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoSyncPrefs.deferRemoteUpdatesWhileEditing}
                    onChange={(e) =>
                      updateAutoSyncPrefs({ deferRemoteUpdatesWhileEditing: e.target.checked })
                    }
                    className="mt-0.5 h-3.5 w-3.5 rounded border-stone-300 accent-[#9A5B25]"
                  />
                  <span>
                    <span className="font-medium text-stone-800 dark:text-stone-200">
                      Wait until finished editing
                    </span>
                    <span className="block text-[11px] text-stone-500 dark:text-stone-400">
                      Hold incoming multi-device updates while forms or dialogs are open
                    </span>
                  </span>
                </label>
              </div>
            </div>

            {/* Local Export / Import while signed out */}
            <div className="rounded-xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#1C1B19]">
              <h2 className="font-display text-base font-semibold text-stone-900 dark:text-stone-100">
                Local Export &amp; Import
              </h2>
              <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
                Export a complete JSON backup or safely import non-duplicate records into your
                local workspace.
              </p>
              <div className="mt-4 flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={exportInventoryJson}
                  className="inline-flex items-center gap-2 rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-xs font-medium text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-200 dark:hover:bg-stone-800 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  Export All Data (.json)
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-2 rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-xs font-medium text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-200 dark:hover:bg-stone-800 cursor-pointer"
                >
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  Import JSON
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* Email Verification Gate Banner */}
          {!isVerified && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-5 dark:border-amber-800/70 dark:bg-amber-950/25">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3">
                  <MailCheck className="mt-0.5 h-5 w-5 shrink-0 text-amber-700 dark:text-amber-400" />
                  <div>
                    <h2 className="font-display text-sm font-semibold text-stone-900 dark:text-stone-100">
                      Verify Your Email to Enable Cloud Synchronization
                    </h2>
                    <p className="mt-1 text-xs text-stone-700 dark:text-stone-300">
                      Cloud database access requires a verified email address ({user.email}). Open
                      the verification email we sent, then click &ldquo;Check Verification Status&rdquo;.
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={authBusy}
                    onClick={() => void resendVerification()}
                    className="rounded-lg border border-amber-400 bg-white px-3 py-1.5 text-xs font-medium text-amber-900 hover:bg-amber-100 disabled:opacity-60 dark:border-amber-700 dark:bg-[#252320] dark:text-amber-200 cursor-pointer"
                  >
                    Resend Verification Email
                  </button>
                  <button
                    type="button"
                    disabled={authBusy}
                    onClick={() => void refreshVerificationStatus()}
                    className="rounded-lg bg-[#9A5B25] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#824B1D] disabled:opacity-60 cursor-pointer"
                  >
                    Check Verification Status
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Account Dashboard & Connection Settings */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Account Summary Card */}
            <div className="rounded-xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#1C1B19] lg:col-span-7">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-stone-200 pb-5 dark:border-stone-800">
                <div className="flex items-center gap-4">
                  {photoURL ? (
                    <img
                      src={photoURL}
                      alt={displayName || 'Account avatar'}
                      className="h-14 w-14 rounded-xl border border-stone-200 object-cover dark:border-stone-700"
                    />
                  ) : (
                    <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-[#9A5B25] font-display text-lg font-bold text-white">
                      {avatarInitials}
                    </div>
                  )}
                  <div className="min-w-0">
                    <h2 className="font-display text-lg font-semibold text-stone-900 dark:text-stone-100">
                      {profile?.displayName || user.displayName || 'Workshop Owner'}
                    </h2>
                    {profile?.workshopName && (
                      <div className="text-xs font-medium text-[#9A5B25] dark:text-amber-400">
                        {profile.workshopName}
                      </div>
                    )}
                    <div className="mt-0.5 text-sm text-stone-500 dark:text-stone-400">
                      {user.email}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={authBusy}
                  onClick={() => {
                    if (pendingQueue.length > 0) {
                      setLogoutConfirmOpen(true);
                    } else {
                      void logout();
                    }
                  }}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-xs font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-60 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-200 dark:hover:bg-stone-800 cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Disconnect Account</span>
                </button>
              </div>

              <dl className="mt-5 grid grid-cols-1 gap-4 text-xs sm:grid-cols-2">
                <div>
                  <dt className="text-stone-500 dark:text-stone-400">Email Verification</dt>
                  <dd className="mt-1 flex items-center gap-1.5 font-medium text-stone-900 dark:text-stone-100">
                    {isVerified ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                    ) : (
                      <Clock className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                    )}
                    <span>{isVerified ? 'Verified Owner' : 'Pending Email Verification'}</span>
                  </dd>
                </div>
                <div>
                  <dt className="text-stone-500 dark:text-stone-400">Account Created</dt>
                  <dd className="mt-1 font-mono tabular-nums text-stone-900 dark:text-stone-100">
                    {formatDateTime(profile?.createdAt || user.creationTime || '')}
                  </dd>
                </div>
                <div>
                  <dt className="text-stone-500 dark:text-stone-400">Last Login</dt>
                  <dd className="mt-1 font-mono tabular-nums text-stone-900 dark:text-stone-100">
                    {formatDateTime(profile?.lastLoginAt || user.lastSignInTime || '')}
                  </dd>
                </div>
                <div>
                  <dt className="text-stone-500 dark:text-stone-400">Cloud Storage Backend</dt>
                  <dd className="mt-1 font-mono text-stone-900 dark:text-stone-100">
                    {isVerified ? `Connected · ${firebaseProjectConfig.projectId}` : 'Standby (Unverified)'}
                  </dd>
                </div>
              </dl>
            </div>

            {/* Connection & Synchronization Controls */}
            <div className="rounded-xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#1C1B19] lg:col-span-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-base font-semibold text-stone-900 dark:text-stone-100">
                  Synchronization Controls
                </h2>
                {isOnline ? (
                  <Cloud className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <WifiOff className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                )}
              </div>

              <dl className="mt-4 space-y-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <dt className="text-stone-500 dark:text-stone-400">Network State</dt>
                  <dd className="font-medium text-stone-900 dark:text-stone-100">
                    {isOnline ? 'Online' : 'Offline Mode'}
                  </dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-stone-500 dark:text-stone-400">Last Successful Sync</dt>
                  <dd className="font-mono tabular-nums text-stone-900 dark:text-stone-100">
                    {lastSyncAt ? formatDateTime(lastSyncAt) : 'Not synced yet'}
                  </dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-stone-500 dark:text-stone-400">Pending Offline Queue</dt>
                  <dd className="font-mono font-semibold tabular-nums text-stone-900 dark:text-stone-100">
                    {pendingQueue.length}
                  </dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-stone-500 dark:text-stone-400">Stock / Edit Conflicts</dt>
                  <dd
                    className={`font-mono font-semibold tabular-nums ${
                      conflicts.length > 0
                        ? 'text-red-600 dark:text-red-400'
                        : 'text-stone-900 dark:text-stone-100'
                    }`}
                  >
                    {conflicts.length}
                  </dd>
                </div>
              </dl>

              <div className="mt-4 space-y-4 border-t border-stone-200 pt-4 dark:border-stone-800">
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-xs font-semibold text-stone-800 dark:text-stone-200">
                      Auto-Sync Schedule
                    </span>
                    {backgroundSyncing && (
                      <span className="text-[11px] font-medium text-stone-500 dark:text-stone-400">
                        Syncing quietly...
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'realtime', label: 'Real-Time' },
                        { id: 'interval', label: 'Interval' },
                        { id: 'manual', label: 'Manual Only' },
                      ] as { id: AutoSyncMode; label: string }[]
                    ).map((opt) => {
                      const active = autoSyncPrefs.mode === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => updateAutoSyncPrefs({ mode: opt.id })}
                          className={`rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
                            active
                              ? 'border-[#9A5B25] bg-[#9A5B25]/10 text-[#9A5B25] dark:border-amber-600 dark:bg-amber-900/20 dark:text-amber-300'
                              : 'border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-300 dark:hover:bg-stone-800'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                  <p className="mt-1.5 text-[11px] text-stone-500 dark:text-stone-400">
                    {autoSyncPrefs.mode === 'realtime' &&
                      'Batches edits briefly and syncs silently in the background without interrupting your work.'}
                    {autoSyncPrefs.mode === 'interval' &&
                      `Syncs queued changes automatically every ${
                        autoSyncPrefs.intervalSeconds < 60
                          ? `${autoSyncPrefs.intervalSeconds} seconds`
                          : `${autoSyncPrefs.intervalSeconds / 60} minute${autoSyncPrefs.intervalSeconds > 60 ? 's' : ''}`
                      }.`}
                    {autoSyncPrefs.mode === 'manual' &&
                      'Automatic background sync is paused. Click Sync Now whenever you want to push or pull changes.'}
                  </p>
                </div>

                {autoSyncPrefs.mode === 'interval' && (
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-stone-700 dark:text-stone-300">
                      Sync Interval
                    </span>
                    <div className="flex items-center gap-1">
                      {([30, 60, 300] as const).map((sec) => (
                        <button
                          key={sec}
                          type="button"
                          onClick={() => updateAutoSyncPrefs({ intervalSeconds: sec })}
                          className={`rounded-md px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                            autoSyncPrefs.intervalSeconds === sec
                              ? 'bg-[#9A5B25] text-white'
                              : 'bg-stone-100 text-stone-600 hover:bg-stone-200 dark:bg-stone-800 dark:text-stone-300'
                          }`}
                        >
                          {sec < 60 ? `${sec}s` : `${sec / 60}m`}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="space-y-2.5 border-t border-stone-200 pt-3.5 text-xs dark:border-stone-800">
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoSyncPrefs.quietMode}
                      onChange={(e) => updateAutoSyncPrefs({ quietMode: e.target.checked })}
                      className="mt-0.5 h-4 w-4 rounded border-stone-300 accent-[#9A5B25]"
                    />
                    <span>
                      <span className="font-medium text-stone-800 dark:text-stone-200">
                        Silent / Do Not Disturb mode
                      </span>
                      <span className="block text-[11px] text-stone-500 dark:text-stone-400">
                        Hide sync popups, top-bar flicker, and floating pending notices while working
                      </span>
                    </span>
                  </label>

                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoSyncPrefs.deferRemoteUpdatesWhileEditing}
                      onChange={(e) =>
                        updateAutoSyncPrefs({ deferRemoteUpdatesWhileEditing: e.target.checked })
                      }
                      className="mt-0.5 h-4 w-4 rounded border-stone-300 accent-[#9A5B25]"
                    />
                    <span>
                      <span className="font-medium text-stone-800 dark:text-stone-200">
                        Wait until finished editing
                      </span>
                      <span className="block text-[11px] text-stone-500 dark:text-stone-400">
                        Hold incoming multi-device updates until open forms or dialogs close
                      </span>
                    </span>
                  </label>

                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoSyncPrefs.syncOnReconnect}
                      onChange={(e) => updateAutoSyncPrefs({ syncOnReconnect: e.target.checked })}
                      className="mt-0.5 h-4 w-4 rounded border-stone-300 accent-[#9A5B25]"
                    />
                    <span>
                      <span className="font-medium text-stone-800 dark:text-stone-200">
                        Auto-sync when back online
                      </span>
                      <span className="block text-[11px] text-stone-500 dark:text-stone-400">
                        Upload queued offline changes quietly once internet reconnects
                      </span>
                    </span>
                  </label>
                </div>

                <div className="flex items-center justify-end border-t border-stone-200 pt-3.5 dark:border-stone-800">
                  <button
                    type="button"
                    disabled={!isVerified || !isOnline || syncStatus === 'syncing'}
                    onClick={() => void syncNow()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#9A5B25] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#824B1D] disabled:opacity-50 cursor-pointer"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    <span>Sync Now</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Pending Offline Queue & Conflict Resolution */}
          {pendingQueue.length > 0 && (
            <div className="rounded-xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#1C1B19]">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-base font-semibold text-stone-900 dark:text-stone-100">
                    Offline Queue &amp; Conflict Resolution
                  </h2>
                  <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
                    Offline transactions are checked atomically against server stock when
                    reconnecting. Conflicts are never silently overwritten.
                  </p>
                </div>
              </div>

              <div className="mt-4 divide-y divide-stone-200 border-t border-stone-200 dark:divide-stone-800 dark:border-stone-800">
                {pendingQueue.map((op) => (
                  <div
                    key={op.opId}
                    className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        {op.status === 'conflict' ? (
                          <AlertTriangle className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" aria-hidden="true" />
                        ) : (
                          <Clock className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                        )}
                        <span className="text-sm font-medium text-stone-900 dark:text-stone-100">
                          {describePendingOperation(op)}
                        </span>
                      </div>
                      <div className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
                        Queued {formatDateTime(op.createdAt)}
                      </div>
                      {op.conflictReason && (
                        <div className="mt-1.5 flex items-start gap-1.5 text-xs text-red-700 dark:text-red-400">
                          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                          <span>{op.conflictReason}</span>
                        </div>
                      )}
                    </div>

                    {op.status === 'conflict' && (
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => void resolveConflictRetry(op.opId)}
                          className="rounded-lg bg-[#9A5B25] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#824B1D] cursor-pointer"
                        >
                          {op.payload.kind === 'upsert_material'
                            ? 'Keep My Edit & Overwrite Cloud'
                            : 'Re-apply on Current Cloud Stock'}
                        </button>
                        <button
                          type="button"
                          onClick={() => void resolveConflictDiscard(op.opId)}
                          className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-200 dark:hover:bg-stone-800 cursor-pointer"
                        >
                          Discard Local Change
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Pre-Migration Local Safety Backup Banner (if kept) */}
          {preMigrationBackup && (
            <div className="rounded-xl border border-stone-200 bg-white p-5 dark:border-stone-800 dark:bg-[#1C1B19]">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3">
                  <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <div>
                    <h3 className="font-display text-sm font-semibold text-stone-900 dark:text-stone-100">
                      Pre-Migration Local Backup Preserved
                    </h3>
                    <p className="mt-1 text-xs text-stone-600 dark:text-stone-400">
                      Saved on {formatDateTime(preMigrationBackup.createdAt)} (
                      {preMigrationBackup.snapshot.materials.length} local materials,{' '}
                      {preMigrationBackup.snapshot.transactions.length} transactions).
                      {preMigrationBackup.verifiedCloudCounts &&
                        ` Verified cloud counts: ${preMigrationBackup.verifiedCloudCounts.materials} materials, ${preMigrationBackup.verifiedCloudCounts.transactions} transactions.`}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setClearBackupConfirmOpen(true)}
                  className="shrink-0 rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-xs font-medium text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-200 dark:hover:bg-stone-800 cursor-pointer"
                >
                  Confirm &amp; Clear Backup
                </button>
              </div>
            </div>
          )}

          {/* Cloud Backups, Export & Import */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Cloud Backups & Restore */}
            <div className="rounded-xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#1C1B19] lg:col-span-7">
              <h2 className="font-display text-base font-semibold text-stone-900 dark:text-stone-100">
                Cloud Backups &amp; Restore
              </h2>
              <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
                Create point-in-time cloud snapshots and restore non-destructively or replace with
                an automatic pre-restore backup.
              </p>

              <form onSubmit={handleCreateBackup} className="mt-4 flex flex-col gap-2.5 sm:flex-row">
                <input
                  type="text"
                  value={backupLabel}
                  onChange={(e) => setBackupLabel(e.target.value)}
                  placeholder="Backup label (e.g., Monthly Audit Snapshot)"
                  maxLength={160}
                  className="h-9 flex-1 rounded-lg border border-stone-200 bg-white px-3 text-base sm:text-xs text-stone-900 outline-none focus:border-[#9A5B25] focus:ring-2 focus:ring-[#9A5B25]/15 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
                />
                <button
                  type="submit"
                  disabled={!isVerified || !isOnline || syncStatus === 'syncing'}
                  className="inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-[#9A5B25] px-4 text-xs font-semibold text-white hover:bg-[#824B1D] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <HardDriveUpload className="h-4 w-4" aria-hidden="true" />
                  <span>Backup Now</span>
                </button>
              </form>

              <div className="mt-5 divide-y divide-stone-200 border-t border-stone-200 dark:divide-stone-800 dark:border-stone-800">
                {cloudBackups.length === 0 ? (
                  <p className="py-6 text-center text-xs text-stone-500 dark:text-stone-400">
                    No cloud backup snapshots saved yet. Click &ldquo;Backup Now&rdquo; to create your
                    first snapshot.
                  </p>
                ) : (
                  cloudBackups.map((b) => (
                    <div
                      key={b.id}
                      className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium text-stone-900 dark:text-stone-100">
                          {b.label}
                        </div>
                        <div className="mt-0.5 text-xs text-stone-500 dark:text-stone-400 tabular-nums">
                          {formatDateTime(b.createdAt)} · {b.summaryCounts.materials} materials ·{' '}
                          {b.summaryCounts.transactions} transactions
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={!isVerified || !isOnline}
                          onClick={() => setRestoreTarget({ backup: b, mode: 'merge' })}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-50 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-200 dark:hover:bg-stone-800 cursor-pointer"
                        >
                          <ArchiveRestore className="h-3.5 w-3.5" />
                          Restore (Merge)
                        </button>
                        <button
                          type="button"
                          disabled={!isVerified || !isOnline}
                          onClick={() => setRestoreTarget({ backup: b, mode: 'replace' })}
                          className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs font-medium text-amber-900 hover:bg-amber-100 disabled:opacity-50 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-300 cursor-pointer"
                        >
                          Replace Workspace
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Export & Import Existing Data */}
            <div className="rounded-xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#1C1B19] lg:col-span-5">
              <h2 className="font-display text-base font-semibold text-stone-900 dark:text-stone-100">
                Export &amp; Import Inventory Data
              </h2>
              <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
                Download all materials, categories, units, and transactions as JSON, or safely
                import an existing JSON backup without overwriting records.
              </p>

              <div className="mt-4 flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={exportInventoryJson}
                  className="inline-flex items-center gap-2 rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-xs font-medium text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-200 dark:hover:bg-stone-800 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  Export All Data (.json)
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-2 rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-xs font-medium text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-200 dark:hover:bg-stone-800 cursor-pointer"
                >
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  Import Existing Data
                </button>
              </div>

              {importError && (
                <div className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
                  {importError}
                </div>
              )}

              {importPreview && (
                <div className="mt-4 rounded-lg border border-stone-200 bg-stone-50 p-4 dark:border-stone-800 dark:bg-[#252320]">
                  <div className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                    Import Preview: {importPreview.fileName}
                  </div>
                  <ul className="mt-2 space-y-1 text-xs text-stone-600 dark:text-stone-300 tabular-nums">
                    <li>New materials to add: {importPreview.plan.newMaterials.length}</li>
                    <li>
                      Duplicate materials skipped: {importPreview.plan.skippedMaterials.length}
                    </li>
                    <li>New categories / units: {importPreview.plan.newCategories.length} / {importPreview.plan.newUnits.length}</li>
                    <li>New transactions to add: {importPreview.plan.newTransactions.length}</li>
                  </ul>
                  <div className="mt-3 flex gap-2">
                    <button
                      type="button"
                      disabled={importBusy}
                      onClick={() => void handleConfirmImport()}
                      className="rounded-lg bg-[#9A5B25] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#824B1D] disabled:opacity-60 cursor-pointer"
                    >
                      {importBusy ? 'Importing...' : 'Confirm Safe Import'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setImportPreview(null)}
                      className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:bg-[#1C1B19] dark:text-stone-300 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Profile Settings, Password Change & Account Deletion */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Profile Form */}
            <form
              onSubmit={handleSaveProfile}
              className="rounded-xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#1C1B19] lg:col-span-6"
            >
              <div className="flex items-center gap-2">
                <UserCheck className="h-4 w-4 text-[#9A5B25]" aria-hidden="true" />
                <h2 className="font-display text-base font-semibold text-stone-900 dark:text-stone-100">
                  Account Profile
                </h2>
              </div>

              <div className="mt-4 space-y-3.5">
                <div>
                  <label className="mb-1 block text-xs font-medium text-stone-700 dark:text-stone-300">
                    Account Name <span className="text-red-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 outline-none focus:border-[#9A5B25] dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-stone-700 dark:text-stone-300">
                    Workshop Name
                  </label>
                  <input
                    type="text"
                    maxLength={160}
                    value={workshopName}
                    onChange={(e) => setWorkshopName(e.target.value)}
                    placeholder="e.g., Oak & Grain Cabinetry"
                    className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 outline-none focus:border-[#9A5B25] dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-stone-700 dark:text-stone-300">
                    Profile Picture URL
                  </label>
                  <input
                    type="url"
                    maxLength={500}
                    value={photoURL}
                    onChange={(e) => setPhotoURL(e.target.value)}
                    placeholder="https://..."
                    className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 outline-none focus:border-[#9A5B25] dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
                  />
                </div>
              </div>

              <div className="mt-5">
                <button
                  type="submit"
                  disabled={authBusy}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#9A5B25] px-4 py-2 text-sm font-medium text-white hover:bg-[#824B1D] disabled:opacity-60 cursor-pointer"
                >
                  <Save className="h-4 w-4" aria-hidden="true" />
                  <span>Save Profile</span>
                </button>
              </div>
            </form>

            {/* Security: Change Password & Delete Account */}
            <div className="space-y-6 lg:col-span-6">
              {hasPasswordProvider && (
                <form
                  onSubmit={handleChangePassword}
                  className="rounded-xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#1C1B19]"
                >
                  <div className="flex items-center gap-2">
                    <KeyRound className="h-4 w-4 text-[#9A5B25]" aria-hidden="true" />
                    <h2 className="font-display text-base font-semibold text-stone-900 dark:text-stone-100">
                      Change Password
                    </h2>
                  </div>

                  {pwdFormError && (
                    <div className="mt-3 rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
                      {pwdFormError}
                    </div>
                  )}

                  <div className="mt-4 space-y-3">
                    <input
                      type="password"
                      value={currentPwd}
                      onChange={(e) => setCurrentPwd(e.target.value)}
                      placeholder="Current password"
                      autoComplete="current-password"
                      className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 outline-none focus:border-[#9A5B25] dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
                    />
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <input
                        type="password"
                        value={newPwd}
                        onChange={(e) => setNewPwd(e.target.value)}
                        placeholder="New password (min 6 chars)"
                        autoComplete="new-password"
                        className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 outline-none focus:border-[#9A5B25] dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
                      />
                      <input
                        type="password"
                        value={confirmNewPwd}
                        onChange={(e) => setConfirmNewPwd(e.target.value)}
                        placeholder="Confirm new password"
                        autoComplete="new-password"
                        className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 outline-none focus:border-[#9A5B25] dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
                      />
                    </div>
                  </div>

                  <div className="mt-4">
                    <button
                      type="submit"
                      disabled={authBusy}
                      className="rounded-lg border border-stone-300 bg-white px-4 py-2 text-xs font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-60 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-200 dark:hover:bg-stone-800 cursor-pointer"
                    >
                      Update Password
                    </button>
                  </div>
                </form>
              )}

              {/* Delete Account */}
              <div className="rounded-xl border border-red-200 bg-white p-6 dark:border-red-900/60 dark:bg-[#1C1B19]">
                <h2 className="font-display text-base font-semibold text-red-700 dark:text-red-400">
                  Delete Cloud Account
                </h2>
                <p className="mt-1 text-xs text-stone-600 dark:text-stone-400">
                  Permanently remove your TimberStock cloud account and erase all cloud inventory
                  records, transactions, and backups. Export a JSON copy first if needed.
                </p>

                {hasPasswordProvider && (
                  <div className="mt-3">
                    <input
                      type="password"
                      value={deletePassword}
                      onChange={(e) => setDeletePassword(e.target.value)}
                      placeholder="Enter current password to authorize deletion"
                      className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 outline-none focus:border-red-500 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
                    />
                  </div>
                )}

                <div className="mt-4">
                  <button
                    type="button"
                    disabled={authBusy}
                    onClick={() => setDeleteDialogOpen(true)}
                    className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-60 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Delete Account &amp; Cloud Data</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </>
      )}

      {/* Hidden JSON File Input for Signed-In and Signed-Out Import */}
      <input
        ref={fileInputRef}
        type="file"
        accept="application/json,.json"
        onChange={handleFileSelected}
        className="hidden"
      />

      {/* Also display import preview when signed out if file selected */}
      {!user && (importError || importPreview) && (
        <div className="rounded-xl border border-stone-200 bg-white p-5 dark:border-stone-800 dark:bg-[#1C1B19]">
          {importError && <p className="text-sm text-red-700 dark:text-red-400">{importError}</p>}
          {importPreview && (
            <div>
              <h3 className="font-display text-sm font-semibold text-stone-900 dark:text-stone-100">
                Local Import Preview: {importPreview.fileName}
              </h3>
              <p className="mt-1 text-xs text-stone-600 dark:text-stone-400 tabular-nums">
                {importPreview.plan.newMaterials.length} new materials,{' '}
                {importPreview.plan.newTransactions.length} new transactions (
                {importPreview.plan.skippedMaterials.length} duplicate materials skipped).
              </p>
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  disabled={importBusy}
                  onClick={() => void handleConfirmImport()}
                  className="rounded-lg bg-[#9A5B25] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#824B1D] cursor-pointer"
                >
                  {importBusy ? 'Importing...' : 'Confirm Safe Import'}
                </button>
                <button
                  type="button"
                  onClick={() => setImportPreview(null)}
                  className="rounded-lg border border-stone-300 bg-white px-3.5 py-1.5 text-xs font-medium text-stone-700 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-300 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Confirm Restore Dialog */}
      <ConfirmDialog
        isOpen={Boolean(restoreTarget)}
        title={
          restoreTarget?.mode === 'replace'
            ? 'Replace Cloud Workspace With Backup?'
            : 'Merge Backup Into Cloud Workspace?'
        }
        message={
          restoreTarget?.mode === 'replace'
            ? `This will replace your current cloud inventory with "${restoreTarget.backup.label}". A pre-restore safety snapshot of your current workspace will be created automatically first.`
            : `This will add any missing records from "${restoreTarget?.backup.label}" without overwriting existing materials or transactions. A pre-restore safety snapshot will be created automatically first.`
        }
        confirmLabel={
          restoreTarget?.mode === 'replace' ? 'Create Safety Backup & Replace' : 'Merge Backup'
        }
        tone={restoreTarget?.mode === 'replace' ? 'danger' : 'primary'}
        onCancel={() => setRestoreTarget(null)}
        onConfirm={() => {
          if (!restoreTarget) return;
          const target = restoreTarget;
          setRestoreTarget(null);
          void restoreFromBackup(target.backup.id, target.mode);
        }}
      />

      {/* Confirm Delete Account Dialog */}
      <ConfirmDialog
        isOpen={deleteDialogOpen}
        title="Permanently Delete Account?"
        message="This action cannot be undone. Your Firebase account and all cloud materials, transactions, categories, units, and backups will be permanently erased."
        confirmLabel="Delete Permanently"
        tone="danger"
        onCancel={() => setDeleteDialogOpen(false)}
        onConfirm={() => {
          setDeleteDialogOpen(false);
          void deleteAccount(deletePassword || undefined);
        }}
      />

      {/* Confirm Clear Pre-Migration Local Backup */}
      <ConfirmDialog
        isOpen={clearBackupConfirmOpen}
        title="Clear Pre-Migration Local Backup?"
        message="Your records have been verified in the cloud. Clearing this snapshot frees browser storage for the pre-migration archive."
        confirmLabel="Clear Local Snapshot"
        tone="warning"
        onCancel={() => setClearBackupConfirmOpen(false)}
        onConfirm={() => {
          setClearBackupConfirmOpen(false);
          clearPreMigrationBackup();
        }}
      />

      {/* Confirm Sign Out When Pending Offline Queue Exists */}
      <ConfirmDialog
        isOpen={logoutConfirmOpen}
        title="Sign Out With Unsynced Changes?"
        message={`You have ${pendingQueue.length} unsynchronized local change(s). Signing out will clear cached workshop records and pending queue items from this device. Sync Now before signing out if you want to keep them in the cloud.`}
        confirmLabel="Sign Out & Clear Cache"
        tone="danger"
        onCancel={() => setLogoutConfirmOpen(false)}
        onConfirm={() => {
          setLogoutConfirmOpen(false);
          void logout();
        }}
      />
    </div>
  );
};
