import React from 'react';
import { Calendar, RotateCcw } from 'lucide-react';
import { useInventory } from '../../context/InventoryContext';
import { ExportDatePreset, ReportFilterState } from '../../types/inventory';
import { ExportMenu, ExportMenuItem } from './ExportMenu';

interface UniversalExportToolbarProps {
  filters: ReportFilterState;
  onChangeFilters: (next: ReportFilterState) => void;
  recordCount: number;
  entityLabel?: string;
  showDateFilter?: boolean;
  showMaterialFilter?: boolean;
  showCategoryFilter?: boolean;
  showSupplierFilter?: boolean;
  showProjectFilter?: boolean;
  showDepartmentFilter?: boolean;
  showStatusFilter?: boolean;
  statusOptions?: Array<{ value: string; label: string }>;
  onPreviewPdf: () => void;
  onDownloadPdf: () => void;
  onPrint: () => void;
  onExportExcel: () => void;
  onExportCsv: () => void;
  extraMenuItems?: ExportMenuItem[];
  extraActions?: React.ReactNode;
  exportLabel?: string;
}

const DATE_PRESET_OPTIONS: Array<{ value: ExportDatePreset; label: string }> = [
  { value: 'all', label: 'All Dates' },
  { value: 'today', label: 'Today' },
  { value: 'yesterday', label: 'Yesterday' },
  { value: 'this_week', label: 'This Week' },
  { value: 'this_month', label: 'This Month' },
  { value: 'last_month', label: 'Last Month' },
  { value: 'this_year', label: 'This Year' },
  { value: 'custom', label: 'Custom Range' },
];

