import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export type PlatformKind = 'windows' | 'android' | 'ios' | 'mac' | 'linux' | 'other';
export type DeviceFormFactor = 'Phone' | 'Tablet' | 'Desktop';
export type UpdateCheckStatus =
  | 'idle'
  | 'checking'
  | 'up-to-date'
  | 'available'
  | 'updating'
  | 'offline'
  | 'error';

export interface LatestVersionInfo {
  version: string;
  buildTimestamp: string;
}

export interface DeviceEnvironmentInfo {
  platform: PlatformKind;
  osLabel: string;
  browserLabel: string;
  deviceType: DeviceFormFactor;
  isIOS: boolean;
  isAndroid: boolean;
  isWindows: boolean;
  isSafari: boolean;
  isChromium: boolean;
  touchCapable: boolean;
  screenInfo: string;
  protocol: string;
}

interface PWAContextValue {
  isInstallable: boolean;
  isInstalled: boolean;
  device: DeviceEnvironmentInfo;
  appVersion: string;
  buildTimestamp: string;
  latestVersionInfo: LatestVersionInfo | null;
  needRefresh: boolean;
  offlineReady: boolean;
  swReady: boolean;
  updateBannerDismissed: boolean;
  updateChecking: boolean;
  isUpdating: boolean;
  updateStatus: UpdateCheckStatus;
  updateModalOpen: boolean;
  lastUpdateCheckAt: string | null;
  updateNotice: string | null;
  installGuideOpen: boolean;
  promptInstall: () => Promise<boolean>;
  openInstallGuide: () => void;
  closeInstallGuide: () => void;
  openUpdateModal: () => void;
  closeUpdateModal: () => void;
  checkForUpdates: (options?: { openModal?: boolean; silent?: boolean }) => Promise<boolean>;
  applyUpdate: () => Promise<void>;
  dismissUpdateBanner: () => void;
  clearAppCache: () => Promise<{ clearedCount: number }>;
  clearUpdateNotice: () => void;
}

const PWAContext = createContext<PWAContextValue | null>(null);

function detectDeviceEnvironment(): DeviceEnvironmentInfo {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      platform: 'other',
      osLabel: 'Unknown OS',
      browserLabel: 'Web Browser',
      deviceType: 'Desktop',
      isIOS: false,
      isAndroid: false,
      isWindows: false,
      isSafari: false,
      isChromium: false,
      touchCapable: false,
      screenInfo: '—',
      protocol: 'https:',
    };
  }

  const ua = navigator.userAgent || '';
  const lower = ua.toLowerCase();
  const maxTouch = navigator.maxTouchPoints ?? 0;

  const isIPadOS = /macintosh/.test(lower) && maxTouch > 1;
  const isIOS = /iphone|ipad|ipod/.test(lower) || isIPadOS;
  const isAndroid = /android/.test(lower);
  const isWindows = /windows|win32|win64/.test(lower);
  const isMac = !isIOS && /macintosh|mac os x/.test(lower);
  const isLinux = !isAndroid && /linux/.test(lower);

  const platform: PlatformKind = isIOS
    ? 'ios'
    : isAndroid
    ? 'android'
    : isWindows
    ? 'windows'
    : isMac
    ? 'mac'
    : isLinux
    ? 'linux'
    : 'other';

  const isEdge = /edg\/|edga\/|edgios\//.test(lower);
  const isChrome = !isEdge && /chrome|crios/.test(lower);
  const isSafari = !isChrome && !isEdge && /safari/.test(lower);
  const isFirefox = /firefox|fxios/.test(lower);

  const browserLabel = isEdge
    ? 'Microsoft Edge'
    : isChrome
    ? 'Google Chrome'
    : isSafari
    ? 'Apple Safari'
    : isFirefox
    ? 'Mozilla Firefox'
    : 'Web Browser';

  const osLabel = isIOS
    ? /ipad/.test(lower) || isIPadOS
      ? 'iPadOS'
      : 'iOS (iPhone)'
    : isAndroid
    ? 'Android'
    : isWindows
    ? 'Windows 10 / 11'
    : isMac
    ? 'macOS'
    : isLinux
    ? 'Linux'
    : 'Desktop / Mobile';

  const isTabletUA = /ipad|tablet/.test(lower) || isIPadOS || (isAndroid && !/mobile/.test(lower));
  const isPhoneUA = /iphone|ipod/.test(lower) || (isAndroid && /mobile/.test(lower));
  const deviceType: DeviceFormFactor = isTabletUA
    ? 'Tablet'
    : isPhoneUA || window.innerWidth < 640
    ? 'Phone'
    : window.innerWidth < 1024 && maxTouch > 0
    ? 'Tablet'
    : 'Desktop';

  return {
    platform,
    osLabel,
    browserLabel,
    deviceType,
    isIOS,
    isAndroid,
    isWindows,
    isSafari,
    isChromium: isChrome || isEdge,
    touchCapable: maxTouch > 0 || 'ontouchstart' in window,
    screenInfo: `${window.screen?.width ?? window.innerWidth} × ${window.screen?.height ?? window.innerHeight}`,
    protocol: window.location.protocol,
  };
}

function checkIsStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: window-controls-overlay)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

/**
 * Waits briefly if a newly discovered service worker is still installing so
 * checkForUpdates() doesn't prematurely report "up-to-date" before reg.waiting is ready.
 */
async function waitForServiceWorkerUpdate(reg: ServiceWorkerRegistration): Promise<boolean> {
  if (reg.waiting) return true;

  const trackWorker = (worker: ServiceWorker): Promise<boolean> =>
    new Promise((resolve) => {
      if (worker.state === 'installed') {
        resolve(Boolean(reg.waiting || navigator.serviceWorker.controller));
        return;
      }
      if (worker.state === 'redundant' || worker.state === 'activated') {
        resolve(Boolean(reg.waiting));
        return;
      }

      const timeoutId = window.setTimeout(() => {
        worker.removeEventListener('statechange', onStateChange);
        resolve(Boolean(reg.waiting));
      }, 5000);

      const onStateChange = () => {
        if (worker.state === 'installed') {
          window.clearTimeout(timeoutId);
          worker.removeEventListener('statechange', onStateChange);
          resolve(true);
        } else if (worker.state === 'redundant' || worker.state === 'activated') {
          window.clearTimeout(timeoutId);
          worker.removeEventListener('statechange', onStateChange);
          resolve(Boolean(reg.waiting));
        }
      };

      worker.addEventListener('statechange', onStateChange);
    });

  if (reg.installing) {
    return trackWorker(reg.installing);
  }

  return new Promise((resolve) => {
    const fallbackId = window.setTimeout(() => {
      reg.removeEventListener('updatefound', onUpdateFound);
      resolve(Boolean(reg.waiting));
    }, 800);

    const onUpdateFound = () => {
      window.clearTimeout(fallbackId);
      reg.removeEventListener('updatefound', onUpdateFound);
      if (reg.installing) {
        void trackWorker(reg.installing).then(resolve);
      } else {
        resolve(Boolean(reg.waiting));
      }
    };

    reg.addEventListener('updatefound', onUpdateFound);
  });
}

async function fetchServerVersionManifest(): Promise<LatestVersionInfo | null> {
  try {
    const response = await fetch(`/version.json?t=${Date.now()}`, {
      method: 'GET',
      cache: 'no-store',
      headers: {
        'Cache-Control': 'no-cache',
      },
    });
    if (!response.ok) return null;
    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) return null;
    const data = (await response.json()) as Partial<LatestVersionInfo>;
    if (typeof data.version !== 'string' || typeof data.buildTimestamp !== 'string') {
      return null;
    }
    return {
      version: data.version,
      buildTimestamp: data.buildTimestamp,
    };
  } catch {
    return null;
  }
}

