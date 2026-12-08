import React from 'react';
import { AlertCircle, CheckCircle2, Archive, XCircle } from 'lucide-react';
import { MaterialStatus, StockHealth } from '../../types/inventory';

export const StockHealthIndicator: React.FC<{ health: StockHealth }> = ({ health }) => {
  if (health === 'Out of Stock') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700 dark:text-red-400 whitespace-nowrap">
        <XCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Out of Stock</span>
      </span>
    );
  }
  if (health === 'Low Stock') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400 whitespace-nowrap">
        <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Low Stock</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>In Stock</span>
    </span>
  );
};

export const RecordStatusIndicator: React.FC<{ status: MaterialStatus }> = ({ status }) => {
  if (status === 'Archived') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-500 dark:text-stone-400 whitespace-nowrap">
        <Archive className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Archived</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-700 dark:text-stone-200 whitespace-nowrap">
      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
      <span>Active</span>
    </span>
  );
};
