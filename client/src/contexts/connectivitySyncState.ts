// Extracted from ./ConnectivityContext.tsx: the provider's local sync-log side
// effects (IndexedDB sync log, last sync time).
import type { MutableRefObject } from "react";

function appendLog(status: "online" | "offline", message: string) {
  import("@/lib/db")
    .then(({ appendSyncLog }) => appendSyncLog(status, message))
    .catch(() => {
      // The local sync log is diagnostic only; IndexedDB may be unavailable.
    });
}

/** Log a connectivity change; a restored connection also syncs. */
export function logConnectivityChange(alive: boolean, source: string, triggerSync: () => void) {
  if (alive) {
    appendLog("online", `Connection restored (${source})`);
    triggerSync();
  } else {
    appendLog("offline", `Connection lost (${source})`);
  }
}

/** Restore the last sync time. */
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
}