export const PWAProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(() => {
    if (typeof window !== 'undefined' && window.__pwaDeferredPrompt) {
      return window.__pwaDeferredPrompt as BeforeInstallPromptEvent;
    }
    return null;
  });
  const [isInstalled, setIsInstalled] = useState<boolean>(() => checkIsStandalone());
  const [device, setDevice] = useState<DeviceEnvironmentInfo>(() => detectDeviceEnvironment());
  const [installGuideOpen, setInstallGuideOpen] = useState(false);

  const [needRefresh, setNeedRefresh] = useState(false);
  const [offlineReady, setOfflineReady] = useState(false);
  const [swReady, setSwReady] = useState(false);
  const [updateBannerDismissed, setUpdateBannerDismissed] = useState(false);
  const [updateChecking, setUpdateChecking] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [updateStatus, setUpdateStatus] = useState<UpdateCheckStatus>('idle');
  const [updateModalOpen, setUpdateModalOpen] = useState(false);
  const [lastUpdateCheckAt, setLastUpdateCheckAt] = useState<string | null>(null);
  const [updateNotice, setUpdateNotice] = useState<string | null>(null);
  const [latestVersionInfo, setLatestVersionInfo] = useState<LatestVersionInfo | null>(null);

  const updateSwFnRef = useRef<((reloadPage?: boolean) => Promise<void>) | null>(null);
  const swRegistrationRef = useRef<ServiceWorkerRegistration | null>(null);
  const lastCheckTimestampRef = useRef<number>(0);
  const applyingUpdateRef = useRef<boolean>(false);
  const needRefreshRef = useRef<boolean>(false);
  const updateStatusRef = useRef<UpdateCheckStatus>('idle');
  needRefreshRef.current = needRefresh;
  updateStatusRef.current = updateStatus;

  const appVersion = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '10.0.0';
  const buildTimestamp = typeof __BUILD_TIMESTAMP__ !== 'undefined' ? __BUILD_TIMESTAMP__ : '';

  useEffect(() => {
    setDevice(detectDeviceEnvironment());

    const mediaQuery = window.matchMedia('(display-mode: standalone)');
    const syncStandalone = () => setIsInstalled(checkIsStandalone());
    syncStandalone();

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      window.__pwaDeferredPrompt = e;
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
      window.__pwaDeferredPrompt = null;
      setInstallGuideOpen(false);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    mediaQuery.addEventListener?.('change', syncStandalone);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
      mediaQuery.removeEventListener?.('change', syncStandalone);
    };
  }, []);

  const promptInstall = useCallback(async (): Promise<boolean> => {
    if (!deferredPrompt || device.isIOS) {
      setInstallGuideOpen(true);
      return false;
    }
    try {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        setIsInstalled(true);
        setDeferredPrompt(null);
        window.__pwaDeferredPrompt = null;
        return true;
      }
      return false;
    } catch {
      setInstallGuideOpen(true);
      return false;
    }
  }, [deferredPrompt, device.isIOS]);

  const checkForUpdates = useCallback(
    async (options?: { openModal?: boolean; silent?: boolean }): Promise<boolean> => {
      if (options?.openModal) {
        setUpdateModalOpen(true);
      }
      if (applyingUpdateRef.current) {
        return needRefreshRef.current;
      }

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        if (!options?.silent) {
          setUpdateStatus('offline');
          setUpdateNotice('Unable to check for updates while offline. Reconnect to check for new versions.');
        }
        return false;
      }

      setUpdateChecking(true);
      setUpdateStatus('checking');
      if (!options?.silent) {
        setUpdateNotice(null);
      }

      try {
        const reg =
          swRegistrationRef.current ||
          (typeof navigator !== 'undefined' && 'serviceWorker' in navigator
            ? await navigator.serviceWorker.getRegistration()
            : undefined);

        const [swUpdateReady, serverInfo] = await Promise.all([
          (async () => {
            if (!reg) return false;
            swRegistrationRef.current = reg;
            await reg.update().catch(() => undefined);
            return waitForServiceWorkerUpdate(reg);
          })(),
          fetchServerVersionManifest(),
        ]);

        if (serverInfo) {
          setLatestVersionInfo(serverInfo);
        }

        const nowIso = new Date().toISOString();
        lastCheckTimestampRef.current = Date.now();
        setLastUpdateCheckAt(nowIso);

        const serverBuildChanged = Boolean(
          serverInfo &&
            ((buildTimestamp && serverInfo.buildTimestamp !== buildTimestamp) ||
              (serverInfo.version && serverInfo.version !== appVersion))
        );

        const detected = Boolean(
          swUpdateReady || reg?.waiting || serverBuildChanged || needRefreshRef.current
        );

        if (detected) {
          setNeedRefresh(true);
          setUpdateBannerDismissed(false);
          setUpdateStatus('available');
          const verLabel = serverInfo?.version ? `v${serverInfo.version}` : `v${appVersion}`;
          setUpdateNotice(
            `Update available (${verLabel}). Click Update Now to install safely without affecting local inventory.`
          );
          return true;
        }

        if (!options?.silent || updateStatusRef.current !== 'available') {
          setUpdateStatus('up-to-date');
          setUpdateNotice(
            `You are running the latest version of Furniture Workshop Inventory (v${appVersion}).`
          );
        }
        return false;
      } catch {
        if (!options?.silent) {
          setUpdateStatus('error');
          setUpdateNotice('Unable to reach the update server right now. Please try again.');
        }
        return false;
      } finally {
        setUpdateChecking(false);
      }
    },
    [appVersion, buildTimestamp]
  );

  const checkForUpdatesRef = useRef(checkForUpdates);
  checkForUpdatesRef.current = checkForUpdates;

  useEffect(() => {
    let intervalId: number | undefined;
    let startupTimeoutId: number | undefined;

    const tryAutoReloadOnce = async (reloadKey: string) => {
      try {
        if (window.sessionStorage.getItem('pwa_auto_reloaded_key') === reloadKey) {
          return false;
        }
        window.sessionStorage.setItem('pwa_auto_reloaded_key', reloadKey);
      } catch {
        // Ignore sessionStorage restriction
      }
      if ('caches' in window) {
        const keys = await window.caches.keys().catch(() => []);
        await Promise.all(keys.map((key) => window.caches.delete(key).catch(() => false)));
      }
      window.location.reload();
      return true;
    };

    try {
      const updateSW = registerSW({
        immediate: true,
        onNeedRefresh() {
          setNeedRefresh(true);
          setUpdateBannerDismissed(false);
          setUpdateStatus('available');
          setUpdateNotice('A new version of Furniture Workshop Inventory is ready to install.');
        },
        onNeedReload() {
          // Fires in autoUpdate mode once a newer SW activates via skipWaiting + clientsClaim.
          // If the page just booted/reloaded, refresh immediately into the new bundle;
          // otherwise surface the non-intrusive Update Ready banner so active forms aren't lost.
          const justLoaded = typeof performance !== 'undefined' && performance.now() < 12000;
          if (justLoaded) {
            void tryAutoReloadOnce(`sw-${Date.now().toString().slice(0, -4)}`);
          } else {
            setNeedRefresh(true);
            setUpdateBannerDismissed(false);
            setUpdateStatus('available');
            setUpdateNotice(
              'A newer version has been downloaded in the background. Click Update Now to reload safely.'
            );
          }
        },
        onOfflineReady() {
          setOfflineReady(true);
          setSwReady(true);
        },
        onRegisteredSW(_swUrl, registration) {
          if (registration) {
            swRegistrationRef.current = registration;
            setSwReady(true);
            if (navigator.onLine) {
              void registration.update().catch(() => undefined);
            }
            intervalId = window.setInterval(() => {
              if (navigator.onLine) {
                void checkForUpdatesRef.current({ silent: true });
              }
            }, 15 * 60 * 1000);
          }
        },
        onRegisterError() {
          setSwReady(false);
        },
      });
      updateSwFnRef.current = updateSW;
    } catch {
      // Service worker unavailable in restricted contexts
    }

    // Check /version.json shortly after mount so stale HTTP/SW-cached loads self-heal immediately
    startupTimeoutId = window.setTimeout(() => {
      if (!navigator.onLine) return;
      void (async () => {
        const hasUpdate = await checkForUpdatesRef.current({ silent: true });
        if (hasUpdate && typeof performance !== 'undefined' && performance.now() < 12000) {
          const key = `boot-${buildTimestamp || appVersion}`;
          await tryAutoReloadOnce(key);
        }
      })();
    }, 600);

    const onVisibilityOrOnline = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      if (!navigator.onLine) return;
      const elapsed = Date.now() - lastCheckTimestampRef.current;
      if (elapsed > 5 * 60 * 1000) {
        void checkForUpdatesRef.current({ silent: true });
      }
    };

    window.addEventListener('online', onVisibilityOrOnline);
    document.addEventListener('visibilitychange', onVisibilityOrOnline);

    return () => {
      if (intervalId !== undefined) {
        window.clearInterval(intervalId);
      }
      if (startupTimeoutId !== undefined) {
        window.clearTimeout(startupTimeoutId);
      }
      window.removeEventListener('online', onVisibilityOrOnline);
      document.removeEventListener('visibilitychange', onVisibilityOrOnline);
    };
  }, [appVersion, buildTimestamp]);

  const applyUpdate = useCallback(async () => {
    if (applyingUpdateRef.current) return;
    applyingUpdateRef.current = true;
    setIsUpdating(true);
    setUpdateStatus('updating');
    setUpdateNotice('Installing update and refreshing safely...');

    try {
      const reg =
        swRegistrationRef.current ||
        (typeof navigator !== 'undefined' && 'serviceWorker' in navigator
          ? await navigator.serviceWorker.getRegistration().catch(() => undefined)
          : undefined);

      const waitingWorker = reg?.waiting;

      if (waitingWorker) {
        await new Promise<void>((resolve) => {
          let settled = false;
          const finish = () => {
            if (settled) return;
            settled = true;
            navigator.serviceWorker?.removeEventListener('controllerchange', finish);
            resolve();
          };
          navigator.serviceWorker?.addEventListener('controllerchange', finish);
          window.setTimeout(finish, 1800);

          if (updateSwFnRef.current) {
            void updateSwFnRef.current(true).catch(() => {
              waitingWorker.postMessage({ type: 'SKIP_WAITING' });
            });
          } else {
            waitingWorker.postMessage({ type: 'SKIP_WAITING' });
          }
        });
        window.location.reload();
        return;
      }

      // If update was detected via /version.json or CDN without a waiting SW yet,
      // clear cached UI assets (never localStorage inventory/offline queue) and reload fresh.
      if (typeof window !== 'undefined' && 'caches' in window) {
        const keys = await window.caches.keys();
        await Promise.all(keys.map((key) => window.caches.delete(key)));
      }
      if (reg && navigator.onLine) {
        await reg.update().catch(() => undefined);
        const refreshedReg = await navigator.serviceWorker?.getRegistration().catch(() => undefined);
        const postUpdateWaiting = refreshedReg?.waiting;
        if (postUpdateWaiting) {
          postUpdateWaiting.postMessage({ type: 'SKIP_WAITING' });
        }
      }
      window.location.reload();
    } catch {
      window.location.reload();
    }
  }, []);

  const clearAppCache = useCallback(async (): Promise<{ clearedCount: number }> => {
    let clearedCount = 0;
    if (typeof window !== 'undefined' && 'caches' in window) {
      const keys = await window.caches.keys();
      for (const key of keys) {
        const deleted = await window.caches.delete(key);
        if (deleted) clearedCount += 1;
      }
    }
    // Note: Never deletes localStorage inventory records or pending offline transaction queue
    if (swRegistrationRef.current && navigator.onLine) {
      await swRegistrationRef.current.update().catch(() => {});
    }
    setUpdateNotice(
      clearedCount > 0
        ? `Cleared ${clearedCount} cached asset store(s). Your local inventory and pending offline transactions remain untouched.`
        : 'Application asset cache is already clean. Your local inventory and offline queue remain intact.'
    );
    return { clearedCount };
  }, []);

  const value = useMemo<PWAContextValue>(
    () => ({
      isInstallable: Boolean(deferredPrompt) && !device.isIOS,
      isInstalled,
      device,
      appVersion,
      buildTimestamp,
      latestVersionInfo,
      needRefresh,
      offlineReady,
      swReady,
      updateBannerDismissed,
      updateChecking,
      isUpdating,
      updateStatus,
      updateModalOpen,
      lastUpdateCheckAt,
      updateNotice,
      installGuideOpen,
      promptInstall,
      openInstallGuide: () => setInstallGuideOpen(true),
      closeInstallGuide: () => setInstallGuideOpen(false),
      openUpdateModal: () => setUpdateModalOpen(true),
      closeUpdateModal: () => setUpdateModalOpen(false),
      checkForUpdates,
      applyUpdate,
      dismissUpdateBanner: () => setUpdateBannerDismissed(true),
      clearAppCache,
      clearUpdateNotice: () => setUpdateNotice(null),
    }),
    [
      appVersion,
      applyUpdate,
      buildTimestamp,
      checkForUpdates,
      clearAppCache,
      deferredPrompt,
      device,
      installGuideOpen,
      isInstalled,
      isUpdating,
      lastUpdateCheckAt,
      latestVersionInfo,
      needRefresh,
      offlineReady,
      promptInstall,
      swReady,
      updateBannerDismissed,
      updateChecking,
      updateModalOpen,
      updateNotice,
      updateStatus,
    ]
  );

  return <PWAContext.Provider value={value}>{children}</PWAContext.Provider>;
};

export function usePWA() {
  const ctx = useContext(PWAContext);
  if (!ctx) {
    throw new Error('usePWA must be used within PWAProvider');
  }
  return ctx;
}
