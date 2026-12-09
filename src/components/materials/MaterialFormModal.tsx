import React, { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { useInventory } from '../../context/InventoryContext';
import { useSettings } from '../../context/SettingsContext';
import { generateNextMaterialId } from '../../services/storage';
import { Material, MaterialFormValues } from '../../types/inventory';
import { SearchableSelect, SearchableSelectOption } from '../common/SearchableSelect';

interface MaterialFormModalProps {
  isOpen: boolean;
  editingMaterial: Material | null;
  onClose: () => void;
  onSaved?: (material: Material) => void;
}

type FormErrors = Partial<Record<keyof MaterialFormValues, string>>;

export const MaterialFormModal: React.FC<MaterialFormModalProps> = ({
  isOpen,
  editingMaterial,
  onClose,
  onSaved,
}) => {
  const {
    materials,
    categories,
    units,
    addMaterial,
    updateMaterial,
    isMaterialCodeUnique,
  } = useInventory();

  const { workshopSettings, previewNextDocumentNumber, allocateLocalDocumentNumber } = useSettings();

  const buildInitialValues = (): MaterialFormValues => {
    if (editingMaterial) {
      return {
        materialCode: editingMaterial.materialCode,
        materialName: editingMaterial.materialName,
        categoryId: editingMaterial.categoryId,
        subcategory: editingMaterial.subcategory,
        description: editingMaterial.description,
        brand: editingMaterial.brand,
        materialGrade: editingMaterial.materialGrade,
        thickness: editingMaterial.thickness,
        length: editingMaterial.length,
        width: editingMaterial.width,
        color: editingMaterial.color,
        unitId: editingMaterial.unitId,
        currentStock: String(editingMaterial.currentStock),
        purchasePrice: String(editingMaterial.purchasePrice),
        minimumStock: String(editingMaterial.minimumStock),
        maximumStock: String(editingMaterial.maximumStock),
        storageLocation: editingMaterial.storageLocation,
        supplier: editingMaterial.supplier,
        notes: editingMaterial.notes,
        status: editingMaterial.status,
      };
    }
    const sheetsUnit = units.find(
      (u) =>
        u.id === 'unit-sheets' ||
        u.code.trim().toLowerCase() === 'sheets' ||
        u.name.trim().toLowerCase() === 'sheets'
    );
    const preferredUnitExists = units.some(
      (u) => u.id === workshopSettings.inventoryPrefs.defaultUnitId
    );
    const customDefaultUnitId =
      preferredUnitExists && workshopSettings.inventoryPrefs.defaultUnitId !== 'unit-pcs'
        ? workshopSettings.inventoryPrefs.defaultUnitId
        : '';
    const defaultMin = Math.max(0, workshopSettings.inventoryPrefs.defaultMinimumStockAlert ?? 5);
    return {
      materialCode: previewNextDocumentNumber('material'),
      materialName: '',
      categoryId: categories[0]?.id ?? '',
      subcategory: '',
      description: '',
      brand: '',
      materialGrade: '',
      thickness: '',
      length: '',
      width: '',
      color: '',
      unitId: customDefaultUnitId || sheetsUnit?.id || units[0]?.id || '',
      currentStock: '0',
      purchasePrice: '0',
      minimumStock: String(defaultMin),
      maximumStock: String(Math.max(defaultMin * 5, 50)),
      storageLocation: '',
      supplier: '',
      notes: '',
      status: 'Active',
    };
  };

  const [values, setValues] = useState<MaterialFormValues>(buildInitialValues);
  const [errors, setErrors] = useState<FormErrors>({});

  useEffect(() => {
    if (isOpen) {
      setValues(buildInitialValues());
      setErrors({});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, editingMaterial?.id]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const selectedCategory = useMemo(
    () => categories.find((c) => c.id === values.categoryId),
    [categories, values.categoryId]
  );

  const previewMaterialId = useMemo(
    () => (editingMaterial ? editingMaterial.id : generateNextMaterialId(materials)),
    [editingMaterial, materials]
  );

  const categoryOptions = useMemo<SearchableSelectOption[]>(
    () =>
      categories.map((cat) => ({
        value: cat.id,
        label: cat.name,
        sublabel: cat.subcategories.slice(0, 3).join(', ') || undefined,
      })),
    [categories]
  );

  const unitOptions = useMemo<SearchableSelectOption[]>(
    () =>
      units.map((u) => ({
        value: u.id,
        label: `${u.code} — ${u.name}`,
        badge: u.code,
      })),
    [units]
  );

  if (!isOpen) return null;

  const setField = <K extends keyof MaterialFormValues>(key: K, value: MaterialFormValues[K]) => {
    setValues((prev) => ({ ...prev, [key]: value }));
    if (errors[key]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  };

  const validate = (): boolean => {
    const nextErrors: FormErrors = {};

    const code = values.materialCode.trim();
    if (!code) {
      nextErrors.materialCode = 'Material Code is required.';
    } else if (!/^[A-Za-z0-9\-_./]+$/.test(code)) {
      nextErrors.materialCode = 'Use letters, numbers, hyphens, or underscores only.';
    } else if (!isMaterialCodeUnique(code, editingMaterial?.id)) {
      nextErrors.materialCode = 'This Material Code is already assigned to another material.';
    }

    if (!values.materialName.trim()) {
      nextErrors.materialName = 'Material Name is required.';
    }

    if (!values.categoryId) {
      nextErrors.categoryId = 'Please select a category.';
    }

    if (!values.unitId) {
      nextErrors.unitId = 'Please select a unit of measurement.';
    }

    const currentStock = Number(values.currentStock);
    if (values.currentStock.trim() === '' || Number.isNaN(currentStock) || currentStock < 0) {
      nextErrors.currentStock = 'Current Stock must be 0 or greater.';
    }

    const purchasePrice = Number(values.purchasePrice);
    if (values.purchasePrice.trim() === '' || Number.isNaN(purchasePrice) || purchasePrice < 0) {
      nextErrors.purchasePrice = 'Purchase Price must be 0 or greater.';
    }

    const minStock = Number(values.minimumStock);
    if (values.minimumStock.trim() === '' || Number.isNaN(minStock) || minStock < 0) {
      nextErrors.minimumStock = 'Minimum Stock must be 0 or greater.';
    }

    const maxStock = Number(values.maximumStock);
    if (values.maximumStock.trim() === '' || Number.isNaN(maxStock) || maxStock < 0) {
      nextErrors.maximumStock = 'Maximum Stock must be 0 or greater.';
    } else if (!Number.isNaN(minStock) && maxStock < minStock) {
      nextErrors.maximumStock = 'Maximum Stock cannot be less than Minimum Stock.';
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;

    if (editingMaterial) {
      const updated = updateMaterial(editingMaterial.id, values);
      if (updated && onSaved) onSaved(updated);
    } else {
      allocateLocalDocumentNumber('material');
      const created = addMaterial(values);
      if (onSaved) onSaved(created);
    }
    onClose();
  };

  const inputBase =
    'mt-1.5 min-h-[44px] sm:min-h-[38px] w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-base sm:text-sm text-stone-900 placeholder:text-stone-400 focus:border-[#9A5B25] focus:outline-none focus:ring-2 focus:ring-[#9A5B25]/20 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-100 dark:placeholder:text-stone-500 dark:focus:border-[#D48B4B]';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="material-form-title"
    >
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-stone-200 bg-white shadow-2xl dark:border-stone-800 dark:bg-[#1C1B19]">
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-stone-200 px-6 py-4 dark:border-stone-800">
          <div>
            <h2 id="material-form-title" className="text-lg font-semibold text-stone-900 dark:text-stone-100">
              {editingMaterial ? 'Edit Material' : 'Add New Material'}
            </h2>
            <p className="mt-0.5 text-xs text-stone-500 dark:text-stone-400">
              Material ID: <span className="font-mono font-medium text-stone-700 dark:text-stone-300">{previewMaterialId}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700 dark:hover:bg-stone-800 dark:hover:text-stone-200 cursor-pointer"
            aria-label="Close material form"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Form Body */}
        <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-hidden" noValidate>
          <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
            {/* Section 1: Identity & Classification */}
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                Identity & Classification
              </h3>
              <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <label htmlFor="mat-id" className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                    Material ID
                  </label>
                  <input
                    id="mat-id"
                    type="text"
                    value={previewMaterialId}
                    readOnly
                    disabled
                    className={`${inputBase} cursor-not-allowed bg-stone-50 font-mono text-stone-500 dark:bg-[#181715] dark:text-stone-400`}
                  />
                </div>

                <div>
                  <label htmlFor="mat-code" className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                    Material Code <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="mat-code"
                    type="text"
                    placeholder="e.g. WD-WAL-025"
                    value={values.materialCode}
                    onChange={(e) => setField('materialCode', e.target.value)}
                    className={`${inputBase} font-mono uppercase ${
                      errors.materialCode ? 'border-red-500 focus:border-red-500 focus:ring-red-500/20' : ''
                    }`}
                  />
                  {errors.materialCode && <p className="mt-1 text-xs text-red-600 dark:text-red-400">{errors.materialCode}</p>}
                </div>

                <div>
                  <label htmlFor="mat-status" className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                    Status
                  </label>
                  <select
                    id="mat-status"
                    value={values.status}
                    onChange={(e) => setField('status', e.target.value as 'Active' | 'Archived')}
                    className={inputBase}
                  >
                    <option value="Active">Active</option>
                    <option value="Archived">Archived</option>
                  </select>
                </div>

                <div className="sm:col-span-2 lg:col-span-3">
                  <label htmlFor="mat-name" className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                    Material Name <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="mat-name"
                    type="text"
                    placeholder="e.g. Kiln-Dried Black Walnut Lumber"
                    value={values.materialName}
                    onChange={(e) => setField('materialName', e.target.value)}
                    className={`${inputBase} ${
                      errors.materialName ? 'border-red-500 focus:border-red-500 focus:ring-red-500/20' : ''
                    }`}
                  />
                  {errors.materialName && <p className="mt-1 text-xs text-red-600 dark:text-red-400">{errors.materialName}</p>}
                </div>

                <div>
                  <label htmlFor="mat-category" className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                    Category <span className="text-red-600">*</span>
                  </label>
                  <div className="mt-1.5">
                    <SearchableSelect
                      id="mat-category"
                      value={values.categoryId}
                      options={categoryOptions}
                      placeholder="Select category"
                      searchPlaceholder="Search categories..."
                      onChange={(val) => setField('categoryId', val)}
                    />
                  </div>
                  {errors.categoryId && <p className="mt-1 text-xs text-red-600 dark:text-red-400">{errors.categoryId}</p>}
                </div>

                <div>
                  <label htmlFor="mat-subcategory" className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                    Subcategory
                  </label>
                  <input
                    id="mat-subcategory"
                    type="text"
                    list="subcategory-suggestions"
                    placeholder="e.g. Hardwood Lumber"
                    value={values.subcategory}
                    onChange={(e) => setField('subcategory', e.target.value)}
                    className={inputBase}
                  />
                  <datalist id="subcategory-suggestions">
                    {(selectedCategory?.subcategories ?? []).map((sub) => (
                      <option key={sub} value={sub} />
                    ))}
                  </datalist>
                </div>

                <div>
                  <label htmlFor="mat-brand" className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                    Brand
                  </label>
                  <input
                    id="mat-brand"
                    type="text"
                    placeholder="e.g. Blum / Appalachian Timber"
                    value={values.brand}
                    onChange={(e) => setField('brand', e.target.value)}
                    className={inputBase}
                  />
                </div>

                <div className="sm:col-span-2 lg:col-span-3">
                  <label htmlFor="mat-description" className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                    Description
                  </label>
                  <textarea
                    id="mat-description"
                    rows={2}
                    placeholder="Technical specifications, joinery application, or surface treatment..."
                    value={values.description}
                    onChange={(e) => setField('description', e.target.value)}
                    className={inputBase}
                  />
                </div>
              </div>
            </div>

            {/* Section 2: Specifications & Dimensions */}
            <div className="border-t border-stone-200 pt-5 dark:border-stone-800">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                Specifications & Dimensions
              </h3>
              <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
                <div>
                  <label htmlFor="mat-grade" className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                    Material Grade
                  </label>
                  <input
                    id="mat-grade"
                    type="text"
                    placeholder="e.g. FAS / B-BB"
                    value={values.materialGrade}
                    onChange={(e) => setField('materialGrade', e.target.value)}
                    className={inputBase}
                  />
                </div>

                <div>
                  <label htmlFor="mat-thickness" className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                    Thickness
                  </label>
                  <input
                    id="mat-thickness"
                    type="text"
                    placeholder="e.g. 18 mm"
                    value={values.thickness}
                    onChange={(e) => setField('thickness', e.target.value)}
                    className={inputBase}
                  />
                </div>

                <div>
                  <label htmlFor="mat-length" className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                    Length
                  </label>
                  <input
                    id="mat-length"
                    type="text"
                    placeholder="e.g. 2440 mm"
                    value={values.length}
                    onChange={(e) => setField('length', e.target.value)}
                    className={inputBase}
                  />
                </div>

                <div>
                  <label htmlFor="mat-width" className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                    Width
                  </label>
                  <input
                    id="mat-width"
                    type="text"
                    placeholder="e.g. 1220 mm"
                    value={values.width}
                    onChange={(e) => setField('width', e.target.value)}
                    className={inputBase}
                  />
                </div>

                <div>
                  <label htmlFor="mat-color" className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                    Color / Finish
                  </label>
                  <input
                    id="mat-color"
                    type="text"
                    placeholder="e.g. Natural Oak"
                    value={values.color}
                    onChange={(e) => setField('color', e.target.value)}
                    className={inputBase}
                  />
                </div>
              </div>
            </div>

            {/* Section 3: Stock, Pricing & Logistics */}
            <div className="border-t border-stone-200 pt-5 dark:border-stone-800">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
                Stock, Pricing & Workshop Storage
              </h3>
              <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
                <div>
                  <label htmlFor="mat-unit" className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                    Unit of Measurement <span className="text-red-600">*</span>
                  </label>
                  <div className="mt-1.5">
                    <SearchableSelect
                      id="mat-unit"
                      value={values.unitId}
                      options={unitOptions}
                      placeholder="Select unit"
                      searchPlaceholder="Search units..."
                      onChange={(val) => setField('unitId', val)}
                    />
                  </div>
                  {errors.unitId && <p className="mt-1 text-xs text-red-600 dark:text-red-400">{errors.unitId}</p>}
                </div>

                <div>
                  <label htmlFor="mat-stock" className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                    Current Stock <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="mat-stock"
                    type="number"
                    min="0"
                    step="any"
                    value={values.currentStock}
                    onChange={(e) => setField('currentStock', e.target.value)}
                    className={`${inputBase} font-mono tabular-nums ${
                      errors.currentStock ? 'border-red-500' : ''
                    }`}
                  />
                  {errors.currentStock && <p className="mt-1 text-xs text-red-600 dark:text-red-400">{errors.currentStock}</p>}
                </div>

                <div>
                  <label htmlFor="mat-price" className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                    Purchase Price ({workshopSettings.general.currencySymbol || workshopSettings.general.currencyCode}) <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="mat-price"
                    type="number"
                    min="0"
                    step="0.01"
                    value={values.purchasePrice}
                    onChange={(e) => setField('purchasePrice', e.target.value)}
                    className={`${inputBase} font-mono tabular-nums ${
                      errors.purchasePrice ? 'border-red-500' : ''
                    }`}
                  />
                  {errors.purchasePrice && <p className="mt-1 text-xs text-red-600 dark:text-red-400">{errors.purchasePrice}</p>}
                </div>

                <div>
                  <label htmlFor="mat-min" className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                    Minimum Stock <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="mat-min"
                    type="number"
                    min="0"
                    step="any"
                    value={values.minimumStock}
                    onChange={(e) => setField('minimumStock', e.target.value)}
                    className={`${inputBase} font-mono tabular-nums ${
                      errors.minimumStock ? 'border-red-500' : ''
                    }`}
                  />
                  {errors.minimumStock && <p className="mt-1 text-xs text-red-600 dark:text-red-400">{errors.minimumStock}</p>}
                </div>

                <div>
                  <label htmlFor="mat-max" className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                    Maximum Stock <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="mat-max"
                    type="number"
                    min="0"
                    step="any"
                    value={values.maximumStock}
                    onChange={(e) => setField('maximumStock', e.target.value)}
                    className={`${inputBase} font-mono tabular-nums ${
                      errors.maximumStock ? 'border-red-500' : ''
                    }`}
                  />
                  {errors.maximumStock && <p className="mt-1 text-xs text-red-600 dark:text-red-400">{errors.maximumStock}</p>}
                </div>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="mat-location" className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                    Storage Location
                  </label>
                  <input
                    id="mat-location"
                    type="text"
                    placeholder="e.g. Rack A1 · Timber Bay"
                    value={values.storageLocation}
                    onChange={(e) => setField('storageLocation', e.target.value)}
                    className={inputBase}
                  />
                </div>

                <div>
                  <label htmlFor="mat-supplier" className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                    Supplier
                  </label>
                  <input
                    id="mat-supplier"
                    type="text"
                    placeholder="e.g. Northwood Hardwoods Ltd."
                    value={values.supplier}
                    onChange={(e) => setField('supplier', e.target.value)}
                    className={inputBase}
                  />
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="mat-notes" className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                    Notes
                  </label>
                  <textarea
                    id="mat-notes"
                    rows={2}
                    placeholder="Handling instructions, moisture targets, or reorder lead times..."
                    value={values.notes}
                    onChange={(e) => setField('notes', e.target.value)}
                    className={inputBase}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Modal Footer */}
          <div className="flex items-center justify-end gap-3 border-t border-stone-200 bg-stone-50 px-5 py-3.5 sm:px-6 sm:py-4 dark:border-stone-800 dark:bg-[#171614]">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] sm:min-h-[38px] rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-200 dark:hover:bg-stone-800 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[44px] sm:min-h-[38px] rounded-lg bg-[#9A5B25] px-5 py-2 text-sm font-medium text-white hover:bg-[#824B1D] transition-colors cursor-pointer"
            >
              {editingMaterial ? 'Save Changes' : 'Create Material'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
