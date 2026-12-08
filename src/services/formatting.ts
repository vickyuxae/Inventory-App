import {
  DocumentNumberingSettings,
  DocumentSeriesKey,
  GeneralAppSettings,
  WorkshopProfileSettings,
  WorkshopSettings,
} from '../types/inventory';
import { DEFAULT_WORKSHOP_SETTINGS } from '../data/defaultSettings';

export function formatCurrencyWithSettings(
  value: number,
  general: GeneralAppSettings = DEFAULT_WORKSHOP_SETTINGS.general
): string {
  const safeVal = Number.isFinite(value) ? value : 0;
  const decimals = general.decimalPlaces === 0 ? 0 : 2;
  const formattedNumber = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(Math.abs(safeVal));

  const sign = safeVal < 0 ? '-' : '';
  const symbol = (general.currencySymbol || general.currencyCode || 'PKR').trim();
  const code = (general.currencyCode || 'PKR').trim();

  if (general.currencyDisplayFormat === 'symbol_after') {
    return `${sign}${formattedNumber} ${symbol}`;
  }
  if (general.currencyDisplayFormat === 'code_before') {
    return `${sign}${code} ${formattedNumber}`;
  }
  return `${sign}${symbol} ${formattedNumber}`;
}

export function formatDateWithSettings(
  isoOrDate: string,
  general: GeneralAppSettings = DEFAULT_WORKSHOP_SETTINGS.general
): string {
  if (!isoOrDate) return '—';
  const date = new Date(isoOrDate);
  if (Number.isNaN(date.getTime())) return isoOrDate;

  let year: string;
  let monthNum: string;
  let dayNum: string;
  let monthShort: string;

  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: general.timeZone || 'UTC',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date);

    year = parts.find((p) => p.type === 'year')?.value ?? String(date.getFullYear());
    monthNum = parts.find((p) => p.type === 'month')?.value ?? String(date.getMonth() + 1).padStart(2, '0');
    dayNum = parts.find((p) => p.type === 'day')?.value ?? String(date.getDate()).padStart(2, '0');

    monthShort = new Intl.DateTimeFormat('en-US', {
      timeZone: general.timeZone || 'UTC',
      month: 'short',
    }).format(date);
  } catch {
    year = String(date.getFullYear());
    monthNum = String(date.getMonth() + 1).padStart(2, '0');
    dayNum = String(date.getDate()).padStart(2, '0');
    monthShort = date.toLocaleString('en-US', { month: 'short' });
  }

  switch (general.dateFormat) {
    case 'YYYY-MM-DD':
      return `${year}-${monthNum}-${dayNum}`;
    case 'DD/MM/YYYY':
      return `${dayNum}/${monthNum}/${year}`;
    case 'MM/DD/YYYY':
      return `${monthNum}/${dayNum}/${year}`;
    case 'DD MMM YYYY':
    default:
      return `${dayNum} ${monthShort} ${year}`;
  }
}

export function formatDateTimeWithSettings(
  isoDate: string,
  general: GeneralAppSettings = DEFAULT_WORKSHOP_SETTINGS.general
): string {
  if (!isoDate) return '—';
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return '—';

  const datePart = formatDateWithSettings(isoDate, general);
  let timePart = '';
  try {
    timePart = new Intl.DateTimeFormat('en-US', {
      timeZone: general.timeZone || 'UTC',
      hour: '2-digit',
      minute: '2-digit',
      hour12: general.timeFormat !== '24h',
    }).format(date);
  } catch {
    timePart = date.toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: general.timeFormat !== '24h',
    });
  }
  return `${datePart}, ${timePart}`;
}

export function getSeriesConfig(
  numbering: DocumentNumberingSettings,
  series: DocumentSeriesKey
): { prefix: string; includeYear: boolean; padding: number } {
  switch (series) {
    case 'material':
      return {
        prefix: numbering.materialPrefix || 'MAT',
        includeYear: numbering.materialIncludeYear,
        padding: Math.max(3, Math.min(8, numbering.materialPadding || 5)),
      };
    case 'purchaseOrder':
      return {
        prefix: numbering.purchaseOrderPrefix || 'PO',
        includeYear: numbering.purchaseOrderIncludeYear,
        padding: Math.max(3, Math.min(8, numbering.purchaseOrderPadding || 5)),
      };
    case 'incoming':
      return {
        prefix: numbering.incomingPrefix || 'INC',
        includeYear: numbering.incomingIncludeYear,
        padding: Math.max(3, Math.min(8, numbering.incomingPadding || 5)),
      };
    case 'grn':
      return {
        prefix: numbering.grnPrefix || 'GRN',
        includeYear: numbering.grnIncludeYear,
        padding: Math.max(3, Math.min(8, numbering.grnPadding || 5)),
      };
    case 'usage':
      return {
        prefix: numbering.usagePrefix || 'USE',
        includeYear: numbering.usageIncludeYear,
        padding: Math.max(3, Math.min(8, numbering.usagePadding || 5)),
      };
    case 'return':
      return {
        prefix: numbering.returnPrefix || 'RET',
        includeYear: numbering.returnIncludeYear,
        padding: Math.max(3, Math.min(8, numbering.returnPadding || 5)),
      };
    case 'wastage':
      return {
        prefix: numbering.wastagePrefix || 'WST',
        includeYear: numbering.wastageIncludeYear,
        padding: Math.max(3, Math.min(8, numbering.wastagePadding || 5)),
      };
    case 'adjustment':
      return {
        prefix: numbering.adjustmentPrefix || 'ADJ',
        includeYear: numbering.adjustmentIncludeYear,
        padding: Math.max(3, Math.min(8, numbering.adjustmentPadding || 5)),
      };
  }
}

export function formatDocumentSequence(
  numbering: DocumentNumberingSettings,
  series: DocumentSeriesKey,
  sequenceNumber: number,
  year: number = new Date().getFullYear()
): string {
  const cfg = getSeriesConfig(numbering, series);
  const cleanPrefix = cfg.prefix.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '') || 'DOC';
  const padded = String(Math.max(1, Math.floor(sequenceNumber))).padStart(cfg.padding, '0');
  return cfg.includeYear ? `${cleanPrefix}-${year}-${padded}` : `${cleanPrefix}-${padded}`;
}

export function formatWorkshopFullAddress(profile: WorkshopProfileSettings): string {
  return [
    profile.completeAddress,
    profile.areaSector,
    profile.city,
    profile.stateProvince,
    profile.postalCode,
    profile.country,
  ]
    .map((s) => (s ?? '').trim())
    .filter(Boolean)
    .join(', ');
}

export function mergeWorkshopSettingsWithDefaults(
  raw: Partial<WorkshopSettings> | null | undefined
): WorkshopSettings {
  if (!raw) return DEFAULT_WORKSHOP_SETTINGS;
  return {
    id: raw.id || 'default',
    profile: { ...DEFAULT_WORKSHOP_SETTINGS.profile, ...(raw.profile ?? {}) },
    pdfBranding: { ...DEFAULT_WORKSHOP_SETTINGS.pdfBranding, ...(raw.pdfBranding ?? {}) },
    general: { ...DEFAULT_WORKSHOP_SETTINGS.general, ...(raw.general ?? {}) },
    inventoryPrefs: { ...DEFAULT_WORKSHOP_SETTINGS.inventoryPrefs, ...(raw.inventoryPrefs ?? {}) },
    numbering: { ...DEFAULT_WORKSHOP_SETTINGS.numbering, ...(raw.numbering ?? {}) },
    updatedAt: raw.updatedAt || DEFAULT_WORKSHOP_SETTINGS.updatedAt,
  };
}
