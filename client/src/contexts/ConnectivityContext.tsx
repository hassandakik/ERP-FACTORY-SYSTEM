import {
  createContext,
  useContext,
  useEffect,
  useState,
  useRef,
  useCallback,
  useMemo,
  type MutableRefObject,
} from "react";
import { SHOW_BROWSER_OFFLINE_CONTROLS } from "@/lib/featureFlags";
import { SHOW_ENCRYPTED_OFFLINE_READS } from "@/lib/offlineReadFeature";
import { offlineWritesBlocked } from "@/lib/offline/coldStartState";
import { isKnownOffline, setKnownOffline } from "@/lib/offline/connectivityState";
import {
  getBrowserConnection,
  getConnectivityPollDelay,
  getQueueRefreshDelay,
  isDocumentVisible,
} from "@/lib/mobilePerformance";
import {
  pingServer,
  type ConnectivityStatus,
  type ConnectivityContextValue,
  type Props,
} from "./ConnectivityContextHelpers";
import { loadOfflineQueueCounts } from "./offlineQueueCounts";
import { loadInitialSyncState, logConnectivityChange } from "./connectivitySyncState";
import { watchSyncEvents } from "./watchSyncEvents";
export type { ConnectivityStatus } from "./ConnectivityContextHelpers";

const ConnectivityContext = createContext<ConnectivityContextValue>({
  status: "online",
  isOnline: true,
  isSyncing: false,
  lastSyncedAt: null,
  pendingCount: 0,
  failedCount: 0,
  conflictCount: 0,
  triggerSync: () => {
    // Default before ConnectivityProvider mounts: no sync engine to trigger.
  },
  refreshCounts: async () => {
    // Default before ConnectivityProvider mounts: no offline queue to count.
  },
});

export function useConnectivity(): ConnectivityContextValue {
  return useContext(ConnectivityContext);
}

const STUB_CONNECTIVITY_VALUE: ConnectivityContextValue = {
  status: "online",
  isOnline: true,
  isSyncing: false,
  lastSyncedAt: null,
  pendingCount: 0,
  failedCount: 0,
  conflictCount: 0,
  triggerSync: () => {
    // Fallback outside ConnectivityProvider: no sync engine to trigger.
  },
  refreshCounts: async () => {
    // Fallback outside ConnectivityProvider: no offline queue to count.
  },
};

function StubConnectivityProvider({ children }: Props) {
  return <ConnectivityContext.Provider value={STUB_CONNECTIVITY_VALUE}>{children}</ConnectivityContext.Provider>;
}

interface ConnectivityWatch {
  onlineRef: MutableRefObject<boolean>;
  isMountedRef: MutableRefObject<boolean>;
  setIsOnline: (online: boolean) => void;
  triggerSync: () => void;
}

/** Adaptive health polling plus browser online/offline/visibility events; returns the teardown. */
function watchConnectivity({ onlineRef, isMountedRef, setIsOnline, triggerSync }: ConnectivityWatch): () => void {
  let stopped = false;
  let pollTimer: number | undefined;
  let pollInFlight = false;
  const connection = getBrowserConnection();

  const applyConnectivity = (alive: boolean, source: string) => {
    if (stopped || !isMountedRef.current) return;
    const changed = onlineRef.current !== alive;
    onlineRef.current = alive;
    setIsOnline(alive);
    setKnownOffline(!alive);
    if (changed) logConnectivityChange(alive, source, triggerSync);
  };

  const schedulePoll = (delay?: number) => {
    if (stopped) return;
    if (pollTimer !== undefined) window.clearTimeout(pollTimer);
    pollTimer = window.setTimeout(
      () => void runPoll(),
      delay ?? getConnectivityPollDelay({ isOnline: onlineRef.current })
    );
  };

  const runPoll = async () => {
    if (stopped || pollInFlight) return;

    // Browser online/offline events remain authoritative while a healthy tab is
    // hidden. Avoid waking the radio only to reconfirm an already-online state.
    if (!isDocumentVisible() && navigator.onLine && onlineRef.current) {
      schedulePoll();
      return;
    }

    pollInFlight = true;
    const alive = navigator.onLine ? await pingServer() : false;
    pollInFlight = false;
    applyConnectivity(alive, "health check");
    schedulePoll();
  };

  const handleOnline = () => schedulePoll(0);
  const handleOffline = () => applyConnectivity(false, "browser event");
  const handleVisibility = () => {
    if (isDocumentVisible()) schedulePoll(0);
    else schedulePoll();
  };
  const handleConnectionProfile = () => schedulePoll();

  window.addEventListener("online", handleOnline);
  window.addEventListener("offline", handleOffline);
  document.addEventListener("visibilitychange", handleVisibility);
  window.addEventListener("erp:app-visible", handleVisibility);
  connection?.addEventListener?.("change", handleConnectionProfile);
  schedulePoll(0);

  return () => {
    stopped = true;
    if (pollTimer !== undefined) window.clearTimeout(pollTimer);
    window.removeEventListener("online", handleOnline);
    window.removeEventListener("offline", handleOffline);
    document.removeEventListener("visibilitychange", handleVisibility);
    window.removeEventListener("erp:app-visible", handleVisibility);
    connection?.removeEventListener?.("change", handleConnectionProfile);
  };
}

