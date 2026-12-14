import { Category, Material } from '../types/inventory';

export const DELIVERY_SHEETS_CATEGORY_ID = 'cat-delivery-sheets';
export const DELIVERY_SHEETS_CATEGORY_NAME = 'Delivery & Product Sheets';

export const DELIVERY_SHEETS_CATEGORY_SEED: Category = {
  id: DELIVERY_SHEETS_CATEGORY_ID,
  name: DELIVERY_SHEETS_CATEGORY_NAME,
  description:
    'Jaal and Mattress Sheets (same delivery protective sheets) used with the delivery of finished furniture products.',
  subcategories: [
    'Jaal / Mattress Sheets',
    'Delivery Protective Sheets',
    'Furniture Delivery Covers',
  ],
  isDefault: true,
  createdAt: '2026-12-01T09:00:00.000Z',
  updatedAt: '2026-12-01T09:00:00.000Z',
};

/**
 * Matches "Jaal", "Matress sheet(s)", or "Mattress sheet(s)" — all treated as the same
 * protective delivery-sheet material in the workshop.
 */
export function isJaalOrMattressName(value?: string | null): boolean {
  const lower = (value ?? '').trim().toLowerCase();
  if (!lower) return false;
  return /\bjaal\b/.test(lower) || /mat+res+/.test(lower);
}

export function isDeliverySheetCategory(category?: Category | null): boolean {
  if (!category) return false;
  if (category.id === DELIVERY_SHEETS_CATEGORY_ID) return true;
  const lower = category.name.trim().toLowerCase();
  return (
    lower.includes('delivery & product sheet') ||
    lower.includes('delivery sheet') ||
    isJaalOrMattressName(lower) ||
    category.subcategories.some((sub) => isJaalOrMattressName(sub) || sub.toLowerCase().includes('delivery'))
  );
}

export function isDeliverySheetMaterial(
  material?: Pick<Material, 'materialName' | 'subcategory' | 'categoryId' | 'notes'> | null,
  category?: Category | null,
  snapshotName?: string
): boolean {
  if (isDeliverySheetCategory(category)) return true;
  if (snapshotName && isJaalOrMattressName(snapshotName)) return true;
  if (!material) return false;
  return (
    material.categoryId === DELIVERY_SHEETS_CATEGORY_ID ||
    isJaalOrMattressName(material.materialName) ||
    isJaalOrMattressName(material.subcategory) ||
    /\bdelivery\s+sheet/i.test(material.materialName)
  );
}

export function getMaterialAliasSubtitle(
  material?: Pick<Material, 'materialName' | 'subcategory' | 'categoryId' | 'notes'> | null,
  category?: Category | null,
  snapshotName?: string
): string | null {
  const nameToCheck = material?.materialName ?? snapshotName ?? '';
  if (isJaalOrMattressName(nameToCheck) || isJaalOrMattressName(material?.subcategory)) {
    return 'Same as Jaal / Mattress Sheets · Product Delivery';
  }
  if (isDeliverySheetCategory(category)) {
    return 'Delivery Sheet (Jaal / Mattress) · Product Delivery';
  }
  return null;
}

export function getMaterialSearchAliases(
  material?: Pick<Material, 'materialName' | 'subcategory' | 'categoryId' | 'notes'> | null,
  category?: Category | null
): string {
  if (isDeliverySheetMaterial(material, category)) {
    return 'jaal matress sheet matress sheets mattress sheet mattress sheets delivery sheet product delivery';
  }
  return '';
}

export function generateNextMaterialCode(existingMaterials: Material[], prefix = 'MAT'): string {
  const cleanPrefix = prefix.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '') || 'MAT';
  const existingCodes = new Set(existingMaterials.map((m) => m.materialCode.trim().toUpperCase()));
  let seq = 1;
  const matcher = new RegExp(`^${cleanPrefix}-(\\d+)$`);
  for (const m of existingMaterials) {
    const match = m.materialCode.trim().toUpperCase().match(matcher);
    if (match) {
      const n = parseInt(match[1], 10);
      if (n >= seq) seq = n + 1;
    }
  }
  let candidate = `${cleanPrefix}-${String(seq).padStart(4, '0')}`;
  while (existingCodes.has(candidate)) {
    seq += 1;
    candidate = `${cleanPrefix}-${String(seq).padStart(4, '0')}`;
  }
  return candidate;
}
