import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  Check,
  FileSpreadsheet,
  Hammer,
  Package,
  Pencil,
  Plus,
  Printer,
  Search,
  Trash2,
  User,
  UserPlus,
  Wrench,
  X,
} from 'lucide-react';
import { useInventory } from '../../context/InventoryContext';
import { useSettings } from '../../context/SettingsContext';
import {
  generateNextMaterialCode,
  getMaterialAliasSubtitle,
  getMaterialSearchAliases,
  isDeliverySheetCategory,
  isDeliverySheetMaterial,
} from '../../services/materialClassification';
import {
  formatCurrency,
  formatNumber,
  formatRelativeDate,
  generateNextProjectCode,
} from '../../services/storage';
import {
  Craftsman,
  CraftsmanMaterialLog,
  CraftsmanProject,
  CraftsmanStatus,
  CraftsmanWorkStatus,
} from '../../types/inventory';
import { SearchableSelect, SearchableSelectOption } from '../common/SearchableSelect';

function todayYmd(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getCraftsmanStatusBadgeClass(status: CraftsmanStatus): string {
  return status === 'Active'
    ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900/60'
    : 'bg-stone-100 text-stone-600 border-stone-200 dark:bg-stone-800 dark:text-stone-400 dark:border-stone-700';
}

export function getWorkStatusBadgeClass(status: CraftsmanWorkStatus): string {
  switch (status) {
    case 'In Progress':
      return 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900/60';
    case 'Completed':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900/60';
    case 'On Hold':
      return 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/40 dark:text-red-300 dark:border-red-900/60';
    case 'Planned':
    default:
      return 'bg-stone-100 text-stone-700 border-stone-200 dark:bg-stone-800 dark:text-stone-300 dark:border-stone-700';
  }
}

const SPECIALTY_SUGGESTIONS = [
  'Cabinet Maker',
  'Master Joiner',
  'Wood Framer',
  'Finisher & Polisher',
  'Wood Carver',
  'Upholsterer',
  'Site Installer',
];

// ---------------------------------------------------------------------------
// 1. Add / Edit Craftsman Modal
// ---------------------------------------------------------------------------

interface CraftsmanFormModalProps {
  isOpen: boolean;
  editingCraftsman: Craftsman | null;
  onClose: () => void;
  onSaved?: (craftsman: Craftsman) => void;
}

export const CraftsmanFormModal: React.FC<CraftsmanFormModalProps> = ({
  isOpen,
  editingCraftsman,
  onClose,
  onSaved,
}) => {
  const { addCraftsman, updateCraftsman } = useInventory();
  const [name, setName] = useState('');
  const [specialty, setSpecialty] = useState('');
  const [phone, setPhone] = useState('');
  const [dailyRate, setDailyRate] = useState('');
  const [status, setStatus] = useState<CraftsmanStatus>('Active');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setName(editingCraftsman?.name ?? '');
    setSpecialty(editingCraftsman?.specialty ?? '');
    setPhone(editingCraftsman?.phone ?? '');
    setDailyRate(
      editingCraftsman && editingCraftsman.dailyRate > 0 ? String(editingCraftsman.dailyRate) : ''
    );
    setStatus(editingCraftsman?.status ?? 'Active');
    setNotes(editingCraftsman?.notes ?? '');
    setError('');
  }, [isOpen, editingCraftsman]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Craftsman / carpenter name is required.');
      return;
    }
    const parsedRate = dailyRate.trim() === '' ? 0 : Number(dailyRate);
    if (!Number.isFinite(parsedRate) || parsedRate < 0) {
      setError('Daily rate must be zero or a positive number.');
      return;
    }

    if (editingCraftsman) {
      const updated = updateCraftsman(editingCraftsman.id, {
        name: trimmedName,
        specialty: specialty.trim(),
        phone: phone.trim(),
        dailyRate: parsedRate,
        status,
        notes: notes.trim(),
      });
      if (updated) onSaved?.(updated);
      onClose();
      return;
    }

    const created = addCraftsman({
      name: trimmedName,
      specialty: specialty.trim(),
      phone: phone.trim(),
      dailyRate: parsedRate,
      status,
      notes: notes.trim(),
    });
    onSaved?.(created);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="craftsman-modal-title"
    >
      <div className="flex max-h-[92vh] w-full max-w-lg flex-col rounded-t-2xl sm:rounded-xl border border-stone-200 bg-white shadow-2xl dark:border-stone-800 dark:bg-[#1C1B19]">
        <div className="flex items-center justify-between border-b border-stone-200 px-5 py-4 dark:border-stone-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#9A5B25]/10 text-[#9A5B25] dark:bg-[#9A5B25]/20 dark:text-[#D48B4B]">
              <User className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="craftsman-modal-title"
                className="text-base font-semibold text-stone-900 dark:text-stone-100"
              >
                {editingCraftsman ? 'Edit Craftsman / Carpenter' : 'Add Craftsman / Carpenter'}
              </h2>
              {editingCraftsman && (
                <p className="font-mono text-[11px] text-stone-500 dark:text-stone-400">
                  {editingCraftsman.id}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700 dark:hover:bg-stone-800 cursor-pointer"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto px-5 py-4 space-y-4">
          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label
              htmlFor="crf-name"
              className="block text-xs font-medium text-stone-700 dark:text-stone-300"
            >
              Full Name <span className="text-red-600">*</span>
            </label>
            <input
              id="crf-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Tariq Mahmood"
              className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-[#9A5B25] focus:outline-none focus:ring-2 focus:ring-[#9A5B25]/20 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
            />
          </div>

          <div>
            <label
              htmlFor="crf-specialty"
              className="block text-xs font-medium text-stone-700 dark:text-stone-300"
            >
              Trade / Specialty
            </label>
            <input
              id="crf-specialty"
              type="text"
              value={specialty}
              onChange={(e) => setSpecialty(e.target.value)}
              placeholder="e.g. Cabinet Maker, Master Joiner, Polisher"
              className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-[#9A5B25] focus:outline-none focus:ring-2 focus:ring-[#9A5B25]/20 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {SPECIALTY_SUGGESTIONS.map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => setSpecialty(item)}
                  className={`rounded-md border px-2 py-0.5 text-[11px] transition-colors cursor-pointer ${
                    specialty === item
                      ? 'border-[#9A5B25] bg-[#9A5B25]/10 text-[#9A5B25] dark:border-[#D48B4B] dark:text-[#D48B4B]'
                      : 'border-stone-200 bg-stone-50 text-stone-600 hover:bg-stone-100 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-300 dark:hover:bg-stone-800'
                  }`}
                >
                  {item}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label
                htmlFor="crf-phone"
                className="block text-xs font-medium text-stone-700 dark:text-stone-300"
              >
                Phone Number
              </label>
              <input
                id="crf-phone"
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="e.g. +92 300 0000000"
                className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-[#9A5B25] focus:outline-none focus:ring-2 focus:ring-[#9A5B25]/20 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
              />
            </div>

            <div>
              <label
                htmlFor="crf-rate"
                className="block text-xs font-medium text-stone-700 dark:text-stone-300"
              >
                Daily Wage / Rate
              </label>
              <input
                id="crf-rate"
                type="number"
                min="0"
                step="any"
                value={dailyRate}
                onChange={(e) => setDailyRate(e.target.value)}
                placeholder="0"
                className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm font-mono tabular-nums text-stone-900 focus:border-[#9A5B25] focus:outline-none focus:ring-2 focus:ring-[#9A5B25]/20 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
              />
            </div>

            <div>
              <label
                htmlFor="crf-status"
                className="block text-xs font-medium text-stone-700 dark:text-stone-300"
              >
                Status
              </label>
              <select
                id="crf-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as CraftsmanStatus)}
                className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-[#9A5B25] focus:outline-none focus:ring-2 focus:ring-[#9A5B25]/20 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
              >
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="crf-notes"
              className="block text-xs font-medium text-stone-700 dark:text-stone-300"
            >
              Notes
            </label>
            <textarea
              id="crf-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Bench assignment, tool kit details, shift timing..."
              className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-[#9A5B25] focus:outline-none focus:ring-2 focus:ring-[#9A5B25]/20 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-stone-200 pt-4 dark:border-stone-800">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-200 dark:hover:bg-stone-800 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-lg bg-[#9A5B25] px-4 py-2 text-sm font-medium text-white hover:bg-[#824B1D] cursor-pointer"
            >
              {editingCraftsman ? 'Save Changes' : 'Add Craftsman'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// 2. Add / Edit Craftsman Project / Work Modal
// ---------------------------------------------------------------------------

interface ProjectFormModalProps {
  isOpen: boolean;
  editingProject: CraftsmanProject | null;
  defaultCraftsmanId?: string;
  onClose: () => void;
  onSaved?: (project: CraftsmanProject) => void;
}

export const ProjectFormModal: React.FC<ProjectFormModalProps> = ({
  isOpen,
  editingProject,
  defaultCraftsmanId,
  onClose,
  onSaved,
}) => {
  const {
    craftsmen,
    craftsmanProjects,
    addCraftsman,
    addCraftsmanProject,
    updateCraftsmanProject,
  } = useInventory();

  const [craftsmanId, setCraftsmanId] = useState('');
  const [projectCode, setProjectCode] = useState('');
  const [title, setTitle] = useState('');
  const [clientName, setClientName] = useState('');
  const [startDate, setStartDate] = useState(todayYmd());
  const [targetDate, setTargetDate] = useState('');
  const [completedDate, setCompletedDate] = useState('');
  const [status, setStatus] = useState<CraftsmanWorkStatus>('In Progress');
  const [description, setDescription] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');

  // Inline quick-create craftsman option
  const [creatingQuickCraftsman, setCreatingQuickCraftsman] = useState(false);
  const [quickCraftsmanName, setQuickCraftsmanName] = useState('');
  const [quickCraftsmanSpecialty, setQuickCraftsmanSpecialty] = useState('Carpenter');

  useEffect(() => {
    if (!isOpen) return;
    const activeDefault =
      defaultCraftsmanId ||
      editingProject?.craftsmanId ||
      craftsmen.find((c) => c.status === 'Active')?.id ||
      craftsmen[0]?.id ||
      '';
    setCraftsmanId(activeDefault);
    setProjectCode(editingProject?.projectCode ?? generateNextProjectCode(craftsmanProjects));
    setTitle(editingProject?.title ?? '');
    setClientName(editingProject?.clientName ?? '');
    setStartDate(editingProject?.startDate ?? todayYmd());
    setTargetDate(editingProject?.targetDate ?? '');
    setCompletedDate(editingProject?.completedDate ?? '');
    setStatus(editingProject?.status ?? 'In Progress');
    setDescription(editingProject?.description ?? '');
    setNotes(editingProject?.notes ?? '');
    setCreatingQuickCraftsman(false);
    setQuickCraftsmanName('');
    setQuickCraftsmanSpecialty('Carpenter');
    setError('');
  }, [isOpen, editingProject, defaultCraftsmanId, craftsmen, craftsmanProjects]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const craftsmanOptions: SearchableSelectOption[] = craftsmen.map((c) => ({
    value: c.id,
    label: c.name,
    sublabel: c.specialty || c.phone || c.id,
    badge: c.status,
  }));

  const handleStatusChange = (nextStatus: CraftsmanWorkStatus) => {
    setStatus(nextStatus);
    if (nextStatus === 'Completed' && !completedDate) {
      setCompletedDate(todayYmd());
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!craftsmanId) {
      setError('Please select a craftsman / carpenter.');
      return;
    }
    if (!title.trim()) {
      setError('Work / project title is required.');
      return;
    }
    if (!startDate) {
      setError('Start date is required.');
      return;
    }

    if (editingProject) {
      const updated = updateCraftsmanProject(editingProject.id, {
        craftsmanId,
        projectCode: projectCode.trim() || editingProject.projectCode,
        title: title.trim(),
        clientName: clientName.trim(),
        startDate,
        targetDate,
        completedDate: status === 'Completed' ? completedDate || todayYmd() : completedDate,
        status,
        description: description.trim(),
        notes: notes.trim(),
      });
      if (updated) onSaved?.(updated);
      onClose();
      return;
    }

    const res = addCraftsmanProject({
      craftsmanId,
      projectCode: projectCode.trim(),
      title: title.trim(),
      clientName: clientName.trim(),
      startDate,
      targetDate,
      completedDate: status === 'Completed' ? completedDate || todayYmd() : completedDate,
      status,
      description: description.trim(),
      notes: notes.trim(),
    });
    if (!res.ok || !res.project) {
      setError(res.error || 'Could not save work / project.');
      return;
    }
    onSaved?.(res.project);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="project-modal-title"
    >
      <div className="flex max-h-[92vh] w-full max-w-xl flex-col rounded-t-2xl sm:rounded-xl border border-stone-200 bg-white shadow-2xl dark:border-stone-800 dark:bg-[#1C1B19]">
        <div className="flex items-center justify-between border-b border-stone-200 px-5 py-4 dark:border-stone-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#9A5B25]/10 text-[#9A5B25] dark:bg-[#9A5B25]/20 dark:text-[#D48B4B]">
              <Wrench className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="project-modal-title"
                className="text-base font-semibold text-stone-900 dark:text-stone-100"
              >
                {editingProject ? 'Edit Work / Project' : 'Assign New Work / Project'}
              </h2>
              {editingProject && (
                <p className="font-mono text-[11px] text-stone-500 dark:text-stone-400">
                  {editingProject.projectCode}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700 dark:hover:bg-stone-800 cursor-pointer"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto px-5 py-4 space-y-4">
          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="wrk-craftsman"
                className="block text-xs font-medium text-stone-700 dark:text-stone-300"
              >
                Assigned Craftsman / Carpenter <span className="text-red-600">*</span>
              </label>
              <button
                type="button"
                onClick={() => setCreatingQuickCraftsman((v) => !v)}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#9A5B25] hover:underline dark:text-[#D48B4B] cursor-pointer"
              >
                <UserPlus className="h-3 w-3" />
                <span>{creatingQuickCraftsman ? 'Cancel New Carpenter' : 'New Craftsman / Carpenter'}</span>
              </button>
            </div>

            {creatingQuickCraftsman ? (
              <div className="mt-1.5 rounded-lg border border-amber-200 bg-amber-50/50 p-3 dark:border-amber-900/50 dark:bg-amber-950/20 space-y-2.5">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    type="text"
                    value={quickCraftsmanName}
                    onChange={(e) => setQuickCraftsmanName(e.target.value)}
                    placeholder="Craftsman Full Name *"
                    className="h-9 rounded-lg border border-stone-300 bg-white px-2.5 text-xs text-stone-900 focus:border-[#9A5B25] focus:outline-none dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
                  />
                  <input
                    type="text"
                    value={quickCraftsmanSpecialty}
                    onChange={(e) => setQuickCraftsmanSpecialty(e.target.value)}
                    placeholder="Trade / Specialty (e.g. Carpenter)"
                    className="h-9 rounded-lg border border-stone-300 bg-white px-2.5 text-xs text-stone-900 focus:border-[#9A5B25] focus:outline-none dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
                  />
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      if (!quickCraftsmanName.trim()) {
                        setError('Enter the craftsman name to add.');
                        return;
                      }
                      const created = addCraftsman({
                        name: quickCraftsmanName.trim(),
                        specialty: quickCraftsmanSpecialty.trim() || 'Carpenter',
                        phone: '',
                        dailyRate: 0,
                        notes: '',
                        status: 'Active',
                      });
                      setCraftsmanId(created.id);
                      setCreatingQuickCraftsman(false);
                      setQuickCraftsmanName('');
                      setError('');
                    }}
                    className="rounded-md bg-[#9A5B25] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#824B1D] cursor-pointer"
                  >
                    Save &amp; Select Carpenter
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-1.5">
                <SearchableSelect
                  id="wrk-craftsman"
                  value={craftsmanId}
                  options={craftsmanOptions}
                  placeholder="Select craftsman..."
                  searchPlaceholder="Search craftsman name or trade..."
                  emptyText="No craftsmen added yet — click New Craftsman above."
                  onChange={setCraftsmanId}
                />
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label
                htmlFor="wrk-code"
                className="block text-xs font-medium text-stone-700 dark:text-stone-300"
              >
                Work / Job Code
              </label>
              <input
                id="wrk-code"
                type="text"
                value={projectCode}
                onChange={(e) => setProjectCode(e.target.value)}
                placeholder="JOB-0001"
                className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 font-mono text-sm text-stone-900 focus:border-[#9A5B25] focus:outline-none focus:ring-2 focus:ring-[#9A5B25]/20 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="wrk-title"
                className="block text-xs font-medium text-stone-700 dark:text-stone-300"
              >
                Work / Project Title <span className="text-red-600">*</span>
              </label>
              <input
                id="wrk-title"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Walnut Dining Table 8-Seater or Master Wardrobe"
                className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-[#9A5B25] focus:outline-none focus:ring-2 focus:ring-[#9A5B25]/20 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="wrk-client"
                className="block text-xs font-medium text-stone-700 dark:text-stone-300"
              >
                Client / Order / Room
              </label>
              <input
                id="wrk-client"
                type="text"
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder="e.g. Mr. Ahmed · Kitchen"
                className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-[#9A5B25] focus:outline-none focus:ring-2 focus:ring-[#9A5B25]/20 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
              />
            </div>

            <div>
              <label
                htmlFor="wrk-status"
                className="block text-xs font-medium text-stone-700 dark:text-stone-300"
              >
                Work Status
              </label>
              <select
                id="wrk-status"
                value={status}
                onChange={(e) => handleStatusChange(e.target.value as CraftsmanWorkStatus)}
                className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-[#9A5B25] focus:outline-none focus:ring-2 focus:ring-[#9A5B25]/20 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
              >
                <option value="Planned">Planned</option>
                <option value="In Progress">In Progress</option>
                <option value="Completed">Completed</option>
                <option value="On Hold">On Hold</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label
                htmlFor="wrk-start"
                className="block text-xs font-medium text-stone-700 dark:text-stone-300"
              >
                Start Date <span className="text-red-600">*</span>
              </label>
              <input
                id="wrk-start"
                type="date"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 font-mono text-sm text-stone-900 focus:border-[#9A5B25] focus:outline-none focus:ring-2 focus:ring-[#9A5B25]/20 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
              />
            </div>

            <div>
              <label
                htmlFor="wrk-target"
                className="block text-xs font-medium text-stone-700 dark:text-stone-300"
              >
                Target / Due Date
              </label>
              <input
                id="wrk-target"
                type="date"
                value={targetDate}
                onChange={(e) => setTargetDate(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 font-mono text-sm text-stone-900 focus:border-[#9A5B25] focus:outline-none focus:ring-2 focus:ring-[#9A5B25]/20 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
              />
            </div>

            <div>
              <label
                htmlFor="wrk-completed"
                className="block text-xs font-medium text-stone-700 dark:text-stone-300"
              >
                Completed Date
              </label>
              <input
                id="wrk-completed"
                type="date"
                value={completedDate}
                onChange={(e) => setCompletedDate(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 font-mono text-sm text-stone-900 focus:border-[#9A5B25] focus:outline-none focus:ring-2 focus:ring-[#9A5B25]/20 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="wrk-desc"
              className="block text-xs font-medium text-stone-700 dark:text-stone-300"
            >
              Work Scope / Specifications
            </label>
            <textarea
              id="wrk-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Dimensions, finish shade, hardware requirements..."
              className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-[#9A5B25] focus:outline-none focus:ring-2 focus:ring-[#9A5B25]/20 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
            />
          </div>

          <div>
            <label
              htmlFor="wrk-notes"
              className="block text-xs font-medium text-stone-700 dark:text-stone-300"
            >
              Internal Notes
            </label>
            <input
              id="wrk-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional workshop notes"
              className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-[#9A5B25] focus:outline-none focus:ring-2 focus:ring-[#9A5B25]/20 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-stone-200 pt-4 dark:border-stone-800">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-200 dark:hover:bg-stone-800 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={craftsmen.length === 0}
              className="rounded-lg bg-[#9A5B25] px-4 py-2 text-sm font-medium text-white hover:bg-[#824B1D] disabled:opacity-50 cursor-pointer"
            >
              {editingProject ? 'Save Changes' : 'Save Work / Project'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// 3. Log / Edit Date-Wise Raw Material Taken Modal
// ---------------------------------------------------------------------------

interface MaterialLogFormModalProps {
  isOpen: boolean;
  editingLog: CraftsmanMaterialLog | null;
  defaultCraftsmanId?: string;
  defaultProjectId?: string;
  onClose: () => void;
  onRequestAddCraftsman?: () => void;
}

type MaterialPickerScope = 'all' | 'carpentry' | 'delivery_sheets';

export const MaterialLogFormModal: React.FC<MaterialLogFormModalProps> = ({
  isOpen,
  editingLog,
  defaultCraftsmanId,
  defaultProjectId,
  onClose,
}) => {
  const {
    craftsmen,
    craftsmanProjects,
    materials,
    categories,
    units,
    addCraftsman,
    addCraftsmanProject,
    addMaterial,
    ensureDeliverySheetsCategory,
    recordCraftsmanMaterialLog,
    updateCraftsmanMaterialLog,
  } = useInventory();
  const { workshopSettings } = useSettings();

  const categoryMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const unitMap = useMemo(() => new Map(units.map((u) => [u.id, u])), [units]);
  const activeMaterials = useMemo(
    () =>
      materials
        .filter((m) => m.status === 'Active' || m.id === editingLog?.materialId)
        .sort((a, b) => a.materialName.localeCompare(b.materialName)),
    [materials, editingLog?.materialId]
  );

  const [takenDate, setTakenDate] = useState(todayYmd());
  const [craftsmanId, setCraftsmanId] = useState('');
  const [projectId, setProjectId] = useState('');
  const [materialId, setMaterialId] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [returnedQuantity, setReturnedQuantity] = useState('0');
  const [unitCost, setUnitCost] = useState('0');
  const [deductFromStock, setDeductFromStock] = useState(true);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');

  // Search & list filters right inside Log Materials modal so carpenters & materials stay visibly listed
  const [craftsmanFilterText, setCraftsmanFilterText] = useState('');
  const [materialFilterText, setMaterialFilterText] = useState('');
  const [materialScope, setMaterialScope] = useState<MaterialPickerScope>('all');

  // Inline Quick Add: New Craftsman / Carpenter
  const [creatingQuickCraftsman, setCreatingQuickCraftsman] = useState(false);
  const [quickCraftsmanName, setQuickCraftsmanName] = useState('');
  const [quickCraftsmanSpecialty, setQuickCraftsmanSpecialty] = useState('Carpenter');
  const [quickCraftsmanPhone, setQuickCraftsmanPhone] = useState('');

  // Inline Quick Add: New Work / Project
  const [creatingQuickProject, setCreatingQuickProject] = useState(false);
  const [quickProjectTitle, setQuickProjectTitle] = useState('');
  const [quickProjectClient, setQuickProjectClient] = useState('');

  // Inline Quick Add: New Material / Delivery Sheet
  const [creatingQuickMaterial, setCreatingQuickMaterial] = useState(false);
  const [quickMaterialName, setQuickMaterialName] = useState('');
  const [quickMaterialCategoryId, setQuickMaterialCategoryId] = useState('');
  const [quickMaterialSubcategory, setQuickMaterialSubcategory] = useState('');
  const [quickMaterialUnitId, setQuickMaterialUnitId] = useState('');
  const [quickMaterialStock, setQuickMaterialStock] = useState('10');
  const [quickMaterialCost, setQuickMaterialCost] = useState('0');

  useEffect(() => {
    if (!isOpen) return;
    const initCraftsmanId =
      editingLog?.craftsmanId ??
      defaultCraftsmanId ??
      craftsmen.find((c) => c.status === 'Active')?.id ??
      craftsmen[0]?.id ??
      '';
    setTakenDate(editingLog?.takenDate ?? todayYmd());
    setCraftsmanId(initCraftsmanId);

    const matchingProjects = craftsmanProjects.filter((p) => p.craftsmanId === initCraftsmanId);
    const initProjectId =
      editingLog?.projectId ??
      (defaultProjectId && matchingProjects.some((p) => p.id === defaultProjectId)
        ? defaultProjectId
        : matchingProjects[0]?.id ?? '');
    setProjectId(initProjectId);

    const initMatId = editingLog?.materialId ?? activeMaterials[0]?.id ?? '';
    setMaterialId(initMatId);

    const initMat = activeMaterials.find((m) => m.id === initMatId);
    setQuantity(editingLog ? String(editingLog.quantity) : '1');
    setReturnedQuantity(editingLog ? String(editingLog.returnedQuantity) : '0');
    setUnitCost(
      editingLog
        ? String(editingLog.unitCost)
        : initMat
        ? String(initMat.purchasePrice)
        : '0'
    );
    setDeductFromStock(editingLog ? editingLog.deductedFromStock : true);
    setNotes(editingLog?.notes ?? '');

    setCraftsmanFilterText('');
    setMaterialFilterText('');
    setMaterialScope('all');

    setCreatingQuickCraftsman(false);
    setQuickCraftsmanName('');
    setQuickCraftsmanSpecialty('Carpenter');
    setQuickCraftsmanPhone('');

    setCreatingQuickProject(false);
    setQuickProjectTitle('');
    setQuickProjectClient('');

    const deliveryCat = categories.find((c) => isDeliverySheetCategory(c));
    const sheetsUnit =
      units.find((u) => u.id === 'unit-sheets' || u.code.toLowerCase() === 'sheets') ?? units[0];
    setCreatingQuickMaterial(false);
    setQuickMaterialName('');
    setQuickMaterialCategoryId(deliveryCat?.id ?? categories[0]?.id ?? '');
    setQuickMaterialSubcategory('');
    setQuickMaterialUnitId(sheetsUnit?.id ?? '');
    setQuickMaterialStock('10');
    setQuickMaterialCost('0');

    setError('');
  }, [
    isOpen,
    editingLog,
    defaultCraftsmanId,
    defaultProjectId,
    craftsmen,
    craftsmanProjects,
    activeMaterials,
    categories,
    units,
  ]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const craftsmanProjectsForSelected = useMemo(
    () => craftsmanProjects.filter((p) => p.craftsmanId === craftsmanId),
    [craftsmanProjects, craftsmanId]
  );

  const projectCountByCraftsman = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of craftsmanProjects) {
      counts.set(p.craftsmanId, (counts.get(p.craftsmanId) ?? 0) + 1);
    }
    return counts;
  }, [craftsmanProjects]);

  const listedCraftsmen = useMemo(() => {
    const q = craftsmanFilterText.trim().toLowerCase();
    return [...craftsmen]
      .filter((c) => {
        if (!q) return true;
        return [c.name, c.specialty, c.phone, c.id].join(' ').toLowerCase().includes(q);
      })
      .sort((a, b) => {
        if (a.status !== b.status) return a.status === 'Active' ? -1 : 1;
        return a.name.localeCompare(b.name);
      });
  }, [craftsmen, craftsmanFilterText]);

  const materialCountsByScope = useMemo(() => {
    let delivery = 0;
    let carpentry = 0;
    for (const m of activeMaterials) {
      const cat = categoryMap.get(m.categoryId) ?? null;
      if (isDeliverySheetMaterial(m, cat)) delivery += 1;
      else carpentry += 1;
    }
    return { all: activeMaterials.length, delivery, carpentry };
  }, [activeMaterials, categoryMap]);

  const listedMaterials = useMemo(() => {
    const q = materialFilterText.trim().toLowerCase();
    return activeMaterials.filter((m) => {
      const cat = categoryMap.get(m.categoryId) ?? null;
      const isDelivery = isDeliverySheetMaterial(m, cat);
      if (materialScope === 'delivery_sheets' && !isDelivery) return false;
      if (materialScope === 'carpentry' && isDelivery) return false;
      if (!q) return true;
      const aliases = getMaterialSearchAliases(m, cat);
      const hay = [
        m.materialName,
        m.materialCode,
        m.subcategory,
        m.brand,
        m.color,
        cat?.name ?? '',
        aliases,
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [activeMaterials, categoryMap, materialFilterText, materialScope]);

  // Sync projectId when user switches craftsman manually
  const handleCraftsmanChange = (nextCraftsmanId: string) => {
    setCraftsmanId(nextCraftsmanId);
    const matching = craftsmanProjects.filter((p) => p.craftsmanId === nextCraftsmanId);
    if (!matching.some((p) => p.id === projectId)) {
      setProjectId(matching[0]?.id ?? '');
    }
  };

  const handleMaterialChange = (nextMatId: string) => {
    setMaterialId(nextMatId);
    if (!editingLog) {
      const mat = activeMaterials.find((m) => m.id === nextMatId);
      if (mat) {
        setUnitCost(String(mat.purchasePrice));
      }
    }
  };

  if (!isOpen) return null;

  const selectedMaterial = activeMaterials.find((m) => m.id === materialId) ?? null;
  const selectedMaterialCategory = selectedMaterial
    ? categoryMap.get(selectedMaterial.categoryId) ?? null
    : null;
  const selectedUnit = selectedMaterial ? unitMap.get(selectedMaterial.unitId) : null;
  const qtyNum = Math.max(0, Number(quantity) || 0);
  const retNum = Math.max(0, Number(returnedQuantity) || 0);
  const netQty = Math.max(0, qtyNum - retNum);
  const costNum = Math.max(0, Number(unitCost) || 0);
  const estimatedTotal = Number((netQty * costNum).toFixed(2));

  const projectOptions: SearchableSelectOption[] = craftsmanProjectsForSelected.map((p) => ({
    value: p.id,
    label: `${p.projectCode} · ${p.title}`,
    sublabel: p.clientName || `Started ${p.startDate}`,
    badge: p.status,
  }));

  const handleCreateQuickCraftsman = () => {
    if (!quickCraftsmanName.trim()) {
      setError('Enter the craftsman / carpenter name.');
      return;
    }
    const created = addCraftsman({
      name: quickCraftsmanName.trim(),
      specialty: quickCraftsmanSpecialty.trim() || 'Carpenter',
      phone: quickCraftsmanPhone.trim(),
      dailyRate: 0,
      notes: 'Added from Log Materials',
      status: 'Active',
    });
    setCraftsmanId(created.id);
    setProjectId('');
    setCreatingQuickCraftsman(false);
    setQuickCraftsmanName('');
    setQuickCraftsmanPhone('');
    setError('');
  };

  const handleCreateQuickProject = () => {
    if (!craftsmanId) {
      setError('Select or create a craftsman first.');
      return;
    }
    if (!quickProjectTitle.trim()) {
      setError('Enter a work / project title to create.');
      return;
    }
    const res = addCraftsmanProject({
      craftsmanId,
      title: quickProjectTitle.trim(),
      clientName: quickProjectClient.trim(),
      description: '',
      startDate: takenDate || todayYmd(),
      targetDate: '',
      completedDate: '',
      status: 'In Progress',
      notes: '',
    });
    if (!res.ok || !res.project) {
      setError(res.error || 'Could not create work.');
      return;
    }
    setProjectId(res.project.id);
    setCreatingQuickProject(false);
    setQuickProjectTitle('');
    setQuickProjectClient('');
    setError('');
  };

  const applyDeliverySheetPreset = () => {
    const deliveryCat = ensureDeliverySheetsCategory();
    const sheetsUnit =
      units.find((u) => u.id === 'unit-sheets' || u.code.toLowerCase() === 'sheets') ?? units[0];
    setQuickMaterialCategoryId(deliveryCat.id);
    setQuickMaterialSubcategory('Jaal / Mattress Sheets');
    if (sheetsUnit) setQuickMaterialUnitId(sheetsUnit.id);
    if (!quickMaterialName.trim()) {
      setQuickMaterialName('Jaal / Mattress Sheet');
    }
  };

  const handleCreateQuickMaterial = () => {
    const trimmedName = quickMaterialName.trim();
    if (!trimmedName) {
      setError('Enter a name for the new material (e.g. Jaal / Mattress Sheet).');
      return;
    }
    const resolvedCatId =
      quickMaterialCategoryId || ensureDeliverySheetsCategory().id || categories[0]?.id || '';
    const resolvedUnitId = quickMaterialUnitId || units[0]?.id || '';
    if (!resolvedCatId || !resolvedUnitId) {
      setError('Please pick a category and measurement unit.');
      return;
    }
    const stockVal = Math.max(0, Number(quickMaterialStock) || 0);
    const costVal = Math.max(0, Number(quickMaterialCost) || 0);
    const chosenCat = categories.find((c) => c.id === resolvedCatId) ?? null;
    const isDelivery =
      isDeliverySheetCategory(chosenCat) ||
      isDeliverySheetMaterial(
        {
          materialName: trimmedName,
          subcategory: quickMaterialSubcategory,
          categoryId: resolvedCatId,
          notes: '',
        },
        chosenCat
      );
    const codePrefix = isDelivery ? 'DLV' : 'MAT';
    const created = addMaterial({
      materialCode: generateNextMaterialCode(materials, codePrefix),
      materialName: trimmedName,
      categoryId: resolvedCatId,
      subcategory:
        quickMaterialSubcategory.trim() ||
        (isDelivery ? 'Jaal / Mattress Sheets' : ''),
      description: isDelivery
        ? 'Delivery protective sheet (Jaal / Mattress Sheet) used with delivery of finished furniture products.'
        : '',
      brand: '',
      materialGrade: '',
      thickness: '',
      length: '',
      width: '',
      color: '',
      unitId: resolvedUnitId,
      currentStock: String(stockVal),
      purchasePrice: String(costVal),
      minimumStock: '5',
      maximumStock: String(Math.max(50, stockVal * 2)),
      storageLocation: isDelivery ? 'Delivery & Dispatch Bay' : '',
      supplier: '',
      notes: isDelivery ? 'Jaal and Mattress Sheets are the same delivery product sheet.' : '',
      status: 'Active',
    });

    setMaterialId(created.id);
    if (!editingLog) {
      setUnitCost(String(created.purchasePrice));
    }
    setMaterialScope(isDelivery ? 'delivery_sheets' : 'all');
    setCreatingQuickMaterial(false);
    setQuickMaterialName('');
    setQuickMaterialSubcategory('');
    setError('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!takenDate) {
      setError('Please pick the date the raw material was taken.');
      return;
    }
    if (!craftsmanId) {
      setError('Please select or add a craftsman / carpenter.');
      return;
    }
    if (!projectId) {
      setError('Please select or quick-create a work / project for this craftsman.');
      return;
    }
    if (!materialId) {
      setError('Please select or add a material.');
      return;
    }
    if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
      setError('Quantity taken must be greater than zero.');
      return;
    }
    if (!Number.isFinite(retNum) || retNum < 0 || retNum > qtyNum) {
      setError('Returned quantity cannot be negative or greater than quantity taken.');
      return;
    }

    if (editingLog) {
      const res = updateCraftsmanMaterialLog(editingLog.id, {
        craftsmanId,
        projectId,
        materialId,
        takenDate,
        quantity: qtyNum,
        returnedQuantity: retNum,
        unitCost: costNum,
        notes: notes.trim(),
      });
      if (!res.ok) {
        setError(res.error || 'Could not update material log.');
        return;
      }
      onClose();
      return;
    }

    const res = recordCraftsmanMaterialLog({
      craftsmanId,
      projectId,
      materialId,
      takenDate,
      quantity: qtyNum,
      returnedQuantity: retNum,
      unitCost: costNum,
      deductFromStock,
      notes: notes.trim(),
    });
    if (!res.ok) {
      setError(res.error || 'Could not log raw material.');
      return;
    }
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="log-modal-title"
    >
      <div className="flex max-h-[94vh] w-full max-w-3xl flex-col rounded-t-2xl sm:rounded-xl border border-stone-200 bg-white shadow-2xl dark:border-stone-800 dark:bg-[#1C1B19]">
        <div className="flex items-center justify-between border-b border-stone-200 px-5 py-4 dark:border-stone-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#9A5B25]/10 text-[#9A5B25] dark:bg-[#9A5B25]/20 dark:text-[#D48B4B]">
              <Package className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="log-modal-title"
                className="text-base font-semibold text-stone-900 dark:text-stone-100"
              >
                {editingLog ? 'Edit Material Issue Log' : 'Log Materials & Delivery Sheets Taken'}
              </h2>
              <p className="text-[11px] text-stone-500 dark:text-stone-400">
                Select or add a carpenter, work, and carpentry raw material or Delivery Sheet (Jaal /
                Mattress Sheets)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700 dark:hover:bg-stone-800 cursor-pointer"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto px-5 py-4 space-y-5">
          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Date + Listed Craftsmen / Carpenters with always-available New option */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
            <div className="md:col-span-4">
              <label
                htmlFor="log-date"
                className="block text-xs font-medium text-stone-700 dark:text-stone-300"
              >
                Date Taken <span className="text-red-600">*</span>
              </label>
              <input
                id="log-date"
                type="date"
                required
                value={takenDate}
                onChange={(e) => setTakenDate(e.target.value)}
                className="mt-1.5 h-9 w-full rounded-lg border border-stone-300 bg-white px-3 font-mono text-sm text-stone-900 focus:border-[#9A5B25] focus:outline-none focus:ring-2 focus:ring-[#9A5B25]/20 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
              />
            </div>

            <div className="md:col-span-8">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                  Craftsman / Carpenter ({craftsmen.length} listed){' '}
                  <span className="text-red-600">*</span>
                </label>
                <button
                  type="button"
                  onClick={() => setCreatingQuickCraftsman((v) => !v)}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#9A5B25] hover:underline dark:text-[#D48B4B] cursor-pointer"
                >
                  <UserPlus className="h-3 w-3" />
                  <span>
                    {creatingQuickCraftsman ? 'Cancel New Carpenter' : '+ New Craftsman / Carpenter'}
                  </span>
                </button>
              </div>

              {creatingQuickCraftsman ? (
                <div className="mt-1.5 rounded-lg border border-amber-200 bg-amber-50/50 p-3 dark:border-amber-900/50 dark:bg-amber-950/20 space-y-2.5">
                  <div className="text-[11px] font-semibold text-stone-700 dark:text-stone-300">
                    Add New Craftsman / Carpenter
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <input
                      type="text"
                      value={quickCraftsmanName}
                      onChange={(e) => setQuickCraftsmanName(e.target.value)}
                      placeholder="Full Name *"
                      className="h-9 rounded-lg border border-stone-300 bg-white px-2.5 text-xs text-stone-900 focus:border-[#9A5B25] focus:outline-none dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
                    />
                    <input
                      type="text"
                      value={quickCraftsmanSpecialty}
                      onChange={(e) => setQuickCraftsmanSpecialty(e.target.value)}
                      placeholder="Trade (e.g. Carpenter)"
                      className="h-9 rounded-lg border border-stone-300 bg-white px-2.5 text-xs text-stone-900 focus:border-[#9A5B25] focus:outline-none dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
                    />
                    <input
                      type="text"
                      value={quickCraftsmanPhone}
                      onChange={(e) => setQuickCraftsmanPhone(e.target.value)}
                      placeholder="Phone (optional)"
                      className="h-9 rounded-lg border border-stone-300 bg-white px-2.5 text-xs text-stone-900 focus:border-[#9A5B25] focus:outline-none dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
                    />
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={handleCreateQuickCraftsman}
                      className="rounded-md bg-[#9A5B25] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#824B1D] cursor-pointer"
                    >
                      Save &amp; Select Carpenter
                    </button>
                  </div>
                </div>
              ) : (
                <div className="mt-1.5 rounded-lg border border-stone-200 bg-stone-50/70 dark:border-stone-700 dark:bg-[#171614]">
                  {craftsmen.length > 5 && (
                    <div className="border-b border-stone-200 p-2 dark:border-stone-800">
                      <div className="relative">
                        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
                        <input
                          type="text"
                          value={craftsmanFilterText}
                          onChange={(e) => setCraftsmanFilterText(e.target.value)}
                          placeholder="Filter listed carpenters by name or trade..."
                          className="h-8 w-full rounded-md border border-stone-200 bg-white pl-8 pr-2.5 text-xs text-stone-900 focus:border-[#9A5B25] focus:outline-none dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
                        />
                      </div>
                    </div>
                  )}
                  {listedCraftsmen.length === 0 ? (
                    <div className="px-3 py-3 text-center text-xs text-stone-500 dark:text-stone-400">
                      {craftsmen.length === 0
                        ? 'No carpenters registered yet — click "+ New Craftsman / Carpenter" above.'
                        : 'No carpenters match that filter.'}
                    </div>
                  ) : (
                    <div
                      role="listbox"
                      aria-label="Registered Craftsmen and Carpenters"
                      className="max-h-32 overflow-y-auto divide-y divide-stone-200/70 dark:divide-stone-800"
                    >
                      {listedCraftsmen.map((c) => {
                        const isSelected = c.id === craftsmanId;
                        const worksCount = projectCountByCraftsman.get(c.id) ?? 0;
                        return (
                          <button
                            key={c.id}
                            type="button"
                            role="option"
                            aria-selected={isSelected}
                            onClick={() => handleCraftsmanChange(c.id)}
                            className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors cursor-pointer ${
                              isSelected
                                ? 'bg-[#9A5B25]/12 text-[#7B4417] dark:bg-[#B46D30]/20 dark:text-[#E5B88A]'
                                : 'hover:bg-white text-stone-800 dark:text-stone-200 dark:hover:bg-[#252320]'
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <span className="font-semibold">{c.name}</span>
                              <span className="text-stone-500 dark:text-stone-400">
                                {' '}
                                · {c.specialty || 'Carpenter'}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 shrink-0 text-[11px] font-mono tabular-nums text-stone-500 dark:text-stone-400">
                              <span>
                                {worksCount} {worksCount === 1 ? 'work' : 'works'}
                              </span>
                              {isSelected && (
                                <Check
                                  className="h-3.5 w-3.5 text-[#9A5B25] dark:text-[#D48B4B]"
                                  aria-hidden="true"
                                />
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Work / Project Selection with inline Quick Create */}
          <div>
            <div className="flex items-center justify-between">
              <label
                htmlFor="log-project"
                className="block text-xs font-medium text-stone-700 dark:text-stone-300"
              >
                Work / Project <span className="text-red-600">*</span>
              </label>
              {craftsmanId && (
                <button
                  type="button"
                  onClick={() => setCreatingQuickProject((v) => !v)}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#9A5B25] hover:underline dark:text-[#D48B4B] cursor-pointer"
                >
                  <Plus className="h-3 w-3" />
                  <span>{creatingQuickProject ? 'Cancel Quick Work' : '+ New Work for Craftsman'}</span>
                </button>
              )}
            </div>

            {creatingQuickProject ? (
              <div className="mt-1.5 rounded-lg border border-amber-200 bg-amber-50/50 p-3 dark:border-amber-900/50 dark:bg-amber-950/20 space-y-2.5">
                <div className="text-[11px] font-semibold text-stone-700 dark:text-stone-300">
                  Quick Create Work / Project
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    type="text"
                    value={quickProjectTitle}
                    onChange={(e) => setQuickProjectTitle(e.target.value)}
                    placeholder="Work Title (e.g. Oak Wardrobe)"
                    className="h-9 rounded-lg border border-stone-300 bg-white px-2.5 text-xs text-stone-900 focus:border-[#9A5B25] focus:outline-none dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
                  />
                  <input
                    type="text"
                    value={quickProjectClient}
                    onChange={(e) => setQuickProjectClient(e.target.value)}
                    placeholder="Client / Room (optional)"
                    className="h-9 rounded-lg border border-stone-300 bg-white px-2.5 text-xs text-stone-900 focus:border-[#9A5B25] focus:outline-none dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
                  />
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleCreateQuickProject}
                    className="rounded-md bg-[#9A5B25] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#824B1D] cursor-pointer"
                  >
                    Create &amp; Select Work
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-1.5">
                <SearchableSelect
                  id="log-project"
                  value={projectId}
                  options={projectOptions}
                  placeholder={
                    craftsmanId
                      ? 'Select assigned work / project...'
                      : 'Select a craftsman first...'
                  }
                  searchPlaceholder="Search job code or title..."
                  emptyText={
                    craftsmanId
                      ? 'No works assigned to this craftsman yet — click "+ New Work for Craftsman" above.'
                      : 'Select a craftsman first.'
                  }
                  disabled={!craftsmanId}
                  onChange={setProjectId}
                />
              </div>
            )}
          </div>

          {/* Listed Materials & Delivery Sheets (Jaal / Mattress Sheets) with inline New Material option */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                Raw Material / Delivery Sheet Taken ({activeMaterials.length} listed){' '}
                <span className="text-red-600">*</span>
              </label>
              {!editingLog?.linkedTransactionId && (
                <button
                  type="button"
                  onClick={() => setCreatingQuickMaterial((v) => !v)}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#9A5B25] hover:underline dark:text-[#D48B4B] cursor-pointer"
                >
                  <Plus className="h-3 w-3" />
                  <span>{creatingQuickMaterial ? 'Cancel New Material' : '+ New Material'}</span>
                </button>
              )}
            </div>

            {creatingQuickMaterial ? (
              <div className="mt-1.5 rounded-lg border border-amber-200 bg-amber-50/50 p-3.5 dark:border-amber-900/50 dark:bg-amber-950/20 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-stone-800 dark:text-stone-200">
                      Add New Material or Delivery Sheet
                    </div>
                    <p className="text-[11px] text-stone-600 dark:text-stone-400">
                      Note: &ldquo;Jaal&rdquo; and &ldquo;Mattress Sheets&rdquo; are the same sheet
                      category used with product delivery.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={applyDeliverySheetPreset}
                    className="rounded-md border border-[#9A5B25]/40 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#9A5B25] hover:bg-[#9A5B25]/10 dark:bg-[#252320] dark:text-[#D48B4B] cursor-pointer"
                  >
                    Preset: Jaal / Mattress Sheet
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <input
                    type="text"
                    value={quickMaterialName}
                    onChange={(e) => setQuickMaterialName(e.target.value)}
                    placeholder="Material Name * (e.g. Jaal / Mattress Sheet, 18mm Plywood)"
                    className="h-9 rounded-lg border border-stone-300 bg-white px-2.5 text-xs text-stone-900 focus:border-[#9A5B25] focus:outline-none dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
                  />
                  <select
                    aria-label="New material category"
                    value={quickMaterialCategoryId}
                    onChange={(e) => setQuickMaterialCategoryId(e.target.value)}
                    className="h-9 rounded-lg border border-stone-300 bg-white px-2.5 text-xs text-stone-900 focus:border-[#9A5B25] focus:outline-none dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
                  >
                    {categories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  <select
                    aria-label="New material unit"
                    value={quickMaterialUnitId}
                    onChange={(e) => setQuickMaterialUnitId(e.target.value)}
                    className="h-9 rounded-lg border border-stone-300 bg-white px-2.5 text-xs text-stone-900 focus:border-[#9A5B25] focus:outline-none dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
                  >
                    {units.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.code} — {u.name}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={quickMaterialStock}
                    onChange={(e) => setQuickMaterialStock(e.target.value)}
                    placeholder="Opening Stock (e.g. 10)"
                    className="h-9 rounded-lg border border-stone-300 bg-white px-2.5 font-mono text-xs text-stone-900 focus:border-[#9A5B25] focus:outline-none dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
                  />
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={quickMaterialCost}
                    onChange={(e) => setQuickMaterialCost(e.target.value)}
                    placeholder={`Unit Cost (${workshopSettings.general.currencyCode})`}
                    className="h-9 rounded-lg border border-stone-300 bg-white px-2.5 font-mono text-xs text-stone-900 focus:border-[#9A5B25] focus:outline-none dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
                  />
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleCreateQuickMaterial}
                    className="rounded-md bg-[#9A5B25] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#824B1D] cursor-pointer"
                  >
                    Add &amp; Select Material
                  </button>
                </div>
              </div>
            ) : editingLog?.linkedTransactionId ? (
              <div className="mt-1.5 rounded-lg border border-stone-200 bg-stone-50 px-3 py-2.5 text-xs dark:border-stone-700 dark:bg-[#171614]">
                <div className="font-semibold text-stone-900 dark:text-stone-100">
                  {selectedMaterial?.materialName ?? editingLog.materialNameSnapshot ?? editingLog.materialId}
                </div>
                <p className="mt-0.5 text-[11px] text-stone-500 dark:text-stone-400">
                  Material cannot be changed while linked to an inventory usage transaction. Delete
                  and re-log if you need a different material.
                </p>
              </div>
            ) : (
              <div className="mt-1.5 rounded-lg border border-stone-200 bg-stone-50/70 dark:border-stone-700 dark:bg-[#171614]">
                {/* Scope & Search Controls */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 p-2 dark:border-stone-800">
                  <div className="flex flex-wrap items-center gap-1">
                    {(
                      [
                        { id: 'all', label: `All (${materialCountsByScope.all})` },
                        {
                          id: 'carpentry',
                          label: `Carpentry (${materialCountsByScope.carpentry})`,
                        },
                        {
                          id: 'delivery_sheets',
                          label: `Delivery Sheets · Jaal / Mattress (${materialCountsByScope.delivery})`,
                        },
                      ] as Array<{ id: MaterialPickerScope; label: string }>
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setMaterialScope(tab.id)}
                        className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                          materialScope === tab.id
                            ? 'border-[#9A5B25] bg-[#9A5B25] text-white'
                            : 'border-stone-200 bg-white text-stone-600 hover:bg-stone-100 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-300'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  <div className="relative min-w-[200px] flex-1">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
                    <input
                      type="text"
                      value={materialFilterText}
                      onChange={(e) => setMaterialFilterText(e.target.value)}
                      placeholder="Search material, Jaal, Mattress sheets, code..."
                      className="h-8 w-full rounded-md border border-stone-200 bg-white pl-8 pr-2.5 text-xs text-stone-900 focus:border-[#9A5B25] focus:outline-none dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
                    />
                  </div>
                </div>

                {/* Visible Listed Material Names */}
                {listedMaterials.length === 0 ? (
                  <div className="px-3 py-4 text-center text-xs text-stone-500 dark:text-stone-400 space-y-2">
                    <div>
                      {materialScope === 'delivery_sheets'
                        ? 'No Delivery Sheets (Jaal / Mattress Sheets) found in inventory yet.'
                        : 'No matching materials found.'}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setCreatingQuickMaterial(true);
                        if (materialScope === 'delivery_sheets') {
                          applyDeliverySheetPreset();
                        }
                      }}
                      className="inline-flex items-center gap-1 rounded-md bg-[#9A5B25] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#824B1D] cursor-pointer"
                    >
                      <Plus className="h-3 w-3" />
                      <span>
                        {materialScope === 'delivery_sheets'
                          ? 'Add Jaal / Mattress Sheet Now'
                          : 'Add New Material'}
                      </span>
                    </button>
                  </div>
                ) : (
                  <div
                    role="listbox"
                    aria-label="Listed Raw Materials and Delivery Sheets"
                    className="max-h-44 overflow-y-auto divide-y divide-stone-200/70 dark:divide-stone-800"
                  >
                    {listedMaterials.map((m) => {
                      const cat = categoryMap.get(m.categoryId) ?? null;
                      const u = unitMap.get(m.unitId);
                      const isSelected = m.id === materialId;
                      const aliasSub = getMaterialAliasSubtitle(m, cat);
                      return (
                        <button
                          key={m.id}
                          type="button"
                          role="option"
                          aria-selected={isSelected}
                          onClick={() => handleMaterialChange(m.id)}
                          className={`flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-xs transition-colors cursor-pointer ${
                            isSelected
                              ? 'bg-[#9A5B25]/12 text-[#7B4417] dark:bg-[#B46D30]/20 dark:text-[#E5B88A]'
                              : 'hover:bg-white text-stone-800 dark:text-stone-200 dark:hover:bg-[#252320]'
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="truncate font-semibold">{m.materialName}</div>
                            <div className="truncate text-[11px] text-stone-500 dark:text-stone-400">
                              <span className="font-mono">{m.materialCode}</span>
                              {cat ? ` · ${cat.name}` : ''}
                              {aliasSub ? ` · ${aliasSub}` : ''}
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0 font-mono text-[11px] tabular-nums text-stone-600 dark:text-stone-300">
                            <span>
                              {formatNumber(m.currentStock)} {u?.code ?? ''}
                            </span>
                            {isSelected && (
                              <Check
                                className="h-3.5 w-3.5 text-[#9A5B25] dark:text-[#D48B4B]"
                                aria-hidden="true"
                              />
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Quantity, Returned, Unit Cost */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label
                htmlFor="log-qty"
                className="block text-xs font-medium text-stone-700 dark:text-stone-300"
              >
                Qty Taken {selectedUnit ? `(${selectedUnit.code})` : ''}{' '}
                <span className="text-red-600">*</span>
              </label>
              <input
                id="log-qty"
                type="number"
                min="0.01"
                step="any"
                required
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="mt-1.5 h-9 w-full rounded-lg border border-stone-300 bg-white px-3 font-mono text-sm tabular-nums text-stone-900 focus:border-[#9A5B25] focus:outline-none focus:ring-2 focus:ring-[#9A5B25]/20 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
              />
            </div>

            <div>
              <label
                htmlFor="log-returned"
                className="block text-xs font-medium text-stone-700 dark:text-stone-300"
              >
                Unused / Returned Qty
              </label>
              <input
                id="log-returned"
                type="number"
                min="0"
                step="any"
                value={returnedQuantity}
                onChange={(e) => setReturnedQuantity(e.target.value)}
                className="mt-1.5 h-9 w-full rounded-lg border border-stone-300 bg-white px-3 font-mono text-sm tabular-nums text-stone-900 focus:border-[#9A5B25] focus:outline-none focus:ring-2 focus:ring-[#9A5B25]/20 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
              />
            </div>

            <div>
              <label
                htmlFor="log-cost"
                className="block text-xs font-medium text-stone-700 dark:text-stone-300"
              >
                Unit Cost ({workshopSettings.general.currencyCode})
              </label>
              <input
                id="log-cost"
                type="number"
                min="0"
                step="any"
                value={unitCost}
                onChange={(e) => setUnitCost(e.target.value)}
                className="mt-1.5 h-9 w-full rounded-lg border border-stone-300 bg-white px-3 font-mono text-sm tabular-nums text-stone-900 focus:border-[#9A5B25] focus:outline-none focus:ring-2 focus:ring-[#9A5B25]/20 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
              />
            </div>
          </div>

          {/* Summary Strip */}
          {selectedMaterial && (
            <div className="grid grid-cols-2 gap-3 rounded-lg border border-stone-200 bg-stone-50 p-3 text-xs sm:grid-cols-4 dark:border-stone-800 dark:bg-[#161513]">
              <div>
                <div className="text-[11px] text-stone-500 dark:text-stone-400">
                  {isDeliverySheetMaterial(selectedMaterial, selectedMaterialCategory)
                    ? 'Delivery Sheet (Net)'
                    : 'Net Consumed'}
                </div>
                <div className="mt-0.5 font-mono font-semibold tabular-nums text-stone-900 dark:text-stone-100">
                  {formatNumber(netQty)} {selectedUnit?.code ?? ''}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-stone-500 dark:text-stone-400">Total Cost</div>
                <div className="mt-0.5 font-mono font-semibold tabular-nums text-[#9A5B25] dark:text-[#D48B4B]">
                  {formatCurrency(estimatedTotal, workshopSettings)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-stone-500 dark:text-stone-400">Current Stock</div>
                <div className="mt-0.5 font-mono font-semibold tabular-nums text-stone-900 dark:text-stone-100">
                  {formatNumber(selectedMaterial.currentStock)} {selectedUnit?.code ?? ''}
                </div>
              </div>
              {!editingLog && (
                <div>
                  <div className="text-[11px] text-stone-500 dark:text-stone-400">
                    {deductFromStock ? 'After Deduction' : 'Stock Impact'}
                  </div>
                  <div
                    className={`mt-0.5 font-mono font-semibold tabular-nums ${
                      deductFromStock && selectedMaterial.currentStock - qtyNum < 0
                        ? 'text-red-600 dark:text-red-400'
                        : 'text-stone-900 dark:text-stone-100'
                    }`}
                  >
                    {deductFromStock
                      ? `${formatNumber(selectedMaterial.currentStock - qtyNum)} ${selectedUnit?.code ?? ''}`
                      : 'Record only'}
                  </div>
                </div>
              )}
            </div>
          )}

          {!editingLog && (
            <label className="flex items-start gap-3 rounded-lg border border-stone-200 p-3 cursor-pointer dark:border-stone-800">
              <input
                type="checkbox"
                checked={deductFromStock}
                onChange={(e) => setDeductFromStock(e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 rounded border-stone-300 accent-[#9A5B25]"
              />
              <div>
                <div className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                  Deduct from Workshop Inventory Stock
                </div>
                <div className="text-[11px] text-stone-500 dark:text-stone-400">
                  Also creates a Daily Usage stock ledger entry linked to this craftsman and work.
                  Uncheck if logging historical / workshop-scrap items already accounted for.
                </div>
              </div>
            </label>
          )}

          <div>
            <label
              htmlFor="log-notes"
              className="block text-xs font-medium text-stone-700 dark:text-stone-300"
            >
              Notes / Cut Size / Delivery Remarks
            </label>
            <input
              id="log-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Delivery wrapping Jaal / Mattress sheets or side panels cut size"
              className="mt-1.5 h-9 w-full rounded-lg border border-stone-300 bg-white px-3 text-sm text-stone-900 focus:border-[#9A5B25] focus:outline-none focus:ring-2 focus:ring-[#9A5B25]/20 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-stone-200 pt-4 dark:border-stone-800">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-200 dark:hover:bg-stone-800 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={craftsmen.length === 0 || activeMaterials.length === 0}
              className="rounded-lg bg-[#9A5B25] px-4 py-2 text-sm font-medium text-white hover:bg-[#824B1D] disabled:opacity-50 cursor-pointer"
            >
              {editingLog ? 'Save Changes' : 'Save Material Entry'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// 4. Craftsman Detail Modal (Works + Date-Wise Materials Ledger)
// ---------------------------------------------------------------------------

interface CraftsmanDetailModalProps {
  craftsman: Craftsman | null;
  onClose: () => void;
  onEditCraftsman: (c: Craftsman) => void;
  onAddProject: (craftsmanId: string) => void;
  onEditProject: (p: CraftsmanProject) => void;
  onLogMaterial: (craftsmanId: string, projectId?: string) => void;
  onAddMaterial?: () => void;
  onEditLog: (log: CraftsmanMaterialLog) => void;
  onDeleteLog: (log: CraftsmanMaterialLog) => void;
  onExportCsv: (craftsman: Craftsman) => void;
  onPrintCraftsman: (craftsman: Craftsman) => void;
}

export const CraftsmanDetailModal: React.FC<CraftsmanDetailModalProps> = ({
  craftsman,
  onClose,
  onEditCraftsman,
  onAddProject,
  onEditProject,
  onLogMaterial,
  onAddMaterial,
  onEditLog,
  onDeleteLog,
  onExportCsv,
  onPrintCraftsman,
}) => {
  const { craftsmanProjects, craftsmanMaterialLogs, materials, categories, units } = useInventory();
  const { workshopSettings } = useSettings();
  const [selectedProjectFilter, setSelectedProjectFilter] = useState<string>('all');

  const categoryMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  useEffect(() => {
    setSelectedProjectFilter('all');
  }, [craftsman?.id]);

  useEffect(() => {
    if (!craftsman) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [craftsman, onClose]);

  const materialMap = useMemo(() => new Map(materials.map((m) => [m.id, m])), [materials]);
  const unitMap = useMemo(() => new Map(units.map((u) => [u.id, u])), [units]);

  const projects = useMemo(
    () =>
      craftsman
        ? craftsmanProjects
            .filter((p) => p.craftsmanId === craftsman.id)
            .sort((a, b) => b.startDate.localeCompare(a.startDate))
        : [],
    [craftsman, craftsmanProjects]
  );

  const projectMap = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects]);

  const logs = useMemo(() => {
    if (!craftsman) return [];
    return craftsmanMaterialLogs
      .filter(
        (l) =>
          l.craftsmanId === craftsman.id &&
          (selectedProjectFilter === 'all' || l.projectId === selectedProjectFilter)
      )
      .sort((a, b) => b.takenDate.localeCompare(a.takenDate) || b.createdAt.localeCompare(a.createdAt));
  }, [craftsman, craftsmanMaterialLogs, selectedProjectFilter]);

  const groupedByDate = useMemo(() => {
    const groups = new Map<string, CraftsmanMaterialLog[]>();
    for (const log of logs) {
      const list = groups.get(log.takenDate) ?? [];
      list.push(log);
      groups.set(log.takenDate, list);
    }
    return Array.from(groups.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [logs]);

  if (!craftsman) return null;

  const totalCostAllLogs = logs.reduce((sum, l) => sum + l.totalCost, 0);
  const projectCostMap = new Map<string, number>();
  for (const l of craftsmanMaterialLogs) {
    if (l.craftsmanId === craftsman.id) {
      projectCostMap.set(l.projectId, (projectCostMap.get(l.projectId) ?? 0) + l.totalCost);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="craftsman-detail-title"
    >
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col rounded-t-2xl sm:rounded-xl border border-stone-200 bg-white shadow-2xl dark:border-stone-800 dark:bg-[#1C1B19]">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-stone-200 px-5 py-4 dark:border-stone-800">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs text-stone-500 dark:text-stone-400">
                {craftsman.id}
              </span>
              <span
                className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${getCraftsmanStatusBadgeClass(
                  craftsman.status
                )}`}
              >
                {craftsman.status}
              </span>
            </div>
            <h2
              id="craftsman-detail-title"
              className="mt-0.5 text-lg font-bold text-stone-900 dark:text-stone-100"
            >
              {craftsman.name}
            </h2>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              {[
                craftsman.specialty || 'Carpenter',
                craftsman.phone || null,
                craftsman.dailyRate > 0
                  ? `Rate: ${formatCurrency(craftsman.dailyRate, workshopSettings)}/day`
                  : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onExportCsv(craftsman)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-200 dark:hover:bg-stone-800 cursor-pointer"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              <span>CSV</span>
            </button>
            <button
              type="button"
              onClick={() => onPrintCraftsman(craftsman)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-200 dark:hover:bg-stone-800 cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Print</span>
            </button>
            <button
              type="button"
              onClick={() => onEditCraftsman(craftsman)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-200 dark:hover:bg-stone-800 cursor-pointer"
            >
              <Pencil className="h-3.5 w-3.5" />
              <span>Edit</span>
            </button>
            {onAddMaterial && (
              <button
                type="button"
                onClick={onAddMaterial}
                className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-200 dark:hover:bg-stone-800 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>New Material</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onLogMaterial(craftsman.id)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#9A5B25] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#824B1D] cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Log Material</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-md p-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700 dark:hover:bg-stone-800 cursor-pointer"
              aria-label="Close craftsman detail"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="overflow-y-auto px-5 py-4 space-y-6">
          {/* Quick KPIs */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-lg border border-stone-200 bg-stone-50 p-3 dark:border-stone-800 dark:bg-[#161513]">
              <div className="text-[11px] text-stone-500 dark:text-stone-400">Assigned Works</div>
              <div className="mt-0.5 font-mono text-base font-bold tabular-nums text-stone-900 dark:text-stone-100">
                {projects.length}
              </div>
            </div>
            <div className="rounded-lg border border-stone-200 bg-stone-50 p-3 dark:border-stone-800 dark:bg-[#161513]">
              <div className="text-[11px] text-stone-500 dark:text-stone-400">Active Works</div>
              <div className="mt-0.5 font-mono text-base font-bold tabular-nums text-amber-700 dark:text-amber-400">
                {projects.filter((p) => p.status === 'In Progress' || p.status === 'Planned').length}
              </div>
            </div>
            <div className="rounded-lg border border-stone-200 bg-stone-50 p-3 dark:border-stone-800 dark:bg-[#161513]">
              <div className="text-[11px] text-stone-500 dark:text-stone-400">Material Entries</div>
              <div className="mt-0.5 font-mono text-base font-bold tabular-nums text-stone-900 dark:text-stone-100">
                {logs.length}
              </div>
            </div>
            <div className="rounded-lg border border-stone-200 bg-stone-50 p-3 dark:border-stone-800 dark:bg-[#161513]">
              <div className="text-[11px] text-stone-500 dark:text-stone-400">Materials Value</div>
              <div className="mt-0.5 font-mono text-base font-bold tabular-nums text-[#9A5B25] dark:text-[#D48B4B]">
                {formatCurrency(totalCostAllLogs, workshopSettings)}
              </div>
            </div>
          </div>

          {craftsman.notes && (
            <div className="rounded-lg border border-stone-200 bg-stone-50/70 px-3.5 py-2.5 text-xs text-stone-600 dark:border-stone-800 dark:bg-[#161513] dark:text-stone-300">
              <span className="font-semibold text-stone-800 dark:text-stone-200">Notes: </span>
              {craftsman.notes}
            </div>
          )}

          {/* Assigned Works / Projects Section */}
          <div>
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                Works &amp; Projects ({projects.length})
              </h3>
              <button
                type="button"
                onClick={() => onAddProject(craftsman.id)}
                className="inline-flex items-center gap-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-xs font-medium text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-200 dark:hover:bg-stone-800 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Assign Work</span>
              </button>
            </div>

            {projects.length === 0 ? (
              <div className="rounded-lg border border-dashed border-stone-300 p-4 text-center text-xs text-stone-500 dark:border-stone-700 dark:text-stone-400">
                No works assigned yet. Click &ldquo;Assign Work&rdquo; to track a furniture project.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {projects.map((proj) => {
                  const isFiltered = selectedProjectFilter === proj.id;
                  const projCost = projectCostMap.get(proj.id) ?? 0;
                  return (
                    <div
                      key={proj.id}
                      className={`rounded-lg border p-3 transition-colors ${
                        isFiltered
                          ? 'border-[#9A5B25] bg-[#9A5B25]/5 dark:border-[#D48B4B] dark:bg-[#9A5B25]/10'
                          : 'border-stone-200 bg-white dark:border-stone-800 dark:bg-[#252320]/60'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedProjectFilter((prev) =>
                              prev === proj.id ? 'all' : proj.id
                            )
                          }
                          className="min-w-0 flex-1 text-left cursor-pointer"
                        >
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[11px] font-semibold text-[#9A5B25] dark:text-[#D48B4B]">
                              {proj.projectCode}
                            </span>
                            <span
                              className={`rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${getWorkStatusBadgeClass(
                                proj.status
                              )}`}
                            >
                              {proj.status}
                            </span>
                          </div>
                          <div className="mt-1 truncate text-sm font-semibold text-stone-900 dark:text-stone-100">
                            {proj.title}
                          </div>
                          <div className="mt-0.5 text-[11px] text-stone-500 dark:text-stone-400">
                            {proj.clientName ? `${proj.clientName} · ` : ''}
                            Start: <span className="font-mono">{proj.startDate}</span>
                            {proj.targetDate && (
                              <>
                                {' · '}Due: <span className="font-mono">{proj.targetDate}</span>
                              </>
                            )}
                          </div>
                        </button>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => onLogMaterial(craftsman.id, proj.id)}
                            className="rounded-md p-1.5 text-[#9A5B25] hover:bg-amber-50 dark:text-[#D48B4B] dark:hover:bg-stone-800 cursor-pointer"
                            title="Log material for this work"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onEditProject(proj)}
                            className="rounded-md p-1.5 text-stone-500 hover:bg-stone-100 dark:text-stone-400 dark:hover:bg-stone-800 cursor-pointer"
                            title="Edit work"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="mt-2 flex items-center justify-between border-t border-stone-100 pt-2 text-[11px] dark:border-stone-800">
                        <span className="text-stone-500 dark:text-stone-400">
                          {isFiltered ? 'Showing materials below' : 'Click to filter materials'}
                        </span>
                        <span className="font-mono font-semibold tabular-nums text-stone-900 dark:text-stone-100">
                          {formatCurrency(projCost, workshopSettings)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Date-Wise Material Logs */}
          <div>
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                Date-Wise Raw Materials Taken ({logs.length})
              </h3>
              {selectedProjectFilter !== 'all' && (
                <button
                  type="button"
                  onClick={() => setSelectedProjectFilter('all')}
                  className="text-xs font-medium text-[#9A5B25] hover:underline dark:text-[#D48B4B] cursor-pointer"
                >
                  Show All Works
                </button>
              )}
            </div>

            {groupedByDate.length === 0 ? (
              <div className="rounded-lg border border-dashed border-stone-300 p-6 text-center text-xs text-stone-500 dark:border-stone-700 dark:text-stone-400">
                No raw material entries recorded for this selection yet.
              </div>
            ) : (
              <div className="space-y-3">
                {groupedByDate.map(([dateStr, dayLogs]) => {
                  const dayTotal = dayLogs.reduce((s, l) => s + l.totalCost, 0);
                  return (
                    <div
                      key={dateStr}
                      className="overflow-hidden rounded-lg border border-stone-200 dark:border-stone-800"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 bg-stone-50 px-3.5 py-2 text-xs dark:border-stone-800 dark:bg-[#161513]">
                        <div className="flex items-center gap-2 font-semibold text-stone-900 dark:text-stone-100">
                          <Calendar className="h-3.5 w-3.5 text-[#9A5B25] dark:text-[#D48B4B]" />
                          <span>{formatRelativeDate(dateStr, workshopSettings)}</span>
                          <span className="font-mono text-[11px] font-normal text-stone-500 dark:text-stone-400">
                            ({dateStr})
                          </span>
                        </div>
                        <div className="flex items-center gap-3 font-mono text-[11px] tabular-nums">
                          <span className="text-stone-500 dark:text-stone-400">
                            {dayLogs.length} item{dayLogs.length === 1 ? '' : 's'}
                          </span>
                          <span className="font-semibold text-stone-900 dark:text-stone-100">
                            {formatCurrency(dayTotal, workshopSettings)}
                          </span>
                        </div>
                      </div>

                      <div className="divide-y divide-stone-100 dark:divide-stone-800">
                        {dayLogs.map((log) => {
                          const mat = materialMap.get(log.materialId);
                          const cat = mat ? categoryMap.get(mat.categoryId) ?? null : null;
                          const aliasSub = getMaterialAliasSubtitle(
                            mat,
                            cat,
                            log.materialNameSnapshot
                          );
                          const unit = mat ? unitMap.get(mat.unitId) : null;
                          const unitCode = unit?.code ?? log.unitCodeSnapshot ?? '';
                          const proj = projectMap.get(log.projectId);
                          const netQty = Math.max(0, log.quantity - (log.returnedQuantity || 0));

                          return (
                            <div
                              key={log.id}
                              className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-medium text-stone-900 dark:text-stone-100">
                                    {mat?.materialName ?? log.materialNameSnapshot ?? log.materialId}
                                  </span>
                                  <span className="font-mono text-[11px] text-stone-500 dark:text-stone-400">
                                    {mat?.materialCode ?? log.materialCodeSnapshot ?? ''}
                                  </span>
                                  {proj && (
                                    <span className="rounded-md border border-stone-200 bg-stone-50 px-1.5 py-0.5 text-[10px] text-stone-600 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-300">
                                      {proj.projectCode} · {proj.title}
                                    </span>
                                  )}
                                </div>
                                {(aliasSub || log.notes) && (
                                  <div className="mt-0.5 text-[11px] text-stone-500 dark:text-stone-400">
                                    {[aliasSub, log.notes].filter(Boolean).join(' · ')}
                                  </div>
                                )}
                              </div>

                              <div className="flex items-center gap-4 shrink-0">
                                <div className="text-right font-mono tabular-nums">
                                  <div className="font-semibold text-stone-900 dark:text-stone-100">
                                    {formatNumber(netQty)} {unitCode}
                                    {log.returnedQuantity > 0 && (
                                      <span className="ml-1 text-[10px] font-normal text-stone-500">
                                        ({formatNumber(log.quantity)} taken, {formatNumber(log.returnedQuantity)} ret)
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[11px] text-[#9A5B25] dark:text-[#D48B4B]">
                                    {formatCurrency(log.totalCost, workshopSettings)}
                                  </div>
                                </div>

                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => onEditLog(log)}
                                    className="rounded-md p-1.5 text-stone-500 hover:bg-stone-100 dark:text-stone-400 dark:hover:bg-stone-800 cursor-pointer"
                                    title="Edit log"
                                  >
                                    <Pencil className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onDeleteLog(log)}
                                    className="rounded-md p-1.5 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/30 cursor-pointer"
                                    title="Delete log"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// 5. Project Detail Modal (Work Info + Date-Wise Materials)
// ---------------------------------------------------------------------------

interface ProjectDetailModalProps {
  project: CraftsmanProject | null;
  onClose: () => void;
  onEditProject: (p: CraftsmanProject) => void;
  onLogMaterial: (craftsmanId: string, projectId: string) => void;
  onAddMaterial?: () => void;
  onEditLog: (log: CraftsmanMaterialLog) => void;
  onDeleteLog: (log: CraftsmanMaterialLog) => void;
  onPrintProject: (project: CraftsmanProject) => void;
}

export const ProjectDetailModal: React.FC<ProjectDetailModalProps> = ({
  project,
  onClose,
  onEditProject,
  onLogMaterial,
  onAddMaterial,
  onEditLog,
  onDeleteLog,
  onPrintProject,
}) => {
  const { craftsmen, craftsmanMaterialLogs, materials, categories, units } = useInventory();
  const { workshopSettings } = useSettings();

  useEffect(() => {
    if (!project) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [project, onClose]);

  const materialMap = useMemo(() => new Map(materials.map((m) => [m.id, m])), [materials]);
  const categoryMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const unitMap = useMemo(() => new Map(units.map((u) => [u.id, u])), [units]);
  const craftsman = useMemo(
    () => (project ? craftsmen.find((c) => c.id === project.craftsmanId) ?? null : null),
    [craftsmen, project]
  );

  const logs = useMemo(() => {
    if (!project) return [];
    return craftsmanMaterialLogs
      .filter((l) => l.projectId === project.id)
      .sort((a, b) => b.takenDate.localeCompare(a.takenDate) || b.createdAt.localeCompare(a.createdAt));
  }, [project, craftsmanMaterialLogs]);

  if (!project) return null;

  const totalCost = logs.reduce((s, l) => s + l.totalCost, 0);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="project-detail-title"
    >
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col rounded-t-2xl sm:rounded-xl border border-stone-200 bg-white shadow-2xl dark:border-stone-800 dark:bg-[#1C1B19]">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-stone-200 px-5 py-4 dark:border-stone-800">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs font-semibold text-[#9A5B25] dark:text-[#D48B4B]">
                {project.projectCode}
              </span>
              <span
                className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${getWorkStatusBadgeClass(
                  project.status
                )}`}
              >
                {project.status}
              </span>
            </div>
            <h2
              id="project-detail-title"
              className="mt-0.5 text-lg font-bold text-stone-900 dark:text-stone-100"
            >
              {project.title}
            </h2>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              Craftsman: <span className="font-medium text-stone-700 dark:text-stone-200">{craftsman?.name ?? project.craftsmanId}</span>
              {project.clientName ? ` · Client/Room: ${project.clientName}` : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onPrintProject(project)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-200 dark:hover:bg-stone-800 cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Print</span>
            </button>
            <button
              type="button"
              onClick={() => onEditProject(project)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-200 dark:hover:bg-stone-800 cursor-pointer"
            >
              <Pencil className="h-3.5 w-3.5" />
              <span>Edit</span>
            </button>
            {onAddMaterial && (
              <button
                type="button"
                onClick={onAddMaterial}
                className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-200 dark:hover:bg-stone-800 cursor-pointer"
              >
                <Package className="h-3.5 w-3.5" />
                <span>New Material</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onLogMaterial(project.craftsmanId, project.id)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#9A5B25] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#824B1D] cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Log Material</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-md p-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700 dark:hover:bg-stone-800 cursor-pointer"
              aria-label="Close project detail"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="overflow-y-auto px-5 py-4 space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
            <div className="rounded-lg border border-stone-200 bg-stone-50 p-3 dark:border-stone-800 dark:bg-[#161513]">
              <div className="text-[11px] text-stone-500 dark:text-stone-400">Start Date</div>
              <div className="mt-0.5 font-mono font-semibold text-stone-900 dark:text-stone-100">
                {project.startDate || '—'}
              </div>
            </div>
            <div className="rounded-lg border border-stone-200 bg-stone-50 p-3 dark:border-stone-800 dark:bg-[#161513]">
              <div className="text-[11px] text-stone-500 dark:text-stone-400">Target Date</div>
              <div className="mt-0.5 font-mono font-semibold text-stone-900 dark:text-stone-100">
                {project.targetDate || '—'}
              </div>
            </div>
            <div className="rounded-lg border border-stone-200 bg-stone-50 p-3 dark:border-stone-800 dark:bg-[#161513]">
              <div className="text-[11px] text-stone-500 dark:text-stone-400">Items Logged</div>
              <div className="mt-0.5 font-mono font-semibold tabular-nums text-stone-900 dark:text-stone-100">
                {logs.length}
              </div>
            </div>
            <div className="rounded-lg border border-stone-200 bg-stone-50 p-3 dark:border-stone-800 dark:bg-[#161513]">
              <div className="text-[11px] text-stone-500 dark:text-stone-400">Total Material Cost</div>
              <div className="mt-0.5 font-mono font-semibold tabular-nums text-[#9A5B25] dark:text-[#D48B4B]">
                {formatCurrency(totalCost, workshopSettings)}
              </div>
            </div>
          </div>

          {(project.description || project.notes) && (
            <div className="rounded-lg border border-stone-200 bg-stone-50/60 p-3 text-xs text-stone-600 dark:border-stone-800 dark:bg-[#161513] dark:text-stone-300 space-y-1">
              {project.description && (
                <div>
                  <span className="font-semibold text-stone-800 dark:text-stone-200">Scope: </span>
                  {project.description}
                </div>
              )}
              {project.notes && (
                <div>
                  <span className="font-semibold text-stone-800 dark:text-stone-200">Notes: </span>
                  {project.notes}
                </div>
              )}
            </div>
          )}

          <div>
            <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-stone-900 dark:text-stone-100">
              <Hammer className="h-4 w-4 text-[#9A5B25] dark:text-[#D48B4B]" />
              <span>Date-Wise Raw Materials Taken</span>
            </h3>

            {logs.length === 0 ? (
              <div className="rounded-lg border border-dashed border-stone-300 p-6 text-center text-xs text-stone-500 dark:border-stone-700 dark:text-stone-400">
                No materials logged for this work yet.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-stone-200 dark:border-stone-800">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="border-b border-stone-200 bg-stone-50 text-stone-500 dark:border-stone-800 dark:bg-[#161513] dark:text-stone-400">
                    <tr>
                      <th className="px-3 py-2 font-medium">Date</th>
                      <th className="px-3 py-2 font-medium">Material</th>
                      <th className="px-3 py-2 text-right font-medium">Qty Taken</th>
                      <th className="px-3 py-2 text-right font-medium">Net Qty</th>
                      <th className="px-3 py-2 text-right font-medium">Total Cost</th>
                      <th className="px-3 py-2 text-right font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                    {logs.map((log) => {
                      const mat = materialMap.get(log.materialId);
                      const cat = mat ? categoryMap.get(mat.categoryId) ?? null : null;
                      const aliasSub = getMaterialAliasSubtitle(mat, cat, log.materialNameSnapshot);
                      const unit = mat ? unitMap.get(mat.unitId) : null;
                      const unitCode = unit?.code ?? log.unitCodeSnapshot ?? '';
                      const netQty = Math.max(0, log.quantity - (log.returnedQuantity || 0));

                      return (
                        <tr key={log.id}>
                          <td className="whitespace-nowrap px-3 py-2 font-mono text-stone-700 dark:text-stone-300">
                            {log.takenDate}
                          </td>
                          <td className="px-3 py-2">
                            <div className="font-medium text-stone-900 dark:text-stone-100">
                              {mat?.materialName ?? log.materialNameSnapshot ?? log.materialId}
                            </div>
                            {(aliasSub || log.notes) && (
                              <div className="text-[11px] text-stone-500 dark:text-stone-400">
                                {[aliasSub, log.notes].filter(Boolean).join(' · ')}
                              </div>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 text-right font-mono tabular-nums text-stone-700 dark:text-stone-300">
                            {formatNumber(log.quantity)} {unitCode}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 text-right font-mono tabular-nums font-medium text-stone-900 dark:text-stone-100">
                            {formatNumber(netQty)} {unitCode}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 text-right font-mono tabular-nums font-semibold text-stone-900 dark:text-stone-100">
                            {formatCurrency(log.totalCost, workshopSettings)}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => onEditLog(log)}
                                className="rounded p-1 text-stone-500 hover:bg-stone-100 dark:text-stone-400 dark:hover:bg-stone-800 cursor-pointer"
                                title="Edit entry"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteLog(log)}
                                className="rounded p-1 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/30 cursor-pointer"
                                title="Delete entry"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
