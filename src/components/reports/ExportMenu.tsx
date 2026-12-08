import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Eye,
  FileDown,
  FileSpreadsheet,
  FileText,
  Printer,
} from 'lucide-react';

export interface ExportMenuItem {
  id: string;
  label: string;
  icon?: 'preview' | 'pdf' | 'print' | 'excel' | 'csv' | 'doc';
  onClick: () => void;
  disabled?: boolean;
  dividerBefore?: boolean;
  tone?: 'default' | 'warning' | 'danger';
}

interface ExportMenuProps {
  items: ExportMenuItem[];
  label?: string;
  variant?: 'default' | 'primary';
  align?: 'left' | 'right';
  beforeOpen?: () => boolean;
}

export const ExportMenu: React.FC<ExportMenuProps> = ({
  items,
  label = 'Export',
  variant = 'default',
  align = 'right',
  beforeOpen,
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const renderIcon = (icon?: ExportMenuItem['icon']) => {
    switch (icon) {
      case 'preview':
        return <Eye className="h-3.5 w-3.5 shrink-0 text-stone-500 dark:text-stone-400" aria-hidden="true" />;
      case 'pdf':
        return <FileDown className="h-3.5 w-3.5 shrink-0 text-[#9A5B25] dark:text-[#D48B4B]" aria-hidden="true" />;
      case 'print':
        return <Printer className="h-3.5 w-3.5 shrink-0 text-stone-500 dark:text-stone-400" aria-hidden="true" />;
      case 'excel':
        return <FileSpreadsheet className="h-3.5 w-3.5 shrink-0 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />;
      case 'csv':
        return <FileText className="h-3.5 w-3.5 shrink-0 text-stone-500 dark:text-stone-400" aria-hidden="true" />;
      case 'doc':
      default:
        return <FileText className="h-3.5 w-3.5 shrink-0 text-[#9A5B25] dark:text-[#D48B4B]" aria-hidden="true" />;
    }
  };

  const buttonClass =
    variant === 'primary'
      ? 'inline-flex items-center gap-1.5 rounded-lg bg-[#9A5B25] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#824B1D] transition-colors cursor-pointer whitespace-nowrap shrink-0'
      : 'inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-xs font-medium text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:bg-[#252320] dark:text-stone-200 dark:hover:bg-stone-800 transition-colors cursor-pointer whitespace-nowrap shrink-0';

  return (
    <div ref={containerRef} className="relative inline-block text-left">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => {
          if (!open && beforeOpen && !beforeOpen()) {
            return;
          }
          setOpen((prev) => !prev);
        }}
        className={buttonClass}
      >
        <FileDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{label}</span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          role="menu"
          className={`absolute z-40 mt-1.5 min-w-[230px] overflow-hidden rounded-xl border border-stone-200 bg-white py-1.5 shadow-lg dark:border-stone-700 dark:bg-[#1C1B19] ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          {items.map((item) => {
            const textColor =
              item.tone === 'danger'
                ? 'text-red-700 dark:text-red-400'
                : item.tone === 'warning'
                ? 'text-amber-800 dark:text-amber-300'
                : 'text-stone-700 dark:text-stone-200';

            return (
              <React.Fragment key={item.id}>
                {item.dividerBefore && (
                  <div className="my-1 border-t border-stone-100 dark:border-stone-800" />
                )}
                <button
                  type="button"
                  role="menuitem"
                  disabled={item.disabled}
                  onClick={() => {
                    setOpen(false);
                    item.onClick();
                  }}
                  className={`flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium transition-colors hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-40 dark:hover:bg-stone-800/80 cursor-pointer whitespace-nowrap ${textColor}`}
                >
                  {renderIcon(item.icon)}
                  <span>{item.label}</span>
                </button>
              </React.Fragment>
            );
          })}
        </div>
      )}
    </div>
  );
};
