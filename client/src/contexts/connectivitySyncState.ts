// Extracted from ./ConnectivityContext.tsx: the provider's local sync-log and
// reference-pool side effects (IndexedDB sync log, last sync time, pool warm-up).
import type { MutableRefObject } from "react";

function appendLog(status: "online" | "offline", message: string) {
  import("@/lib/db")
    .then(({ appendSyncLog }) => appendSyncLog(status, message))
    .catch(() => {
      // The local sync log is diagnostic only; IndexedDB may be unavailable.
    });
}

/** Log a connectivity change; a restored connection also syncs and refills the reference pool. */
export function logConnectivityChange(alive: boolean, source: string, triggerSync: () => void) {
  if (alive) {
    appendLog("online", `Connection restored (${source})`);
    triggerSync();
    import("@/lib/refPool")
      .then(({ ensurePoolReady }) => ensurePoolReady())
      .catch(() => {
        // Pool warm-up is best-effort; references are fetched on demand otherwise.
      });
  } else {
    appendLog("offline", `Connection lost (${source})`);
  }
}

/** Restore the last sync time and, when online, warm the reference pool. */
export function loadInitialSyncState(isMountedRef: MutableRefObject<boolean>, setLastSyncedAt: (at: number) => void) {
  void import("@/lib/db").then(({ getGlobalSyncState }) =>
    getGlobalSyncState()
      .then((state) => {
        if (isMountedRef.current && state?.lastSyncedAt) {
          setLastSyncedAt(state.lastSyncedAt);
        }
      })
      .catch(() => {
        // No stored sync state (or IndexedDB unavailable): keep the "never synced" display.
      })
  );
  if (navigator.onLine) {
    import("@/lib/refPool")
      .then(({ ensurePoolReady }) => ensurePoolReady())
      .catch(() => {
        // Pool warm-up is best-effort; references are fetched on demand otherwise.
      });
  }
}
