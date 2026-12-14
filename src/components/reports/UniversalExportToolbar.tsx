import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Calendar, MoreVertical, RotateCcw } from 'lucide-react';
import { useInventory } from '../../context/InventoryContext';
import { formatIsoDateLocal } from '../../services/reportAnalytics';
import { ExportDatePreset, ReportFilterState } from '../../types/inventory';
import { ExportMenu, ExportMenuItem } from './ExportMenu';

interface UniversalExportToolbarProps {
  filters: ReportFilterState;
  onChangeFilters: (next: ReportFilterState) => void;
  recordCount: number;
  entityLabel?: string;
  defaultDatePreset?: ExportDatePreset;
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
  { value: 'today', label: 'Today' },
  { value: 'yesterday', label: 'Yesterday' },
  { value: 'this_week', label: 'This Week' },
  { value: 'this_month', label: 'This Month' },
  { value: 'last_month', label: 'Last Month' },
  { value: 'this_year', label: 'This Year' },
  { value: 'all', label: 'All Dates' },
  { value: 'custom', label: 'Custom Range' },
];

export const UniversalExportToolbar: React.FC<UniversalExportToolbarProps> = ({
  filters,
  onChangeFilters,
  recordCount,
  entityLabel = 'records',
  defaultDatePreset = 'today',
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

  const [emptyNotice, setEmptyNotice] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [optionsCoords, setOptionsCoords] = useState<{ top: number; left: number }>({
    top: 0,
    left: 12,
  });
  const optionsTriggerRef = useRef<HTMLButtonElement>(null);
  const optionsMenuRef = useRef<HTMLDivElement>(null);

  const updateOptionsPosition = useCallback(() => {
    const btn = optionsTriggerRef.current;
    if (!btn || typeof window === 'undefined') return;
    const rect = btn.getBoundingClientRect();
    const padding = 12;
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;
    const menuWidth = Math.min(optionsMenuRef.current?.offsetWidth ?? 210, viewportW - padding * 2);
    const menuHeight = optionsMenuRef.current?.offsetHeight ?? 96;

    const rightAlignedLeft = rect.right - menuWidth;
    const left =
      rightAlignedLeft < padding
        ? Math.max(padding, Math.min(rect.left, viewportW - menuWidth - padding))
        : Math.min(rightAlignedLeft, viewportW - menuWidth - padding);

    const spaceBelow = viewportH - rect.bottom - padding;
    const spaceAbove = rect.top - padding;
    const top =
      menuHeight > spaceBelow && spaceAbove > spaceBelow
        ? Math.max(padding, rect.top - menuHeight - 6)
        : Math.min(rect.bottom + 6, Math.max(padding, viewportH - menuHeight - padding));

    setOptionsCoords({ top, left });
  }, []);

  useLayoutEffect(() => {
    if (!optionsOpen) return;
    updateOptionsPosition();
  }, [optionsOpen, updateOptionsPosition]);

  useEffect(() => {
    if (!optionsOpen) return;
    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      if (
        optionsTriggerRef.current?.contains(target) ||
        optionsMenuRef.current?.contains(target)
      ) {
        return;
      }
      setOptionsOpen(false);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOptionsOpen(false);
    };
    const handleReposition = () => updateOptionsPosition();

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
    };
  }, [optionsOpen, updateOptionsPosition]);

  const guardNonEmpty = (action: () => void) => {
    if (recordCount === 0) {
      setEmptyNotice(true);
      return;
    }
    setEmptyNotice(false);
    action();
  };

  useEffect(() => {
    if (recordCount > 0 && emptyNotice) {
      setEmptyNotice(false);
    }
  }, [recordCount, emptyNotice]);

  const hasNonDefaultFilters =
    filters.datePreset !== defaultDatePreset ||
    filters.startDate !== '' ||
    filters.endDate !== '' ||
    filters.materialId !== 'all' ||
    filters.categoryId !== 'all' ||
    filters.supplier !== 'all' ||
    filters.project !== 'all' ||
    filters.department !== 'all' ||
    filters.status !== 'all' ||
    filters.searchQuery.trim() !== '';

  const handleResetFilters = () => {
    setOptionsOpen(false);
    onChangeFilters({
      datePreset: defaultDatePreset,
      startDate: '',
      endDate: '',
      materialId: 'all',
      categoryId: 'all',
      supplier: 'all',
      project: 'all',
      department: 'all',
      status: 'all',
      searchQuery: '',
    });
  };

  const handleShowAllDates = () => {
    setOptionsOpen(false);
    onChangeFilters({
      ...filters,
      datePreset: 'all',
      startDate: '',
      endDate: '',
    });
  };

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

  const optionsPopup =
    optionsOpen &&
    typeof document !== 'undefined' &&
    createPortal(
      <div
        ref={optionsMenuRef}
        role="menu"
        style={{ top: `${optionsCoords.top}px`, left: `${optionsCoords.left}px` }}
        className="fixed z-[80] min-w-[200px] max-w-[calc(100vw-24px)] rounded-xl border border-stone-200 bg-white py-1.5 shadow-xl dark:border-stone-700 dark:bg-[#1C1B19]"
      >
        {showDateFilter && filters.datePreset !== 'all' && (
          <button
            type="button"
            role="menuitem"
            onClick={handleShowAllDates}
            className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-stone-700 hover:bg-stone-50 dark:text-stone-200 dark:hover:bg-stone-800/80 cursor-pointer"
          >
            <Calendar className="h-3.5 w-3.5 shrink-0 text-stone-500 dark:text-stone-400" aria-hidden="true" />
            <span>Show All Dates</span>
          </button>
        )}
        <button
          type="button"
          role="menuitem"
          disabled={!hasNonDefaultFilters}
          onClick={handleResetFilters}
          className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-stone-700 hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-40 dark:text-stone-200 dark:hover:bg-stone-800/80 cursor-pointer"
        >
          <RotateCcw className="h-3.5 w-3.5 shrink-0 text-[#9A5B25] dark:text-[#D48B4B]" aria-hidden="true" />
          <span>Reset Filters (Today)</span>
        </button>
      </div>,
      document.body
    );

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
                onChange={(e) => {
                  const nextPreset = e.target.value as ExportDatePreset;
                  const todayStr = formatIsoDateLocal(new Date());
                  onChangeFilters({
                    ...filters,
                    datePreset: nextPreset,
                    startDate:
                      nextPreset === 'custom' ? filters.startDate || todayStr : filters.startDate,
                    endDate:
                      nextPreset === 'custom' ? filters.endDate || todayStr : filters.endDate,
                  });
                }}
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
        </div>

        {/* Consolidated Export Menu & Three-Dots Filter Options */}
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
          <button
            ref={optionsTriggerRef}
            type="button"
            aria-haspopup="menu"
            aria-expanded={optionsOpen}
            aria-label="More filter options"
            onClick={() => setOptionsOpen((prev) => !prev)}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-600 hover:bg-stone-50 hover:text-stone-900 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-300 dark:hover:bg-stone-800 dark:hover:text-stone-100 transition-colors cursor-pointer shrink-0"
          >
            <MoreVertical className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {optionsPopup}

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
