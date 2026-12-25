/* eslint-disable react-hooks/set-state-in-effect -- Browser service-worker availability is detected when mounted. */
import { useEffect, useState } from 'react';

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
};

export type GardenPlannerPwaState = {
  isOnline: boolean;
  isReady: boolean;
  isSupported: boolean;
  canInstall: boolean;
  message: string;
  install: () => Promise<void>;
};

const SUNLIGHT_THEME = '#FAF3E3';
const DARK_THEME = '#0B0D0E';

export function useGardenPlannerPwa(sunlightMode: boolean): GardenPlannerPwaState {
  const [isOnline, setIsOnline] = useState(() => typeof navigator === 'undefined' || navigator.onLine);
  const [isReady, setIsReady] = useState(false);
  const [isSupported, setIsSupported] = useState(false);
  const [canInstall, setCanInstall] = useState(false);
  const [message, setMessage] = useState('Open the planner online once to prepare offline access.');
  const [promptEvent, setPromptEvent] = useState<InstallPromptEvent | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const manifest = document.createElement('link');
    manifest.rel = 'manifest';
    manifest.href = new URL('./garden-planner.webmanifest', window.location.href).href;
    manifest.dataset.gardenPlanner = 'true';
    document.head.appendChild(manifest);

    const serviceWorkerSupported = import.meta.env.PROD && 'serviceWorker' in navigator && window.isSecureContext;
    setIsSupported(serviceWorkerSupported);
    if (!serviceWorkerSupported) {
      setMessage(import.meta.env.DEV ? 'Use the production build to test offline setup.' : 'Offline installation is unavailable in this browser context.');
    } else {
      void navigator.serviceWorker.register(new URL('./garden-planner-sw.js', window.location.href), { scope: './' })
        .then(async () => {
          const registration = await navigator.serviceWorker.ready;
          setIsReady(Boolean(registration.active));
          setMessage(registration.active
            ? 'Offline app shell cached. Reload the planner before leaving if it was already open during setup.'
            : 'The offline app shell is preparing. Keep the planner open until setup finishes.');
        })
        .catch(() => {
          setMessage('Offline setup could not start. Local planning still works while this page is open.');
        });
    }

    const onBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setPromptEvent(event as InstallPromptEvent);
      setCanInstall(true);
    };
    const onOnline = () => {
      setIsOnline(true);
      setMessage('Online. Planner records remain saved on this device.');
    };
    const onOffline = () => {
      setIsOnline(false);
      setMessage('serviceWorker' in navigator && navigator.serviceWorker.controller
        ? 'Offline. Your saved planner data stays on this device.'
        : 'Offline mode is not ready yet. Reconnect and open the planner once.');
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      manifest.remove();
    };
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const existing = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    const themeColor = existing ?? document.createElement('meta');
    const originalContent = existing?.content;
    themeColor.name = 'theme-color';
    themeColor.content = sunlightMode ? SUNLIGHT_THEME : DARK_THEME;
    document.head.appendChild(themeColor);
    return () => {
      if (existing && originalContent !== undefined) existing.content = originalContent;
      else themeColor.remove();
    };
  }, [sunlightMode]);

  const install = async () => {
    if (!promptEvent) {
      setMessage('Use your browser menu and choose Add to Home Screen or Install.');
      return;
    }
    await promptEvent.prompt();
    const choice = await promptEvent.userChoice;
    setPromptEvent(null);
    setCanInstall(false);
    setMessage(choice.outcome === 'accepted' ? 'Garden Planner installation started.' : 'Installation was not completed.');
  };

  return { isOnline, isReady, isSupported, canInstall, message, install };
}
