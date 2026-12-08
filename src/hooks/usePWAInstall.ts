import { usePWA } from '../context/PWAContext';

export function usePWAInstall() {
  const { isInstallable, isInstalled, device, promptInstall, openInstallGuide } = usePWA();
  return {
    isInstallable,
    isInstalled,
    isIOS: device.isIOS,
    platform: device.platform,
    install: promptInstall,
    openInstallGuide,
  };
}
