import React from 'react';
import { CheckCircle2, Download, Share } from 'lucide-react';
import { usePWA } from '../../context/PWAContext';

interface PWAInstallButtonProps {
  variant?: 'header' | 'dashboard' | 'menu' | 'settings';
  showInstalledStatus?: boolean;
  onActionComplete?: () => void;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'dashboard',
  showInstalledStatus = false,
  onActionComplete,
}) => {
  const { isInstallable, isInstalled, device, promptInstall, openInstallGuide } = usePWA();

  if (isInstalled) {
    if (!showInstalledStatus) return null;

    if (variant === 'menu') {
      return (
        <div className="flex items-center justify-between gap-2 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-400">
          <span className="flex items-center gap-2 font-medium">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>App Installed</span>
          </span>
          <span className="rounded bg-emerald-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
            Standalone
          </span>
        </div>
      );
    }

    return (
      <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300 whitespace-nowrap">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Installed</span>
      </span>
    );
  }

  const handleClick = async () => {
    if (isInstallable && !device.isIOS) {
      await promptInstall();
    } else {
      openInstallGuide();
    }
    onActionComplete?.();
  };

  if (variant === 'menu') {
    return (
      <button
        type="button"
        onClick={() => void handleClick()}
        className="flex w-full min-h-[40px] items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-[#8A4F1D] hover:bg-[#9A5B25]/10 dark:text-[#E5B88A] dark:hover:bg-[#B46D30]/15 cursor-pointer"
      >
        <span className="flex items-center gap-2">
          {device.isIOS ? (
            <Share className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          )}
          <span>Install App</span>
        </span>
        <span className="text-[10px] text-stone-400 dark:text-stone-500">
          {device.isIOS ? 'Safari' : isInstallable ? 'Ready' : 'Guide'}
        </span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={() => void handleClick()}
      className={
        variant === 'settings'
          ? 'inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg bg-[#9A5B25] px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-[#824B1D] transition-colors cursor-pointer whitespace-nowrap'
          : 'inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg border border-[#9A5B25]/40 bg-[#9A5B25]/10 px-3 py-2 text-xs font-medium text-[#8A4F1D] hover:bg-[#9A5B25]/20 dark:border-[#B46D30]/40 dark:bg-[#B46D30]/15 dark:text-[#E5B88A] dark:hover:bg-[#B46D30]/25 transition-colors whitespace-nowrap shrink-0 cursor-pointer'
      }
      title={
        isInstallable && !device.isIOS
          ? 'Install Furniture Workshop Inventory as a standalone app'
          : 'View platform installation steps'
      }
    >
      {device.isIOS ? (
        <Share className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      ) : (
        <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      )}
      <span>Install App</span>
    </button>
  );
};
