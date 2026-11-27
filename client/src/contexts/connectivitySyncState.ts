// Extracted from ./ConnectivityContext.tsx: the provider's local sync-log and
// reference-pool side effects (IndexedDB sync log, last sync time, pool warm-up).
import type { MutableRefObject } from "react";

function appendLog(status: "online" | "offline", message: string) {
  import("@/lib/db").then(({ appendSyncLog }) => appendSyncLog(status, message)).catch(() => {});
}

/** Log a connectivity change; a restored connection also syncs and refills the reference pool. */
export function logConnectivityChange(alive: boolean, source: string, triggerSync: () => void) {
  if (alive) {
    appendLog("online", `Connection restored (${source})`);
    triggerSync();
    import("@/lib/refPool").then(({ ensurePoolReady }) => ensurePoolReady()).catch(() => {});
  } else {
    appendLog("offline", `Connection lost (${source})`);
  }
}

/** Restore the last sync time and, when online, warm the reference pool. */
export function loadInitialSyncState(isMountedRef: MutableRefObject<boolean>, setLastSyncedAt: (at: number) => void) {
  import("@/lib/db").then(({ getGlobalSyncState }) =>
    getGlobalSyncState()
      .then((state) => {
        if (isMountedRef.current && state?.lastSyncedAt) {
          setLastSyncedAt(state.lastSyncedAt);
        }
      })
      .catch(() => {})
  );
  if (navigator.onLine) {
    import("@/lib/refPool").then(({ ensurePoolReady }) => ensurePoolReady()).catch(() => {});
  }
}
