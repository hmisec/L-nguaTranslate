import { useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

declare global {
  interface Window {
    linguaDesktop?: {
      isDesktop: boolean;
      platform: string;
      version: string;
      getPort?: () => Promise<number>;
      getDefaultOutputDir?: () => Promise<string>;
      chooseFolder?: (defaultPath?: string) => Promise<{ canceled: boolean; folderPath: string | null }>;
      saveFiles?: (payload: {
        folderPath: string;
        files: Array<{
          filename: string;
          dataUrl?: string;
          buffer?: Uint8Array;
          textContent?: string;
        }>;
      }) => Promise<{ ok: boolean; savedCount?: number; folderPath?: string; error?: string }>;
      openFolder?: (folderPath: string) => Promise<{ ok: boolean; error?: string }>;
    };
  }
}

export function usePwaInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isDesktopApp, setIsDesktopApp] = useState(false);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    const electron = Boolean(window.linguaDesktop?.isDesktop);
    setIsDesktopApp(electron);
    setIsInstalled(standalone || electron);

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  async function install(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
    if (!deferredPrompt) return 'unavailable';
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
    }
    return outcome;
  }

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isDesktopApp,
    isOnline,
    install,
  };
}
