import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export type PlatformKind = 'windows' | 'android' | 'ios' | 'mac' | 'linux' | 'other';
export type DeviceFormFactor = 'Phone' | 'Tablet' | 'Desktop';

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
  needRefresh: boolean;
  offlineReady: boolean;
  swReady: boolean;
  updateBannerDismissed: boolean;
  updateChecking: boolean;
  lastUpdateCheckAt: string | null;
  updateNotice: string | null;
  installGuideOpen: boolean;
  promptInstall: () => Promise<boolean>;
  openInstallGuide: () => void;
  closeInstallGuide: () => void;
  checkForUpdates: () => Promise<void>;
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
  const isChrome = !isEdge && (/chrome|crios/.test(lower));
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
  const [lastUpdateCheckAt, setLastUpdateCheckAt] = useState<string | null>(null);
  const [updateNotice, setUpdateNotice] = useState<string | null>(null);

  const updateSwFnRef = useRef<((reloadPage?: boolean) => Promise<void>) | null>(null);
  const swRegistrationRef = useRef<ServiceWorkerRegistration | null>(null);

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

  useEffect(() => {
    let intervalId: number | undefined;
    try {
      const updateSW = registerSW({
        immediate: true,
        onNeedRefresh() {
          setNeedRefresh(true);
          setUpdateBannerDismissed(false);
          setUpdateNotice('A new version of Furniture Workshop Inventory is ready to install.');
        },
        onOfflineReady() {
          setOfflineReady(true);
          setSwReady(true);
        },
        onRegisteredSW(_swUrl, registration) {
          if (registration) {
            swRegistrationRef.current = registration;
            setSwReady(true);
            intervalId = window.setInterval(() => {
              if (navigator.onLine) {
                void registration.update().catch(() => {});
              }
            }, 60 * 60 * 1000);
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

    return () => {
      if (intervalId !== undefined) {
        window.clearInterval(intervalId);
      }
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

  const checkForUpdates = useCallback(async () => {
    setUpdateChecking(true);
    setUpdateNotice(null);
    try {
      const reg =
        swRegistrationRef.current ||
        (typeof navigator !== 'undefined' && 'serviceWorker' in navigator
          ? await navigator.serviceWorker.getRegistration()
          : undefined);

      if (reg) {
        swRegistrationRef.current = reg;
        await reg.update();
        setLastUpdateCheckAt(new Date().toISOString());
        if (reg.waiting) {
          setNeedRefresh(true);
          setUpdateBannerDismissed(false);
          setUpdateNotice('Update available — click Update Now to refresh safely.');
        } else {
          setUpdateNotice('You are running the latest version of Furniture Workshop Inventory.');
        }
      } else {
        setLastUpdateCheckAt(new Date().toISOString());
        setUpdateNotice('Service worker registration is not active in this browser session.');
      }
    } catch {
      setUpdateNotice('Unable to check for updates while offline.');
    } finally {
      setUpdateChecking(false);
    }
  }, []);

  const applyUpdate = useCallback(async () => {
    if (updateSwFnRef.current) {
      await updateSwFnRef.current(true);
      return;
    }
    if (swRegistrationRef.current?.waiting) {
      swRegistrationRef.current.waiting.postMessage({ type: 'SKIP_WAITING' });
    }
    window.location.reload();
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
      needRefresh,
      offlineReady,
      swReady,
      updateBannerDismissed,
      updateChecking,
      lastUpdateCheckAt,
      updateNotice,
      installGuideOpen,
      promptInstall,
      openInstallGuide: () => setInstallGuideOpen(true),
      closeInstallGuide: () => setInstallGuideOpen(false),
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
      lastUpdateCheckAt,
      needRefresh,
      offlineReady,
      promptInstall,
      swReady,
      updateBannerDismissed,
      updateChecking,
      updateNotice,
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
