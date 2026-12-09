import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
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
  const [coords, setCoords] = useState<{ top: number; left: number }>({ top: 0, left: 12 });
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const updateMenuPosition = useCallback(() => {
    const btn = buttonRef.current;
    if (!btn || typeof window === 'undefined') return;

    const rect = btn.getBoundingClientRect();
    const padding = 12;
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;
    const maxAllowedWidth = Math.max(180, viewportW - padding * 2);
    const measuredWidth = menuRef.current?.offsetWidth ?? 236;
    const menuWidth = Math.min(measuredWidth, maxAllowedWidth);
    const menuHeight = menuRef.current?.offsetHeight ?? Math.min(320, items.length * 36 + 16);

    let left: number;
    if (align === 'right') {
      const rightAlignedLeft = rect.right - menuWidth;
      // If right-aligning pushes the menu off the left edge (common on mobile stacked toolbars),
      // flip to align with the button's left edge and clamp inside the viewport.
      left =
        rightAlignedLeft < padding
          ? Math.max(padding, Math.min(rect.left, viewportW - menuWidth - padding))
          : Math.min(rightAlignedLeft, viewportW - menuWidth - padding);
    } else {
      left = Math.max(padding, Math.min(rect.left, viewportW - menuWidth - padding));
    }

    const spaceBelow = viewportH - rect.bottom - padding;
    const spaceAbove = rect.top - padding;
    const top =
      menuHeight > spaceBelow && spaceAbove > spaceBelow
        ? Math.max(padding, rect.top - menuHeight - 6)
        : Math.min(rect.bottom + 6, Math.max(padding, viewportH - menuHeight - padding));

    setCoords({ top, left });
  }, [align, items.length]);

  useLayoutEffect(() => {
    if (!open) return;
    updateMenuPosition();
  }, [open, updateMenuPosition]);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      if (
        containerRef.current &&
        !containerRef.current.contains(target) &&
        (!menuRef.current || !menuRef.current.contains(target))
      ) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    const handleReposition = () => updateMenuPosition();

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
  }, [open, updateMenuPosition]);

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

  const menuPopup =
    open &&
    typeof document !== 'undefined' &&
    createPortal(
      <div
        ref={menuRef}
        role="menu"
        style={{ top: `${coords.top}px`, left: `${coords.left}px` }}
        className="fixed z-[80] min-w-[230px] max-w-[calc(100vw-24px)] max-h-[calc(100vh-24px)] overflow-y-auto rounded-xl border border-stone-200 bg-white py-1.5 shadow-xl dark:border-stone-700 dark:bg-[#1C1B19]"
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
                className={`flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium transition-colors hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-40 dark:hover:bg-stone-800/80 cursor-pointer ${textColor}`}
              >
                {renderIcon(item.icon)}
                <span className="truncate">{item.label}</span>
              </button>
            </React.Fragment>
          );
        })}
      </div>,
      document.body
    );

  return (
    <div ref={containerRef} className="relative inline-block text-left">
      <button
        ref={buttonRef}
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

      {menuPopup}
    </div>
  );
};

