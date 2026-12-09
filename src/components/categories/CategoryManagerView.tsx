import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  FolderTree,
  GripVertical,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useInventory } from '../../context/InventoryContext';
import { formatCurrency } from '../../services/storage';
import { Category } from '../../types/inventory';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { EmptyState } from '../common/EmptyState';

interface CategoryManagerViewProps {
  onNavigateCategoryMaterials: (categoryId: string) => void;
}

export const CategoryManagerView: React.FC<CategoryManagerViewProps> = ({
  onNavigateCategoryMaterials,
}) => {
  const {
    categories,
    materials,
    addCategory,
    updateCategory,
    deleteCategory,
    reorderCategories,
    moveCategory,
    resetCategoryOrder,
  } = useInventory();

  const [searchQuery, setSearchQuery] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [subcategoriesInput, setSubcategoriesInput] = useState('');
  const [formError, setFormError] = useState('');

  const [deleteTarget, setDeleteTarget] = useState<Category | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);

  const handlePositionChange = (categoryId: string, newZeroBasedIdx: number) => {
    const ids = categories.map((c) => c.id);
    const oldIdx = ids.indexOf(categoryId);
    if (oldIdx === -1 || oldIdx === newZeroBasedIdx) return;
    ids.splice(oldIdx, 1);
    ids.splice(newZeroBasedIdx, 0, categoryId);
    reorderCategories(ids);
  };

  const handleDropOnCard = (targetId: string) => {
    if (!draggedId || draggedId === targetId) {
      setDraggedId(null);
      setDragOverId(null);
      return;
    }
    const ids = categories.map((c) => c.id);
    const fromIdx = ids.indexOf(draggedId);
    const toIdx = ids.indexOf(targetId);
    if (fromIdx !== -1 && toIdx !== -1) {
      ids.splice(fromIdx, 1);
      ids.splice(toIdx, 0, draggedId);
      reorderCategories(ids);
    }
    setDraggedId(null);
    setDragOverId(null);
  };

  const categoryStats = useMemo(() => {
    const map = new Map<string, { count: number; value: number }>();
    for (const c of categories) {
      map.set(c.id, { count: 0, value: 0 });
    }
    for (const m of materials) {
      const entry = map.get(m.categoryId);
      if (entry) {
        entry.count += 1;
        if (m.status === 'Active') {
          entry.value += m.currentStock * m.purchasePrice;
        }
      }
    }
    return map;
  }, [categories, materials]);

  const filteredCategories = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return categories;
    return categories.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q) ||
        c.subcategories.some((s) => s.toLowerCase().includes(q))
    );
  }, [categories, searchQuery]);

  const openAddModal = () => {
    setEditingCategory(null);
    setName('');
    setDescription('');
    setSubcategoriesInput('');
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (cat: Category) => {
    setEditingCategory(cat);
    setName(cat.name);
    setDescription(cat.description);
    setSubcategoriesInput(cat.subcategories.join(', '));
    setFormError('');
    setModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setFormError('Category name is required.');
      return;
    }

    const duplicate = categories.some(
      (c) => c.id !== editingCategory?.id && c.name.trim().toLowerCase() === trimmedName.toLowerCase()
    );
    if (duplicate) {
      setFormError('A category with this name already exists.');
      return;
    }

    const parsedSubs = subcategoriesInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    if (editingCategory) {
      updateCategory(editingCategory.id, {
        name: trimmedName,
        description,
        subcategories: parsedSubs,
      });
    } else {
      addCategory({
        name: trimmedName,
        description,
        subcategories: parsedSubs,
      });
    }
    setModalOpen(false);
  };

  const handleConfirmDelete = () => {
    if (!deleteTarget) return;
    const res = deleteCategory(deleteTarget.id);
    if (!res.ok) {
      setDeleteError(res.reason ?? 'Unable to delete category.');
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
            Material Categories
          </h1>
          <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
            Organize workshop materials into structured categories and suggested subcategories.
          </p>
        </div>
        <button
          type="button"
          onClick={openAddModal}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#9A5B25] px-4 py-2.5 text-sm font-medium text-white shadow-sm hover:bg-[#824B1D] transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Add Category</span>
        </button>
      </div>

      {/* Search Bar */}
      <div className="flex flex-col gap-3 rounded-xl border border-stone-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between dark:border-stone-800 dark:bg-[#1C1B19]">
        <div className="relative w-full sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" aria-hidden="true" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search categories or subcategories..."
            aria-label="Search categories"
            className="w-full rounded-lg border border-stone-300 bg-white py-2 pl-9 pr-8 text-sm text-stone-900 placeholder:text-stone-400 focus:border-[#9A5B25] focus:outline-none dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 cursor-pointer"
              aria-label="Clear search"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {categories.length > 1 && (
            <button
              type="button"
              onClick={resetCategoryOrder}
              title="Reset to default placement (Sheets at top, Others at bottom)"
              className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-600 hover:bg-stone-50 hover:text-stone-900 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-300 dark:hover:bg-stone-800 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Reset Order</span>
            </button>
          )}
          <div className="text-xs text-stone-500 dark:text-stone-400 tabular-nums">
            {filteredCategories.length} of {categories.length} categories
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

      {/* Category Cards Grid */}
      {filteredCategories.length === 0 ? (
        <EmptyState
          icon={FolderTree}
          title="No categories found"
          description={
            searchQuery
              ? 'No categories matched your search term.'
              : 'Create a category to classify your workshop inventory.'
          }
          actionLabel={searchQuery ? 'Clear Search' : 'Add Category'}
          onAction={searchQuery ? () => setSearchQuery('') : openAddModal}
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredCategories.map((cat) => {
            const stats = categoryStats.get(cat.id) ?? { count: 0, value: 0 };
            const globalIndex = categories.findIndex((c) => c.id === cat.id);
            const canDrag = !searchQuery.trim();
            const isDragTarget = dragOverId === cat.id && draggedId !== cat.id;

            return (
              <article
                key={cat.id}
                draggable={canDrag}
                onDragStart={(e) => {
                  if (!canDrag) return;
                  setDraggedId(cat.id);
                  e.dataTransfer.effectAllowed = 'move';
                }}
                onDragOver={(e) => {
                  if (!canDrag || !draggedId) return;
                  e.preventDefault();
                  if (dragOverId !== cat.id) setDragOverId(cat.id);
                }}
                onDrop={(e) => {
                  if (!canDrag) return;
                  e.preventDefault();
                  handleDropOnCard(cat.id);
                }}
                onDragEnd={() => {
                  setDraggedId(null);
                  setDragOverId(null);
                }}
                className={`flex flex-col justify-between rounded-xl border bg-white p-5 transition-colors dark:bg-[#1C1B19] ${
                  isDragTarget
                    ? 'border-[#9A5B25] ring-2 ring-[#9A5B25]/25 dark:border-[#D48B4B]'
                    : draggedId === cat.id
                    ? 'border-stone-300 opacity-60 dark:border-stone-700'
                    : 'border-stone-200 dark:border-stone-800'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-start gap-2">
                      {canDrag && (
                        <span
                          className="mt-1 shrink-0 cursor-grab text-stone-300 hover:text-stone-500 active:cursor-grabbing dark:text-stone-600 dark:hover:text-stone-400"
                          title="Drag to adjust placement"
                        >
                          <GripVertical className="h-4 w-4" aria-hidden="true" />
                        </span>
                      )}
                      <div className="min-w-0">
                        <h2 className="text-base font-semibold text-stone-900 dark:text-stone-100">
                          {cat.name}
                        </h2>
                        <div className="mt-0.5 text-xs text-stone-500 dark:text-stone-400 tabular-nums">
                          {stats.count} {stats.count === 1 ? 'material' : 'materials'}
                          <span aria-hidden="true"> · </span>
                          <span className="font-mono">{formatCurrency(stats.value)}</span>
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditModal(cat)}
                        className="rounded-md p-1.5 text-stone-500 hover:bg-stone-100 hover:text-stone-900 dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-100 cursor-pointer"
                        title="Edit category"
                        aria-label={`Edit ${cat.name}`}
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDeleteError(null);
                          setDeleteTarget(cat);
                        }}
                        className="rounded-md p-1.5 text-stone-500 hover:bg-red-50 hover:text-red-600 dark:text-stone-400 dark:hover:bg-red-950/40 dark:hover:text-red-400 cursor-pointer"
                        title="Delete category"
                        aria-label={`Delete ${cat.name}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  <p className="mt-3 text-sm leading-relaxed text-stone-600 dark:text-stone-300">
                    {cat.description || 'No description provided.'}
                  </p>

                  {cat.subcategories.length > 0 && (
                    <div className="mt-3 text-xs text-stone-500 dark:text-stone-400">
                      <span className="font-medium text-stone-700 dark:text-stone-300">Subcategories: </span>
                      <span>{cat.subcategories.join(' · ')}</span>
                    </div>
                  )}
                </div>

                <div className="mt-5 flex items-center justify-between gap-2 border-t border-stone-100 pt-3 dark:border-stone-800">
                  <button
                    type="button"
                    onClick={() => onNavigateCategoryMaterials(cat.id)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#9A5B25] hover:underline dark:text-[#D48B4B] cursor-pointer"
                  >
                    <span>Browse materials</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>

                  {categories.length > 1 && globalIndex !== -1 && (
                    <div className="flex items-center gap-1 shrink-0">
                      <label className="sr-only" htmlFor={`cat-pos-${cat.id}`}>
                        Placement position for {cat.name}
                      </label>
                      <select
                        id={`cat-pos-${cat.id}`}
                        value={globalIndex}
                        onChange={(e) => handlePositionChange(cat.id, Number(e.target.value))}
                        title="Choose placement position"
                        className="rounded-md border border-stone-200 bg-stone-50 px-1.5 py-1 font-mono text-[11px] font-medium text-stone-700 focus:border-[#9A5B25] focus:outline-none dark:border-stone-700 dark:bg-[#252320] dark:text-stone-200 cursor-pointer"
                      >
                        {categories.map((_, idx) => (
                          <option key={idx} value={idx}>
                            #{idx + 1}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={globalIndex === 0}
                        onClick={() => moveCategory(cat.id, 'up')}
                        title="Move earlier in list"
                        aria-label={`Move ${cat.name} up`}
                        className="rounded-md border border-stone-200 p-1 text-stone-500 hover:bg-stone-100 hover:text-stone-900 disabled:opacity-35 dark:border-stone-700 dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-100 cursor-pointer disabled:cursor-default"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={globalIndex === categories.length - 1}
                        onClick={() => moveCategory(cat.id, 'down')}
                        title="Move later in list"
                        aria-label={`Move ${cat.name} down`}
                        className="rounded-md border border-stone-200 p-1 text-stone-500 hover:bg-stone-100 hover:text-stone-900 disabled:opacity-35 dark:border-stone-700 dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-100 cursor-pointer disabled:cursor-default"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Add / Edit Category Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="category-modal-title"
        >
          <div className="w-full max-w-lg rounded-xl border border-stone-200 bg-white p-6 shadow-xl dark:border-stone-800 dark:bg-[#1C1B19]">
            <div className="flex items-center justify-between">
              <h2 id="category-modal-title" className="text-lg font-semibold text-stone-900 dark:text-stone-100">
                {editingCategory ? 'Edit Category' : 'Add Material Category'}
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
                <label htmlFor="cat-name" className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                  Category Name <span className="text-red-600">*</span>
                </label>
                <input
                  id="cat-name"
                  type="text"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (formError) setFormError('');
                  }}
                  placeholder="e.g. Veneers & Laminates"
                  className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-[#9A5B25] focus:outline-none dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
                />
                {formError && <p className="mt-1 text-xs text-red-600 dark:text-red-400">{formError}</p>}
              </div>

              <div>
                <label htmlFor="cat-desc" className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                  Description
                </label>
                <textarea
                  id="cat-desc"
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe the materials grouped under this category..."
                  className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-[#9A5B25] focus:outline-none dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100"
                />
              </div>

              <div>
                <label htmlFor="cat-subs" className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                  Subcategories (comma-separated)
                </label>
                <input
                  id="cat-subs"
                  type="text"
                  value={subcategoriesInput}
                  onChange={(e) => setSubcategoriesInput(e.target.value)}
                  placeholder="e.g. Hardwood Lumber, Plywood, MDF"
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
                  {editingCategory ? 'Save Changes' : 'Create Category'}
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
        title="Delete Category"
        message={`Are you sure you want to delete "${deleteTarget?.name}"? Categories with assigned materials cannot be deleted until materials are reassigned.`}
        confirmLabel="Delete Category"
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
