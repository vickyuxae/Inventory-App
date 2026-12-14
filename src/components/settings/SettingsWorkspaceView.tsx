import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Boxes,
  Building2,
  CheckCircle2,
  Clock,
  Cloud,
  DatabaseBackup,
  Download,
  FileSpreadsheet,
  FileText,
  Globe,
  HardDrive,
  Hash,
  Image as ImageIcon,
  KeyRound,
  Laptop,
  Lock,
  Monitor,
  Plus,
  RefreshCw,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Tablet,
  Trash2,
  Upload,
  UserCheck,
  UserCog,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useInventory } from '../../context/InventoryContext';
import { usePWA } from '../../context/PWAContext';
import { useSettings } from '../../context/SettingsContext';
import {
  formatCurrencyWithSettings,
  formatDateTimeWithSettings,
  formatDocumentSequence,
} from '../../services/formatting';
import { ImportMergePlan } from '../../services/syncValidation';
import {
  DocumentSeriesKey,
  GeneralAppSettings,
  InventoryExportBundle,
  SettingsSectionId,
  StockValuationMethod,
  TeamMember,
  TeamMemberRole,
  WorkshopSettings,
} from '../../types/inventory';
import { AccountCloudView } from '../account/AccountCloudView';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { PWAInstallButton } from '../pwa/PWAInstallButton';
import { PdfHeaderPreview } from './PdfHeaderPreview';

interface SettingsWorkspaceViewProps {
  activeSection: SettingsSectionId;
  onSelectSection: (section: SettingsSectionId) => void;
}

const CURRENCY_PRESETS = [
  { code: 'PKR', symbol: 'Rs.', label: 'PKR — Pakistani Rupee (Rs.)' },
  { code: 'USD', symbol: '$', label: 'USD — US Dollar ($)' },
  { code: 'EUR', symbol: '€', label: 'EUR — Euro (€)' },
  { code: 'GBP', symbol: '£', label: 'GBP — British Pound (£)' },
  { code: 'AED', symbol: 'AED', label: 'AED — UAE Dirham' },
  { code: 'SAR', symbol: 'SAR', label: 'SAR — Saudi Riyal' },
  { code: 'CAD', symbol: 'CA$', label: 'CAD — Canadian Dollar (CA$)' },
  { code: 'AUD', symbol: 'A$', label: 'AUD — Australian Dollar (A$)' },
];

const TIMEZONE_PRESETS = [
  'Asia/Karachi',
  'UTC',
  'Asia/Dubai',
  'Asia/Riyadh',
  'Europe/London',
  'Europe/Berlin',
  'America/New_York',
  'America/Chicago',
  'America/Los_Angeles',
  'Asia/Singapore',
  'Australia/Sydney',
];

const SERIES_ROWS: Array<{
  key: DocumentSeriesKey;
  label: string;
  prefixKey: keyof WorkshopSettings['numbering'];
  yearKey: keyof WorkshopSettings['numbering'];
  padKey: keyof WorkshopSettings['numbering'];
}> = [
  {
    key: 'material',
    label: 'Material Code',
    prefixKey: 'materialPrefix',
    yearKey: 'materialIncludeYear',
    padKey: 'materialPadding',
  },
  {
    key: 'purchaseOrder',
    label: 'Purchase Order (PO)',
    prefixKey: 'purchaseOrderPrefix',
    yearKey: 'purchaseOrderIncludeYear',
    padKey: 'purchaseOrderPadding',
  },
  {
    key: 'incoming',
    label: 'Incoming Stock Receipt',
    prefixKey: 'incomingPrefix',
    yearKey: 'incomingIncludeYear',
    padKey: 'incomingPadding',
  },
  {
    key: 'grn',
    label: 'Goods Received Note (GRN)',
    prefixKey: 'grnPrefix',
    yearKey: 'grnIncludeYear',
    padKey: 'grnPadding',
  },
  {
    key: 'usage',
    label: 'Daily Usage Voucher',
    prefixKey: 'usagePrefix',
    yearKey: 'usageIncludeYear',
    padKey: 'usagePadding',
  },
  {
    key: 'return',
    label: 'Material Return Voucher',
    prefixKey: 'returnPrefix',
    yearKey: 'returnIncludeYear',
    padKey: 'returnPadding',
  },
  {
    key: 'wastage',
    label: 'Wastage Report',
    prefixKey: 'wastagePrefix',
    yearKey: 'wastageIncludeYear',
    padKey: 'wastagePadding',
  },
  {
    key: 'adjustment',
    label: 'Stock Adjustment Voucher',
    prefixKey: 'adjustmentPrefix',
    yearKey: 'adjustmentIncludeYear',
    padKey: 'adjustmentPadding',
  },
];