/** Refresh the offline queue counters on an adaptive schedule and on storage/visibility/queue events. */
function watchQueueCounts(refreshCounts: () => Promise<void>): () => void {
  let stopped = false;
  let countTimer: number | undefined;

  const scheduleCounts = (delay?: number) => {
    if (stopped) return;
    if (countTimer !== undefined) window.clearTimeout(countTimer);
    countTimer = window.setTimeout(() => void runCounts(), delay ?? getQueueRefreshDelay());
  };

  const runCounts = async () => {
    if (stopped) return;
    await refreshCounts();
    scheduleCounts();
  };

  const refreshSoon = () => scheduleCounts(isDocumentVisible() ? 0 : getQueueRefreshDelay(false));

  window.addEventListener("storage", refreshSoon);
  window.addEventListener("erp:app-visible", refreshSoon);
  window.addEventListener("erp:offline-queue-changed", refreshSoon);
  scheduleCounts(0);

  return () => {
    stopped = true;
    if (countTimer !== undefined) window.clearTimeout(countTimer);
    window.removeEventListener("storage", refreshSoon);
    window.removeEventListener("erp:app-visible", refreshSoon);
    window.removeEventListener("erp:offline-queue-changed", refreshSoon);
  };
}

function FullConnectivityProvider({ children }: Props) {
  const [isOnline, setIsOnline] = useState(() => (typeof navigator === "undefined" ? true : navigator.onLine));
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [pendingCount, setPendingCount] = useState(0);
  const [failedCount, setFailedCount] = useState(0);
  const [conflictCount, setConflictCount] = useState(0);
  const isMountedRef = useRef(true);
  const onlineRef = useRef(isOnline);

  useEffect(() => {
    onlineRef.current = isOnline;
  }, [isOnline]);

  useEffect(() => {
    isMountedRef.current = true;
    loadInitialSyncState(isMountedRef, setLastSyncedAt);
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const refreshCounts = useCallback(async () => {
    try {
      const counts = await loadOfflineQueueCounts();
      if (isMountedRef.current) {
        setPendingCount(counts.pending);
        setFailedCount(counts.failed);
        setConflictCount(counts.conflicts);
      }
    } catch {
      // Offline queue counts are advisory and must never block the app shell.
    }
  }, []);

  const triggerSync = useCallback(() => {
    if (!SHOW_BROWSER_OFFLINE_CONTROLS || offlineWritesBlocked() || isKnownOffline()) return;
    import("@/lib/syncEngine")
      .then(({ runSync }) => runSync())
      .catch(() => {
        // A failed sync leaves the queue intact; the next trigger or reconnect retries it.
      });
  }, []);

  useEffect(() => watchConnectivity({ onlineRef, isMountedRef, setIsOnline, triggerSync }), [triggerSync]);

  useEffect(() => watchQueueCounts(refreshCounts), [refreshCounts]);

  useEffect(() => {
    // A session restored after the online event can miss the initial wake-up.
    // Poll only with pending work. Each entry retains its own backoff and lease.
    const wake = () => { void refreshCounts(); };
    window.addEventListener("erp:offline-read-scope-verified", wake);
    window.addEventListener("erp:offline-cold-start-changed", wake);
    return () => {
      window.removeEventListener("erp:offline-read-scope-verified", wake);
      window.removeEventListener("erp:offline-cold-start-changed", wake);
    };
  }, [refreshCounts]);

  useEffect(() => {
    if (!isOnline || pendingCount === 0) return;
    const retry = () => { if (isDocumentVisible()) triggerSync(); };
    const initial = window.setTimeout(retry, 750);
    const periodic = window.setInterval(retry, 30_000);
    document.addEventListener("visibilitychange", retry);
    return () => {
      window.clearTimeout(initial);
      window.clearInterval(periodic);
      document.removeEventListener("visibilitychange", retry);
    };
  }, [isOnline, pendingCount, triggerSync]);

  useEffect(() => watchSyncEvents({ isMountedRef, setIsSyncing, setLastSyncedAt, refreshCounts }), [refreshCounts]);

  const status: ConnectivityStatus = !isOnline ? "offline" : isSyncing ? "syncing" : "online";

  const value = useMemo<ConnectivityContextValue>(
    () => ({
      status,
      isOnline,
      isSyncing,
      lastSyncedAt,
      pendingCount,
      failedCount,
      conflictCount,
      triggerSync,
      refreshCounts,
    }),
    [status, isOnline, isSyncing, lastSyncedAt, pendingCount, failedCount, conflictCount, triggerSync, refreshCounts]
  );
  return <ConnectivityContext.Provider value={value}>{children}</ConnectivityContext.Provider>;
}

export function ConnectivityProvider({ children }: Props) {
  if (!SHOW_BROWSER_OFFLINE_CONTROLS && !SHOW_ENCRYPTED_OFFLINE_READS)
    return <StubConnectivityProvider>{children}</StubConnectivityProvider>;
  return <FullConnectivityProvider>{children}</FullConnectivityProvider>;
}
