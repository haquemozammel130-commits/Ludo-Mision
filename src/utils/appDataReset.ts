export const LUDO_STORAGE_PREFIX = 'ludo_mission_';
export const LAST_REMOTE_DATA_RESET_KEY = 'ludo_mission_last_remote_reset_ms_v1';
export const LAST_REMOTE_ROOMS_RESET_KEY = 'ludo_mission_last_remote_rooms_reset_ms_v1';
const RESET_BROADCAST_CHANNEL = 'ludo_mission_reset_v1';

/** Pure check to ensure a remote admin reset runs once per timestamp on each User App device */
export function shouldApplyRemoteDataReset(
  remoteResetAtMs: number | undefined,
  lastAppliedResetMs: number,
): boolean {
  if (!Number.isFinite(remoteResetAtMs) || !remoteResetAtMs || remoteResetAtMs <= 0) {
    return false;
  }
  const normalizedLast =
    Number.isFinite(lastAppliedResetMs) && lastAppliedResetMs > 0 ? lastAppliedResetMs : 0;
  return remoteResetAtMs > normalizedLast;
}

export function getLastAppliedRemoteDataResetMs(): number {
  try {
    const raw = localStorage.getItem(LAST_REMOTE_DATA_RESET_KEY);
    const num = raw ? Number(raw) : 0;
    return Number.isFinite(num) && num > 0 ? num : 0;
  } catch {
    return 0;
  }
}

export function saveLastAppliedRemoteDataResetMs(ms: number): void {
  try {
    if (Number.isFinite(ms) && ms > 0) {
      localStorage.setItem(LAST_REMOTE_DATA_RESET_KEY, String(Math.trunc(ms)));
    }
  } catch {
    // Ignore storage error
  }
}

export function getLastAppliedRemoteRoomsResetMs(): number {
  try {
    const raw = localStorage.getItem(LAST_REMOTE_ROOMS_RESET_KEY);
    const num = raw ? Number(raw) : 0;
    return Number.isFinite(num) && num > 0 ? num : 0;
  } catch {
    return 0;
  }
}

export function saveLastAppliedRemoteRoomsResetMs(ms: number): void {
  try {
    if (Number.isFinite(ms) && ms > 0) {
      localStorage.setItem(LAST_REMOTE_ROOMS_RESET_KEY, String(Math.trunc(ms)));
    }
  } catch {
    // Ignore storage error
  }
}

export interface ClearUserAppDataOptions {
  /** Preserve remote reset epoch markers so an admin-triggered global reset does not loop on reload */
  preserveRemoteMarkers?: boolean;
  remoteDataResetAtMs?: number;
  remoteRoomsResetAtMs?: number;
}

/**
 * Clears ALL User App local persistence:
 * - all localStorage keys starting with ludo_mission_ (wallets, accounts, rooms, tx, referrals, active room)
 * - all sessionStorage keys starting with ludo_mission_
 * - PWA / browser Cache Storage entries
 */
export async function clearLocalUserAppData(
  options: ClearUserAppDataOptions = {},
): Promise<{ clearedStorageKeys: number; clearedCaches: number }> {
  const prevDataResetMs = options.remoteDataResetAtMs ?? getLastAppliedRemoteDataResetMs();
  const prevRoomsResetMs = options.remoteRoomsResetAtMs ?? getLastAppliedRemoteRoomsResetMs();
  let clearedStorageKeys = 0;

  try {
    const lsKeys: string[] = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key && key.startsWith(LUDO_STORAGE_PREFIX)) {
        lsKeys.push(key);
      }
    }
    lsKeys.forEach((key) => {
      localStorage.removeItem(key);
      clearedStorageKeys += 1;
    });

    if (options.preserveRemoteMarkers !== false) {
      if (prevDataResetMs > 0) {
        saveLastAppliedRemoteDataResetMs(prevDataResetMs);
      }
      if (prevRoomsResetMs > 0) {
        saveLastAppliedRemoteRoomsResetMs(prevRoomsResetMs);
      }
    }
  } catch {
    // Ignore localStorage unavailability
  }

  try {
    const ssKeys: string[] = [];
    for (let i = 0; i < sessionStorage.length; i += 1) {
      const key = sessionStorage.key(i);
      if (key && key.startsWith(LUDO_STORAGE_PREFIX)) {
        ssKeys.push(key);
      }
    }
    ssKeys.forEach((key) => {
      sessionStorage.removeItem(key);
      clearedStorageKeys += 1;
    });
  } catch {
    // Ignore sessionStorage unavailability
  }

  let clearedCaches = 0;
  try {
    if (typeof window !== 'undefined' && 'caches' in window) {
      const cacheNames = await window.caches.keys();
      await Promise.all(
        cacheNames.map(async (name) => {
          const deleted = await window.caches.delete(name);
          if (deleted) clearedCaches += 1;
        }),
      );
    }
  } catch {
    // Ignore Cache API unavailability
  }

  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const bc = new BroadcastChannel(RESET_BROADCAST_CHANNEL);
      bc.postMessage({ type: 'app_data_cleared', at: Date.now() });
      bc.close();
    }
  } catch {
    // Ignore BroadcastChannel unavailability
  }

  return { clearedStorageKeys, clearedCaches };
}