export const SettingsWorkspaceView: React.FC<SettingsWorkspaceViewProps> = ({
  activeSection,
  onSelectSection,
}) => {
  const {
    user,
    profile,
    isVerified,
    authBusy,
    authError,
    authNotice,
    updateProfile,
    changePassword,
    clearAuthMessages,
  } = useAuth();

  const {
    units,
    materials,
    transactions,
    isOnline,
    pendingQueue,
    conflicts,
    syncStatus,
    lastSyncAt,
    cloudBackups,
    syncNow,
    createManualBackup,
    restoreFromBackup,
    exportInventoryJson,
    exportMaterialsData,
    exportTransactionsData,
    exportSuppliersData,
    previewImportJson,
    confirmImportBundle,
    restoreAllData,
    deleteAllData,
  } = useInventory();

  const {
    isInstalled,
    device,
    appVersion,
    buildTimestamp,
    latestVersionInfo,
    needRefresh,
    offlineReady,
    swReady,
    updateChecking,
    isUpdating,
    updateStatus,
    lastUpdateCheckAt,
    updateNotice,
    openInstallGuide,
    checkForUpdates,
    applyUpdate,
    clearAppCache,
    clearUpdateNotice,
  } = usePWA();

  const {
    workshopSettings,
    workshopBranding,
    teamMembers,
    lastBackupAt,
    canEditWorkshopSettings,
    settingsBusy,
    settingsError,
    settingsNotice,
    clearSettingsMessages,
    saveWorkshopSettings,
    uploadWorkshopLogo,
    removeWorkshopLogo,
    upsertTeamMember,
    deleteTeamMember,
  } = useSettings();

  // Draft copy of WorkshopSettings edited across sections 1, 3, 4, 5, 6
  const [draft, setDraft] = useState<WorkshopSettings>(workshopSettings);
  useEffect(() => {
    setDraft(workshopSettings);
  }, [workshopSettings]);

  // Logo upload ref & confirm dialog
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const [removeLogoConfirmOpen, setRemoveLogoConfirmOpen] = useState(false);

  // User Profile section state
  const [userFullName, setUserFullName] = useState(profile?.displayName ?? user?.displayName ?? '');
  const [userPhone, setUserPhone] = useState(profile?.phoneNumber ?? '');
  const [userPhoto, setUserPhoto] = useState(profile?.photoURL ?? user?.photoURL ?? '');
  const [userWorkshop, setUserWorkshop] = useState(
    profile?.workshopName ?? workshopSettings.profile.workshopName
  );
  const [currPwd, setCurrPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [pwdError, setPwdError] = useState<string | null>(null);

  useEffect(() => {
    setUserFullName(profile?.displayName ?? user?.displayName ?? '');
    setUserPhone(profile?.phoneNumber ?? '');
    setUserPhoto(profile?.photoURL ?? user?.photoURL ?? '');
    setUserWorkshop(profile?.workshopName ?? workshopSettings.profile.workshopName);
  }, [profile, user, workshopSettings.profile.workshopName]);

  // Team Management state
  const [editingMemberId, setEditingMemberId] = useState<string | null>(null);
  const [memberFormOpen, setMemberFormOpen] = useState(false);
  const [memberName, setMemberName] = useState('');
  const [memberEmail, setMemberEmail] = useState('');
  const [memberPhone, setMemberPhone] = useState('');
  const [memberRole, setMemberRole] = useState<TeamMemberRole>('operator');
  const [memberDept, setMemberDept] = useState('');
  const [memberStatus, setMemberStatus] = useState<'Active' | 'Inactive'>('Active');
  const [memberNotes, setMemberNotes] = useState('');
  const [memberFormErr, setMemberFormErr] = useState<string | null>(null);
  const [deleteMemberTarget, setDeleteMemberTarget] = useState<TeamMember | null>(null);

  // Backup & Restore section state
  const backupFileInputRef = useRef<HTMLInputElement | null>(null);
  const [restoreFilePreview, setRestoreFilePreview] = useState<{
    fileName: string;
    bundle: InventoryExportBundle;
    plan: ImportMergePlan;
  } | null>(null);
  const [restoreFileConfirmOpen, setRestoreFileConfirmOpen] = useState(false);
  const [restoreAllModalOpen, setRestoreAllModalOpen] = useState(false);
  const [restoreAllSource, setRestoreAllSource] = useState<'latest_backup' | 'default_dataset'>('default_dataset');
  const [restoreAllBusy, setRestoreAllBusy] = useState(false);
  const [deleteDataConfirmOpen, setDeleteDataConfirmOpen] = useState(false);
  const [deleteDataBusy, setDeleteDataBusy] = useState(false);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [restoreStatusMsg, setRestoreStatusMsg] = useState<string | null>(null);
  const [restoreBusy, setRestoreBusy] = useState(false);

  const sectionItems: Array<{
    id: SettingsSectionId;
    label: string;
    icon: React.FC<{ className?: string }>;
  }> = [
    { id: 'workshop-profile', label: 'Workshop Profile', icon: Building2 },
    { id: 'logo-branding', label: 'Logo & Branding', icon: ImageIcon },
    { id: 'pdf-settings', label: 'Document & PDF Settings', icon: FileText },
    { id: 'general-settings', label: 'General Settings', icon: Globe },
    { id: 'inventory-settings', label: 'Inventory Settings', icon: Boxes },
    { id: 'document-numbering', label: 'Document Numbering', icon: Hash },
    { id: 'user-profile', label: 'User Profile', icon: UserCheck },
    { id: 'user-management', label: 'User Management', icon: Users },
    { id: 'cloud-sync', label: 'Cloud & Synchronization', icon: Cloud },
    { id: 'backup-restore', label: 'Backup & Restore', icon: DatabaseBackup },
    { id: 'app-pwa', label: 'Install Application (PWA)', icon: Smartphone },
  ];

  const inputCls =
    'mt-1 w-full rounded-lg border border-stone-200 bg-white px-3 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus:border-[#9A5B25] focus:outline-none focus:ring-2 focus:ring-[#9A5B25]/15 disabled:cursor-not-allowed disabled:bg-stone-100 disabled:text-stone-500 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100 dark:placeholder:text-stone-500 dark:disabled:bg-[#161513]';

  const handleSaveDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    clearSettingsMessages();
    if (!draft.profile.workshopName.trim()) {
      return;
    }
    await saveWorkshopSettings(draft);
  };

  const handleLogoSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (logoInputRef.current) logoInputRef.current.value = '';
    if (!file) return;
    await uploadWorkshopLogo(file);
  };

  const handleSaveUserProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAuthMessages();
    if (!userFullName.trim()) return;
    await updateProfile({
      displayName: userFullName.trim(),
      workshopName: userWorkshop.trim(),
      phoneNumber: userPhone.trim(),
      photoURL: userPhoto.trim(),
    });
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdError(null);
    clearAuthMessages();
    if (!currPwd) {
      setPwdError('Please enter your current password.');
      return;
    }
    if (newPwd.length < 6) {
      setPwdError('New password must be at least 6 characters.');
      return;
    }
    if (newPwd !== confirmPwd) {
      setPwdError('New passwords do not match.');
      return;
    }
    const ok = await changePassword(currPwd, newPwd);
    if (ok) {
      setCurrPwd('');
      setNewPwd('');
      setConfirmPwd('');
    }
  };

  const openAddMemberForm = () => {
    setEditingMemberId(null);
    setMemberName('');
    setMemberEmail('');
    setMemberPhone('');
    setMemberRole('operator');
    setMemberDept('Millroom & Joinery');
    setMemberStatus('Active');
    setMemberNotes('');
    setMemberFormErr(null);
    setMemberFormOpen(true);
  };

  const openEditMemberForm = (m: TeamMember) => {
    setEditingMemberId(m.id);
    setMemberName(m.fullName);
    setMemberEmail(m.email);
    setMemberPhone(m.phoneNumber);
    setMemberRole(m.role);
    setMemberDept(m.department);
    setMemberStatus(m.status);
    setMemberNotes(m.notes);
    setMemberFormErr(null);
    setMemberFormOpen(true);
  };

  const handleSaveMember = async (e: React.FormEvent) => {
    e.preventDefault();
    setMemberFormErr(null);
    const res = await upsertTeamMember({
      ...(editingMemberId ? { id: editingMemberId } : {}),
      fullName: memberName,
      email: memberEmail,
      phoneNumber: memberPhone,
      role: memberRole,
      department: memberDept,
      status: memberStatus,
      notes: memberNotes,
    });
    if (!res.ok) {
      setMemberFormErr(res.error ?? 'Failed to save team member.');
      return;
    }
    setMemberFormOpen(false);
  };

  const handleBackupFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setRestoreError(null);
    setRestoreStatusMsg(null);
    setRestoreFilePreview(null);
    const file = e.target.files?.[0];
    if (backupFileInputRef.current) backupFileInputRef.current.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const preview = previewImportJson(text);
      if (!preview.ok || !preview.bundle || !preview.plan) {
        setRestoreError(preview.error ?? 'Invalid backup JSON file.');
        return;
      }
      setRestoreFilePreview({
        fileName: file.name,
        bundle: preview.bundle,
        plan: preview.plan,
      });
    } catch {
      setRestoreError('Unable to read the selected backup file.');
    }
  };

  const handleConfirmFileRestore = async () => {
    if (!restoreFilePreview) return;
    setRestoreBusy(true);
    setRestoreError(null);
    const res = await confirmImportBundle(restoreFilePreview.bundle);
    setRestoreBusy(false);
    setRestoreFileConfirmOpen(false);
    if (res.ok) {
      setRestoreFilePreview(null);
      setRestoreStatusMsg(res.summary ?? 'Backup restored safely.');
    } else {
      setRestoreError(res.error ?? 'Failed to restore backup.');
    }
  };

  const openRestoreAllModal = () => {
    setRestoreError(null);
    setRestoreStatusMsg(null);
    setRestoreAllSource(cloudBackups.length > 0 ? 'latest_backup' : 'default_dataset');
    setRestoreAllModalOpen(true);
  };

  const handleConfirmRestoreAllData = async () => {
    setRestoreAllBusy(true);
    setRestoreError(null);
    const res = await restoreAllData({ source: restoreAllSource });
    setRestoreAllBusy(false);
    setRestoreAllModalOpen(false);
    if (res.ok) {
      setRestoreStatusMsg(res.summary ?? 'All workshop data has been restored.');
    } else {
      setRestoreError(res.error ?? 'Failed to restore workshop data.');
    }
  };

  const handleConfirmDeleteAllData = async () => {
    setDeleteDataBusy(true);
    setRestoreError(null);
    const res = await deleteAllData();
    setDeleteDataBusy(false);
    setDeleteDataConfirmOpen(false);
    if (res.ok) {
      setRestoreStatusMsg('All workshop inventory data has been deleted.');
    } else {
      setRestoreError(res.error ?? 'Failed to delete workshop data.');
    }
  };

  const supplierCount = useMemo(() => {
    const s = new Set<string>();
    materials.forEach((m) => m.supplier.trim() && s.add(m.supplier.trim().toLowerCase()));
    return s.size;
  }, [materials]);

  const hasPasswordProvider = Boolean(user?.providerIds.includes('password'));

  const isAdminLockedSection =
    !canEditWorkshopSettings &&
    [
      'workshop-profile',
      'logo-branding',
      'pdf-settings',
      'general-settings',
      'inventory-settings',
      'document-numbering',
      'user-management',
    ].includes(activeSection);

  return (
    <div className="space-y-6">
      {/* Page Title */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-stone-900 dark:text-stone-100">
            Workshop Profile &amp; Settings
          </h1>
          <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
            Configure company identity, logo, PDF branding, currency, numbering rules, team roles, and backups.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs text-stone-500 dark:text-stone-400">
          <SlidersHorizontal className="h-3.5 w-3.5 text-[#9A5B25]" aria-hidden="true" />
          <span>{user && isVerified ? 'Synchronized with Cloud' : 'Saved Locally'}</span>
        </div>
      </div>

      {/* Global Alerts */}
      {(settingsError || authError) && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{settingsError || authError}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              clearSettingsMessages();
              clearAuthMessages();
            }}
            className="text-xs font-medium underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {(settingsNotice || authNotice || restoreStatusMsg) && (
        <div className="flex items-start justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300">
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{settingsNotice || authNotice || restoreStatusMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              clearSettingsMessages();
              clearAuthMessages();
              setRestoreStatusMsg(null);
            }}
            className="text-xs font-medium underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {isAdminLockedSection && (
        <div className="flex items-center gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-200">
          <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            You are viewing workshop settings with a <strong>{profile?.role}</strong> role. Only authorized administrators (Owner / Admin) can modify workshop-wide configuration.
          </span>
        </div>
      )}

      {/* 10-Section Responsive Settings Layout */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Settings Sidebar */}
        <aside className="lg:col-span-3">
          <nav
            aria-label="Settings sections"
            className="flex gap-1.5 overflow-x-auto rounded-xl border border-stone-200 bg-white p-2 dark:border-stone-800 dark:bg-[#1C1B19] lg:flex-col"
          >
            {sectionItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    clearSettingsMessages();
                    clearAuthMessages();
                    onSelectSection(item.id);
                  }}
                  aria-current={isActive ? 'page' : undefined}
                  className={`flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium transition-colors cursor-pointer lg:w-full lg:text-sm ${
                    isActive
                      ? 'bg-[#9A5B25] text-white'
                      : 'text-stone-600 hover:bg-stone-100 hover:text-stone-900 dark:text-stone-300 dark:hover:bg-stone-800 dark:hover:text-white'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="whitespace-nowrap">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Active Settings Content */}
        <div className="min-w-0 lg:col-span-9">
          {/* SECTION 1: WORKSHOP PROFILE */}
          {activeSection === 'workshop-profile' && (
            <form onSubmit={handleSaveDraft} className="space-y-6">
              {/* Basic Workshop Information */}
              <div className="rounded-xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#1C1B19]">
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-stone-200 pb-4 dark:border-stone-800">
                  <div>
                    <h2 className="font-display text-base font-semibold text-stone-900 dark:text-stone-100">
                      Basic Workshop Information
                    </h2>
                    <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
                      Official company identity applied across the application and generated documents.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSelectSection('logo-branding')}
                    className="inline-flex items-center gap-2 rounded-lg border border-stone-200 bg-stone-50 px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-100 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-200 cursor-pointer"
                  >
                    {workshopBranding.logoDataUrl ? (
                      <img
                        src={workshopBranding.logoDataUrl}
                        alt="Logo"
                        className="h-5 w-5 rounded object-contain"
                      />
                    ) : (
                      <ImageIcon className="h-3.5 w-3.5 text-[#9A5B25]" />
                    )}
                    <span>{workshopBranding.logoDataUrl ? 'Manage Logo' : 'Upload Logo'}</span>
                  </button>
                </div>

                <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                      Workshop / Company Name <span className="text-red-600">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      disabled={!canEditWorkshopSettings}
                      value={draft.profile.workshopName}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          profile: { ...prev.profile, workshopName: e.target.value },
                        }))
                      }
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                      Business Display Name
                    </label>
                    <input
                      type="text"
                      disabled={!canEditWorkshopSettings}
                      value={draft.profile.businessDisplayName}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          profile: { ...prev.profile, businessDisplayName: e.target.value },
                        }))
                      }
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                      Business Type
                    </label>
                    <input
                      type="text"
                      disabled={!canEditWorkshopSettings}
                      placeholder="e.g., Custom Furniture & Joinery"
                      value={draft.profile.businessType}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          profile: { ...prev.profile, businessType: e.target.value },
                        }))
                      }
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                      Established Year
                    </label>
                    <input
                      type="text"
                      disabled={!canEditWorkshopSettings}
                      placeholder="e.g., 2019"
                      value={draft.profile.establishedYear}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          profile: { ...prev.profile, establishedYear: e.target.value },
                        }))
                      }
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                      Workshop Registration Number
                    </label>
                    <input
                      type="text"
                      disabled={!canEditWorkshopSettings}
                      value={draft.profile.registrationNumber}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          profile: { ...prev.profile, registrationNumber: e.target.value },
                        }))
                      }
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                      Tax Registration Number (Optional)
                    </label>
                    <input
                      type="text"
                      disabled={!canEditWorkshopSettings}
                      placeholder="NTN / GST / VAT"
                      value={draft.profile.taxNumber}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          profile: { ...prev.profile, taxNumber: e.target.value },
                        }))
                      }
                      className={inputCls}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                      Workshop Description
                    </label>
                    <textarea
                      rows={2}
                      disabled={!canEditWorkshopSettings}
                      value={draft.profile.description}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          profile: { ...prev.profile, description: e.target.value },
                        }))
                      }
                      className={inputCls}
                    />
                  </div>
                </div>
              </div>

              {/* Contact Information */}
              <div className="rounded-xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#1C1B19]">
                <h2 className="font-display text-base font-semibold text-stone-900 dark:text-stone-100">
                  Contact Information
                </h2>
                <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <div>
                    <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                      Primary Phone Number
                    </label>
                    <input
                      type="tel"
                      disabled={!canEditWorkshopSettings}
                      value={draft.profile.primaryPhone}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          profile: { ...prev.profile, primaryPhone: e.target.value },
                        }))
                      }
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                      Secondary Phone Number
                    </label>
                    <input
                      type="tel"
                      disabled={!canEditWorkshopSettings}
                      value={draft.profile.secondaryPhone}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          profile: { ...prev.profile, secondaryPhone: e.target.value },
                        }))
                      }
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                      WhatsApp Number
                    </label>
                    <input
                      type="tel"
                      disabled={!canEditWorkshopSettings}
                      value={draft.profile.whatsappNumber}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          profile: { ...prev.profile, whatsappNumber: e.target.value },
                        }))
                      }
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                      Email Address
                    </label>
                    <input
                      type="email"
                      disabled={!canEditWorkshopSettings}
                      value={draft.profile.email}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          profile: { ...prev.profile, email: e.target.value },
                        }))
                      }
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                      Website
                    </label>
                    <input
                      type="url"
                      disabled={!canEditWorkshopSettings}
                      placeholder="https://..."
                      value={draft.profile.website}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          profile: { ...prev.profile, website: e.target.value },
                        }))
                      }
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                      Contact Person
                    </label>
                    <input
                      type="text"
                      disabled={!canEditWorkshopSettings}
                      value={draft.profile.contactPerson}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          profile: { ...prev.profile, contactPerson: e.target.value },
                        }))
                      }
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                      Manager Name
                    </label>
                    <input
                      type="text"
                      disabled={!canEditWorkshopSettings}
                      value={draft.profile.managerName}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          profile: { ...prev.profile, managerName: e.target.value },
                        }))
                      }
                      className={inputCls}
                    />
                  </div>
                </div>
              </div>

              {/* Workshop Address */}
              <div className="rounded-xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#1C1B19]">
                <h2 className="font-display text-base font-semibold text-stone-900 dark:text-stone-100">
                  Workshop Address
                </h2>
                <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <div className="sm:col-span-2 lg:col-span-3">
                    <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                      Complete Address
                    </label>
                    <input
                      type="text"
                      disabled={!canEditWorkshopSettings}
                      value={draft.profile.completeAddress}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          profile: { ...prev.profile, completeAddress: e.target.value },
                        }))
                      }
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                      Area / Sector
                    </label>
                    <input
                      type="text"
                      disabled={!canEditWorkshopSettings}
                      value={draft.profile.areaSector}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          profile: { ...prev.profile, areaSector: e.target.value },
                        }))
                      }
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                      City
                    </label>
                    <input
                      type="text"
                      disabled={!canEditWorkshopSettings}
                      value={draft.profile.city}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          profile: { ...prev.profile, city: e.target.value },
                        }))
                      }
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                      State / Province
                    </label>
                    <input
                      type="text"
                      disabled={!canEditWorkshopSettings}
                      value={draft.profile.stateProvince}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          profile: { ...prev.profile, stateProvince: e.target.value },
                        }))
                      }
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                      Country
                    </label>
                    <input
                      type="text"
                      disabled={!canEditWorkshopSettings}
                      value={draft.profile.country}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          profile: { ...prev.profile, country: e.target.value },
                        }))
                      }
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                      Postal Code
                    </label>
                    <input
                      type="text"
                      disabled={!canEditWorkshopSettings}
                      value={draft.profile.postalCode}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          profile: { ...prev.profile, postalCode: e.target.value },
                        }))
                      }
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                      Google Maps Location Link (Optional)
                    </label>
                    <input
                      type="url"
                      disabled={!canEditWorkshopSettings}
                      placeholder="https://maps.google.com/..."
                      value={draft.profile.googleMapsUrl}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          profile: { ...prev.profile, googleMapsUrl: e.target.value },
                        }))
                      }
                      className={inputCls}
                    />
                  </div>
                </div>

                <div className="mt-6 flex justify-end border-t border-stone-200 pt-4 dark:border-stone-800">
                  <button
                    type="submit"
                    disabled={!canEditWorkshopSettings || settingsBusy}
                    className="inline-flex items-center gap-2 rounded-lg bg-[#9A5B25] px-5 py-2 text-sm font-medium text-white hover:bg-[#824B1D] disabled:opacity-50 cursor-pointer"
                  >
                    <Save className="h-4 w-4" aria-hidden="true" />
                    <span>{settingsBusy ? 'Saving...' : 'Save Workshop Profile'}</span>
                  </button>
                </div>
              </div>
            </form>
          )}

          {/* SECTION 2: LOGO & BRANDING */}
          {activeSection === 'logo-branding' && (
            <div className="rounded-xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#1C1B19]">
              <h2 className="font-display text-base font-semibold text-stone-900 dark:text-stone-100">
                Workshop Logo Management
              </h2>
              <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
                Upload a PNG, JPG, JPEG, or WebP company logo (transparent PNGs preserved). Large images are automatically optimized and synchronized with your cloud workspace.
              </p>

              <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-12">
                {/* Preview Box with subtle transparency grid */}
                <div className="md:col-span-5">
                  <div
                    className="flex h-48 items-center justify-center rounded-xl border border-stone-200 p-4 dark:border-stone-700"
                    style={{
                      backgroundImage:
                        'linear-gradient(45deg, #f0efed 25%, transparent 25%), linear-gradient(-45deg, #f0efed 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #f0efed 75%), linear-gradient(-45deg, transparent 75%, #f0efed 75%)',
                      backgroundSize: '16px 16px',
                      backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0px',
                      backgroundColor: '#ffffff',
                    }}
                  >
                    {workshopBranding.logoDataUrl ? (
                      <img
                        src={workshopBranding.logoDataUrl}
                        alt="Workshop company logo"
                        className="max-h-36 max-w-full object-contain"
                      />
                    ) : (
                      <div className="text-center text-xs text-stone-500">
                        <ImageIcon className="mx-auto h-8 w-8 text-stone-400" aria-hidden="true" />
                        <p className="mt-2 font-medium text-stone-600">No Company Logo Uploaded</p>
                      </div>
                    )}
                  </div>
                </div>

                {/* Controls & Info */}
                <div className="flex flex-col justify-between space-y-4 md:col-span-7">
                  <div className="space-y-3 text-xs text-stone-600 dark:text-stone-300">
                    <div className="rounded-lg border border-stone-200 bg-stone-50 p-3.5 dark:border-stone-800 dark:bg-[#252320]">
                      <div className="font-medium text-stone-900 dark:text-stone-100">
                        Current Logo Specifications
                      </div>
                      <dl className="mt-2 grid grid-cols-2 gap-2">
                        <div>
                          <dt className="text-stone-500 dark:text-stone-400">Status</dt>
                          <dd className="font-medium text-stone-900 dark:text-stone-100">
                            {workshopBranding.logoDataUrl ? 'Active Logo' : 'Default Icon'}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-stone-500 dark:text-stone-400">Dimensions</dt>
                          <dd className="font-mono text-stone-900 dark:text-stone-100">
                            {workshopBranding.logoWidth > 0
                              ? `${workshopBranding.logoWidth} × ${workshopBranding.logoHeight} px`
                              : '—'}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-stone-500 dark:text-stone-400">Format</dt>
                          <dd className="font-mono text-stone-900 dark:text-stone-100">
                            {workshopBranding.logoMimeType || '—'}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-stone-500 dark:text-stone-400">Last Updated</dt>
                          <dd className="font-mono text-stone-900 dark:text-stone-100">
                            {workshopBranding.logoDataUrl
                              ? formatDateTimeWithSettings(
                                  workshopBranding.updatedAt,
                                  workshopSettings.general
                                )
                              : '—'}
                          </dd>
                        </div>
                      </dl>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      disabled={!canEditWorkshopSettings || settingsBusy}
                      onClick={() => logoInputRef.current?.click()}
                      className="inline-flex items-center gap-2 rounded-lg bg-[#9A5B25] px-4 py-2 text-sm font-medium text-white hover:bg-[#824B1D] disabled:opacity-50 cursor-pointer"
                    >
                      <Upload className="h-4 w-4" aria-hidden="true" />
                      <span>
                        {workshopBranding.logoDataUrl ? 'Change Company Logo' : 'Upload Company Logo'}
                      </span>
                    </button>

                    {workshopBranding.logoDataUrl && (
                      <button
                        type="button"
                        disabled={!canEditWorkshopSettings || settingsBusy}
                        onClick={() => setRemoveLogoConfirmOpen(true)}
                        className="inline-flex items-center gap-2 rounded-lg border border-red-300 bg-white px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50 dark:border-red-900/60 dark:bg-[#252320] dark:text-red-400 dark:hover:bg-red-950/30 cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                        <span>Remove Logo</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <input
                ref={logoInputRef}
                type="file"
                accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
                onChange={handleLogoSelected}
                className="hidden"
              />
            </div>
          )}

          {/* SECTION 3: DOCUMENT & PDF SETTINGS */}
          {activeSection === 'pdf-settings' && (
            <form onSubmit={handleSaveDraft} className="space-y-6">
              <div className="rounded-xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#1C1B19]">
                <h2 className="font-display text-base font-semibold text-stone-900 dark:text-stone-100">
                  PDF Branding &amp; Document Layout
                </h2>
                <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
                  Customize headers, colors, visibility toggles, watermarks, and approval signatures used on all 13 official workshop PDFs.
                </p>

                <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <div>
                    <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                      Logo Position
                    </label>
                    <select
                      disabled={!canEditWorkshopSettings}
                      value={draft.pdfBranding.logoPosition}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          pdfBranding: {
                            ...prev.pdfBranding,
                            logoPosition: e.target.value as 'left' | 'center' | 'right',
                          },
                        }))
                      }
                      className={inputCls}
                    >
                      <option value="left">Left Aligned</option>
                      <option value="center">Center Aligned</option>
                      <option value="right">Right Aligned</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                      Workshop Name Font Size ({draft.pdfBranding.workshopNameFontSize} pt)
                    </label>
                    <input
                      type="range"
                      min={12}
                      max={26}
                      disabled={!canEditWorkshopSettings}
                      value={draft.pdfBranding.workshopNameFontSize}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          pdfBranding: {
                            ...prev.pdfBranding,
                            workshopNameFontSize: Number(e.target.value),
                          },
                        }))
                      }
                      className="mt-3 w-full accent-[#9A5B25]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                      Optional Watermark Text
                    </label>
                    <input
                      type="text"
                      disabled={!canEditWorkshopSettings}
                      placeholder="e.g., WORKSHOP COPY or CONFIDENTIAL"
                      value={draft.pdfBranding.watermarkText}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          pdfBranding: { ...prev.pdfBranding, watermarkText: e.target.value },
                        }))
                      }
                      className={inputCls}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                      Header Background
                    </label>
                    <div className="mt-1 flex items-center gap-2">
                      <input
                        type="color"
                        disabled={!canEditWorkshopSettings}
                        value={draft.pdfBranding.headerBackground}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            pdfBranding: { ...prev.pdfBranding, headerBackground: e.target.value },
                          }))
                        }
                        className="h-9 w-12 cursor-pointer rounded border border-stone-300 bg-transparent p-0.5 dark:border-stone-700"
                      />
                      <input
                        type="text"
                        disabled={!canEditWorkshopSettings}
                        value={draft.pdfBranding.headerBackground}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            pdfBranding: { ...prev.pdfBranding, headerBackground: e.target.value },
                          }))
                        }
                        className={`${inputCls} mt-0 font-mono uppercase`}
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                      Header Text Color
                    </label>
                    <div className="mt-1 flex items-center gap-2">
                      <input
                        type="color"
                        disabled={!canEditWorkshopSettings}
                        value={draft.pdfBranding.headerTextColor}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            pdfBranding: { ...prev.pdfBranding, headerTextColor: e.target.value },
                          }))
                        }
                        className="h-9 w-12 cursor-pointer rounded border border-stone-300 bg-transparent p-0.5 dark:border-stone-700"
                      />
                      <input
                        type="text"
                        disabled={!canEditWorkshopSettings}
                        value={draft.pdfBranding.headerTextColor}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            pdfBranding: { ...prev.pdfBranding, headerTextColor: e.target.value },
                          }))
                        }
                        className={`${inputCls} mt-0 font-mono uppercase`}
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                      Accent Color
                    </label>
                    <div className="mt-1 flex items-center gap-2">
                      <input
                        type="color"
                        disabled={!canEditWorkshopSettings}
                        value={draft.pdfBranding.accentColor}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            pdfBranding: { ...prev.pdfBranding, accentColor: e.target.value },
                          }))
                        }
                        className="h-9 w-12 cursor-pointer rounded border border-stone-300 bg-transparent p-0.5 dark:border-stone-700"
                      />
                      <input
                        type="text"
                        disabled={!canEditWorkshopSettings}
                        value={draft.pdfBranding.accentColor}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            pdfBranding: { ...prev.pdfBranding, accentColor: e.target.value },
                          }))
                        }
                        className={`${inputCls} mt-0 font-mono uppercase`}
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                      Prepared By Signature Label
                    </label>
                    <input
                      type="text"
                      disabled={!canEditWorkshopSettings}
                      value={draft.pdfBranding.preparedByLabel}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          pdfBranding: { ...prev.pdfBranding, preparedByLabel: e.target.value },
                        }))
                      }
                      className={inputCls}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                      Approved By Signature Label
                    </label>
                    <input
                      type="text"
                      disabled={!canEditWorkshopSettings}
                      value={draft.pdfBranding.approvedByLabel}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          pdfBranding: { ...prev.pdfBranding, approvedByLabel: e.target.value },
                        }))
                      }
                      className={inputCls}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                      Footer Text
                    </label>
                    <input
                      type="text"
                      disabled={!canEditWorkshopSettings}
                      value={draft.pdfBranding.footerText}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          pdfBranding: { ...prev.pdfBranding, footerText: e.target.value },
                        }))
                      }
                      className={inputCls}
                    />
                  </div>
                </div>

                {/* Visibility Toggles */}
                <div className="mt-5 grid grid-cols-1 gap-3 border-t border-stone-200 pt-4 text-xs sm:grid-cols-2 lg:grid-cols-4 dark:border-stone-800">
                  {(
                    [
                      { key: 'showLogo', label: 'Show Company Logo' },
                      { key: 'showAddress', label: 'Show Full Address' },
                      { key: 'showContactInfo', label: 'Show Contact Info' },
                      { key: 'showTaxNumber', label: 'Show Tax / Reg. Number' },
                    ] as const
                  ).map((toggle) => (
                    <label
                      key={toggle.key}
                      className="flex items-center gap-2 font-medium text-stone-700 dark:text-stone-300 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        disabled={!canEditWorkshopSettings}
                        checked={draft.pdfBranding[toggle.key]}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            pdfBranding: {
                              ...prev.pdfBranding,
                              [toggle.key]: e.target.checked,
                            },
                          }))
                        }
                        className="h-4 w-4 rounded border-stone-300 accent-[#9A5B25]"
                      />
                      <span>{toggle.label}</span>
                    </label>
                  ))}
                </div>

                <div className="mt-6 flex justify-end border-t border-stone-200 pt-4 dark:border-stone-800">
                  <button
                    type="submit"
                    disabled={!canEditWorkshopSettings || settingsBusy}
                    className="inline-flex items-center gap-2 rounded-lg bg-[#9A5B25] px-5 py-2 text-sm font-medium text-white hover:bg-[#824B1D] disabled:opacity-50 cursor-pointer"
                  >
                    <Save className="h-4 w-4" aria-hidden="true" />
                    <span>{settingsBusy ? 'Saving...' : 'Save PDF Branding'}</span>
                  </button>
                </div>
              </div>

              {/* Live PDF Header Preview */}
              <PdfHeaderPreview settings={draft} branding={workshopBranding} />
            </form>
          )}

          {/* SECTION 4: GENERAL SETTINGS */}
          {activeSection === 'general-settings' && (
            <form onSubmit={handleSaveDraft} className="space-y-6">
              <div className="rounded-xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#1C1B19]">
                <h2 className="font-display text-base font-semibold text-stone-900 dark:text-stone-100">
                  Currency &amp; Regional Formatting
                </h2>
                <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
                  Controls currency, decimal precision, date formatting, and workshop calendar preferences across dashboards, tables, and PDFs.
                </p>

                <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <div>
                    <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                      Currency
                    </label>
                    <select
                      disabled={!canEditWorkshopSettings}
                      value={draft.general.currencyCode}
                      onChange={(e) => {
                        const preset = CURRENCY_PRESETS.find((c) => c.code === e.target.value);
                        setDraft((prev) => ({
                          ...prev,
                          general: {
                            ...prev.general,
                            currencyCode: e.target.value,
                            currencySymbol: preset ? preset.symbol : e.target.value,
                          },
                        }));
                      }}
                      className={inputCls}
                    >
                      {CURRENCY_PRESETS.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                      Currency Symbol
                    </label>
                    <input
                      type="text"
                      disabled={!canEditWorkshopSettings}
                      value={draft.general.currencySymbol}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          general: { ...prev.general, currencySymbol: e.target.value },
                        }))
                      }
                      className={inputCls}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                      Currency Display Format
                    </label>
                    <select
                      disabled={!canEditWorkshopSettings}
                      value={draft.general.currencyDisplayFormat}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          general: {
                            ...prev.general,
                            currencyDisplayFormat: e.target.value as GeneralAppSettings['currencyDisplayFormat'],
                          },
                        }))
                      }
                      className={inputCls}
                    >
                      <option value="symbol_before">Symbol Before (Rs. 1,250.00)</option>
                      <option value="symbol_after">Symbol After (1,250.00 Rs.)</option>
                      <option value="code_before">Currency Code First (PKR 1,250.00)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                      Decimal Places
                    </label>
                    <select
                      disabled={!canEditWorkshopSettings}
                      value={draft.general.decimalPlaces}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          general: {
                            ...prev.general,
                            decimalPlaces: Number(e.target.value) === 0 ? 0 : 2,
                          },
                        }))
                      }
                      className={inputCls}
                    >
                      <option value={2}>2 Decimal Places (e.g., 1,250.00)</option>
                      <option value={0}>0 Decimal Places (Whole Currency)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                      Date Format
                    </label>
                    <select
                      disabled={!canEditWorkshopSettings}
                      value={draft.general.dateFormat}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          general: {
                            ...prev.general,
                            dateFormat: e.target.value as GeneralAppSettings['dateFormat'],
                          },
                        }))
                      }
                      className={inputCls}
                    >
                      <option value="DD MMM YYYY">DD MMM YYYY (08 Dec 2026)</option>
                      <option value="YYYY-MM-DD">YYYY-MM-DD (2026-12-08)</option>
                      <option value="DD/MM/YYYY">DD/MM/YYYY (08/12/2026)</option>
                      <option value="MM/DD/YYYY">MM/DD/YYYY (12/08/2026)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                      Time Format
                    </label>
                    <select
                      disabled={!canEditWorkshopSettings}
                      value={draft.general.timeFormat}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          general: {
                            ...prev.general,
                            timeFormat: e.target.value as '12h' | '24h',
                          },
                        }))
                      }
                      className={inputCls}
                    >
                      <option value="12h">12-Hour (AM / PM)</option>
                      <option value="24h">24-Hour Clock</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                      Timezone
                    </label>
                    <select
                      disabled={!canEditWorkshopSettings}
                      value={draft.general.timeZone}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          general: { ...prev.general, timeZone: e.target.value },
                        }))
                      }
                      className={inputCls}
                    >
                      {TIMEZONE_PRESETS.map((tz) => (
                        <option key={tz} value={tz}>
                          {tz}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                      Week Start Day
                    </label>
                    <select
                      disabled={!canEditWorkshopSettings}
                      value={draft.general.weekStartDay}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          general: {
                            ...prev.general,
                            weekStartDay: e.target.value as GeneralAppSettings['weekStartDay'],
                          },
                        }))
                      }
                      className={inputCls}
                    >
                      <option value="Monday">Monday</option>
                      <option value="Saturday">Saturday</option>
                      <option value="Sunday">Sunday</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                      Financial Year Start (MM-DD)
                    </label>
                    <input
                      type="text"
                      disabled={!canEditWorkshopSettings}
                      placeholder="07-01"
                      value={draft.general.financialYearStart}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          general: { ...prev.general, financialYearStart: e.target.value },
                        }))
                      }
                      className={`${inputCls} font-mono`}
                    />
                  </div>
                </div>

                {/* Live Formatting Sample */}
                <div className="mt-5 flex flex-wrap items-center justify-between gap-4 rounded-lg border border-stone-200 bg-stone-50 px-4 py-3 text-xs dark:border-stone-800 dark:bg-[#252320]">
                  <div>
                    <span className="text-stone-500 dark:text-stone-400">Sample Currency: </span>
                    <strong className="font-mono text-stone-900 dark:text-stone-100">
                      {formatCurrencyWithSettings(12450.5, draft.general)}
                    </strong>
                  </div>
                  <div>
                    <span className="text-stone-500 dark:text-stone-400">Sample Timestamp: </span>
                    <strong className="font-mono text-stone-900 dark:text-stone-100">
                      {formatDateTimeWithSettings(new Date().toISOString(), draft.general)}
                    </strong>
                  </div>
                </div>

                <div className="mt-6 flex justify-end border-t border-stone-200 pt-4 dark:border-stone-800">
                  <button
                    type="submit"
                    disabled={!canEditWorkshopSettings || settingsBusy}
                    className="inline-flex items-center gap-2 rounded-lg bg-[#9A5B25] px-5 py-2 text-sm font-medium text-white hover:bg-[#824B1D] disabled:opacity-50 cursor-pointer"
                  >
                    <Save className="h-4 w-4" aria-hidden="true" />
                    <span>{settingsBusy ? 'Saving...' : 'Save General Settings'}</span>
                  </button>
                </div>
              </div>
            </form>
          )}

          {/* SECTION 5: INVENTORY SETTINGS */}
          {activeSection === 'inventory-settings' && (
            <form onSubmit={handleSaveDraft} className="rounded-xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#1C1B19]">
              <h2 className="font-display text-base font-semibold text-stone-900 dark:text-stone-100">
                Inventory Preferences &amp; Stock Control
              </h2>
              <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
                Configure default units, valuation method, reorder alert thresholds, and negative stock safeguards.
              </p>

              <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                    Default Stock Unit
                  </label>
                  <select
                    disabled={!canEditWorkshopSettings}
                    value={draft.inventoryPrefs.defaultUnitId}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        inventoryPrefs: { ...prev.inventoryPrefs, defaultUnitId: e.target.value },
                      }))
                    }
                    className={inputCls}
                  >
                    {units.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.code} ({u.name})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                    Stock Valuation Method
                  </label>
                  <select
                    disabled={!canEditWorkshopSettings}
                    value={draft.inventoryPrefs.stockValuationMethod}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        inventoryPrefs: {
                          ...prev.inventoryPrefs,
                          stockValuationMethod: e.target.value as StockValuationMethod,
                        },
                      }))
                    }
                    className={inputCls}
                  >
                    <option value="Weighted Average">Weighted Average</option>
                    <option value="FIFO">First-In, First-Out (FIFO)</option>
                    <option value="Standard Cost">Standard Purchase Cost</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                    Default Minimum Stock Alert
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    disabled={!canEditWorkshopSettings}
                    value={draft.inventoryPrefs.defaultMinimumStockAlert}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        inventoryPrefs: {
                          ...prev.inventoryPrefs,
                          defaultMinimumStockAlert: Math.max(0, Number(e.target.value) || 0),
                        },
                      }))
                    }
                    className={`${inputCls} font-mono`}
                  />
                </div>
              </div>

              <div className="mt-5 space-y-3 border-t border-stone-200 pt-4 dark:border-stone-800">
                <label className="flex items-start gap-3 rounded-lg border border-stone-200 p-3.5 dark:border-stone-800 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!canEditWorkshopSettings}
                    checked={draft.inventoryPrefs.allowNegativeStock}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        inventoryPrefs: {
                          ...prev.inventoryPrefs,
                          allowNegativeStock: e.target.checked,
                        },
                      }))
                    }
                    className="mt-0.5 h-4 w-4 rounded border-stone-300 accent-[#9A5B25]"
                  />
                  <div>
                    <div className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                      Allow Negative Stock (Disabled by Default)
                    </div>
                    <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
                      When unchecked, usage, wastage, and supplier return transactions cannot exceed available stock.
                    </p>
                  </div>
                </label>

                <label className="flex items-start gap-3 rounded-lg border border-stone-200 p-3.5 dark:border-stone-800 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!canEditWorkshopSettings}
                    checked={draft.inventoryPrefs.autoStockCalculation}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        inventoryPrefs: {
                          ...prev.inventoryPrefs,
                          autoStockCalculation: e.target.checked,
                        },
                      }))
                    }
                    className="mt-0.5 h-4 w-4 rounded border-stone-300 accent-[#9A5B25]"
                  />
                  <div>
                    <div className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                      Automatic Stock Calculation
                    </div>
                    <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
                      Automatically recompute stock balances and inventory valuation whenever incoming, usage, return, wastage, or adjustment transactions are saved.
                    </p>
                  </div>
                </label>
              </div>

              <div className="mt-6 flex justify-end border-t border-stone-200 pt-4 dark:border-stone-800">
                <button
                  type="submit"
                  disabled={!canEditWorkshopSettings || settingsBusy}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#9A5B25] px-5 py-2 text-sm font-medium text-white hover:bg-[#824B1D] disabled:opacity-50 cursor-pointer"
                >
                  <Save className="h-4 w-4" aria-hidden="true" />
                  <span>{settingsBusy ? 'Saving...' : 'Save Inventory Preferences'}</span>
                </button>
              </div>
            </form>
          )}

          {/* SECTION 6: DOCUMENT NUMBERING */}
          {activeSection === 'document-numbering' && (
            <form onSubmit={handleSaveDraft} className="rounded-xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#1C1B19]">
              <h2 className="font-display text-base font-semibold text-stone-900 dark:text-stone-100">
                Document Numbering Rules
              </h2>
              <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
                Configure prefixes, year tokens, and zero-padding for material codes, vouchers, receipts, and reports. When cloud storage is active, sequences increment atomically.
              </p>

              <div className="mt-5 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-stone-200 text-stone-500 dark:border-stone-800 dark:text-stone-400">
                      <th className="py-2.5 pr-4 font-semibold">Document Type</th>
                      <th className="py-2.5 pr-4 font-semibold">Prefix</th>
                      <th className="py-2.5 pr-4 font-semibold">Include Year</th>
                      <th className="py-2.5 pr-4 font-semibold">Zero Padding</th>
                      <th className="py-2.5 font-semibold">Preview</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-200 dark:divide-stone-800">
                    {SERIES_ROWS.map((row) => {
                      const prefixVal = String(draft.numbering[row.prefixKey]);
                      const includeYearVal = Boolean(draft.numbering[row.yearKey]);
                      const paddingVal = Number(draft.numbering[row.padKey]);
                      return (
                        <tr key={row.key}>
                          <td className="py-3 pr-4 font-medium text-stone-900 dark:text-stone-100">
                            {row.label}
                          </td>
                          <td className="py-3 pr-4">
                            <input
                              type="text"
                              maxLength={12}
                              disabled={!canEditWorkshopSettings}
                              value={prefixVal}
                              onChange={(e) =>
                                setDraft((prev) => ({
                                  ...prev,
                                  numbering: {
                                    ...prev.numbering,
                                    [row.prefixKey]: e.target.value.toUpperCase(),
                                  },
                                }))
                              }
                              className="w-24 rounded-md border border-stone-300 bg-white px-2.5 py-1.5 font-mono text-xs uppercase text-stone-900 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
                            />
                          </td>
                          <td className="py-3 pr-4">
                            <input
                              type="checkbox"
                              disabled={!canEditWorkshopSettings}
                              checked={includeYearVal}
                              onChange={(e) =>
                                setDraft((prev) => ({
                                  ...prev,
                                  numbering: {
                                    ...prev.numbering,
                                    [row.yearKey]: e.target.checked,
                                  },
                                }))
                              }
                              className="h-4 w-4 rounded border-stone-300 accent-[#9A5B25]"
                            />
                          </td>
                          <td className="py-3 pr-4">
                            <select
                              disabled={!canEditWorkshopSettings}
                              value={paddingVal}
                              onChange={(e) =>
                                setDraft((prev) => ({
                                  ...prev,
                                  numbering: {
                                    ...prev.numbering,
                                    [row.padKey]: Number(e.target.value),
                                  },
                                }))
                              }
                              className="rounded-md border border-stone-300 bg-white px-2 py-1.5 font-mono text-xs text-stone-900 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
                            >
                              {[3, 4, 5, 6].map((n) => (
                                <option key={n} value={n}>
                                  {n} digits
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-3 font-mono font-semibold text-[#9A5B25] dark:text-amber-400">
                            {formatDocumentSequence(draft.numbering, row.key, 1)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="mt-6 flex justify-end border-t border-stone-200 pt-4 dark:border-stone-800">
                <button
                  type="submit"
                  disabled={!canEditWorkshopSettings || settingsBusy}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#9A5B25] px-5 py-2 text-sm font-medium text-white hover:bg-[#824B1D] disabled:opacity-50 cursor-pointer"
                >
                  <Save className="h-4 w-4" aria-hidden="true" />
                  <span>{settingsBusy ? 'Saving...' : 'Save Numbering Rules'}</span>
                </button>
              </div>
            </form>
          )}

          {/* SECTION 7: USER PROFILE */}
          {activeSection === 'user-profile' && (
            <div className="space-y-6">
              {!user ? (
                <div className="rounded-xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#1C1B19]">
                  <h2 className="font-display text-base font-semibold text-stone-900 dark:text-stone-100">
                    User Account Profile
                  </h2>
                  <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
                    You are currently using local workshop mode. Sign in or create an account in Cloud &amp; Synchronization to edit your cloud user profile and security credentials.
                  </p>
                  <button
                    type="button"
                    onClick={() => onSelectSection('cloud-sync')}
                    className="mt-4 inline-flex items-center gap-2 rounded-lg bg-[#9A5B25] px-4 py-2 text-xs font-medium text-white hover:bg-[#824B1D] cursor-pointer"
                  >
                    <Cloud className="h-4 w-4" />
                    <span>Go to Cloud Account Sign-In</span>
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                  <form
                    onSubmit={handleSaveUserProfile}
                    className="rounded-xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#1C1B19] lg:col-span-7"
                  >
                    <div className="flex items-center gap-3 border-b border-stone-200 pb-4 dark:border-stone-800">
                      {userPhoto ? (
                        <img
                          src={userPhoto}
                          alt={userFullName}
                          className="h-12 w-12 rounded-xl border border-stone-200 object-cover dark:border-stone-700"
                        />
                      ) : (
                        <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#9A5B25] font-display text-base font-bold text-white">
                          {(userFullName || user.email || 'WS').slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div>
                        <h2 className="font-display text-base font-semibold text-stone-900 dark:text-stone-100">
                          User Profile Details
                        </h2>
                        <div className="text-xs text-stone-500 dark:text-stone-400">
                          Role: <span className="font-semibold uppercase text-[#9A5B25] dark:text-amber-400">{profile?.role ?? 'owner'}</span> · Last Login:{' '}
                          {formatDateTimeWithSettings(
                            profile?.lastLoginAt || user.lastSignInTime || '',
                            workshopSettings.general
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div>
                        <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                          Full Name <span className="text-red-600">*</span>
                        </label>
                        <input
                          type="text"
                          required
                          value={userFullName}
                          onChange={(e) => setUserFullName(e.target.value)}
                          className={inputCls}
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                          Email Address
                        </label>
                        <input
                          type="email"
                          readOnly
                          disabled
                          value={user.email ?? ''}
                          className={inputCls}
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                          Phone Number
                        </label>
                        <input
                          type="tel"
                          placeholder="+92 300 0000000"
                          value={userPhone}
                          onChange={(e) => setUserPhone(e.target.value)}
                          className={inputCls}
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                          Assigned Role
                        </label>
                        <input
                          type="text"
                          readOnly
                          disabled
                          value={(profile?.role ?? 'owner').toUpperCase()}
                          className={inputCls}
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                          Profile Picture URL
                        </label>
                        <input
                          type="url"
                          placeholder="https://..."
                          value={userPhoto}
                          onChange={(e) => setUserPhoto(e.target.value)}
                          className={inputCls}
                        />
                      </div>
                    </div>

                    <div className="mt-5 flex justify-end">
                      <button
                        type="submit"
                        disabled={authBusy}
                        className="inline-flex items-center gap-2 rounded-lg bg-[#9A5B25] px-4 py-2 text-sm font-medium text-white hover:bg-[#824B1D] disabled:opacity-50 cursor-pointer"
                      >
                        <Save className="h-4 w-4" />
                        <span>Save User Profile</span>
                      </button>
                    </div>
                  </form>

                  <div className="space-y-6 lg:col-span-5">
                    <div className="rounded-xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#1C1B19]">
                      <div className="flex items-center gap-2">
                        <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                        <h3 className="font-display text-sm font-semibold text-stone-900 dark:text-stone-100">
                          Account Security Status
                        </h3>
                      </div>
                      <dl className="mt-3 space-y-2 text-xs">
                        <div className="flex justify-between">
                          <dt className="text-stone-500 dark:text-stone-400">Email Verification</dt>
                          <dd className="font-medium text-stone-900 dark:text-stone-100">
                            {isVerified ? 'Verified' : 'Pending Verification'}
                          </dd>
                        </div>
                        <div className="flex justify-between">
                          <dt className="text-stone-500 dark:text-stone-400">Sign-In Method</dt>
                          <dd className="font-mono text-stone-900 dark:text-stone-100">
                            {user.providerIds.join(', ')}
                          </dd>
                        </div>
                        <div className="flex justify-between">
                          <dt className="text-stone-500 dark:text-stone-400">Last Sign-In</dt>
                          <dd className="font-mono text-stone-900 dark:text-stone-100">
                            {formatDateTimeWithSettings(
                              profile?.lastLoginAt || user.lastSignInTime || '',
                              workshopSettings.general
                            )}
                          </dd>
                        </div>
                      </dl>
                    </div>

                    {hasPasswordProvider && (
                      <form
                        onSubmit={handlePasswordSubmit}
                        className="rounded-xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#1C1B19]"
                      >
                        <div className="flex items-center gap-2">
                          <KeyRound className="h-4 w-4 text-[#9A5B25]" />
                          <h3 className="font-display text-sm font-semibold text-stone-900 dark:text-stone-100">
                            Change Password
                          </h3>
                        </div>
                        {pwdError && (
                          <div className="mt-3 rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
                            {pwdError}
                          </div>
                        )}
                        <div className="mt-3 space-y-2.5">
                          <input
                            type="password"
                            placeholder="Current password"
                            value={currPwd}
                            onChange={(e) => setCurrPwd(e.target.value)}
                            className={inputCls}
                          />
                          <input
                            type="password"
                            placeholder="New password (min 6 chars)"
                            value={newPwd}
                            onChange={(e) => setNewPwd(e.target.value)}
                            className={inputCls}
                          />
                          <input
                            type="password"
                            placeholder="Confirm new password"
                            value={confirmPwd}
                            onChange={(e) => setConfirmPwd(e.target.value)}
                            className={inputCls}
                          />
                        </div>
                        <button
                          type="submit"
                          disabled={authBusy}
                          className="mt-4 rounded-lg border border-stone-300 bg-white px-4 py-2 text-xs font-medium text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-200 cursor-pointer"
                        >
                          Update Password
                        </button>
                      </form>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* SECTION 8: USER MANAGEMENT */}
          {activeSection === 'user-management' && (
            <div className="space-y-6">
              <div className="rounded-xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#1C1B19]">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-base font-semibold text-stone-900 dark:text-stone-100">
                      Workshop Team &amp; Role Management
                    </h2>
                    <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
                      Manage workshop operators, storekeepers, managers, and administrators authorized for document sign-offs and operations.
                    </p>
                  </div>
                  {canEditWorkshopSettings && (
                    <button
                      type="button"
                      onClick={openAddMemberForm}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#9A5B25] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#824B1D] cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Add Team Member</span>
                    </button>
                  )}
                </div>

                {memberFormOpen && canEditWorkshopSettings && (
                  <form
                    onSubmit={handleSaveMember}
                    className="mt-5 rounded-xl border border-stone-200 bg-stone-50 p-4 dark:border-stone-700 dark:bg-[#252320]"
                  >
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                        {editingMemberId ? 'Edit Team Member' : 'Add Team Member'}
                      </h3>
                    </div>
                    {memberFormErr && (
                      <div className="mt-2 rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
                        {memberFormErr}
                      </div>
                    )}
                    <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      <div>
                        <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                          Full Name <span className="text-red-600">*</span>
                        </label>
                        <input
                          type="text"
                          required
                          value={memberName}
                          onChange={(e) => setMemberName(e.target.value)}
                          className={inputCls}
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                          Email
                        </label>
                        <input
                          type="email"
                          value={memberEmail}
                          onChange={(e) => setMemberEmail(e.target.value)}
                          className={inputCls}
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                          Phone Number
                        </label>
                        <input
                          type="tel"
                          value={memberPhone}
                          onChange={(e) => setMemberPhone(e.target.value)}
                          className={inputCls}
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                          Role
                        </label>
                        <select
                          value={memberRole}
                          onChange={(e) => setMemberRole(e.target.value as TeamMemberRole)}
                          className={inputCls}
                        >
                          <option value="admin">Administrator</option>
                          <option value="manager">Workshop Manager</option>
                          <option value="operator">Store / Bench Operator</option>
                          <option value="viewer">Viewer (Read-Only)</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                          Department / Station
                        </label>
                        <input
                          type="text"
                          value={memberDept}
                          onChange={(e) => setMemberDept(e.target.value)}
                          className={inputCls}
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                          Status
                        </label>
                        <select
                          value={memberStatus}
                          onChange={(e) => setMemberStatus(e.target.value as 'Active' | 'Inactive')}
                          className={inputCls}
                        >
                          <option value="Active">Active</option>
                          <option value="Inactive">Inactive</option>
                        </select>
                      </div>
                      <div className="sm:col-span-2 lg:col-span-3">
                        <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                          Notes
                        </label>
                        <input
                          type="text"
                          value={memberNotes}
                          onChange={(e) => setMemberNotes(e.target.value)}
                          className={inputCls}
                        />
                      </div>
                    </div>
                    <div className="mt-4 flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setMemberFormOpen(false)}
                        className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 dark:border-stone-700 dark:bg-[#1C1B19] dark:text-stone-300 cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="rounded-lg bg-[#9A5B25] px-4 py-1.5 text-xs font-medium text-white hover:bg-[#824B1D] cursor-pointer"
                      >
                        Save Member
                      </button>
                    </div>
                  </form>
                )}

                <div className="mt-5 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-stone-200 text-stone-500 dark:border-stone-800 dark:text-stone-400">
                        <th className="py-2.5 pr-4 font-semibold">Team Member</th>
                        <th className="py-2.5 pr-4 font-semibold">Contact</th>
                        <th className="py-2.5 pr-4 font-semibold">Role</th>
                        <th className="py-2.5 pr-4 font-semibold">Department</th>
                        <th className="py-2.5 pr-4 font-semibold">Status</th>
                        {canEditWorkshopSettings && (
                          <th className="py-2.5 text-right font-semibold">Actions</th>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-200 dark:divide-stone-800">
                      {teamMembers.map((m) => (
                        <tr key={m.id}>
                          <td className="py-3 pr-4">
                            <div className="font-medium text-stone-900 dark:text-stone-100">
                              {m.fullName}
                            </div>
                            {m.notes && (
                              <div className="text-[11px] text-stone-500 dark:text-stone-400">
                                {m.notes}
                              </div>
                            )}
                          </td>
                          <td className="py-3 pr-4 text-stone-600 dark:text-stone-300">
                            <div>{m.email || '—'}</div>
                            {m.phoneNumber && <div className="font-mono text-[11px]">{m.phoneNumber}</div>}
                          </td>
                          <td className="py-3 pr-4">
                            <span className="inline-flex items-center gap-1 font-medium capitalize text-stone-800 dark:text-stone-200">
                              <UserCog className="h-3.5 w-3.5 text-[#9A5B25]" aria-hidden="true" />
                              {m.role}
                            </span>
                          </td>
                          <td className="py-3 pr-4 text-stone-600 dark:text-stone-300">
                            {m.department || '—'}
                          </td>
                          <td className="py-3 pr-4">
                            <span
                              className={`inline-flex items-center gap-1.5 font-medium ${
                                m.status === 'Active'
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-stone-500 dark:text-stone-400'
                              }`}
                            >
                              {m.status === 'Active' ? (
                                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                              ) : (
                                <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                              )}
                              <span>{m.status}</span>
                            </span>
                          </td>
                          {canEditWorkshopSettings && (
                            <td className="py-3 text-right">
                              <div className="inline-flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => openEditMemberForm(m)}
                                  className="text-xs font-medium text-[#9A5B25] hover:underline dark:text-amber-400 cursor-pointer"
                                >
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeleteMemberTarget(m)}
                                  className="text-xs font-medium text-red-600 hover:underline dark:text-red-400 cursor-pointer"
                                >
                                  Remove
                                </button>
                              </div>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* SECTION 9: CLOUD & SYNCHRONIZATION */}
          {activeSection === 'cloud-sync' && <AccountCloudView />}

          {/* SECTION 10: BACKUP & RESTORE */}
          {activeSection === 'backup-restore' && (
            <div className="space-y-6">
              {/* Status Strip */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="rounded-xl border border-stone-200 bg-white p-5 dark:border-stone-800 dark:bg-[#1C1B19]">
                  <div className="text-xs font-medium text-stone-500 dark:text-stone-400">
                    Last Backup Date
                  </div>
                  <div className="mt-1.5 font-mono text-sm font-semibold text-stone-900 dark:text-stone-100">
                    {lastBackupAt
                      ? formatDateTimeWithSettings(lastBackupAt, workshopSettings.general)
                      : cloudBackups[0]
                      ? formatDateTimeWithSettings(cloudBackups[0].createdAt, workshopSettings.general)
                      : 'Not backed up yet'}
                  </div>
                </div>
                <div className="rounded-xl border border-stone-200 bg-white p-5 dark:border-stone-800 dark:bg-[#1C1B19]">
                  <div className="text-xs font-medium text-stone-500 dark:text-stone-400">
                    Cloud Sync Status
                  </div>
                  <div className="mt-1.5 text-sm font-semibold capitalize text-stone-900 dark:text-stone-100">
                    {syncStatus === 'synced'
                      ? 'Synchronized'
                      : syncStatus === 'disconnected'
                      ? 'Local Only'
                      : syncStatus}
                  </div>
                  {lastSyncAt && (
                    <div className="mt-0.5 text-[11px] text-stone-500 dark:text-stone-400">
                      Synced {formatDateTimeWithSettings(lastSyncAt, workshopSettings.general)}
                    </div>
                  )}
                </div>
                <div className="rounded-xl border border-stone-200 bg-white p-5 dark:border-stone-800 dark:bg-[#1C1B19]">
                  <div className="text-xs font-medium text-stone-500 dark:text-stone-400">
                    Workshop Dataset Summary
                  </div>
                  <div className="mt-1.5 font-mono text-xs font-semibold text-stone-900 dark:text-stone-100 tabular-nums">
                    {materials.length} materials · {transactions.length} transactions · {supplierCount} suppliers
                  </div>
                </div>
              </div>

              {/* Complete Workshop Data Backup & Restore */}
              <div className="rounded-xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#1C1B19]">
                <h2 className="font-display text-base font-semibold text-stone-900 dark:text-stone-100">
                  Complete Workshop Backup &amp; Restore
                </h2>
                <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
                  Export your entire workshop database (inventory, transactions, workshop profile, PDF branding, logo, and team roles) or restore safely from a backup file.
                </p>

                <div className="mt-4 flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={exportInventoryJson}
                    className="inline-flex items-center gap-2 rounded-lg bg-[#9A5B25] px-4 py-2 text-xs font-medium text-white hover:bg-[#824B1D] cursor-pointer"
                  >
                    <Download className="h-4 w-4" aria-hidden="true" />
                    <span>Export Complete Workshop Data (.json)</span>
                  </button>

                  <button
                    type="button"
                    onClick={exportInventoryJson}
                    className="inline-flex items-center gap-2 rounded-lg border border-stone-300 bg-white px-4 py-2 text-xs font-medium text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-200 dark:hover:bg-stone-800 cursor-pointer"
                  >
                    <DatabaseBackup className="h-4 w-4" aria-hidden="true" />
                    <span>Download Database Backup</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => backupFileInputRef.current?.click()}
                    className="inline-flex items-center gap-2 rounded-lg border border-stone-300 bg-white px-4 py-2 text-xs font-medium text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-200 dark:hover:bg-stone-800 cursor-pointer"
                  >
                    <Upload className="h-4 w-4" aria-hidden="true" />
                    <span>Restore Backup (.json)</span>
                  </button>

                  {user && isVerified && (
                    <button
                      type="button"
                      onClick={() =>
                        void createManualBackup(
                          `Full Backup (${new Date().toLocaleDateString('en-US')})`
                        )
                      }
                      className="inline-flex items-center gap-2 rounded-lg border border-stone-300 bg-white px-4 py-2 text-xs font-medium text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-200 dark:hover:bg-stone-800 cursor-pointer"
                    >
                      <Cloud className="h-4 w-4 text-[#9A5B25]" aria-hidden="true" />
                      <span>Save Cloud Snapshot</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={openRestoreAllModal}
                    className="inline-flex items-center gap-2 rounded-lg border border-[#9A5B25]/40 bg-[#9A5B25]/10 px-4 py-2 text-xs font-semibold text-[#9A5B25] hover:bg-[#9A5B25]/20 dark:border-[#D49152]/40 dark:bg-[#9A5B25]/15 dark:text-[#E5A96F] cursor-pointer"
                  >
                    <RefreshCw className="h-4 w-4" aria-hidden="true" />
                    <span>Restore All Data</span>
                  </button>
                </div>

                {restoreError && (
                  <div className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
                    {restoreError}
                  </div>
                )}

                {restoreFilePreview && (
                  <div className="mt-4 rounded-lg border border-stone-200 bg-stone-50 p-4 dark:border-stone-700 dark:bg-[#252320]">
                    <div className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                      Backup Preview: {restoreFilePreview.fileName}
                    </div>
                    <ul className="mt-2 space-y-1 text-xs text-stone-600 dark:text-stone-300">
                      <li>New materials to restore: {restoreFilePreview.plan.newMaterials.length}</li>
                      <li>New transactions to restore: {restoreFilePreview.plan.newTransactions.length}</li>
                      <li>
                        Includes workshop settings:{' '}
                        {restoreFilePreview.bundle.workshopSettings ? 'Yes' : 'No'}
                      </li>
                    </ul>
                    <div className="mt-3 flex gap-2">
                      <button
                        type="button"
                        onClick={() => setRestoreFileConfirmOpen(true)}
                        className="rounded-lg bg-[#9A5B25] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#824B1D] cursor-pointer"
                      >
                        Restore Selected Backup
                      </button>
                      <button
                        type="button"
                        onClick={() => setRestoreFilePreview(null)}
                        className="rounded-lg border border-stone-300 bg-white px-3.5 py-1.5 text-xs font-medium text-stone-700 dark:border-stone-700 dark:bg-[#1C1B19] dark:text-stone-300 cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

                {/* Cloud Backups quick restore list */}
                {cloudBackups.length > 0 && (
                  <div className="mt-6 border-t border-stone-200 pt-4 dark:border-stone-800">
                    <h3 className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                      Recent Cloud Snapshots
                    </h3>
                    <div className="mt-2 divide-y divide-stone-200 dark:divide-stone-800">
                      {cloudBackups.slice(0, 5).map((b) => (
                        <div key={b.id} className="flex items-center justify-between py-2.5 text-xs">
                          <div>
                            <div className="font-medium text-stone-900 dark:text-stone-100">
                              {b.label}
                            </div>
                            <div className="text-stone-500 dark:text-stone-400">
                              {formatDateTimeWithSettings(b.createdAt, workshopSettings.general)} ·{' '}
                              {b.summaryCounts.materials} materials
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => void restoreFromBackup(b.id, 'merge')}
                            className="rounded-md border border-stone-300 bg-white px-2.5 py-1 text-xs font-medium text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-200 cursor-pointer"
                          >
                            Restore (Merge)
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <input
                  ref={backupFileInputRef}
                  type="file"
                  accept="application/json,.json"
                  onChange={handleBackupFileSelected}
                  className="hidden"
                />
              </div>

              {/* Selective Exports (Materials, Stock Transactions, Suppliers) */}
              <div className="rounded-xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#1C1B19]">
                <h2 className="font-display text-base font-semibold text-stone-900 dark:text-stone-100">
                  Selective Dataset Exports (CSV &amp; JSON)
                </h2>
                <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
                  <div className="rounded-lg border border-stone-200 p-4 dark:border-stone-800">
                    <div className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                      Export Materials
                    </div>
                    <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
                      {materials.length} catalog records with pricing and dimensions.
                    </p>
                    <div className="mt-3 flex gap-2">
                      <button
                        type="button"
                        onClick={() => exportMaterialsData('csv')}
                        className="inline-flex items-center gap-1.5 rounded-md border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-200 cursor-pointer"
                      >
                        <FileSpreadsheet className="h-3.5 w-3.5" />
                        CSV
                      </button>
                      <button
                        type="button"
                        onClick={() => exportMaterialsData('json')}
                        className="inline-flex items-center gap-1.5 rounded-md border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-200 cursor-pointer"
                      >
                        <Download className="h-3.5 w-3.5" />
                        JSON
                      </button>
                    </div>
                  </div>

                  <div className="rounded-lg border border-stone-200 p-4 dark:border-stone-800">
                    <div className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                      Export Stock Transactions
                    </div>
                    <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
                      {transactions.length} ledger entries with document numbers.
                    </p>
                    <div className="mt-3 flex gap-2">
                      <button
                        type="button"
                        onClick={() => exportTransactionsData('csv')}
                        className="inline-flex items-center gap-1.5 rounded-md border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-200 cursor-pointer"
                      >
                        <FileSpreadsheet className="h-3.5 w-3.5" />
                        CSV
                      </button>
                      <button
                        type="button"
                        onClick={() => exportTransactionsData('json')}
                        className="inline-flex items-center gap-1.5 rounded-md border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-200 cursor-pointer"
                      >
                        <Download className="h-3.5 w-3.5" />
                        JSON
                      </button>
                    </div>
                  </div>

                  <div className="rounded-lg border border-stone-200 p-4 dark:border-stone-800">
                    <div className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                      Export Suppliers
                    </div>
                    <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
                      {supplierCount} active workshop vendors &amp; stock values.
                    </p>
                    <div className="mt-3 flex gap-2">
                      <button
                        type="button"
                        onClick={() => exportSuppliersData('csv')}
                        className="inline-flex items-center gap-1.5 rounded-md border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-200 cursor-pointer"
                      >
                        <FileSpreadsheet className="h-3.5 w-3.5" />
                        CSV
                      </button>
                      <button
                        type="button"
                        onClick={() => exportSuppliersData('json')}
                        className="inline-flex items-center gap-1.5 rounded-md border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-200 cursor-pointer"
                      >
                        <Download className="h-3.5 w-3.5" />
                        JSON
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Restore All Data & Delete All Data (Danger Zone) */}
              <div className="rounded-xl border border-red-200 bg-white p-6 dark:border-red-900/50 dark:bg-[#1C1B19]">
                <h2 className="font-display text-base font-semibold text-stone-900 dark:text-stone-100">
                  Data Recovery &amp; Danger Zone
                </h2>
                <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
                  Restore your full workshop dataset or permanently delete all inventory records from this device{user && isVerified ? ' and cloud workspace' : ''}.
                </p>

                <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className="flex flex-col justify-between rounded-lg border border-stone-200 p-4 dark:border-stone-800">
                    <div>
                      <div className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                        Restore All Data
                      </div>
                      <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
                        {cloudBackups.length > 0
                          ? 'Restore your complete inventory, categories, units, and transactions from your latest cloud snapshot or reset to the default workshop catalog.'
                          : 'Restore all default workshop categories, measurement units, sample materials, transactions, and settings.'}
                      </p>
                    </div>
                    <div className="mt-4">
                      <button
                        type="button"
                        onClick={openRestoreAllModal}
                        disabled={restoreAllBusy || deleteDataBusy}
                        className="inline-flex items-center gap-2 rounded-lg bg-[#9A5B25] px-4 py-2 text-xs font-medium text-white hover:bg-[#824B1D] disabled:opacity-50 cursor-pointer"
                      >
                        <RefreshCw className="h-4 w-4" aria-hidden="true" />
                        <span>Restore All Data</span>
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-col justify-between rounded-lg border border-red-200 bg-red-50/50 p-4 dark:border-red-900/60 dark:bg-red-950/20">
                    <div>
                      <div className="text-sm font-semibold text-red-700 dark:text-red-400">
                        Delete All Workshop Data
                      </div>
                      <p className="mt-1 text-xs text-red-600/90 dark:text-red-300/80">
                        Permanently removes all materials, categories, units, transactions, purchase orders, suppliers, and activity logs. Your login account stays intact.
                      </p>
                    </div>
                    <div className="mt-4">
                      <button
                        type="button"
                        onClick={() => {
                          setRestoreError(null);
                          setDeleteDataConfirmOpen(true);
                        }}
                        disabled={deleteDataBusy || restoreAllBusy}
                        className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-50 cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                        <span>Delete Data</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* SECTION 11: APPLICATION & PWA INSTALLATION */}
          {activeSection === 'app-pwa' && (
            <div className="space-y-6">
              {/* Installation Status & Actions */}
              <div className="rounded-xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#1C1B19]">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-stone-200 pb-4 dark:border-stone-800">
                  <div>
                    <h2 className="font-display text-base font-semibold text-stone-900 dark:text-stone-100">
                      Install Application &amp; Standalone Mode
                    </h2>
                    <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
                      Install Furniture Workshop Inventory as a dedicated desktop or mobile app with offline caching and home screen shortcuts.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <PWAInstallButton variant="settings" showInstalledStatus />
                    <button
                      type="button"
                      onClick={openInstallGuide}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-xs font-medium text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-200 cursor-pointer"
                    >
                      <Smartphone className="h-3.5 w-3.5 text-[#9A5B25]" />
                      <span>Install Guide</span>
                    </button>
                  </div>
                </div>

                <dl className="mt-4 grid grid-cols-1 gap-4 text-xs sm:grid-cols-2 lg:grid-cols-4">
                  <div className="rounded-lg border border-stone-200 bg-stone-50/70 p-3 dark:border-stone-800 dark:bg-[#171614]">
                    <dt className="text-stone-500 dark:text-stone-400">Installation Status</dt>
                    <dd className="mt-1 flex items-center gap-1.5 font-semibold text-stone-900 dark:text-stone-100">
                      {isInstalled ? (
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                      ) : (
                        <Clock className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                      )}
                      <span>{isInstalled ? 'Installed (Standalone)' : 'Web Browser Mode'}</span>
                    </dd>
                  </div>
                  <div className="rounded-lg border border-stone-200 bg-stone-50/70 p-3 dark:border-stone-800 dark:bg-[#171614]">
                    <dt className="text-stone-500 dark:text-stone-400">Application Version</dt>
                    <dd className="mt-1 font-mono font-semibold text-stone-900 dark:text-stone-100">
                      v{appVersion}
                    </dd>
                  </div>
                  <div className="rounded-lg border border-stone-200 bg-stone-50/70 p-3 dark:border-stone-800 dark:bg-[#171614]">
                    <dt className="text-stone-500 dark:text-stone-400">Offline Service Worker</dt>
                    <dd className="mt-1 font-medium text-stone-900 dark:text-stone-100">
                      {swReady ? (offlineReady ? 'Ready (Offline Cached)' : 'Active') : 'Browser Fallback'}
                    </dd>
                  </div>
                  <div className="rounded-lg border border-stone-200 bg-stone-50/70 p-3 dark:border-stone-800 dark:bg-[#171614]">
                    <dt className="text-stone-500 dark:text-stone-400">Build Timestamp</dt>
                    <dd className="mt-1 font-mono text-stone-700 dark:text-stone-300 truncate">
                      {buildTimestamp ? formatDateTimeWithSettings(buildTimestamp, workshopSettings.general) : 'Production Build'}
                    </dd>
                  </div>
                </dl>
              </div>

              {/* Updates & Cache Management */}
              <div className="rounded-xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#1C1B19]">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-stone-200 pb-4 dark:border-stone-800">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-display text-base font-semibold text-stone-900 dark:text-stone-100">
                        Application Updates &amp; Asset Cache
                      </h2>
                      <span
                        className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-mono text-[10px] font-semibold ${
                          needRefresh || updateStatus === 'available'
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : updateStatus === 'checking' || isUpdating
                            ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                            : 'bg-stone-100 text-stone-600 dark:bg-stone-800 dark:text-stone-300'
                        }`}
                      >
                        {isUpdating
                          ? 'Updating...'
                          : updateChecking
                          ? 'Checking...'
                          : needRefresh || updateStatus === 'available'
                          ? 'Update Available'
                          : updateStatus === 'up-to-date'
                          ? 'Up to Date'
                          : `v${appVersion}`}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
                      Check for new workshop app releases or clear cached interface assets. Clearing asset cache never deletes local inventory or pending offline transactions.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {needRefresh && (
                      <button
                        type="button"
                        disabled={isUpdating}
                        onClick={() => void applyUpdate()}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
                      >
                        <RefreshCw className={`h-3.5 w-3.5 ${isUpdating ? 'animate-spin' : ''}`} />
                        <span>{isUpdating ? 'Updating...' : 'Update Now'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={updateChecking || isUpdating}
                      onClick={() => void checkForUpdates()}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#9A5B25] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#824B1D] disabled:opacity-60 cursor-pointer"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${updateChecking ? 'animate-spin' : ''}`} />
                      <span>{updateChecking ? 'Checking...' : 'Check for Updates'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={isUpdating}
                      onClick={() => void clearAppCache()}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-xs font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-50 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-200 cursor-pointer"
                    >
                      <HardDrive className="h-3.5 w-3.5 text-stone-500" />
                      <span>Clear Asset Cache</span>
                    </button>
                  </div>
                </div>

                {updateNotice && (
                  <div className="mt-4 flex items-center justify-between gap-3 rounded-lg border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-xs text-stone-800 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-200">
                    <span>{updateNotice}</span>
                    <button
                      type="button"
                      onClick={clearUpdateNotice}
                      className="text-xs font-medium underline cursor-pointer shrink-0"
                    >
                      Dismiss
                    </button>
                  </div>
                )}

                <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-1 text-xs text-stone-500 dark:text-stone-400">
                  {lastUpdateCheckAt && (
                    <span>
                      Last checked:{' '}
                      <span className="font-mono">
                        {formatDateTimeWithSettings(lastUpdateCheckAt, workshopSettings.general)}
                      </span>
                    </span>
                  )}
                  {latestVersionInfo && (
                    <span>
                      Latest server build:{' '}
                      <span className="font-mono">
                        v{latestVersionInfo.version} (
                        {formatDateTimeWithSettings(latestVersionInfo.buildTimestamp, workshopSettings.general)})
                      </span>
                    </span>
                  )}
                </div>
              </div>

              {/* Device Info & Offline Queue Summary */}
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                <div className="rounded-xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#1C1B19]">
                  <h3 className="font-display text-sm font-semibold text-stone-900 dark:text-stone-100">
                    Device &amp; Browser Environment
                  </h3>
                  <dl className="mt-3 space-y-2.5 text-xs">
                    <div className="flex items-center justify-between border-b border-stone-100 pb-2 dark:border-stone-800">
                      <dt className="text-stone-500 dark:text-stone-400">Operating System</dt>
                      <dd className="font-medium text-stone-900 dark:text-stone-100">{device.osLabel}</dd>
                    </div>
                    <div className="flex items-center justify-between border-b border-stone-100 pb-2 dark:border-stone-800">
                      <dt className="text-stone-500 dark:text-stone-400">Browser Engine</dt>
                      <dd className="font-medium text-stone-900 dark:text-stone-100">{device.browserLabel}</dd>
                    </div>
                    <div className="flex items-center justify-between border-b border-stone-100 pb-2 dark:border-stone-800">
                      <dt className="text-stone-500 dark:text-stone-400">Form Factor &amp; Display</dt>
                      <dd className="font-mono text-stone-900 dark:text-stone-100">
                        {device.deviceType} · {device.screenInfo}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between">
                      <dt className="text-stone-500 dark:text-stone-400">Transport Security</dt>
                      <dd className="font-mono text-stone-900 dark:text-stone-100">
                        {device.protocol === 'https:' ? 'HTTPS Encrypted' : device.protocol}
                      </dd>
                    </div>
                  </dl>
                </div>

                <div className="rounded-xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#1C1B19]">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-sm font-semibold text-stone-900 dark:text-stone-100">
                      Offline Queue &amp; Sync Health
                    </h3>
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-700 dark:text-stone-300">
                      {isOnline ? (
                        <Wifi className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <WifiOff className="h-3.5 w-3.5 text-amber-600" />
                      )}
                      {isOnline ? 'Online' : 'Offline Mode'}
                    </span>
                  </div>
                  <dl className="mt-3 space-y-2.5 text-xs">
                    <div className="flex items-center justify-between border-b border-stone-100 pb-2 dark:border-stone-800">
                      <dt className="text-stone-500 dark:text-stone-400">Pending Local Operations</dt>
                      <dd className="font-mono font-semibold text-stone-900 dark:text-stone-100">
                        {pendingQueue.length}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between border-b border-stone-100 pb-2 dark:border-stone-800">
                      <dt className="text-stone-500 dark:text-stone-400">Sync Conflicts</dt>
                      <dd className={`font-mono font-semibold ${conflicts.length > 0 ? 'text-red-600 dark:text-red-400' : 'text-stone-900 dark:text-stone-100'}`}>
                        {conflicts.length}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between">
                      <dt className="text-stone-500 dark:text-stone-400">Last Successful Sync</dt>
                      <dd className="font-mono text-stone-700 dark:text-stone-300">
                        {lastSyncAt ? formatDateTimeWithSettings(lastSyncAt, workshopSettings.general) : 'Not yet synced'}
                      </dd>
                    </div>
                  </dl>
                  <div className="mt-4 flex flex-wrap gap-2">
                    {user && isVerified && isOnline && (
                      <button
                        type="button"
                        onClick={() => void syncNow()}
                        disabled={syncStatus === 'syncing'}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#9A5B25] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#824B1D] disabled:opacity-60 cursor-pointer"
                      >
                        <RefreshCw className={`h-3.5 w-3.5 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`} />
                        <span>Sync Now</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onSelectSection('cloud-sync')}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-200 cursor-pointer"
                    >
                      <Cloud className="h-3.5 w-3.5 text-[#9A5B25]" />
                      <span>Open Cloud &amp; Sync</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Platform Installation Guides */}
              <div className="rounded-xl border border-stone-200 bg-white p-6 dark:border-stone-800 dark:bg-[#1C1B19]">
                <h2 className="font-display text-base font-semibold text-stone-900 dark:text-stone-100">
                  Device Installation Instructions
                </h2>
                <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
                  <div className="rounded-lg border border-stone-200 p-4 dark:border-stone-800">
                    <div className="flex items-center gap-2 text-sm font-semibold text-stone-900 dark:text-stone-100">
                      <Monitor className="h-4 w-4 text-[#9A5B25]" />
                      <span>Windows 10 &amp; 11 (Chrome / Edge)</span>
                    </div>
                    <ol className="mt-2.5 list-decimal space-y-1.5 pl-4 text-xs text-stone-600 dark:text-stone-300">
                      <li>Open the workshop URL in Google Chrome or Microsoft Edge.</li>
                      <li>Click <strong>Install App</strong> in this screen or the address bar install icon.</li>
                      <li>Confirm <strong>Install</strong> to launch as a standalone desktop window with shortcut.</li>
                    </ol>
                  </div>

                  <div className="rounded-lg border border-stone-200 p-4 dark:border-stone-800">
                    <div className="flex items-center gap-2 text-sm font-semibold text-stone-900 dark:text-stone-100">
                      <Tablet className="h-4 w-4 text-[#9A5B25]" />
                      <span>Android Phone &amp; Tablet</span>
                    </div>
                    <ol className="mt-2.5 list-decimal space-y-1.5 pl-4 text-xs text-stone-600 dark:text-stone-300">
                      <li>Open in Chrome or Microsoft Edge on your Android device.</li>
                      <li>Tap <strong>Install App</strong> or open the browser menu (⋮).</li>
                      <li>Select <strong>Install app</strong> / <strong>Add to Home screen</strong>.</li>
                    </ol>
                  </div>

                  <div className="rounded-lg border border-stone-200 p-4 dark:border-stone-800">
                    <div className="flex items-center gap-2 text-sm font-semibold text-stone-900 dark:text-stone-100">
                      <Laptop className="h-4 w-4 text-[#9A5B25]" />
                      <span>iPhone &amp; iPad (Safari)</span>
                    </div>
                    <ol className="mt-2.5 list-decimal space-y-1.5 pl-4 text-xs text-stone-600 dark:text-stone-300">
                      <li>Open the application in <strong>Safari</strong>.</li>
                      <li>Tap <strong>Share</strong> (square with upward arrow).</li>
                      <li>Select <strong>Add to Home Screen</strong>.</li>
                      <li>Confirm the application name (<strong>Workshop Inventory</strong>).</li>
                      <li>Tap <strong>Add</strong> to install on your home screen.</li>
                    </ol>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Confirmation Modals */}
      <ConfirmDialog
        isOpen={removeLogoConfirmOpen}
        title="Remove Company Logo?"
        message="This will remove the uploaded logo from your workshop header, settings, and future PDF documents."
        confirmLabel="Remove Logo"
        tone="danger"
        onCancel={() => setRemoveLogoConfirmOpen(false)}
        onConfirm={() => {
          setRemoveLogoConfirmOpen(false);
          void removeWorkshopLogo();
        }}
      />

      <ConfirmDialog
        isOpen={Boolean(deleteMemberTarget)}
        title="Remove Team Member?"
        message={`Remove ${deleteMemberTarget?.fullName ?? 'this team member'} from your workshop directory?`}
        confirmLabel="Remove Member"
        tone="danger"
        onCancel={() => setDeleteMemberTarget(null)}
        onConfirm={() => {
          const id = deleteMemberTarget?.id;
          setDeleteMemberTarget(null);
          if (id) void deleteTeamMember(id);
        }}
      />

      <ConfirmDialog
        isOpen={restoreFileConfirmOpen}
        title="Confirm Backup Restore?"
        message="Non-duplicate records from the selected backup file will be merged safely into your workshop without overwriting existing items."
        confirmLabel={restoreBusy ? 'Restoring...' : 'Restore Backup'}
        tone="warning"
        busy={restoreBusy}
        onCancel={() => setRestoreFileConfirmOpen(false)}
        onConfirm={() => void handleConfirmFileRestore()}
      />

      {restoreAllModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="restore-all-dialog-title"
        >
          <div className="w-full max-w-md rounded-xl border border-stone-200 bg-white p-6 shadow-xl dark:border-stone-800 dark:bg-[#1C1B19]">
            <h3
              id="restore-all-dialog-title"
              className="text-base font-semibold text-stone-900 dark:text-stone-100"
            >
              Restore All Workshop Data?
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-stone-600 dark:text-stone-300">
              {cloudBackups.length > 0
                ? 'Choose which full dataset to restore across your workshop inventory and connected devices. Current inventory records will be replaced cleanly.'
                : 'This will restore all default workshop categories, measurement units, sample materials, stock transactions, document counters, and default settings.'}
            </p>

            {cloudBackups.length > 0 && (
              <div className="mt-4 space-y-2.5">
                <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-stone-200 p-3 text-xs hover:bg-stone-50 dark:border-stone-700 dark:hover:bg-[#252320]">
                  <input
                    type="radio"
                    name="restore-all-source"
                    checked={restoreAllSource === 'latest_backup'}
                    onChange={() => setRestoreAllSource('latest_backup')}
                    className="mt-0.5 accent-[#9A5B25]"
                  />
                  <div>
                    <div className="font-semibold text-stone-900 dark:text-stone-100">
                      Latest Cloud Snapshot ({cloudBackups[0].label})
                    </div>
                    <div className="mt-0.5 text-stone-500 dark:text-stone-400">
                      {formatDateTimeWithSettings(
                        cloudBackups[0].createdAt,
                        workshopSettings.general
                      )}{' '}
                      · {cloudBackups[0].summaryCounts.materials} materials ·{' '}
                      {cloudBackups[0].summaryCounts.transactions} transactions
                    </div>
                  </div>
                </label>

                <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-stone-200 p-3 text-xs hover:bg-stone-50 dark:border-stone-700 dark:hover:bg-[#252320]">
                  <input
                    type="radio"
                    name="restore-all-source"
                    checked={restoreAllSource === 'default_dataset'}
                    onChange={() => setRestoreAllSource('default_dataset')}
                    className="mt-0.5 accent-[#9A5B25]"
                  />
                  <div>
                    <div className="font-semibold text-stone-900 dark:text-stone-100">
                      Default Workshop Starter Dataset
                    </div>
                    <div className="mt-0.5 text-stone-500 dark:text-stone-400">
                      Restores 8 categories, 17 units, 9 sample materials, 7 transactions, and default settings.
                    </div>
                  </div>
                </label>
              </div>
            )}

            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setRestoreAllModalOpen(false)}
                disabled={restoreAllBusy}
                className="rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-50 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-200 dark:hover:bg-stone-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmRestoreAllData()}
                disabled={restoreAllBusy}
                className="rounded-lg bg-[#9A5B25] px-4 py-2 text-sm font-medium text-white hover:bg-[#824B1D] disabled:opacity-50 cursor-pointer"
              >
                {restoreAllBusy ? 'Restoring...' : 'Restore All Data'}
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        isOpen={deleteDataConfirmOpen}
        title="Delete All Workshop Data?"
        message={`This will permanently delete all materials, categories, units, stock transactions, purchase orders, suppliers, and activity logs from this device${
          user && isVerified ? ' and your synchronized cloud workspace' : ''
        }. This action cannot be undone unless you restore from a backup.`}
        confirmLabel={deleteDataBusy ? 'Deleting...' : 'Delete'}
        cancelLabel="Cancel"
        tone="danger"
        confirmDelaySeconds={3}
        busy={deleteDataBusy}
        onCancel={() => {
          if (!deleteDataBusy) setDeleteDataConfirmOpen(false);
        }}
        onConfirm={() => void handleConfirmDeleteAllData()}
      />
    </div>
  );
};
