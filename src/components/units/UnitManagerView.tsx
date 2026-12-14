import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  GripVertical,
  Pencil,
  Plus,
  RotateCcw,
  Ruler,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useInventory } from '../../context/InventoryContext';
import { UnitOfMeasurement } from '../../types/inventory';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { EmptyState } from '../common/EmptyState';

const DIMENSION_TYPES: UnitOfMeasurement['dimensionType'][] = [
  'Count',
  'Area',
  'Volume',
  'Length',
  'Weight',
  'Liquid',
  'Packaging',
  'Custom',
];

export const UnitManagerView: React.FC = () => {
  const {
    units,
    materials,
    addUnit,
    updateUnit,
    deleteUnit,
    reorderUnits,
    moveUnit,
    resetUnitOrder,
  } = useInventory();

  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingUnit, setEditingUnit] = useState<UnitOfMeasurement | null>(null);

  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [dimensionType, setDimensionType] = useState<UnitOfMeasurement['dimensionType']>('Custom');
  const [description, setDescription] = useState('');
  const [formErrors, setFormErrors] = useState<{ code?: string; name?: string }>({});

  const [deleteTarget, setDeleteTarget] = useState<UnitOfMeasurement | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);

  const handlePositionChange = (unitId: string, newZeroBasedIdx: number) => {
    const ids = units.map((u) => u.id);
    const oldIdx = ids.indexOf(unitId);
    if (oldIdx === -1 || oldIdx === newZeroBasedIdx) return;
    ids.splice(oldIdx, 1);
    ids.splice(newZeroBasedIdx, 0, unitId);
    reorderUnits(ids);
  };

  const handleDropOnRow = (targetId: string) => {
    if (!draggedId || draggedId === targetId) {
      setDraggedId(null);
      setDragOverId(null);
      return;
    }
    const ids = units.map((u) => u.id);
    const fromIdx = ids.indexOf(draggedId);
    const toIdx = ids.indexOf(targetId);
    if (fromIdx !== -1 && toIdx !== -1) {
      ids.splice(fromIdx, 1);
      ids.splice(toIdx, 0, draggedId);
      reorderUnits(ids);
    }
    setDraggedId(null);
    setDragOverId(null);
  };

  const usageCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const m of materials) {
      map.set(m.unitId, (map.get(m.unitId) ?? 0) + 1);
    }
    return map;
  }, [materials]);

  const filteredUnits = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return units.filter((u) => {
      if (typeFilter !== 'all' && u.dimensionType !== typeFilter) return false;
      if (q) {
        const match =
          u.code.toLowerCase().includes(q) ||
          u.name.toLowerCase().includes(q) ||
          u.description.toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [units, searchQuery, typeFilter]);

  const openAddModal = () => {
    setEditingUnit(null);
    setCode('');
    setName('');
    setDimensionType('Custom');
    setDescription('');
    setFormErrors({});
    setModalOpen(true);
  };

  const openEditModal = (unit: UnitOfMeasurement) => {
    setEditingUnit(unit);
    setCode(unit.code);
    setName(unit.name);
    setDimensionType(unit.dimensionType);
    setDescription(unit.description);
    setFormErrors({});
    setModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const errs: { code?: string; name?: string } = {};
    const trimmedCode = code.trim();
    const trimmedName = name.trim();

    if (!trimmedCode) {
      errs.code = 'Unit code/abbreviation is required.';
    } else if (
      units.some((u) => u.id !== editingUnit?.id && u.code.trim().toLowerCase() === trimmedCode.toLowerCase())
    ) {
      errs.code = 'This unit code already exists.';
    }

    if (!trimmedName) {
      errs.name = 'Unit full name is required.';
    }

    if (Object.keys(errs).length > 0) {
      setFormErrors(errs);
      return;
    }

    if (editingUnit) {
      updateUnit(editingUnit.id, {
        code: trimmedCode,
        name: trimmedName,
        dimensionType,
        description,
      });
    } else {
      addUnit({
        code: trimmedCode,
        name: trimmedName,
        dimensionType,
        description,
      });
    }
    setModalOpen(false);
  };

  const handleConfirmDelete = () => {
    if (!deleteTarget) return;
    const res = deleteUnit(deleteTarget.id);
    if (!res.ok) {
      setDeleteError(res.reason ?? 'Unable to remove unit.');
    } else {
      setDeleteTarget(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-stone-900 dark:text-stone-100">
            Unit Management
          </h1>
          <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
            Standard furniture workshop units and custom measurements for lumber, hardware, liquids, and packaging.
          </p>
        </div>
        <button
          type="button"
          onClick={openAddModal}
          className="inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-[#9A5B25] px-4 text-xs font-semibold text-white hover:bg-[#824B1D] transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Add Custom Unit</span>
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 rounded-xl border border-stone-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between dark:border-stone-800 dark:bg-[#1C1B19]">
        <div className="flex flex-1 flex-col gap-3 sm:flex-row">
          <div className="relative w-full sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" aria-hidden="true" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search unit code or name..."
              aria-label="Search units"
              className="h-9 w-full rounded-lg border border-stone-200 bg-white pl-9 pr-8 text-base sm:text-xs text-stone-900 placeholder:text-stone-400 focus:border-[#9A5B25] focus:outline-none focus:ring-2 focus:ring-[#9A5B25]/15 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700 cursor-pointer"
                aria-label="Clear search"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            aria-label="Filter by measurement type"
            className="h-9 rounded-lg border border-stone-200 bg-white px-3 text-base sm:text-xs text-stone-800 focus:border-[#9A5B25] focus:outline-none focus:ring-2 focus:ring-[#9A5B25]/15 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100 cursor-pointer"
          >
            <option value="all">All Measurement Types</option>
            {DIMENSION_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {units.length > 1 && (
            <button
              type="button"
              onClick={resetUnitOrder}
              title="Reset to default placement (Sheets at top)"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 text-xs font-medium text-stone-600 hover:bg-stone-50 hover:text-stone-900 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-300 dark:hover:bg-stone-800 cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Reset Order</span>
            </button>
          )}
          <div className="text-xs text-stone-500 dark:text-stone-400 tabular-nums">
            {filteredUnits.length} of {units.length} units
          </div>
        </div>
      </div>

      {deleteError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
        >
          <span>{deleteError}</span>
          <button
            type="button"
            onClick={() => setDeleteError(null)}
            className="rounded p-1 hover:bg-red-100 dark:hover:bg-red-900/40 cursor-pointer"
            aria-label="Dismiss error"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Units Table */}
      {filteredUnits.length === 0 ? (
        <EmptyState
          icon={Ruler}
          title="No units match your filter"
          description="Try clearing your search or add a custom measurement unit for your workshop."
          actionLabel="Add Custom Unit"
          onAction={openAddModal}
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-stone-200 bg-white dark:border-stone-800 dark:bg-[#1C1B19]">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-stone-200 bg-stone-50/80 text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:border-stone-800 dark:bg-[#171614] dark:text-stone-400">
                  <th className="px-4 py-3">Order</th>
                  <th className="px-4 py-3">Unit Code</th>
                  <th className="px-4 py-3">Full Name</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Description</th>
                  <th className="px-4 py-3 text-right">Materials Using</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 dark:divide-stone-800/80">
                {filteredUnits.map((unit) => {
                  const usedBy = usageCounts.get(unit.id) ?? 0;
                  const globalIndex = units.findIndex((u) => u.id === unit.id);
                  const canDrag = !searchQuery.trim() && typeFilter === 'all';
                  const isDragTarget = dragOverId === unit.id && draggedId !== unit.id;

                  return (
                    <tr
                      key={unit.id}
                      draggable={canDrag}
                      onDragStart={(e) => {
                        if (!canDrag) return;
                        setDraggedId(unit.id);
                        e.dataTransfer.effectAllowed = 'move';
                      }}
                      onDragOver={(e) => {
                        if (!canDrag || !draggedId) return;
                        e.preventDefault();
                        if (dragOverId !== unit.id) setDragOverId(unit.id);
                      }}
                      onDrop={(e) => {
                        if (!canDrag) return;
                        e.preventDefault();
                        handleDropOnRow(unit.id);
                      }}
                      onDragEnd={() => {
                        setDraggedId(null);
                        setDragOverId(null);
                      }}
                      className={`transition-colors hover:bg-stone-50/80 dark:hover:bg-[#23211E] ${
                        isDragTarget
                          ? 'bg-amber-50/70 dark:bg-amber-950/25'
                          : draggedId === unit.id
                          ? 'opacity-50'
                          : ''
                      }`}
                    >
                      <td className="px-4 py-3 whitespace-nowrap">
                        {units.length > 1 && globalIndex !== -1 ? (
                          <div className="inline-flex items-center gap-1">
                            {canDrag && (
                              <span
                                className="cursor-grab text-stone-300 hover:text-stone-500 active:cursor-grabbing dark:text-stone-600 dark:hover:text-stone-400"
                                title="Drag row to adjust placement"
                              >
                                <GripVertical className="h-3.5 w-3.5" aria-hidden="true" />
                              </span>
                            )}
                            <label className="sr-only" htmlFor={`unit-pos-${unit.id}`}>
                              Placement position for {unit.code}
                            </label>
                            <select
                              id={`unit-pos-${unit.id}`}
                              value={globalIndex}
                              onChange={(e) => handlePositionChange(unit.id, Number(e.target.value))}
                              title="Choose placement position"
                              className="rounded-md border border-stone-200 bg-stone-50 px-1.5 py-0.5 font-mono text-[11px] font-medium text-stone-700 focus:border-[#9A5B25] focus:outline-none dark:border-stone-700 dark:bg-[#252320] dark:text-stone-200 cursor-pointer"
                            >
                              {units.map((_, idx) => (
                                <option key={idx} value={idx}>
                                  #{idx + 1}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              disabled={globalIndex === 0}
                              onClick={() => moveUnit(unit.id, 'up')}
                              title="Move earlier in list"
                              aria-label={`Move ${unit.code} up`}
                              className="rounded border border-stone-200 p-0.5 text-stone-500 hover:bg-stone-100 hover:text-stone-900 disabled:opacity-35 dark:border-stone-700 dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-100 cursor-pointer disabled:cursor-default"
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={globalIndex === units.length - 1}
                              onClick={() => moveUnit(unit.id, 'down')}
                              title="Move later in list"
                              aria-label={`Move ${unit.code} down`}
                              className="rounded border border-stone-200 p-0.5 text-stone-500 hover:bg-stone-100 hover:text-stone-900 disabled:opacity-35 dark:border-stone-700 dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-100 cursor-pointer disabled:cursor-default"
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ) : (
                          <span className="font-mono text-xs text-stone-400">#1</span>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs font-semibold text-[#9A5B25] dark:text-[#D48B4B]">
                        {unit.code}
                      </td>
                      <td className="px-4 py-3 font-medium text-stone-900 dark:text-stone-100">
                        {unit.name}
                        {!unit.isDefault && (
                          <span className="ml-2 text-[11px] font-normal text-stone-400 dark:text-stone-500">
                            · Custom
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-stone-600 dark:text-stone-300">
                        {unit.dimensionType}
                      </td>
                      <td className="px-4 py-3 text-xs text-stone-500 dark:text-stone-400">
                        {unit.description || '—'}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs text-stone-700 dark:text-stone-300 tabular-nums">
                        {usedBy}
                      </td>
                      <td className="px-5 py-3 text-right">
                        <div className="inline-flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => openEditModal(unit)}
                            className="rounded-md p-1.5 text-stone-500 hover:bg-stone-100 hover:text-stone-900 dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-100 cursor-pointer"
                            title="Edit unit"
                            aria-label={`Edit ${unit.code}`}
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDeleteError(null);
                              setDeleteTarget(unit);
                            }}
                            className="rounded-md p-1.5 text-stone-500 hover:bg-red-50 hover:text-red-600 dark:text-stone-400 dark:hover:bg-red-950/40 dark:hover:text-red-400 cursor-pointer"
                            title="Delete unit"
                            aria-label={`Delete ${unit.code}`}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add / Edit Unit Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="unit-modal-title"
        >
          <div className="w-full max-w-md rounded-xl border border-stone-200 bg-white p-6 shadow-xl dark:border-stone-800 dark:bg-[#1C1B19]">
            <div className="flex items-center justify-between">
              <h2 id="unit-modal-title" className="text-lg font-semibold text-stone-900 dark:text-stone-100">
                {editingUnit ? 'Edit Unit' : 'Add Custom Unit'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-md p-1 text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
                aria-label="Close modal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="mt-4 space-y-4" noValidate>
              <div>
                <label htmlFor="unit-code" className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                  Unit Code / Symbol <span className="text-red-600">*</span>
                </label>
                <input
                  id="unit-code"
                  type="text"
                  value={code}
                  onChange={(e) => {
                    setCode(e.target.value);
                    if (formErrors.code) setFormErrors((p) => ({ ...p, code: undefined }));
                  }}
                  placeholder="e.g. Bundles, Cans, BFT"
                  className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 font-mono text-sm text-stone-900 focus:border-[#9A5B25] focus:outline-none dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
                />
                {formErrors.code && <p className="mt-1 text-xs text-red-600 dark:text-red-400">{formErrors.code}</p>}
              </div>

              <div>
                <label htmlFor="unit-name" className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                  Full Name <span className="text-red-600">*</span>
                </label>
                <input
                  id="unit-name"
                  type="text"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (formErrors.name) setFormErrors((p) => ({ ...p, name: undefined }));
                  }}
                  placeholder="e.g. Board Feet"
                  className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-[#9A5B25] focus:outline-none dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
                />
                {formErrors.name && <p className="mt-1 text-xs text-red-600 dark:text-red-400">{formErrors.name}</p>}
              </div>

              <div>
                <label htmlFor="unit-type" className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                  Measurement Type
                </label>
                <select
                  id="unit-type"
                  value={dimensionType}
                  onChange={(e) => setDimensionType(e.target.value as UnitOfMeasurement['dimensionType'])}
                  className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-[#9A5B25] focus:outline-none dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
                >
                  {DIMENSION_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="unit-desc" className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                  Description
                </label>
                <textarea
                  id="unit-desc"
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="How this unit is used in the workshop..."
                  className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-[#9A5B25] focus:outline-none dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-200 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-[#9A5B25] px-4 py-2 text-sm font-medium text-white hover:bg-[#824B1D] transition-colors cursor-pointer"
                >
                  {editingUnit ? 'Save Changes' : 'Add Unit'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation */}
      <ConfirmDialog
        isOpen={!!deleteTarget}
        tone="danger"
        title="Delete Measurement Unit"
        message={`Are you sure you want to delete "${deleteTarget?.code} (${deleteTarget?.name})"? Units currently assigned to materials cannot be deleted.`}
        confirmLabel="Delete Unit"
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
