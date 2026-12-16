// Extracted from ./ConnectivityContext.tsx
import { type MutableRefObject } from "react";
import { queryClient } from "@/lib/queryClient";
import { invalidateLocationInventoryQueries } from "@/api/inventoryApi";
import { captureCompanyReadSnapshot } from "@/lib/companyCacheScope";
import { invalidateBandwidthReadCaches } from "@/lib/bandwidthInvalidationPolicy";
import { runWhenIdle } from "@/lib/mobilePerformance";
import { voidAsync } from "@/lib/voidAsync";

interface SyncEventWatch {
  isMountedRef: MutableRefObject<boolean>;
  setIsSyncing: (syncing: boolean) => void;
  setLastSyncedAt: (at: number) => void;
  refreshCounts: () => Promise<void>;
}

/** Follow sync-engine progress; a completed sync refetches active queries once the tab is idle. */
export function watchSyncEvents({
  isMountedRef,
  setIsSyncing,
  setLastSyncedAt,
  refreshCounts,
}: SyncEventWatch): () => void {
  const handler = async (event: Event) => {
    const evt = event as CustomEvent<{
      syncing?: boolean;
      lastSyncedAt?: number;
      error?: string;
      conflictDetected?: boolean;
    }>;
    if (!isMountedRef.current) return;
    if (evt.detail.syncing !== undefined) setIsSyncing(evt.detail.syncing);
    if (evt.detail.lastSyncedAt) {
      setLastSyncedAt(evt.detail.lastSyncedAt);
      const { upsertGlobalSyncState } = await import("@/lib/db");
      void upsertGlobalSyncState({ lastSyncedAt: evt.detail.lastSyncedAt });
      runWhenIdle(() => {
        // Let in-flight requests land rather than aborting and restarting
        // them; the queued writes have just been flushed, so a refetch of
        // everything not already loading is enough.
        void queryClient.invalidateQueries({ refetchType: "active" }, { cancelRefetch: false });
      });
    }
    void refreshCounts();
  };
  // A durable sale receipt can arrive before the socket reconnects. Refresh
  // this till ourselves rather than depending on the WebSocket echo.
  const onPosSaleSynced = (event: Event) => {
    const detail = (event as CustomEvent<{ companyId: number; locationId: number }>).detail;
    const scope = captureCompanyReadSnapshot();
    if (!isMountedRef.current || scope.transitioning || scope.companyId !== detail?.companyId) return;
    invalidateBandwidthReadCaches("live");
    void invalidateLocationInventoryQueries(detail.locationId);
  };
  window.addEventListener("erp:browser-pos-sale-synced", onPosSaleSynced);
  // Records saved on, or delivered from, this laptop change the counters.
  const browserChanged = () => void refreshCounts();
  const onSync = voidAsync(handler);
  window.addEventListener("erp:sync", onSync);
  window.addEventListener("erp:browser-sync-changed", browserChanged);
  return () => {
    window.removeEventListener("erp:sync", onSync);
    window.removeEventListener("erp:browser-pos-sale-synced", onPosSaleSynced);
    window.removeEventListener("erp:browser-sync-changed", browserChanged);
  };
}
