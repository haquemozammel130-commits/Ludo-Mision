import { registerSW } from 'virtual:pwa-register';
import { shouldAutoReloadOnControllerChange } from './appDownload';

export interface PWAUpdateSnapshot {
  needRefresh: boolean;
  isChecking: boolean;
  statusMessage: string | null;
}

type UpdateListener = (snapshot: PWAUpdateSnapshot) => void;

let initialized = false;
let registrationRef: ServiceWorkerRegistration | null = null;
let updateSWFn: ((reloadPage?: boolean) => Promise<void>) | null = null;
let reloading = false;

let snapshot: PWAUpdateSnapshot = {
  needRefresh: false,
  isChecking: false,
  statusMessage: null,
};

const listeners = new Set<UpdateListener>();

function emitSnapshot(patch: Partial<PWAUpdateSnapshot>): void {
  snapshot = { ...snapshot, ...patch };
  listeners.forEach((listener) => listener(snapshot));
}

export function getPWAUpdateSnapshot(): PWAUpdateSnapshot {
  return snapshot;
}

export function subscribePWAUpdate(listener: UpdateListener): () => void {
  listeners.add(listener);
  listener(snapshot);
  return () => {
    listeners.delete(listener);
  };
}

export function initPWAUpdater(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  const hadPriorController =
    'serviceWorker' in navigator && Boolean(navigator.serviceWorker.controller);

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (shouldAutoReloadOnControllerChange(hadPriorController, reloading)) {
        reloading = true;
        window.location.reload();
      }
    });
  }

  try {
    updateSWFn = registerSW({
      immediate: true,
      onNeedRefresh() {
        emitSnapshot({
          needRefresh: true,
          isChecking: false,
          statusMessage: 'নতুন আপডেট প্রস্তুত — লোড করতে বাটনে চাপুন।',
        });
      },
      onOfflineReady() {
        emitSnapshot({ statusMessage: null });
      },
      onRegisteredSW(_swUrl, registration) {
        if (!registration) return;
        registrationRef = registration;

        const runUpdateCheck = () => {
          if (typeof navigator !== 'undefined' && !navigator.onLine) return;
          void registration.update().catch(() => {
            // Ignore transient network errors during background update check
          });
        };

        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') {
            runUpdateCheck();
          }
        });
        window.addEventListener('focus', runUpdateCheck);
        window.addEventListener('online', runUpdateCheck);
        window.setInterval(runUpdateCheck, 60 * 1000);
      },
    });
  } catch {
    // Ignore service worker registration errors in restricted contexts
  }
}

export async function applyPWAUpdate(): Promise<void> {
  if (reloading) return;
  emitSnapshot({ isChecking: true, statusMessage: 'নতুন ভার্সন চালু হচ্ছে...' });
  if (updateSWFn) {
    reloading = true;
    await updateSWFn(true);
    return;
  }
  reloading = true;
  window.location.reload();
}

export async function checkForPWAUpdateAndReload(): Promise<void> {
  if (typeof window === 'undefined' || reloading) return;
  emitSnapshot({ isChecking: true, statusMessage: 'সর্বশেষ আপডেট খোঁজা হচ্ছে...' });

  try {
    if ('serviceWorker' in navigator) {
      const reg =
        registrationRef || (await navigator.serviceWorker.getRegistration().catch(() => null));
      if (reg) {
        registrationRef = reg;
        await reg.update().catch(() => {});
        if (reg.waiting) {
          emitSnapshot({ needRefresh: true, isChecking: false });
          await applyPWAUpdate();
          return;
        }
      }
    }

    if ('caches' in window) {
      const keys = await window.caches.keys();
      await Promise.all(keys.map((key) => window.caches.delete(key)));
    }
  } catch {
    // Proceed with direct reload even if cache cleanup fails
  }

  reloading = true;
  window.location.reload();
}