export const UniversalExportToolbar: React.FC<UniversalExportToolbarProps> = ({
  filters,
  onChangeFilters,
  recordCount,
  entityLabel = 'records',
  showDateFilter = true,
  showMaterialFilter = false,
  showCategoryFilter = false,
  showSupplierFilter = false,
  showProjectFilter = false,
  showDepartmentFilter = false,
  showStatusFilter = false,
  statusOptions = [],
  onPreviewPdf,
  onDownloadPdf,
  onPrint,
  onExportExcel,
  onExportCsv,
  extraMenuItems = [],
  extraActions,
  exportLabel = 'Export',
}) => {
  const { materials, categories, transactions } = useInventory();

  const supplierOptions = React.useMemo(() => {
    const names = new Set<string>();
    for (const m of materials) {
      if (m.supplier.trim()) names.add(m.supplier.trim());
    }
    for (const t of transactions) {
      if (t.type === 'incoming' && t.counterparty.trim()) names.add(t.counterparty.trim());
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [materials, transactions]);

  const projectOptions = React.useMemo(() => {
    const names = new Set<string>();
    for (const t of transactions) {
      if (t.projectName?.trim()) names.add(t.projectName.trim());
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [transactions]);

  const departmentOptions = React.useMemo(() => {
    const names = new Set<string>();
    for (const t of transactions) {
      if (t.type === 'usage' && t.reasonOrDepartment.trim()) {
        names.add(t.reasonOrDepartment.trim());
      }
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [transactions]);

  const [emptyNotice, setEmptyNotice] = React.useState(false);

  const guardNonEmpty = (action: () => void) => {
    if (recordCount === 0) {
      setEmptyNotice(true);
      return;
    }
    setEmptyNotice(false);
    action();
  };

  React.useEffect(() => {
    if (recordCount > 0 && emptyNotice) {
      setEmptyNotice(false);
    }
  }, [recordCount, emptyNotice]);

  const hasFilters =
    filters.datePreset !== 'all' ||
    filters.materialId !== 'all' ||
    filters.categoryId !== 'all' ||
    filters.supplier !== 'all' ||
    filters.project !== 'all' ||
    filters.department !== 'all' ||
    filters.status !== 'all';

  const selectClass =
    'h-9 rounded-lg border border-stone-200 bg-white px-2.5 text-xs text-stone-800 focus:border-[#9A5B25] focus:outline-none focus:ring-2 focus:ring-[#9A5B25]/15 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100 cursor-pointer';

  const menuItems: ExportMenuItem[] = [
    {
      id: 'preview-pdf',
      label: 'Preview PDF',
      icon: 'preview',
      onClick: () => guardNonEmpty(onPreviewPdf),
    },
    {
      id: 'download-pdf',
      label: 'Download PDF',
      icon: 'pdf',
      onClick: () => guardNonEmpty(onDownloadPdf),
    },
    {
      id: 'print',
      label: 'Print A4',
      icon: 'print',
      onClick: () => guardNonEmpty(onPrint),
    },
    {
      id: 'excel',
      label: 'Export Excel (.xlsx)',
      icon: 'excel',
      dividerBefore: true,
      onClick: () => guardNonEmpty(onExportExcel),
    },
    {
      id: 'csv',
      label: 'Export CSV',
      icon: 'csv',
      onClick: () => guardNonEmpty(onExportCsv),
    },
    ...extraMenuItems.map((item, index) => ({
      ...item,
      dividerBefore: index === 0 ? true : item.dividerBefore,
    })),
  ];

  return (
    <div className="space-y-2.5 rounded-xl border border-stone-200 bg-white p-3.5 dark:border-stone-800 dark:bg-[#1C1B19]">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        {/* Filter Controls */}
        <div className="flex flex-wrap items-center gap-2">
          {showDateFilter && (
            <div className="inline-flex items-center gap-1.5">
              <Calendar className="h-3.5 w-3.5 text-stone-400" aria-hidden="true" />
              <select
                aria-label="Date range preset"
                value={filters.datePreset}
                onChange={(e) =>
                  onChangeFilters({
                    ...filters,
                    datePreset: e.target.value as ExportDatePreset,
                  })
                }
                className={selectClass}
              >
                {DATE_PRESET_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          {showDateFilter && filters.datePreset === 'custom' && (
            <div className="inline-flex flex-wrap items-center gap-1.5">
              <input
                type="date"
                aria-label="Start date"
                value={filters.startDate}
                onChange={(e) => onChangeFilters({ ...filters, startDate: e.target.value })}
                className={`${selectClass} font-mono`}
              />
              <span className="text-xs text-stone-400">to</span>
              <input
                type="date"
                aria-label="End date"
                value={filters.endDate}
                onChange={(e) => onChangeFilters({ ...filters, endDate: e.target.value })}
                className={`${selectClass} font-mono`}
              />
            </div>
          )}

          {showCategoryFilter && (
            <select
              aria-label="Filter by category"
              value={filters.categoryId}
              onChange={(e) => onChangeFilters({ ...filters, categoryId: e.target.value })}
              className={selectClass}
            >
              <option value="all">All Categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}

          {showMaterialFilter && (
            <select
              aria-label="Filter by material"
              value={filters.materialId}
              onChange={(e) => onChangeFilters({ ...filters, materialId: e.target.value })}
              className={`${selectClass} max-w-[190px]`}
            >
              <option value="all">All Materials</option>
              {materials.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.materialCode} — {m.materialName}
                </option>
              ))}
            </select>
          )}

          {showSupplierFilter && (
            <select
              aria-label="Filter by supplier"
              value={filters.supplier}
              onChange={(e) => onChangeFilters({ ...filters, supplier: e.target.value })}
              className={selectClass}
            >
              <option value="all">All Suppliers</option>
              {supplierOptions.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          )}

          {showDepartmentFilter && (
            <select
              aria-label="Filter by department"
              value={filters.department}
              onChange={(e) => onChangeFilters({ ...filters, department: e.target.value })}
              className={selectClass}
            >
              <option value="all">All Departments</option>
              {departmentOptions.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          )}

          {showProjectFilter && projectOptions.length > 0 && (
            <select
              aria-label="Filter by project"
              value={filters.project}
              onChange={(e) => onChangeFilters({ ...filters, project: e.target.value })}
              className={selectClass}
            >
              <option value="all">All Projects</option>
              {projectOptions.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          )}

          {showStatusFilter && statusOptions.length > 0 && (
            <select
              aria-label="Filter by status"
              value={filters.status}
              onChange={(e) => onChangeFilters({ ...filters, status: e.target.value })}
              className={selectClass}
            >
              <option value="all">All Statuses</option>
              {statusOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          )}

          {hasFilters && (
            <button
              type="button"
              onClick={() =>
                onChangeFilters({
                  datePreset: 'all',
                  startDate: '',
                  endDate: '',
                  materialId: 'all',
                  categoryId: 'all',
                  supplier: 'all',
                  project: 'all',
                  department: 'all',
                  status: 'all',
                  searchQuery: filters.searchQuery,
                })
              }
              className="inline-flex items-center gap-1 text-xs font-medium text-[#9A5B25] hover:underline dark:text-[#D48B4B] cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Reset</span>
            </button>
          )}
        </div>

        {/* Consolidated Export Menu */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {extraActions}
          <ExportMenu
            label={exportLabel}
            items={menuItems}
            beforeOpen={() => {
              if (recordCount === 0 && extraMenuItems.length === 0) {
                setEmptyNotice(true);
                return false;
              }
              setEmptyNotice(false);
              return true;
            }}
          />
        </div>
      </div>

      {emptyNotice && (
        <div
          role="status"
          className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300"
        >
          No {entityLabel} match the currently selected filters. Clear or broaden your filters before exporting.
        </div>
      )}
    </div>
  );
};
