import React, { useEffect } from 'react';
import { CheckCircle2, Download, Laptop, Share, Smartphone, Tablet, X } from 'lucide-react';
import { PlatformKind, usePWA } from '../../context/PWAContext';

export const InstallGuideModal: React.FC = () => {
  const {
    installGuideOpen,
    closeInstallGuide,
    device,
    isInstallable,
    isInstalled,
    promptInstall,
  } = usePWA();

  const defaultTab: 'windows' | 'android' | 'ios' =
    device.platform === 'ios'
      ? 'ios'
      : device.platform === 'android'
      ? 'android'
      : 'windows';

  const [tab, setTab] = React.useState<'windows' | 'android' | 'ios'>(defaultTab);

  useEffect(() => {
    if (installGuideOpen) {
      const next: 'windows' | 'android' | 'ios' =
        device.platform === 'ios'
          ? 'ios'
          : device.platform === 'android'
          ? 'android'
          : 'windows';
      setTab(next);
    }
  }, [device.platform, installGuideOpen]);

  useEffect(() => {
    if (!installGuideOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeInstallGuide();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [closeInstallGuide, installGuideOpen]);

  if (!installGuideOpen) return null;

  const tabs: Array<{
    id: 'windows' | 'android' | 'ios';
    label: string;
    platformMatch: PlatformKind[];
    icon: React.FC<{ className?: string }>;
  }> = [
    { id: 'windows', label: 'Windows PC', platformMatch: ['windows', 'mac', 'linux', 'other'], icon: Laptop },
    { id: 'android', label: 'Android', platformMatch: ['android'], icon: Smartphone },
    { id: 'ios', label: 'iPhone / iPad', platformMatch: ['ios'], icon: Tablet },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pwa-install-guide-title"
    >
      <div className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl border border-stone-200 bg-white shadow-2xl sm:rounded-2xl dark:border-stone-800 dark:bg-[#1C1B19]">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-stone-200 px-5 py-4 sm:px-6 dark:border-stone-800">
          <div className="flex items-center gap-3">
            <img
              src="/pwa-96x96.png"
              alt="Furniture Workshop Inventory icon"
              className="h-11 w-11 rounded-xl border border-stone-200 object-cover dark:border-stone-700"
            />
            <div>
              <h2
                id="pwa-install-guide-title"
                className="font-display text-base font-bold text-stone-900 dark:text-stone-100"
              >
                Install Furniture Workshop Inventory
              </h2>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                Detected: {device.osLabel} · {device.browserLabel}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={closeInstallGuide}
            className="min-h-[40px] min-w-[40px] rounded-lg p-2 text-stone-400 hover:bg-stone-100 hover:text-stone-700 dark:hover:bg-stone-800 dark:hover:text-stone-200 cursor-pointer"
            aria-label="Close install instructions"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5 sm:px-6">
          {isInstalled && (
            <div className="flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs font-medium text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>Application is already installed and running in standalone mode.</span>
            </div>
          )}

          {isInstallable && !device.isIOS && !isInstalled && (
            <div className="rounded-xl border border-[#9A5B25]/30 bg-[#9A5B25]/10 p-4 dark:border-[#D48B4B]/40 dark:bg-[#B46D30]/15">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                    One-Click Installation Available
                  </div>
                  <p className="mt-0.5 text-xs text-stone-600 dark:text-stone-300">
                    Install directly as a standalone app with offline access and desktop/home shortcut.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void promptInstall()}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-[#9A5B25] px-4 py-2 text-xs font-semibold text-white hover:bg-[#824B1D] cursor-pointer shrink-0"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  <span>Install Now</span>
                </button>
              </div>
            </div>
          )}

          {/* Platform Tabs */}
          <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-stone-100 p-1 dark:bg-[#252320]" role="tablist">
            {tabs.map((t) => {
              const Icon = t.icon;
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTab(t.id)}
                  className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-white text-stone-900 shadow-sm dark:bg-[#1C1B19] dark:text-stone-100'
                      : 'text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-200'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          {tab === 'ios' && (
            <div className="space-y-3 rounded-xl border border-stone-200 bg-stone-50/70 p-4 dark:border-stone-800 dark:bg-[#171614]">
              <div className="flex items-center gap-2 text-sm font-semibold text-stone-900 dark:text-stone-100">
                <Share className="h-4 w-4 text-[#9A5B25]" aria-hidden="true" />
                <span>iPhone &amp; iPad Installation (Safari)</span>
              </div>
              <ol className="space-y-2.5 text-sm text-stone-700 dark:text-stone-300">
                <li className="flex gap-2.5">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#9A5B25] font-mono text-[11px] font-bold text-white">
                    1
                  </span>
                  <span>
                    Open the application in <strong>Safari</strong> (iOS requires Safari to install home-screen web apps).
                  </span>
                </li>
                <li className="flex gap-2.5">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#9A5B25] font-mono text-[11px] font-bold text-white">
                    2
                  </span>
                  <span>
                    Tap the <strong>Share</strong> icon in the Safari toolbar (square with upward arrow).
                  </span>
                </li>
                <li className="flex gap-2.5">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#9A5B25] font-mono text-[11px] font-bold text-white">
                    3
                  </span>
                  <span>
                    Scroll down and select <strong>Add to Home Screen</strong>.
                  </span>
                </li>
                <li className="flex gap-2.5">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#9A5B25] font-mono text-[11px] font-bold text-white">
                    4
                  </span>
                  <span>
                    Confirm the application name (<strong>Workshop Inventory</strong>).
                  </span>
                </li>
                <li className="flex gap-2.5">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#9A5B25] font-mono text-[11px] font-bold text-white">
                    5
                  </span>
                  <span>
                    Tap <strong>Add</strong> in the top-right corner to place the app on your Home Screen.
                  </span>
                </li>
              </ol>
            </div>
          )}

          {tab === 'android' && (
            <div className="space-y-3 rounded-xl border border-stone-200 bg-stone-50/70 p-4 dark:border-stone-800 dark:bg-[#171614]">
              <div className="flex items-center gap-2 text-sm font-semibold text-stone-900 dark:text-stone-100">
                <Smartphone className="h-4 w-4 text-[#9A5B25]" aria-hidden="true" />
                <span>Android Phone &amp; Tablet (Chrome / Edge)</span>
              </div>
              <ol className="space-y-2.5 text-sm text-stone-700 dark:text-stone-300">
                <li className="flex gap-2.5">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#9A5B25] font-mono text-[11px] font-bold text-white">
                    1
                  </span>
                  <span>
                    Open the application in <strong>Google Chrome</strong> or <strong>Microsoft Edge</strong>.
                  </span>
                </li>
                <li className="flex gap-2.5">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#9A5B25] font-mono text-[11px] font-bold text-white">
                    2
                  </span>
                  <span>
                    Tap <strong>Install App</strong> inside the dashboard, or tap the browser menu (<strong>⋮</strong>).
                  </span>
                </li>
                <li className="flex gap-2.5">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#9A5B25] font-mono text-[11px] font-bold text-white">
                    3
                  </span>
                  <span>
                    Select <strong>Install app</strong> (or <strong>Add to Home screen</strong>) and confirm.
                  </span>
                </li>
                <li className="flex gap-2.5">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#9A5B25] font-mono text-[11px] font-bold text-white">
                    4
                  </span>
                  <span>
                    Launch <strong>Workshop Inventory</strong> from your home screen with adaptive icon, splash screen, and offline support.
                  </span>
                </li>
              </ol>
            </div>
          )}

          {tab === 'windows' && (
            <div className="space-y-3 rounded-xl border border-stone-200 bg-stone-50/70 p-4 dark:border-stone-800 dark:bg-[#171614]">
              <div className="flex items-center gap-2 text-sm font-semibold text-stone-900 dark:text-stone-100">
                <Laptop className="h-4 w-4 text-[#9A5B25]" aria-hidden="true" />
                <span>Windows 10 / 11 PC &amp; Laptop (Chrome / Edge)</span>
              </div>
              <ol className="space-y-2.5 text-sm text-stone-700 dark:text-stone-300">
                <li className="flex gap-2.5">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#9A5B25] font-mono text-[11px] font-bold text-white">
                    1
                  </span>
                  <span>
                    Open the application in <strong>Google Chrome</strong> or <strong>Microsoft Edge</strong> over HTTPS.
                  </span>
                </li>
                <li className="flex gap-2.5">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#9A5B25] font-mono text-[11px] font-bold text-white">
                    2
                  </span>
                  <span>
                    Click <strong>Install App</strong> in the top-right dashboard header or the <strong>Install</strong> icon in the address bar.
                  </span>
                </li>
                <li className="flex gap-2.5">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#9A5B25] font-mono text-[11px] font-bold text-white">
                    3
                  </span>
                  <span>
                    Confirm <strong>Install</strong>. Choose <strong>Create desktop shortcut</strong> or pin to the Windows taskbar when prompted.
                  </span>
                </li>
                <li className="flex gap-2.5">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#9A5B25] font-mono text-[11px] font-bold text-white">
                    4
                  </span>
                  <span>
                    The app opens in its own standalone desktop window with printing, PDF export, and automatic updates.
                  </span>
                </li>
              </ol>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex justify-end border-t border-stone-200 bg-stone-50 px-5 py-3.5 sm:px-6 dark:border-stone-800 dark:bg-[#171614]">
          <button
            type="button"
            onClick={closeInstallGuide}
            className="min-h-[42px] rounded-lg bg-[#9A5B25] px-5 py-2 text-xs font-semibold text-white hover:bg-[#824B1D] cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
