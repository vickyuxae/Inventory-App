import React, { useMemo, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Eye,
  FileText,
  Filter,
  Hammer,
  Package,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  UserPlus,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { useInventory } from '../../context/InventoryContext';
import { useSettings } from '../../context/SettingsContext';
import { extractCraftsmanNameFromUsageTx } from '../../services/craftsmanUsageSync';
import {
  getMaterialAliasSubtitle,
  getMaterialSearchAliases,
  isDeliverySheetMaterial,
} from '../../services/materialClassification';
import { formatCurrency, formatNumber, formatRelativeDate } from '../../services/storage';
import {
  Craftsman,
  CraftsmanMaterialLog,
  CraftsmanProject,
  CraftsmanStatus,
  CraftsmanWorkStatus,
} from '../../types/inventory';
import { EmptyState } from '../common/EmptyState';
import { MaterialFormModal } from '../materials/MaterialFormModal';
import { ExportMenu } from '../reports/ExportMenu';
import { PrintableReportData } from '../reports/PrintableReportSheet';
import { useReportExport } from '../reports/ReportExportContext';
import {
  CraftsmanDetailModal,
  CraftsmanFormModal,
  getWorkStatusBadgeClass,
  MaterialLogFormModal,
  ProjectDetailModal,
  ProjectFormModal,
} from './CraftsmanModals';

type ActiveTab = 'date_log' | 'craftsmen' | 'works';
type DateRangePreset = 'all' | 'today' | 'last_7_days' | 'this_month' | 'custom';
type MaterialScope = 'all' | 'carpentry' | 'delivery_sheets';

function localYmd(d = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getPresetBounds(preset: DateRangePreset): { start: string; end: string } {
  const today = new Date();
  const todayStr = localYmd(today);
  if (preset === 'today') return { start: todayStr, end: todayStr };
  if (preset === 'last_7_days') {
    const start = new Date(today);
    start.setDate(start.getDate() - 6);
    return { start: localYmd(start), end: todayStr };
  }
  if (preset === 'this_month') {
    const start = new Date(today.getFullYear(), today.getMonth(), 1);
    return { start: localYmd(start), end: todayStr };
  }
  return { start: '', end: '' };
}

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function downloadCsvFile(filename: string, headers: string[], rows: Array<Array<string | number>>) {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => r.map(escapeCsvCell).join(',')),
  ];
  const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const CraftsmenWorkspaceView: React.FC = () => {
  const {
    craftsmen,
    craftsmanProjects,
    craftsmanMaterialLogs,
    materials,
    categories,
    units,
    transactions,
    deleteCraftsman,
    deleteCraftsmanProject,
    deleteCraftsmanMaterialLog,
    updateCraftsmanProject,
    syncCraftsmenFromDailyUsage,
  } = useInventory();
  const { workshopSettings } = useSettings();
  const { printReport } = useReportExport();

  const [activeTab, setActiveTab] = useState<ActiveTab>('date_log');
  const [usageSyncNotice, setUsageSyncNotice] = useState<string | null>(null);

  // Shared lookup maps
  const craftsmanMap = useMemo(() => new Map(craftsmen.map((c) => [c.id, c])), [craftsmen]);
  const projectMap = useMemo(
    () => new Map(craftsmanProjects.map((p) => [p.id, p])),
    [craftsmanProjects]
  );
  const materialMap = useMemo(() => new Map(materials.map((m) => [m.id, m])), [materials]);
  const categoryMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const unitMap = useMemo(() => new Map(units.map((u) => [u.id, u])), [units]);

  const unlinkedUsageCount = useMemo(() => {
    const linkedIds = new Set(
      craftsmanMaterialLogs
        .map((l) => l.linkedTransactionId)
        .filter((id): id is string => Boolean(id))
    );
    return transactions.filter(
      (t) =>
        t.type === 'usage' &&
        t.quantity > 0 &&
        !linkedIds.has(t.id) &&
        Boolean(extractCraftsmanNameFromUsageTx(t))
    ).length;
  }, [transactions, craftsmanMaterialLogs]);

  const handleManualSyncFromDailyUsage = () => {
    const res = syncCraftsmenFromDailyUsage({ includePreviouslySynced: true });
    if (res.addedCraftsmen === 0 && res.addedProjects === 0 && res.addedLogs === 0) {
      setUsageSyncNotice('All Daily Usage records with craftsman names are already synced.');
    } else {
      setUsageSyncNotice(
        `Synced from Daily Usage: ${res.addedCraftsmen} craftsman(men), ${res.addedProjects} work(s), and ${res.addedLogs} material entry(ies).`
      );
    }
  };

  // Tab 1: Date-wise log filters
  const [logSearch, setLogSearch] = useState('');
  const [datePreset, setDatePreset] = useState<DateRangePreset>('today');
  const [dateFrom, setDateFrom] = useState(() => localYmd());
  const [dateTo, setDateTo] = useState(() => localYmd());
  const [logCraftsmanFilter, setLogCraftsmanFilter] = useState('all');
  const [logProjectFilter, setLogProjectFilter] = useState('all');
  const [logMaterialFilter, setLogMaterialFilter] = useState('all');
  const [logMaterialScope, setLogMaterialScope] = useState<MaterialScope>('all');

  // Tab 2: Craftsmen filters
  const [craftsmanSearch, setCraftsmanSearch] = useState('');
  const [craftsmanStatusFilter, setCraftsmanStatusFilter] = useState<'all' | CraftsmanStatus>('all');

  // Tab 3: Works & Projects filters
  const [workSearch, setWorkSearch] = useState('');
  const [workCraftsmanFilter, setWorkCraftsmanFilter] = useState('all');
  const [workStatusFilter, setWorkStatusFilter] = useState<'all' | CraftsmanWorkStatus>('all');

  // Modal states
  const [craftsmanModalOpen, setCraftsmanModalOpen] = useState(false);
  const [editingCraftsman, setEditingCraftsman] = useState<Craftsman | null>(null);

  const [materialModalOpen, setMaterialModalOpen] = useState(false);

  const [projectModalOpen, setProjectModalOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<CraftsmanProject | null>(null);
  const [defaultProjectCraftsmanId, setDefaultProjectCraftsmanId] = useState<string | undefined>(
    undefined
  );

  const [logModalOpen, setLogModalOpen] = useState(false);
  const [editingLog, setEditingLog] = useState<CraftsmanMaterialLog | null>(null);
  const [defaultLogCraftsmanId, setDefaultLogCraftsmanId] = useState<string | undefined>(undefined);
  const [defaultLogProjectId, setDefaultLogProjectId] = useState<string | undefined>(undefined);

  const [inspectingCraftsmanId, setInspectingCraftsmanId] = useState<string | null>(null);
  const [inspectingProjectId, setInspectingProjectId] = useState<string | null>(null);

  // Delete confirmation dialog state (with optional stock restore & cascade toggles)
  const [pendingDelete, setPendingDelete] = useState<
    | { type: 'craftsman'; craftsman: Craftsman; worksCount: number; logsCount: number }
    | { type: 'project'; project: CraftsmanProject; logsCount: number }
    | { type: 'log'; log: CraftsmanMaterialLog }
    | null
  >(null);
  const [restoreStockOnDelete, setRestoreStockOnDelete] = useState(true);
  const [cascadeDeleteChildren, setCascadeDeleteChildren] = useState(true);
  const [actionError, setActionError] = useState<string | null>(null);

  const inspectingCraftsman = useMemo(
    () => (inspectingCraftsmanId ? craftsmanMap.get(inspectingCraftsmanId) ?? null : null),
    [inspectingCraftsmanId, craftsmanMap]
  );
  const inspectingProject = useMemo(
    () => (inspectingProjectId ? projectMap.get(inspectingProjectId) ?? null : null),
    [inspectingProjectId, projectMap]
  );

  // Scoped project dropdown for Date-Wise Log
  const logFilterProjectOptions = useMemo(() => {
    if (logCraftsmanFilter === 'all') return craftsmanProjects;
    return craftsmanProjects.filter((p) => p.craftsmanId === logCraftsmanFilter);
  }, [craftsmanProjects, logCraftsmanFilter]);

  const handlePresetChange = (preset: DateRangePreset) => {
    setDatePreset(preset);
    if (preset === 'custom') return;
    const { start, end } = getPresetBounds(preset);
    setDateFrom(start);
    setDateTo(end);
  };

  // Filtered Date-Wise Logs
  const filteredLogs = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    return [...craftsmanMaterialLogs]
      .filter((log) => {
        if (dateFrom && log.takenDate < dateFrom) return false;
        if (dateTo && log.takenDate > dateTo) return false;
        if (logCraftsmanFilter !== 'all' && log.craftsmanId !== logCraftsmanFilter) return false;
        if (logProjectFilter !== 'all' && log.projectId !== logProjectFilter) return false;
        if (logMaterialFilter !== 'all' && log.materialId !== logMaterialFilter) return false;

        const m = materialMap.get(log.materialId);
        const cat = m ? categoryMap.get(m.categoryId) ?? null : null;
        if (logMaterialScope !== 'all') {
          const isDeliverySheet = isDeliverySheetMaterial(m, cat, log.materialNameSnapshot);
          if (logMaterialScope === 'delivery_sheets' && !isDeliverySheet) return false;
          if (logMaterialScope === 'carpentry' && isDeliverySheet) return false;
        }

        if (q) {
          const c = craftsmanMap.get(log.craftsmanId);
          const p = projectMap.get(log.projectId);
          const hay = [
            log.id,
            log.takenDate,
            log.notes,
            log.materialNameSnapshot ?? '',
            c?.name ?? '',
            c?.specialty ?? '',
            p?.projectCode ?? '',
            p?.title ?? '',
            p?.clientName ?? '',
            m?.materialCode ?? log.materialCodeSnapshot ?? '',
            m?.materialName ?? log.materialNameSnapshot ?? '',
            getMaterialSearchAliases(m, cat),
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort(
        (a, b) => b.takenDate.localeCompare(a.takenDate) || b.createdAt.localeCompare(a.createdAt)
      );
  }, [
    craftsmanMaterialLogs,
    dateFrom,
    dateTo,
    logCraftsmanFilter,
    logProjectFilter,
    logMaterialFilter,
    logMaterialScope,
    logSearch,
    craftsmanMap,
    projectMap,
    materialMap,
    categoryMap,
  ]);

  const groupedLogsByDate = useMemo(() => {
    const map = new Map<string, CraftsmanMaterialLog[]>();
    for (const log of filteredLogs) {
      const list = map.get(log.takenDate) ?? [];
      list.push(log);
      map.set(log.takenDate, list);
    }
    return Array.from(map.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [filteredLogs]);

  // Per-craftsman and per-project aggregates
  const statsByCraftsman = useMemo(() => {
    const res = new Map<
      string,
      { totalWorks: number; activeWorks: number; completedWorks: number; logCount: number; totalCost: number }
    >();
    for (const c of craftsmen) {
      res.set(c.id, { totalWorks: 0, activeWorks: 0, completedWorks: 0, logCount: 0, totalCost: 0 });
    }
    for (const p of craftsmanProjects) {
      const entry = res.get(p.craftsmanId);
      if (!entry) continue;
      entry.totalWorks += 1;
      if (p.status === 'In Progress' || p.status === 'Planned') entry.activeWorks += 1;
      if (p.status === 'Completed') entry.completedWorks += 1;
    }
    for (const l of craftsmanMaterialLogs) {
      const entry = res.get(l.craftsmanId);
      if (!entry) continue;
      entry.logCount += 1;
      entry.totalCost += l.totalCost;
    }
    return res;
  }, [craftsmen, craftsmanProjects, craftsmanMaterialLogs]);

  const statsByProject = useMemo(() => {
    const res = new Map<string, { logCount: number; totalCost: number }>();
    for (const l of craftsmanMaterialLogs) {
      const prev = res.get(l.projectId) ?? { logCount: 0, totalCost: 0 };
      prev.logCount += 1;
      prev.totalCost += l.totalCost;
      res.set(l.projectId, prev);
    }
    return res;
  }, [craftsmanMaterialLogs]);

  // Filtered Craftsmen
  const filteredCraftsmen = useMemo(() => {
    const q = craftsmanSearch.trim().toLowerCase();
    return [...craftsmen]
      .filter((c) => {
        if (craftsmanStatusFilter !== 'all' && c.status !== craftsmanStatusFilter) return false;
        if (q) {
          const hay = [c.id, c.name, c.specialty, c.phone, c.notes].join(' ').toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [craftsmen, craftsmanSearch, craftsmanStatusFilter]);

  // Filtered Works / Projects
  const filteredWorks = useMemo(() => {
    const q = workSearch.trim().toLowerCase();
    return [...craftsmanProjects]
      .filter((p) => {
        if (workCraftsmanFilter !== 'all' && p.craftsmanId !== workCraftsmanFilter) return false;
        if (workStatusFilter !== 'all' && p.status !== workStatusFilter) return false;
        if (q) {
          const c = craftsmanMap.get(p.craftsmanId);
          const hay = [
            p.projectCode,
            p.title,
            p.clientName,
            p.description,
            p.notes,
            c?.name ?? '',
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => b.startDate.localeCompare(a.startDate) || b.createdAt.localeCompare(a.createdAt));
  }, [craftsmanProjects, workCraftsmanFilter, workStatusFilter, workSearch, craftsmanMap]);

  // Top KPI totals
  const activeCraftsmenCount = useMemo(
    () => craftsmen.filter((c) => c.status === 'Active').length,
    [craftsmen]
  );
  const activeWorksCount = useMemo(
    () =>
      craftsmanProjects.filter((p) => p.status === 'In Progress' || p.status === 'Planned').length,
    [craftsmanProjects]
  );
  const filteredLogsTotalCost = useMemo(
    () => filteredLogs.reduce((sum, l) => sum + l.totalCost, 0),
    [filteredLogs]
  );

  // Action Helpers
  const openAddCraftsman = () => {
    setEditingCraftsman(null);
    setCraftsmanModalOpen(true);
  };
  const openEditCraftsman = (c: Craftsman) => {
    setEditingCraftsman(c);
    setCraftsmanModalOpen(true);
  };
  const openAddProject = (craftsmanId?: string) => {
    setEditingProject(null);
    setDefaultProjectCraftsmanId(craftsmanId);
    setProjectModalOpen(true);
  };
  const openEditProject = (p: CraftsmanProject) => {
    setEditingProject(p);
    setDefaultProjectCraftsmanId(undefined);
    setProjectModalOpen(true);
  };
  const openAddMaterialLog = (craftsmanId?: string, projectId?: string) => {
    setEditingLog(null);
    setDefaultLogCraftsmanId(craftsmanId);
    setDefaultLogProjectId(projectId);
    setLogModalOpen(true);
  };
  const openEditMaterialLog = (log: CraftsmanMaterialLog) => {
    setEditingLog(log);
    setDefaultLogCraftsmanId(undefined);
    setDefaultLogProjectId(undefined);
    setLogModalOpen(true);
  };

  const requestDeleteCraftsman = (c: Craftsman) => {
    const worksCount = craftsmanProjects.filter((p) => p.craftsmanId === c.id).length;
    const logsCount = craftsmanMaterialLogs.filter((l) => l.craftsmanId === c.id).length;
    setCascadeDeleteChildren(worksCount > 0 || logsCount > 0);
    setRestoreStockOnDelete(true);
    setActionError(null);
    setPendingDelete({ type: 'craftsman', craftsman: c, worksCount, logsCount });
  };

  const requestDeleteProject = (p: CraftsmanProject) => {
    const logsCount = craftsmanMaterialLogs.filter((l) => l.projectId === p.id).length;
    setCascadeDeleteChildren(logsCount > 0);
    setRestoreStockOnDelete(true);
    setActionError(null);
    setPendingDelete({ type: 'project', project: p, logsCount });
  };

  const requestDeleteLog = (log: CraftsmanMaterialLog) => {
    setRestoreStockOnDelete(true);
    setActionError(null);
    setPendingDelete({ type: 'log', log });
  };

  const handleConfirmDelete = () => {
    if (!pendingDelete) return;
    if (pendingDelete.type === 'log') {
      deleteCraftsmanMaterialLog(pendingDelete.log.id, {
        restoreLinkedStock: restoreStockOnDelete,
      });
      setPendingDelete(null);
      return;
    }

    if (pendingDelete.type === 'project') {
      const res = deleteCraftsmanProject(pendingDelete.project.id, {
        cascadeLogs: cascadeDeleteChildren,
        restoreLinkedStock: restoreStockOnDelete,
      });
      if (!res.ok) {
        setActionError(res.error || 'Could not delete work / project.');
        return;
      }
      if (inspectingProjectId === pendingDelete.project.id) setInspectingProjectId(null);
      setPendingDelete(null);
      return;
    }

    if (pendingDelete.type === 'craftsman') {
      const res = deleteCraftsman(pendingDelete.craftsman.id, {
        cascade: cascadeDeleteChildren,
        restoreLinkedStock: restoreStockOnDelete,
      });
      if (!res.ok) {
        setActionError(res.error || 'Could not delete craftsman.');
        return;
      }
      if (inspectingCraftsmanId === pendingDelete.craftsman.id) setInspectingCraftsmanId(null);
      setPendingDelete(null);
    }
  };

  // CSV + Print Reports
  const buildLogRowTuple = (log: CraftsmanMaterialLog) => {
    const c = craftsmanMap.get(log.craftsmanId);
    const p = projectMap.get(log.projectId);
    const m = materialMap.get(log.materialId);
    const u = m ? unitMap.get(m.unitId) : null;
    const unitCode = u?.code ?? log.unitCodeSnapshot ?? '';
    const netQty = Math.max(0, log.quantity - (log.returnedQuantity || 0));
    return { c, p, m, unitCode, netQty };
  };

  const handleExportLogsCsv = (logsToExport: CraftsmanMaterialLog[], namePrefix: string) => {
    const headers = [
      'Date Taken',
      'Log ID',
      'Craftsman',
      'Work Code',
      'Work / Project',
      'Material Code',
      'Material Name',
      'Unit',
      'Qty Taken',
      'Returned Qty',
      'Net Qty',
      'Unit Cost',
      'Total Cost',
      'Stock Deducted',
      'Notes',
    ];
    const rows = logsToExport.map((log) => {
      const { c, p, m, unitCode, netQty } = buildLogRowTuple(log);
      return [
        log.takenDate,
        log.id,
        c?.name ?? log.craftsmanId,
        p?.projectCode ?? '',
        p?.title ?? log.projectId,
        m?.materialCode ?? log.materialCodeSnapshot ?? '',
        m?.materialName ?? log.materialNameSnapshot ?? log.materialId,
        unitCode,
        log.quantity,
        log.returnedQuantity,
        netQty,
        log.unitCost,
        log.totalCost,
        log.deductedFromStock ? 'Yes' : 'No',
        log.notes,
      ];
    });
    downloadCsvFile(`${namePrefix}-${localYmd()}.csv`, headers, rows);
  };

  const handlePrintLedger = (
    title: string,
    subtitle: string,
    docCode: string,
    logsToPrint: CraftsmanMaterialLog[]
  ) => {
    const totalCost = logsToPrint.reduce((s, l) => s + l.totalCost, 0);
    const report: PrintableReportData = {
      title,
      documentNumber: docCode,
      subtitle,
      kpis: [
        { label: 'Total Entries', value: String(logsToPrint.length) },
        {
          label: 'Active Dates',
          value: String(new Set(logsToPrint.map((l) => l.takenDate)).size),
        },
        {
          label: 'Total Net Qty',
          value: formatNumber(
            logsToPrint.reduce((s, l) => s + Math.max(0, l.quantity - (l.returnedQuantity || 0)), 0)
          ),
        },
        {
          label: 'Total Value',
          value: formatCurrency(totalCost, workshopSettings),
        },
      ],
      sections: [
        {
          heading: 'Date-Wise Raw Materials Issued',
          headers: ['Date', 'Craftsman', 'Work / Project', 'Material', 'Qty Taken', 'Net Qty', 'Total Cost'],
          rows: logsToPrint.map((log) => {
            const { c, p, m, unitCode, netQty } = buildLogRowTuple(log);
            return [
              log.takenDate,
              c?.name ?? log.craftsmanId,
              p ? `${p.projectCode} · ${p.title}` : log.projectId,
              m?.materialName ?? log.materialNameSnapshot ?? log.materialId,
              `${formatNumber(log.quantity)} ${unitCode}`.trim(),
              `${formatNumber(netQty)} ${unitCode}`.trim(),
              formatCurrency(log.totalCost, workshopSettings),
            ];
          }),
          footerRow: [
            'Total',
            `${logsToPrint.length} entries`,
            '',
            '',
            '',
            '',
            formatCurrency(totalCost, workshopSettings),
          ],
        },
      ],
    };
    printReport(report);
  };

  const clearLogFilters = () => {
    const todayStr = localYmd();
    setLogSearch('');
    setDatePreset('today');
    setDateFrom(todayStr);
    setDateTo(todayStr);
    setLogCraftsmanFilter('all');
    setLogProjectFilter('all');
    setLogMaterialFilter('all');
    setLogMaterialScope('all');
  };

  const todayYmdStr = localYmd();
  const hasActiveLogFilters =
    logSearch !== '' ||
    datePreset !== 'today' ||
    (dateFrom !== '' && dateFrom !== todayYmdStr) ||
    (dateTo !== '' && dateTo !== todayYmdStr) ||
    logCraftsmanFilter !== 'all' ||
    logProjectFilter !== 'all' ||
    logMaterialFilter !== 'all' ||
    logMaterialScope !== 'all';

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {/* Page Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-stone-900 dark:text-stone-100">
            Craftsmen, Works &amp; Date-Wise Materials
          </h1>
          <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
            Track every carpenter/craftsman, their assigned furniture works, and daily raw materials
            taken by date.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ExportMenu
            label="Export"
            items={[
              {
                id: 'craftsman-export-csv',
                label: 'Export CSV Ledger',
                icon: 'csv',
                onClick: () => handleExportLogsCsv(filteredLogs, 'craftsman-materials-log'),
              },
              {
                id: 'craftsman-print-report',
                label: 'Print A4 Report',
                icon: 'print',
                onClick: () =>
                  handlePrintLedger(
                    'Craftsman Date-Wise Material Ledger',
                    dateFrom || dateTo
                      ? `Period: ${dateFrom || 'Start'} to ${dateTo || 'Present'}`
                      : 'All Recorded Dates',
                    `CRF-LOG-${localYmd()}`,
                    filteredLogs
                  ),
              },
            ]}
            beforeOpen={() => filteredLogs.length > 0}
          />

          <button
            type="button"
            onClick={openAddCraftsman}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 text-xs font-semibold text-stone-800 hover:bg-stone-50 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer whitespace-nowrap"
          >
            <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Add Craftsman</span>
          </button>

          <button
            type="button"
            onClick={() => setMaterialModalOpen(true)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 text-xs font-semibold text-stone-800 hover:bg-stone-50 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Package className="h-3.5 w-3.5" aria-hidden="true" />
            <span>New Material</span>
          </button>

          <button
            type="button"
            onClick={() => openAddProject()}
            disabled={craftsmen.length === 0}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 text-xs font-semibold text-stone-800 hover:bg-stone-50 disabled:opacity-45 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100 dark:hover:bg-stone-800 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
            <span>New Work</span>
          </button>

          <button
            type="button"
            onClick={handleManualSyncFromDailyUsage}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 text-xs font-medium text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-200 dark:hover:bg-stone-800 transition-colors cursor-pointer whitespace-nowrap"
            title="Import craftsmen, works, and raw materials from Daily Usage"
          >
            <RefreshCw className="h-3.5 w-3.5 text-[#9A5B25] dark:text-[#D48B4B]" aria-hidden="true" />
            <span>Sync from Daily Usage</span>
            {unlinkedUsageCount > 0 && (
              <span className="rounded-md bg-[#9A5B25] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white tabular-nums">
                {unlinkedUsageCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => openAddMaterialLog()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#9A5B25] px-4 text-xs font-semibold text-white hover:bg-[#824B1D] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Log Material Taken</span>
          </button>
        </div>
      </div>

      {usageSyncNotice && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
          <span>{usageSyncNotice}</span>
          <button
            type="button"
            onClick={() => setUsageSyncNotice(null)}
            className="rounded p-1 hover:bg-amber-100 dark:hover:bg-amber-900/40 cursor-pointer"
            aria-label="Dismiss sync notice"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* KPI Strip (Single-Elevation Cards) */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-[#1C1B19]">
          <div className="flex items-center justify-between text-[11px] font-medium uppercase tracking-wider text-stone-500 dark:text-stone-400">
            <span>Active Craftsmen</span>
            <Users className="h-4 w-4 text-[#9A5B25] dark:text-[#D48B4B]" aria-hidden="true" />
          </div>
          <div className="mt-2 font-mono text-xl sm:text-2xl font-bold tracking-tight tabular-nums text-stone-900 dark:text-stone-100">
            {activeCraftsmenCount}
          </div>
          <div className="mt-0.5 text-[11px] text-stone-500 dark:text-stone-400 tabular-nums">
            {craftsmen.length} total registered
          </div>
        </div>

        <div className="rounded-xl border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-[#1C1B19]">
          <div className="flex items-center justify-between text-[11px] font-medium uppercase tracking-wider text-stone-500 dark:text-stone-400">
            <span>Active Works</span>
            <Wrench className="h-4 w-4 text-[#9A5B25] dark:text-[#D48B4B]" aria-hidden="true" />
          </div>
          <div className="mt-2 font-mono text-xl sm:text-2xl font-bold tracking-tight tabular-nums text-stone-900 dark:text-stone-100">
            {activeWorksCount}
          </div>
          <div className="mt-0.5 text-[11px] text-stone-500 dark:text-stone-400 tabular-nums">
            {craftsmanProjects.filter((p) => p.status === 'Completed').length} completed ·{' '}
            {craftsmanProjects.length} total
          </div>
        </div>

        <div className="rounded-xl border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-[#1C1B19]">
          <div className="flex items-center justify-between text-[11px] font-medium uppercase tracking-wider text-stone-500 dark:text-stone-400">
            <span>Material Entries</span>
            <Calendar className="h-4 w-4 text-[#9A5B25] dark:text-[#D48B4B]" aria-hidden="true" />
          </div>
          <div className="mt-2 font-mono text-xl sm:text-2xl font-bold tracking-tight tabular-nums text-stone-900 dark:text-stone-100">
            {filteredLogs.length}
          </div>
          <div className="mt-0.5 text-[11px] text-stone-500 dark:text-stone-400 tabular-nums">
            Across {groupedLogsByDate.length} date{groupedLogsByDate.length === 1 ? '' : 's'}
          </div>
        </div>

        <div className="rounded-xl border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-[#1C1B19]">
          <div className="flex items-center justify-between text-[11px] font-medium uppercase tracking-wider text-stone-500 dark:text-stone-400">
            <span>Material Cost (Filtered)</span>
            <Package className="h-4 w-4 text-[#9A5B25] dark:text-[#D48B4B]" aria-hidden="true" />
          </div>
          <div className="mt-2 font-mono text-xl sm:text-2xl font-bold tracking-tight tabular-nums text-[#9A5B25] dark:text-[#D48B4B]">
            {formatCurrency(filteredLogsTotalCost, workshopSettings)}
          </div>
          <div className="mt-0.5 text-[11px] text-stone-500 dark:text-stone-400">
            Net issued value
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="border-b border-stone-200 dark:border-stone-800">
        <nav aria-label="Craftsmen section tabs" className="-mb-px flex flex-wrap gap-2">
          {(
            [
              {
                id: 'date_log' as ActiveTab,
                label: 'Date-Wise Material Log',
                count: craftsmanMaterialLogs.length,
                icon: Calendar,
              },
              {
                id: 'craftsmen' as ActiveTab,
                label: 'Craftsmen / Carpenters',
                count: craftsmen.length,
                icon: Users,
              },
              {
                id: 'works' as ActiveTab,
                label: 'Works & Projects',
                count: craftsmanProjects.length,
                icon: Hammer,
              },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-2 border-b-2 px-3.5 py-2.5 text-sm font-medium transition-colors cursor-pointer ${
                  active
                    ? 'border-[#9A5B25] text-[#9A5B25] dark:border-[#D48B4B] dark:text-[#D48B4B]'
                    : 'border-transparent text-stone-500 hover:border-stone-300 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-200'
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                <span>{tab.label}</span>
                <span className="rounded-md bg-stone-100 px-1.5 py-0.5 font-mono text-[11px] text-stone-600 dark:bg-stone-800 dark:text-stone-300">
                  {tab.count}
                </span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* =================================================================== */}
      {/* TAB 1: DATE-WISE MATERIAL LOG                                       */}
      {/* =================================================================== */}
      {activeTab === 'date_log' && (
        <div className="space-y-4">
          {/* Filter Bar */}
          <div className="rounded-xl border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-[#1C1B19] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-stone-700 dark:text-stone-200">
                <Filter className="h-3.5 w-3.5 text-[#9A5B25] dark:text-[#D48B4B]" />
                <span>Filter Date-Wise Material Records</span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'all', label: 'All Dates' },
                    { id: 'today', label: 'Today' },
                    { id: 'last_7_days', label: 'Last 7 Days' },
                    { id: 'this_month', label: 'This Month' },
                    { id: 'custom', label: 'Custom' },
                  ] as Array<{ id: DateRangePreset; label: string }>
                ).map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handlePresetChange(preset.id)}
                    className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                      datePreset === preset.id
                        ? 'border-[#9A5B25] bg-[#9A5B25] text-white'
                        : 'border-stone-200 bg-stone-50 text-stone-600 hover:bg-stone-100 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-300 dark:hover:bg-stone-800'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
                {hasActiveLogFilters && (
                  <button
                    type="button"
                    onClick={clearLogFilters}
                    className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/30 cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                    <span>Clear</span>
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
              <div className="relative lg:col-span-2">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
                <input
                  type="text"
                  value={logSearch}
                  onChange={(e) => setLogSearch(e.target.value)}
                  placeholder="Search craftsman, work code, material, notes..."
                  className="h-9 w-full rounded-lg border border-stone-200 bg-white pl-9 pr-3 text-base sm:text-xs text-stone-900 placeholder:text-stone-400 focus:border-[#9A5B25] focus:outline-none focus:ring-2 focus:ring-[#9A5B25]/15 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
                />
              </div>

              <div>
                <input
                  type="date"
                  aria-label="Date From"
                  value={dateFrom}
                  onChange={(e) => {
                    setDatePreset('custom');
                    setDateFrom(e.target.value);
                  }}
                  className="h-9 w-full rounded-lg border border-stone-200 bg-white px-2.5 font-mono text-xs text-stone-900 focus:border-[#9A5B25] focus:outline-none focus:ring-2 focus:ring-[#9A5B25]/15 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
                />
              </div>

              <div>
                <input
                  type="date"
                  aria-label="Date To"
                  value={dateTo}
                  onChange={(e) => {
                    setDatePreset('custom');
                    setDateTo(e.target.value);
                  }}
                  className="h-9 w-full rounded-lg border border-stone-200 bg-white px-2.5 font-mono text-xs text-stone-900 focus:border-[#9A5B25] focus:outline-none focus:ring-2 focus:ring-[#9A5B25]/15 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
                />
              </div>

              <div>
                <select
                  aria-label="Filter by Craftsman"
                  value={logCraftsmanFilter}
                  onChange={(e) => {
                    setLogCraftsmanFilter(e.target.value);
                    setLogProjectFilter('all');
                  }}
                  className="h-9 w-full rounded-lg border border-stone-200 bg-white px-2.5 text-xs text-stone-900 focus:border-[#9A5B25] focus:outline-none focus:ring-2 focus:ring-[#9A5B25]/15 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100 cursor-pointer"
                >
                  <option value="all">All Craftsmen</option>
                  {craftsmen.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <select
                  aria-label="Filter by Work or Project"
                  value={logProjectFilter}
                  onChange={(e) => setLogProjectFilter(e.target.value)}
                  className="h-9 w-full rounded-lg border border-stone-200 bg-white px-2.5 text-xs text-stone-900 focus:border-[#9A5B25] focus:outline-none focus:ring-2 focus:ring-[#9A5B25]/15 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100 cursor-pointer"
                >
                  <option value="all">All Works / Projects</option>
                  {logFilterProjectOptions.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.projectCode} · {p.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-medium text-stone-500 dark:text-stone-400 mr-1">
                  Category Scope:
                </span>
                {(
                  [
                    { id: 'all', label: 'All Materials' },
                    { id: 'carpentry', label: 'Carpentry & Hardware' },
                    { id: 'delivery_sheets', label: 'Delivery Sheets (Jaal / Mattress)' },
                  ] as Array<{ id: MaterialScope; label: string }>
                ).map((scope) => (
                  <button
                    key={scope.id}
                    type="button"
                    onClick={() => setLogMaterialScope(scope.id)}
                    className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                      logMaterialScope === scope.id
                        ? 'border-[#9A5B25] bg-[#9A5B25] text-white'
                        : 'border-stone-200 bg-stone-50 text-stone-600 hover:bg-stone-100 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-300 dark:hover:bg-stone-800'
                    }`}
                  >
                    {scope.label}
                  </button>
                ))}
              </div>

              {materials.length > 0 && (
                <div className="flex items-center gap-2">
                  <label
                    htmlFor="filter-log-material"
                    className="text-[11px] font-medium text-stone-500 dark:text-stone-400"
                  >
                    Material:
                  </label>
                  <select
                    id="filter-log-material"
                    value={logMaterialFilter}
                    onChange={(e) => setLogMaterialFilter(e.target.value)}
                    className="h-9 max-w-xs rounded-lg border border-stone-200 bg-white px-2.5 text-xs text-stone-900 focus:border-[#9A5B25] focus:outline-none focus:ring-2 focus:ring-[#9A5B25]/15 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100 cursor-pointer"
                  >
                    <option value="all">All Raw Materials &amp; Delivery Sheets</option>
                    {materials.map((m) => {
                      const cat = categoryMap.get(m.categoryId) ?? null;
                      const isSheet = isDeliverySheetMaterial(m, cat);
                      return (
                        <option key={m.id} value={m.id}>
                          {m.materialCode} — {m.materialName}
                          {isSheet ? ' (Jaal / Mattress Sheet)' : ''}
                        </option>
                      );
                    })}
                  </select>
                </div>
              )}
            </div>
          </div>

          {/* Listed Carpenters & Raw Materials Directory + Quick Add Options */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Listed Carpenters */}
            <div className="rounded-xl border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-[#1C1B19]">
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Users className="h-4 w-4 text-[#9A5B25] dark:text-[#D48B4B]" />
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-stone-700 dark:text-stone-200">
                    Carpenters / Craftsmen ({craftsmen.length})
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={openAddCraftsman}
                  className="inline-flex h-8 items-center gap-1 rounded-md border border-stone-200 bg-stone-50 px-2.5 text-xs font-semibold text-[#9A5B25] hover:bg-amber-50 dark:border-stone-700 dark:bg-[#252320] dark:text-[#D48B4B] dark:hover:bg-stone-800 cursor-pointer"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  <span>+ New Craftsman</span>
                </button>
              </div>

              {craftsmen.length === 0 ? (
                <div className="rounded-lg border border-dashed border-stone-200 p-3 text-xs text-stone-500 dark:border-stone-800 dark:text-stone-400">
                  No carpenters listed yet. Use &ldquo;+ New Craftsman&rdquo; above to add one.
                </div>
              ) : (
                <div className="max-h-40 divide-y divide-stone-100 overflow-y-auto rounded-lg border border-stone-200 dark:divide-stone-800 dark:border-stone-800">
                  {craftsmen.map((c) => {
                    const selected = logCraftsmanFilter === c.id;
                    return (
                      <div
                        key={c.id}
                        className={`flex items-center justify-between gap-2 px-3 py-2 text-xs ${
                          selected
                            ? 'bg-amber-50/80 dark:bg-[#9A5B25]/15'
                            : 'hover:bg-stone-50 dark:hover:bg-[#252320]/60'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setLogCraftsmanFilter((prev) => (prev === c.id ? 'all' : c.id));
                            setLogProjectFilter('all');
                          }}
                          className="min-w-0 flex-1 text-left cursor-pointer"
                          title="Click to filter logs by this carpenter"
                        >
                          <div className="truncate font-semibold text-stone-900 dark:text-stone-100">
                            {c.name}
                          </div>
                          <div className="truncate text-[11px] text-stone-500 dark:text-stone-400">
                            {c.specialty || 'Carpenter'} · {c.status}
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => openAddMaterialLog(c.id)}
                          className="shrink-0 rounded-md border border-stone-200 bg-white px-2 py-1 text-[11px] font-medium text-[#9A5B25] hover:bg-amber-50 dark:border-stone-700 dark:bg-[#252320] dark:text-[#D48B4B] cursor-pointer"
                        >
                          + Log
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Listed Raw Materials & Delivery Sheets */}
            <div className="rounded-xl border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-[#1C1B19]">
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Package className="h-4 w-4 text-[#9A5B25] dark:text-[#D48B4B]" />
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-stone-700 dark:text-stone-200">
                    Raw Materials &amp; Delivery Sheets ({materials.length})
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setMaterialModalOpen(true)}
                  className="inline-flex h-8 items-center gap-1 rounded-md border border-stone-200 bg-stone-50 px-2.5 text-xs font-semibold text-[#9A5B25] hover:bg-amber-50 dark:border-stone-700 dark:bg-[#252320] dark:text-[#D48B4B] dark:hover:bg-stone-800 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>+ New Material</span>
                </button>
              </div>

              {materials.length === 0 ? (
                <div className="rounded-lg border border-dashed border-stone-200 p-3 text-xs text-stone-500 dark:border-stone-800 dark:text-stone-400">
                  No materials listed yet. Use &ldquo;+ New Material&rdquo; above to add raw materials or Jaal / Mattress delivery sheets.
                </div>
              ) : (
                <div className="max-h-40 divide-y divide-stone-100 overflow-y-auto rounded-lg border border-stone-200 dark:divide-stone-800 dark:border-stone-800">
                  {materials.map((m) => {
                    const cat = categoryMap.get(m.categoryId) ?? null;
                    const unitCode = unitMap.get(m.unitId)?.code ?? '';
                    const aliasSub = getMaterialAliasSubtitle(m, cat);
                    const selected = logMaterialFilter === m.id;
                    return (
                      <div
                        key={m.id}
                        className={`flex items-center justify-between gap-2 px-3 py-2 text-xs ${
                          selected
                            ? 'bg-amber-50/80 dark:bg-[#9A5B25]/15'
                            : 'hover:bg-stone-50 dark:hover:bg-[#252320]/60'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setLogMaterialFilter((prev) => (prev === m.id ? 'all' : m.id))
                          }
                          className="min-w-0 flex-1 text-left cursor-pointer"
                          title="Click to filter logs by this material"
                        >
                          <div className="truncate font-semibold text-stone-900 dark:text-stone-100">
                            {m.materialName}
                          </div>
                          <div className="truncate text-[11px] text-stone-500 dark:text-stone-400">
                            <span className="font-mono">{m.materialCode}</span>
                            {cat ? ` · ${cat.name}` : ''}
                            {aliasSub ? ` · ${aliasSub}` : ''}
                          </div>
                        </button>
                        <span className="shrink-0 font-mono text-[11px] tabular-nums text-stone-600 dark:text-stone-300">
                          {formatNumber(m.currentStock)} {unitCode}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Empty or Date-Grouped Ledger */}
          {craftsmanMaterialLogs.length === 0 ? (
            <EmptyState
              icon={Calendar}
              title={
                craftsmen.length === 0
                  ? 'Start Tracking Your Craftsmen & Daily Material Usage'
                  : 'No Date-Wise Material Logs Yet'
              }
              description={
                craftsmen.length === 0
                  ? 'Add your carpenters/craftsmen, assign their furniture works, and record every raw material they take by date — completely separate from modifying your existing workshop data.'
                  : 'Click "Log Material Taken" to record raw materials issued to a craftsman on a specific date and work.'
              }
              actionLabel={craftsmen.length === 0 ? 'Add First Craftsman' : 'Log Material Taken'}
              onAction={
                craftsmen.length === 0 ? openAddCraftsman : () => openAddMaterialLog()
              }
            />
          ) : groupedLogsByDate.length === 0 ? (
            <EmptyState
              icon={Search}
              title={
                datePreset === 'today'
                  ? 'No material entries logged for today'
                  : 'No matching records for these filters'
              }
              description={
                datePreset === 'today'
                  ? 'Show all recorded dates or switch the date filter to view earlier craftsman material logs.'
                  : 'Try resetting the date range, craftsman, work, or search term to view recorded entries.'
              }
              actionLabel={datePreset === 'today' ? 'Show All Dates' : 'Reset to Today'}
              onAction={() => {
                if (datePreset === 'today') {
                  handlePresetChange('all');
                } else {
                  clearLogFilters();
                }
              }}
            />
          ) : (
            <div className="space-y-4">
              {groupedLogsByDate.map(([dateStr, dayLogs]) => {
                const dayCost = dayLogs.reduce((sum, l) => sum + l.totalCost, 0);
                return (
                  <section
                    key={dateStr}
                    className="overflow-hidden rounded-xl border border-stone-200 bg-white dark:border-stone-800 dark:bg-[#1C1B19]"
                  >
                    {/* Date Header */}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 bg-stone-50 px-4 py-2.5 dark:border-stone-800 dark:bg-[#161513]">
                      <div className="flex items-center gap-2.5">
                        <Calendar className="h-4 w-4 text-[#9A5B25] dark:text-[#D48B4B]" />
                        <span className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                          {formatRelativeDate(dateStr, workshopSettings)}
                        </span>
                        <span className="font-mono text-xs text-stone-500 dark:text-stone-400">
                          {dateStr}
                        </span>
                      </div>
                      <div className="flex items-center gap-4 text-xs font-mono tabular-nums">
                        <span className="text-stone-500 dark:text-stone-400">
                          {dayLogs.length} {dayLogs.length === 1 ? 'entry' : 'entries'}
                        </span>
                        <span className="font-bold text-stone-900 dark:text-stone-100">
                          {formatCurrency(dayCost, workshopSettings)}
                        </span>
                      </div>
                    </div>

                    {/* Desktop Table */}
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full border-collapse text-left text-xs">
                        <thead>
                          <tr className="border-b border-stone-200 bg-stone-50/80 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:border-stone-800 dark:bg-[#171614] dark:text-stone-400">
                            <th className="px-4 py-2.5">Raw Material</th>
                            <th className="px-4 py-2.5">Craftsman</th>
                            <th className="px-4 py-2.5">Work / Project</th>
                            <th className="px-4 py-2.5 text-right">Qty Taken</th>
                            <th className="px-4 py-2.5 text-right">Net Used</th>
                            <th className="px-4 py-2.5 text-right">Total Cost</th>
                            <th className="px-4 py-2.5">Stock</th>
                            <th className="px-4 py-2.5 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                          {dayLogs.map((log) => {
                            const { c, p, m, unitCode, netQty } = buildLogRowTuple(log);
                            const cat = m ? categoryMap.get(m.categoryId) ?? null : null;
                            const aliasSub = getMaterialAliasSubtitle(
                              m,
                              cat,
                              log.materialNameSnapshot
                            );
                            return (
                              <tr
                                key={log.id}
                                className="hover:bg-stone-50/70 dark:hover:bg-[#252320]/50 transition-colors"
                              >
                                <td className="px-4 py-3">
                                  <div className="font-medium text-stone-900 dark:text-stone-100">
                                    {m?.materialName ?? log.materialNameSnapshot ?? log.materialId}
                                  </div>
                                  <div className="text-[11px] text-stone-500 dark:text-stone-400">
                                    <span className="font-mono">
                                      {m?.materialCode ?? log.materialCodeSnapshot ?? ''}
                                    </span>
                                    {aliasSub ? ` · ${aliasSub}` : ''}
                                    {log.notes ? ` · ${log.notes}` : ''}
                                  </div>
                                </td>
                                <td className="px-4 py-3">
                                  {c ? (
                                    <button
                                      type="button"
                                      onClick={() => setInspectingCraftsmanId(c.id)}
                                      className="font-medium text-[#9A5B25] hover:underline dark:text-[#D48B4B] cursor-pointer text-left"
                                    >
                                      {c.name}
                                    </button>
                                  ) : (
                                    <span className="text-stone-500">{log.craftsmanId}</span>
                                  )}
                                  {c?.specialty && (
                                    <div className="text-[11px] text-stone-500 dark:text-stone-400">
                                      {c.specialty}
                                    </div>
                                  )}
                                </td>
                                <td className="px-4 py-3">
                                  {p ? (
                                    <button
                                      type="button"
                                      onClick={() => setInspectingProjectId(p.id)}
                                      className="text-left hover:underline cursor-pointer"
                                    >
                                      <span className="font-mono text-[11px] font-semibold text-stone-700 dark:text-stone-300">
                                        {p.projectCode}
                                      </span>{' '}
                                      <span className="font-medium text-stone-900 dark:text-stone-100">
                                        {p.title}
                                      </span>
                                    </button>
                                  ) : (
                                    <span className="text-stone-500">{log.projectId}</span>
                                  )}
                                </td>
                                <td className="whitespace-nowrap px-4 py-3 text-right font-mono tabular-nums text-stone-700 dark:text-stone-300">
                                  {formatNumber(log.quantity)} {unitCode}
                                  {log.returnedQuantity > 0 && (
                                    <div className="text-[10px] text-stone-500">
                                      -{formatNumber(log.returnedQuantity)} ret
                                    </div>
                                  )}
                                </td>
                                <td className="whitespace-nowrap px-4 py-3 text-right font-mono tabular-nums font-semibold text-stone-900 dark:text-stone-100">
                                  {formatNumber(netQty)} {unitCode}
                                </td>
                                <td className="whitespace-nowrap px-4 py-3 text-right font-mono tabular-nums font-semibold text-stone-900 dark:text-stone-100">
                                  {formatCurrency(log.totalCost, workshopSettings)}
                                </td>
                                <td className="whitespace-nowrap px-4 py-3">
                                  {log.deductedFromStock ? (
                                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                      <span>Stock Deducted</span>
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-stone-500 dark:text-stone-400">
                                      <FileText className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                      <span>Record Only</span>
                                    </span>
                                  )}
                                </td>
                                <td className="whitespace-nowrap px-4 py-3 text-right">
                                  <div className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => openEditMaterialLog(log)}
                                      className="rounded-md p-1.5 text-stone-500 hover:bg-stone-100 dark:text-stone-400 dark:hover:bg-stone-800 cursor-pointer"
                                      title="Edit entry"
                                    >
                                      <Pencil className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => requestDeleteLog(log)}
                                      className="rounded-md p-1.5 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/30 cursor-pointer"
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

                    {/* Mobile Cards */}
                    <div className="divide-y divide-stone-100 md:hidden dark:divide-stone-800">
                      {dayLogs.map((log) => {
                        const { c, p, m, unitCode, netQty } = buildLogRowTuple(log);
                        const cat = m ? categoryMap.get(m.categoryId) ?? null : null;
                        const aliasSub = getMaterialAliasSubtitle(
                          m,
                          cat,
                          log.materialNameSnapshot
                        );
                        return (
                          <div key={log.id} className="p-3.5 space-y-2 text-xs">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="font-semibold text-stone-900 dark:text-stone-100">
                                  {m?.materialName ?? log.materialNameSnapshot ?? log.materialId}
                                </div>
                                <div className="text-[11px] text-stone-500 dark:text-stone-400">
                                  <span className="font-mono">
                                    {m?.materialCode ?? log.materialCodeSnapshot ?? ''}
                                  </span>
                                  {aliasSub ? ` · ${aliasSub}` : ''}
                                </div>
                              </div>
                              <div className="text-right font-mono tabular-nums shrink-0">
                                <div className="font-bold text-stone-900 dark:text-stone-100">
                                  {formatNumber(netQty)} {unitCode}
                                </div>
                                <div className="text-[11px] text-[#9A5B25] dark:text-[#D48B4B]">
                                  {formatCurrency(log.totalCost, workshopSettings)}
                                </div>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-stone-600 dark:text-stone-300">
                              <button
                                type="button"
                                onClick={() => c && setInspectingCraftsmanId(c.id)}
                                className="font-medium text-[#9A5B25] hover:underline dark:text-[#D48B4B] cursor-pointer"
                              >
                                {c?.name ?? log.craftsmanId}
                              </button>
                              <span>·</span>
                              <button
                                type="button"
                                onClick={() => p && setInspectingProjectId(p.id)}
                                className="hover:underline cursor-pointer"
                              >
                                {p ? `${p.projectCode} ${p.title}` : log.projectId}
                              </button>
                            </div>

                            {log.notes && (
                              <p className="text-[11px] text-stone-500 dark:text-stone-400">
                                {log.notes}
                              </p>
                            )}

                            <div className="flex items-center justify-between pt-1">
                              {log.deductedFromStock ? (
                                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                  <span>Stock Deducted</span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-stone-500 dark:text-stone-400">
                                  <FileText className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                  <span>Record Only</span>
                                </span>
                              )}

                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => openEditMaterialLog(log)}
                                  className="rounded-md border border-stone-200 px-2 py-1 text-[11px] font-medium text-stone-700 dark:border-stone-700 dark:text-stone-300 cursor-pointer"
                                >
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => requestDeleteLog(log)}
                                  className="rounded-md border border-red-200 px-2 py-1 text-[11px] font-medium text-red-600 dark:border-red-900/50 dark:text-red-400 cursor-pointer"
                                >
                                  Delete
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 2: CRAFTSMEN / CARPENTERS                                       */}
      {/* =================================================================== */}
      {activeTab === 'craftsmen' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200 bg-white p-3.5 dark:border-stone-800 dark:bg-[#1C1B19]">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
              <input
                type="text"
                value={craftsmanSearch}
                onChange={(e) => setCraftsmanSearch(e.target.value)}
                placeholder="Search craftsman name, specialty, phone..."
                className="h-9 w-full rounded-lg border border-stone-200 bg-white pl-9 pr-3 text-base sm:text-xs text-stone-900 placeholder:text-stone-400 focus:border-[#9A5B25] focus:outline-none focus:ring-2 focus:ring-[#9A5B25]/15 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {(['all', 'Active', 'Inactive'] as const).map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => setCraftsmanStatusFilter(status)}
                  className={`rounded-md border px-2.5 py-1.5 text-xs font-medium cursor-pointer ${
                    craftsmanStatusFilter === status
                      ? 'border-[#9A5B25] bg-[#9A5B25] text-white'
                      : 'border-stone-200 bg-stone-50 text-stone-600 hover:bg-stone-100 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-300'
                  }`}
                >
                  {status === 'all' ? 'All' : status}
                </button>
              ))}
              <button
                type="button"
                onClick={openAddCraftsman}
                className="inline-flex items-center gap-1 rounded-md border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#9A5B25] hover:bg-amber-50 dark:border-stone-700 dark:bg-[#252320] dark:text-[#D48B4B] dark:hover:bg-stone-800 cursor-pointer"
              >
                <UserPlus className="h-3.5 w-3.5" />
                <span>+ New Craftsman</span>
              </button>
              <button
                type="button"
                onClick={() => setMaterialModalOpen(true)}
                className="inline-flex items-center gap-1 rounded-md border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-200 dark:hover:bg-stone-800 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>+ New Material</span>
              </button>
            </div>
          </div>

          {craftsmen.length === 0 ? (
            <EmptyState
              icon={Users}
              title="No Craftsmen / Carpenters Registered"
              description="Add your workshop craftsmen and carpenters to assign furniture jobs and keep date-wise logs of every material they take."
              actionLabel="Add Craftsman"
              onAction={openAddCraftsman}
            />
          ) : filteredCraftsmen.length === 0 ? (
            <EmptyState
              icon={Search}
              title="No craftsmen match your search"
              description="Clear or adjust your search or status filter."
              actionLabel="Reset Filters"
              onAction={() => {
                setCraftsmanSearch('');
                setCraftsmanStatusFilter('all');
              }}
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {filteredCraftsmen.map((c) => {
                const st = statsByCraftsman.get(c.id) ?? {
                  totalWorks: 0,
                  activeWorks: 0,
                  completedWorks: 0,
                  logCount: 0,
                  totalCost: 0,
                };
                return (
                  <article
                    key={c.id}
                    className="flex flex-col justify-between rounded-xl border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-[#1C1B19]"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[11px] text-stone-500 dark:text-stone-400">
                              {c.id}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 text-[11px] font-medium ${
                                c.status === 'Active'
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-stone-500 dark:text-stone-400'
                              }`}
                            >
                              <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                              <span>{c.status}</span>
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setInspectingCraftsmanId(c.id)}
                            className="mt-1 text-left text-base font-bold text-stone-900 hover:text-[#9A5B25] dark:text-stone-100 dark:hover:text-[#D48B4B] cursor-pointer"
                          >
                            {c.name}
                          </button>
                          <div className="text-xs text-stone-500 dark:text-stone-400">
                            {c.specialty || 'Carpenter'}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => setInspectingCraftsmanId(c.id)}
                            className="rounded-md p-1.5 text-stone-500 hover:bg-stone-100 dark:text-stone-400 dark:hover:bg-stone-800 cursor-pointer"
                            title="View full history"
                          >
                            <Eye className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditCraftsman(c)}
                            className="rounded-md p-1.5 text-stone-500 hover:bg-stone-100 dark:text-stone-400 dark:hover:bg-stone-800 cursor-pointer"
                            title="Edit craftsman"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => requestDeleteCraftsman(c)}
                            className="rounded-md p-1.5 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/30 cursor-pointer"
                            title="Delete craftsman"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-stone-600 dark:text-stone-300">
                        {c.phone && (
                          <span className="inline-flex items-center gap-1">
                            <Phone className="h-3 w-3 text-stone-400" />
                            <span className="font-mono">{c.phone}</span>
                          </span>
                        )}
                        {c.dailyRate > 0 && (
                          <span className="font-mono text-[11px] text-stone-500 dark:text-stone-400">
                            {formatCurrency(c.dailyRate, workshopSettings)}/day
                          </span>
                        )}
                      </div>

                      <div className="mt-4 grid grid-cols-3 gap-2 border-t border-stone-100 pt-3 text-center dark:border-stone-800">
                        <div>
                          <div className="text-[10px] font-medium uppercase tracking-wider text-stone-500 dark:text-stone-400">Works</div>
                          <div className="font-mono text-xs font-bold tabular-nums text-stone-900 dark:text-stone-100">
                            {st.activeWorks}/{st.totalWorks}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] font-medium uppercase tracking-wider text-stone-500 dark:text-stone-400">
                            Entries
                          </div>
                          <div className="font-mono text-xs font-bold tabular-nums text-stone-900 dark:text-stone-100">
                            {st.logCount}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] font-medium uppercase tracking-wider text-stone-500 dark:text-stone-400">Value</div>
                          <div className="truncate font-mono text-xs font-bold tabular-nums text-[#9A5B25] dark:text-[#D48B4B]">
                            {formatCurrency(st.totalCost, workshopSettings)}
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 flex items-center gap-2 border-t border-stone-100 pt-3 dark:border-stone-800">
                      <button
                        type="button"
                        onClick={() => openAddProject(c.id)}
                        className="flex-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-200 dark:hover:bg-stone-800 cursor-pointer"
                      >
                        + Work
                      </button>
                      <button
                        type="button"
                        onClick={() => openAddMaterialLog(c.id)}
                        className="flex-1 rounded-lg bg-[#9A5B25] px-2.5 py-1.5 text-xs font-medium text-white hover:bg-[#824B1D] cursor-pointer"
                      >
                        + Log Material
                      </button>
                      <button
                        type="button"
                        onClick={() => setInspectingCraftsmanId(c.id)}
                        className="rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-200 dark:hover:bg-stone-800 cursor-pointer"
                      >
                        History
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 3: WORKS & PROJECTS                                             */}
      {/* =================================================================== */}
      {activeTab === 'works' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 rounded-xl border border-stone-200 bg-white p-3.5 sm:grid-cols-3 dark:border-stone-800 dark:bg-[#1C1B19]">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
              <input
                type="text"
                value={workSearch}
                onChange={(e) => setWorkSearch(e.target.value)}
                placeholder="Search job code, title, client..."
                className="h-9 w-full rounded-lg border border-stone-200 bg-white pl-9 pr-3 text-base sm:text-xs text-stone-900 placeholder:text-stone-400 focus:border-[#9A5B25] focus:outline-none focus:ring-2 focus:ring-[#9A5B25]/15 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
              />
            </div>

            <div>
              <select
                aria-label="Filter works by craftsman"
                value={workCraftsmanFilter}
                onChange={(e) => setWorkCraftsmanFilter(e.target.value)}
                className="h-9 w-full rounded-lg border border-stone-200 bg-white px-2.5 text-xs text-stone-900 focus:border-[#9A5B25] focus:outline-none focus:ring-2 focus:ring-[#9A5B25]/15 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100 cursor-pointer"
              >
                <option value="all">All Craftsmen</option>
                {craftsmen.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <select
                aria-label="Filter works by status"
                value={workStatusFilter}
                onChange={(e) => setWorkStatusFilter(e.target.value as 'all' | CraftsmanWorkStatus)}
                className="h-9 w-full rounded-lg border border-stone-200 bg-white px-2.5 text-xs text-stone-900 focus:border-[#9A5B25] focus:outline-none focus:ring-2 focus:ring-[#9A5B25]/15 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100 cursor-pointer"
              >
                <option value="all">All Statuses</option>
                <option value="Planned">Planned</option>
                <option value="In Progress">In Progress</option>
                <option value="Completed">Completed</option>
                <option value="On Hold">On Hold</option>
              </select>
            </div>
          </div>

          {craftsmanProjects.length === 0 ? (
            <EmptyState
              icon={Wrench}
              title="No Works or Projects Assigned Yet"
              description={
                craftsmen.length === 0
                  ? 'Add a craftsman first, then assign furniture builds or custom works to track every material issued.'
                  : 'Create a work / project for a craftsman to track start/target dates and date-wise raw material costs.'
              }
              actionLabel={craftsmen.length === 0 ? 'Add Craftsman' : 'New Work / Project'}
              onAction={craftsmen.length === 0 ? openAddCraftsman : () => openAddProject()}
            />
          ) : filteredWorks.length === 0 ? (
            <EmptyState
              icon={Search}
              title="No works match your filters"
              description="Reset the craftsman, status, or search filter to see all assigned works."
              actionLabel="Reset Filters"
              onAction={() => {
                setWorkSearch('');
                setWorkCraftsmanFilter('all');
                setWorkStatusFilter('all');
              }}
            />
          ) : (
            <div className="overflow-hidden rounded-xl border border-stone-200 bg-white dark:border-stone-800 dark:bg-[#1C1B19]">
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-stone-200 bg-stone-50/80 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:border-stone-800 dark:bg-[#171614] dark:text-stone-400">
                      <th className="px-4 py-3">Work Code &amp; Title</th>
                      <th className="px-4 py-3">Craftsman</th>
                      <th className="px-4 py-3">Dates</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Entries</th>
                      <th className="px-4 py-3 text-right">Material Value</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                    {filteredWorks.map((proj) => {
                      const c = craftsmanMap.get(proj.craftsmanId);
                      const st = statsByProject.get(proj.id) ?? { logCount: 0, totalCost: 0 };
                      return (
                        <tr
                          key={proj.id}
                          className="hover:bg-stone-50/70 dark:hover:bg-[#252320]/50 transition-colors"
                        >
                          <td className="px-4 py-3">
                            <button
                              type="button"
                              onClick={() => setInspectingProjectId(proj.id)}
                              className="text-left hover:underline cursor-pointer"
                            >
                              <div className="font-mono text-[11px] font-semibold text-[#9A5B25] dark:text-[#D48B4B]">
                                {proj.projectCode}
                              </div>
                              <div className="font-semibold text-stone-900 dark:text-stone-100">
                                {proj.title}
                              </div>
                            </button>
                            {proj.clientName && (
                              <div className="text-[11px] text-stone-500 dark:text-stone-400">
                                {proj.clientName}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            {c ? (
                              <button
                                type="button"
                                onClick={() => setInspectingCraftsmanId(c.id)}
                                className="font-medium text-stone-800 hover:text-[#9A5B25] dark:text-stone-200 dark:hover:text-[#D48B4B] cursor-pointer"
                              >
                                {c.name}
                              </button>
                            ) : (
                              <span className="text-stone-500">{proj.craftsmanId}</span>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 font-mono text-[11px] text-stone-600 dark:text-stone-300">
                            <div>Start: {proj.startDate}</div>
                            {proj.completedDate ? (
                              <div className="text-emerald-600 dark:text-emerald-400">
                                Done: {proj.completedDate}
                              </div>
                            ) : proj.targetDate ? (
                              <div className="text-stone-400">Due: {proj.targetDate}</div>
                            ) : null}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3">
                            <select
                              aria-label={`Status for ${proj.title}`}
                              value={proj.status}
                              onChange={(e) => {
                                const nextStatus = e.target.value as CraftsmanWorkStatus;
                                updateCraftsmanProject(proj.id, {
                                  status: nextStatus,
                                  completedDate:
                                    nextStatus === 'Completed' && !proj.completedDate
                                      ? localYmd()
                                      : proj.completedDate,
                                });
                              }}
                              className={`rounded-md border px-2 py-1 text-[11px] font-semibold focus:outline-none cursor-pointer ${getWorkStatusBadgeClass(
                                proj.status
                              )}`}
                            >
                              <option value="Planned">Planned</option>
                              <option value="In Progress">In Progress</option>
                              <option value="Completed">Completed</option>
                              <option value="On Hold">On Hold</option>
                            </select>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-right font-mono tabular-nums text-stone-700 dark:text-stone-300">
                            {st.logCount}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-right font-mono tabular-nums font-semibold text-stone-900 dark:text-stone-100">
                            {formatCurrency(st.totalCost, workshopSettings)}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openAddMaterialLog(proj.craftsmanId, proj.id)}
                                className="rounded-md p-1.5 text-[#9A5B25] hover:bg-amber-50 dark:text-[#D48B4B] dark:hover:bg-stone-800 cursor-pointer"
                                title="Log raw material"
                              >
                                <Plus className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setInspectingProjectId(proj.id)}
                                className="rounded-md p-1.5 text-stone-500 hover:bg-stone-100 dark:text-stone-400 dark:hover:bg-stone-800 cursor-pointer"
                                title="View date-wise materials"
                              >
                                <Eye className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditProject(proj)}
                                className="rounded-md p-1.5 text-stone-500 hover:bg-stone-100 dark:text-stone-400 dark:hover:bg-stone-800 cursor-pointer"
                                title="Edit work"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => requestDeleteProject(proj)}
                                className="rounded-md p-1.5 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/30 cursor-pointer"
                                title="Delete work"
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

              {/* Mobile Work Cards */}
              <div className="divide-y divide-stone-100 md:hidden dark:divide-stone-800">
                {filteredWorks.map((proj) => {
                  const c = craftsmanMap.get(proj.craftsmanId);
                  const st = statsByProject.get(proj.id) ?? { logCount: 0, totalCost: 0 };
                  return (
                    <div key={proj.id} className="p-4 space-y-2.5 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div>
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
                          <button
                            type="button"
                            onClick={() => setInspectingProjectId(proj.id)}
                            className="mt-1 text-left text-sm font-bold text-stone-900 dark:text-stone-100 cursor-pointer"
                          >
                            {proj.title}
                          </button>
                          <div className="text-[11px] text-stone-500 dark:text-stone-400">
                            {c?.name ?? proj.craftsmanId}
                            {proj.clientName ? ` · ${proj.clientName}` : ''}
                          </div>
                        </div>
                        <div className="text-right font-mono tabular-nums">
                          <div className="font-bold text-stone-900 dark:text-stone-100">
                            {formatCurrency(st.totalCost, workshopSettings)}
                          </div>
                          <div className="text-[11px] text-stone-500">{st.logCount} entries</div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1">
                        <span className="font-mono text-[11px] text-stone-500 dark:text-stone-400">
                          Start: {proj.startDate}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openAddMaterialLog(proj.craftsmanId, proj.id)}
                            className="rounded-md bg-[#9A5B25] px-2.5 py-1 text-[11px] font-medium text-white cursor-pointer"
                          >
                            + Log
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditProject(proj)}
                            className="rounded-md border border-stone-200 px-2 py-1 text-[11px] text-stone-700 dark:border-stone-700 dark:text-stone-300 cursor-pointer"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => requestDeleteProject(proj)}
                            className="rounded-md border border-red-200 px-2 py-1 text-[11px] text-red-600 dark:border-red-900/50 dark:text-red-400 cursor-pointer"
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* MODALS                                                              */}
      {/* =================================================================== */}
      <CraftsmanFormModal
        isOpen={craftsmanModalOpen}
        editingCraftsman={editingCraftsman}
        onClose={() => setCraftsmanModalOpen(false)}
      />

      <ProjectFormModal
        isOpen={projectModalOpen}
        editingProject={editingProject}
        defaultCraftsmanId={defaultProjectCraftsmanId}
        onClose={() => setProjectModalOpen(false)}
      />

      <MaterialLogFormModal
        isOpen={logModalOpen}
        editingLog={editingLog}
        defaultCraftsmanId={defaultLogCraftsmanId}
        defaultProjectId={defaultLogProjectId}
        onClose={() => setLogModalOpen(false)}
        onRequestAddCraftsman={openAddCraftsman}
      />

      <MaterialFormModal
        isOpen={materialModalOpen}
        editingMaterial={null}
        onClose={() => setMaterialModalOpen(false)}
      />

      <CraftsmanDetailModal
        craftsman={inspectingCraftsman}
        onClose={() => setInspectingCraftsmanId(null)}
        onEditCraftsman={openEditCraftsman}
        onAddProject={(cId) => openAddProject(cId)}
        onEditProject={openEditProject}
        onLogMaterial={(cId, pId) => openAddMaterialLog(cId, pId)}
        onAddMaterial={() => setMaterialModalOpen(true)}
        onEditLog={openEditMaterialLog}
        onDeleteLog={requestDeleteLog}
        onExportCsv={(c) =>
          handleExportLogsCsv(
            craftsmanMaterialLogs
              .filter((l) => l.craftsmanId === c.id)
              .sort((a, b) => b.takenDate.localeCompare(a.takenDate)),
            `craftsman-${c.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`
          )
        }
        onPrintCraftsman={(c) =>
          handlePrintLedger(
            `Craftsman Material Ledger — ${c.name}`,
            `${c.specialty || 'Carpenter'}${c.phone ? ` · ${c.phone}` : ''}`,
            c.id,
            craftsmanMaterialLogs
              .filter((l) => l.craftsmanId === c.id)
              .sort((a, b) => b.takenDate.localeCompare(a.takenDate))
          )
        }
      />

      <ProjectDetailModal
        project={inspectingProject}
        onClose={() => setInspectingProjectId(null)}
        onEditProject={openEditProject}
        onLogMaterial={(cId, pId) => openAddMaterialLog(cId, pId)}
        onAddMaterial={() => setMaterialModalOpen(true)}
        onEditLog={openEditMaterialLog}
        onDeleteLog={requestDeleteLog}
        onPrintProject={(p) => {
          const c = craftsmanMap.get(p.craftsmanId);
          handlePrintLedger(
            `Work Material Sheet — ${p.projectCode}`,
            `${p.title} · Craftsman: ${c?.name ?? p.craftsmanId}`,
            p.projectCode,
            craftsmanMaterialLogs
              .filter((l) => l.projectId === p.id)
              .sort((a, b) => b.takenDate.localeCompare(a.takenDate))
          );
        }}
      />

      {/* Delete Confirmation Modal with Stock-Restore / Cascade Options */}
      {pendingDelete && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/55 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-craftsman-confirm-title"
        >
          <div className="w-full max-w-md rounded-xl border border-stone-200 bg-white p-6 shadow-2xl dark:border-stone-800 dark:bg-[#1C1B19]">
            <h3
              id="delete-craftsman-confirm-title"
              className="text-base font-semibold text-stone-900 dark:text-stone-100"
            >
              {pendingDelete.type === 'craftsman'
                ? `Delete ${pendingDelete.craftsman.name}?`
                : pendingDelete.type === 'project'
                ? `Delete ${pendingDelete.project.projectCode} · ${pendingDelete.project.title}?`
                : 'Delete Material Issue Entry?'}
            </h3>

            <p className="mt-2 text-sm text-stone-600 dark:text-stone-300">
              {pendingDelete.type === 'craftsman' &&
                (pendingDelete.worksCount > 0 || pendingDelete.logsCount > 0
                  ? `This craftsman has ${pendingDelete.worksCount} assigned work(s) and ${pendingDelete.logsCount} material log(s).`
                  : 'Remove this craftsman permanently from local storage and cloud sync?')}
              {pendingDelete.type === 'project' &&
                (pendingDelete.logsCount > 0
                  ? `This work currently has ${pendingDelete.logsCount} date-wise material log(s).`
                  : 'Remove this work permanently from local storage and cloud sync?')}
              {pendingDelete.type === 'log' &&
                `Remove entry ${pendingDelete.log.id} (${pendingDelete.log.takenDate})?`}
            </p>

            {actionError && (
              <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
                {actionError}
              </div>
            )}

            {((pendingDelete.type === 'craftsman' &&
              (pendingDelete.worksCount > 0 || pendingDelete.logsCount > 0)) ||
              (pendingDelete.type === 'project' && pendingDelete.logsCount > 0)) && (
              <label className="mt-4 flex items-start gap-2.5 rounded-lg border border-stone-200 p-3 text-xs cursor-pointer dark:border-stone-800">
                <input
                  type="checkbox"
                  checked={cascadeDeleteChildren}
                  onChange={(e) => setCascadeDeleteChildren(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-stone-300 accent-[#9A5B25]"
                />
                <span className="text-stone-700 dark:text-stone-200">
                  {pendingDelete.type === 'craftsman'
                    ? 'Also delete all assigned works and material logs for this craftsman'
                    : 'Also delete all material logs recorded under this work'}
                </span>
              </label>
            )}

            {((pendingDelete.type === 'log' && pendingDelete.log.linkedTransactionId) ||
              (pendingDelete.type !== 'log' &&
                cascadeDeleteChildren &&
                ((pendingDelete.type === 'craftsman' && pendingDelete.logsCount > 0) ||
                  (pendingDelete.type === 'project' && pendingDelete.logsCount > 0)))) && (
              <label className="mt-2.5 flex items-start gap-2.5 rounded-lg border border-stone-200 p-3 text-xs cursor-pointer dark:border-stone-800">
                <input
                  type="checkbox"
                  checked={restoreStockOnDelete}
                  onChange={(e) => setRestoreStockOnDelete(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-stone-300 accent-[#9A5B25]"
                />
                <span className="text-stone-700 dark:text-stone-200">
                  Restore linked inventory stock deductions back into material quantities
                </span>
              </label>
            )}

            <div className="mt-5 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setPendingDelete(null)}
                className="rounded-lg border border-stone-300 bg-white px-4 py-2 text-xs font-medium text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="rounded-lg bg-red-600 px-4 py-2 text-xs font-medium text-white hover:bg-red-700 cursor-pointer"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
