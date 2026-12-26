import { type Dispatch, lazy, type SetStateAction, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, Clock, RefreshCw, ShieldAlert, WifiOff } from "lucide-react";
import { OFFLINE_MODE_ENABLED, OFFLINE_POS_CASH_ENABLED } from "@/lib/featureFlags";
import { useConnectivity } from "@/contexts/ConnectivityContext";
import { useOptionalApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { applicationEnglishTranslations, type ApplicationMessageKey } from "@/i18n/applicationTranslations";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { db } from "@/lib/db";
import { getQueue } from "@/lib/offlineQueue";
import { getVerifiedOfflineReadScope } from "@/lib/offline/offlineReadCache";
import { listOfflineOperations } from "@/lib/offline/durableOutbox";
import { runSync } from "@/lib/syncEngine";
import { OFFLINE_PAGE_READS_ENABLED } from "@/lib/offlineReadFeature";
import { OfflineModePanel } from "@/components/OfflineModePanel";
import type { OfflineOperation } from "@/lib/offline/operationContract";
import { formatDateTime } from "@/lib/format";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { offlineWorkspaceCatalog, offlineWorkspaceText } from "@/i18n/catalog/offline-workspace";
import { type MessageParams } from "@shared/i18n/messageFormat";

const OfflinePrepPanel = lazy(() =>
  import("@/components/OfflinePrepPanel").then((module) => ({ default: module.OfflinePrepPanel }))
);

interface VisibleQueue {
  operations: OfflineOperation[];
  legacyCount: number;
  scoped: boolean;
}

const EMPTY: VisibleQueue = { operations: [], legacyCount: 0, scoped: false };
const UNRESOLVED = new Set(["pending", "sending"]);
const REVIEW = new Set(["conflict", "rejected", "needs_review"]);

function operationSummary(state: OfflineOperation["state"]): string {
  switch (state) {
    case "pending":
      return offlineWorkspaceText("offline-workspace.onThisDeviceNot");
    case "sending":
      return offlineWorkspaceText("offline-workspace.deliveryUncertainOriginalReque");
    case "acknowledged":
      return offlineWorkspaceText("offline-workspace.lanAcknowledgedCloudPosting");
    case "conflict":
      return offlineWorkspaceText("offline-workspace.conflictOperatorReviewRequired");
    case "rejected":
      return offlineWorkspaceText("offline-workspace.blockedServerRejectedThe");
    case "needs_review":
      return offlineWorkspaceText("offline-workspace.quarantinedNeverAutomaticallyR");
  }
}

/**
 * The legacy localStorage and IndexedDB queues were not actor-scoped or
 * transactionally idempotent. Phase 9 MUST NEVER replay them from this panel.
 * The only delivery action uses the versioned, validated durable outbox.
 */
export function OfflineBanner({ allowPosCashPilot = false }: { allowPosCashPilot?: boolean } = {}) {
  if (!OFFLINE_MODE_ENABLED && !OFFLINE_PAGE_READS_ENABLED && !(allowPosCashPilot && OFFLINE_POS_CASH_ENABLED))
    return null;
  return <OfflineBannerInner />;
}

function OfflineBannerInner() {
  const { t: mt } = useModuleTranslation(offlineWorkspaceCatalog);
  const { isOnline, isSyncing, refreshCounts, pendingCount, failedCount } = useConnectivity();
  const language = useOptionalApplicationLanguage();
  const t = language?.t ?? ((key: keyof typeof applicationEnglishTranslations) => applicationEnglishTranslations[key]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [snapshot, setSnapshot] = useState<VisibleQueue>(EMPTY);
  const { cachedPageAt, syntheticPreviewReadyCompany } = useOfflineBannerEvidence();
  const revision = useRef(0);
  const invalidatePendingReads = useCallback(() => {
    revision.current += 1;
  }, []);

  const refresh = useRefresh(revision, setSnapshot);

  useEffect(() => {
    void refresh();
    const onRefresh = () => {
      void refresh();
    };
    window.addEventListener("erp:sync", onRefresh);
    window.addEventListener("erp:offline-read-scope-verified", onRefresh);
    window.addEventListener("erp:offline-queue-changed", onRefresh);
    window.addEventListener("focus", onRefresh);
    window.addEventListener("storage", onRefresh);
    return () => {
      invalidatePendingReads();
      window.removeEventListener("erp:sync", onRefresh);
      window.removeEventListener("erp:offline-read-scope-verified", onRefresh);
      window.removeEventListener("erp:offline-queue-changed", onRefresh);
      window.removeEventListener("focus", onRefresh);
      window.removeEventListener("storage", onRefresh);
    };
  }, [refresh, invalidatePendingReads]);
  const pending = snapshot.operations.filter((item) => UNRESOLVED.has(item.state)).length;
  const review = snapshot.operations.filter((item) => REVIEW.has(item.state)).length;
  const acknowledged = snapshot.operations.filter((item) => item.state === "acknowledged").length;
  const legacy = snapshot.legacyCount;
  // Records saved on this laptop (standalone offline mode) are counted by the
  // connectivity context together with the voucher outbox.
  const laptopPending = Math.max(0, pendingCount - pending);
  const laptopReview = Math.max(0, failedCount - review - legacy);
  const visible = shouldShowBanner(isOnline, cachedPageAt, drawerOpen, [
    pending,
    review,
    legacy,
    laptopPending,
    laptopReview,
    acknowledged,
  ]);
  const retry = async () => {
    if (busy || isSyncing || !isOnline || !snapshot.scoped || pending === 0) return;
    setBusy(true);
    try {
      await runSync();
    } finally {
      await refresh();
      await refreshCounts();
      setBusy(false);
    }
  };
  if (!visible && !OFFLINE_PAGE_READS_ENABLED) return null;
  const getOfflineReadinessLabel = () => readinessLabel(syntheticPreviewReadyCompany, isOnline, cachedPageAt, visible);
  const renderSafeRetryButton = () => (
    <Button
      variant="outline"
      onClick={() => void retry()}
      disabled={!isOnline || busy || isSyncing || !snapshot.scoped || pending === 0}
      data-testid="offline-safe-retry"
    >
      <RefreshCw className="h-4 w-4 me-2" />
      {busy || isSyncing
        ? mt("offline-workspace.checkingVerifiedOutbox")
        : mt("offline-workspace.retryVettedSavedVouchers")}
    </Button>
  );
  return (
    <>
      <PendingSyncSection
        setDrawerOpen={setDrawerOpen}
        visible={visible}
        isOnline={isOnline}
        getOfflineReadinessLabel={getOfflineReadinessLabel}
        pending={pending}
        laptopPending={laptopPending}
        t={t}
        laptopReview={laptopReview}
        review={review}
        legacy={legacy}
      />
      <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
        <SheetContent side="right" className="w-full sm:max-w-md flex flex-col">
          <SheetHeader>
            <SheetTitle>{t("offlineDelivery.evidenceTitle")}</SheetTitle>
            <SheetDescription>{t("offlineDelivery.evidenceDetail")}</SheetDescription>
          </SheetHeader>
          <OfflineDeliveryRecords drawerOpen={drawerOpen} snapshot={snapshot} t={t} />
          <div className="border-t pt-3 space-y-2">
            <p className="text-xs text-muted-foreground">{t("offlineDelivery.panelLabel")}</p>
            {renderSafeRetryButton()}
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}

function readinessLabel(
  syntheticPreviewReadyCompany: number | null,
  isOnline: boolean,
  cachedPageAt: number | null,
  visible: boolean
) {
  return syntheticPreviewReadyCompany !== null && isOnline
    ? offlineWorkspaceText("offline-workspace.automaticOfflineDataReady", { syntheticPreviewReadyCompany })
    : cachedPageAt !== null
      ? offlineWorkspaceText("offline-workspace.savedDataAsOld", { cachedPageAt: formatDateTime(cachedPageAt) })
      : !isOnline
        ? offlineWorkspaceText("offline-workspace.connectionUnavailableSavedData")
        : visible
          ? offlineWorkspaceText("offline-workspace.offlineWorkRequiresReview")
          : offlineWorkspaceText("offline-workspace.offlineData");
}

function PendingSyncSection({
  setDrawerOpen,
  visible,
  isOnline,
  getOfflineReadinessLabel,
  pending,
  laptopPending,
  t,
  laptopReview,
  review,
  legacy,
}: {
  setDrawerOpen: Dispatch<SetStateAction<boolean>>;
  visible: boolean;
  isOnline: boolean;
  getOfflineReadinessLabel: () => string;
  pending: number;
  laptopPending: number;
  t: (key: ApplicationMessageKey, params?: MessageParams) => string;
  laptopReview: number;
  review: number;
  legacy: number;
}) {
  const { t: mt } = useModuleTranslation(offlineWorkspaceCatalog);
  return (
    <button
      type="button"
      className="w-full px-3 py-2 flex items-center gap-2 text-sm border-b bg-warning-soft text-warning-soft-foreground text-start"
      onClick={() => setDrawerOpen(true)}
      data-testid={visible ? "offline-banner" : "offline-read-preparation"}
    >
      {isOnline ? <ShieldAlert className="h-4 w-4 shrink-0" /> : <WifiOff className="h-4 w-4 shrink-0" />}
      <span className="flex-1">
        {getOfflineReadinessLabel()}
        {pending > 0 ? ` ${mt("offline-workspace.devicePending", { pending })}` : ""}
        {laptopPending > 0 ? ` · ${laptopPending} ${t("offlineMode.pendingSync").toLowerCase()}` : ""}
        {laptopReview > 0 ? ` · ${laptopReview} ${t("offlineMode.failed").toLowerCase()}` : ""}
        {review > 0 ? ` ${mt("offline-workspace.needingReview", { review })}` : ""}
        {legacy > 0 ? ` ${mt("offline-workspace.blockedLegacyRecords", { legacy })}` : ""}
      </span>
    </button>
  );
}

function useRefresh(
  revision: React.RefObject<number>,
  setSnapshot: React.Dispatch<React.SetStateAction<VisibleQueue>>
) {
  return useCallback(async () => {
    if (!OFFLINE_MODE_ENABLED) return;
    const current = ++revision.current;
    const actor = getVerifiedOfflineReadScope();
    try {
      const [legacyIdb, operations] = await Promise.all([
        db.syncQueue.count(),
        actor ? listOfflineOperations(actor) : Promise.resolve([] as OfflineOperation[]),
      ]);
      const latest = getVerifiedOfflineReadScope();
      if (current !== revision.current) return;
      // The verified user/company may have changed during an IndexedDB read.
      if (!actor || !latest || actor.companyId !== latest.companyId || actor.userId !== latest.userId) {
        setSnapshot({ operations: [], legacyCount: legacyIdb + getQueue().length, scoped: false });
        return;
      }
      setSnapshot({
        operations,
        legacyCount: legacyIdb + getQueue().length,
        scoped: true,
      });
    } catch {
      if (current === revision.current) setSnapshot(EMPTY);
    }
  }, [revision, setSnapshot]);
}

function useOfflineBannerEvidence() {
  const [cachedPageAt, setCachedPageAt] = useState<number | null>(null);
  const [syntheticPreviewReadyCompany, setSyntheticPreviewReadyCompany] = useState<number | null>(null);
  useEffect(() => {
    const ready = (event: Event) => {
      const companyId = (event as CustomEvent<{ companyId?: number }>).detail?.companyId;
      if (Number.isSafeInteger(companyId) && Number(companyId) > 0) setSyntheticPreviewReadyCompany(Number(companyId));
    };
    const clear = () => setSyntheticPreviewReadyCompany(null);
    window.addEventListener("erp:synthetic-preview-ready", ready);
    window.addEventListener("erp:offline-read-scope-verified", clear);
    return () => {
      window.removeEventListener("erp:synthetic-preview-ready", ready);
      window.removeEventListener("erp:offline-read-scope-verified", clear);
    };
  }, []);
  useEffect(() => {
    const onCachedPage = (event: Event) => {
      const at = (event as CustomEvent<{ cachedAt?: number }>).detail?.cachedAt;
      if (typeof at === "number" && Number.isFinite(at)) {
        setCachedPageAt((previous) => (previous === null ? at : Math.min(previous, at)));
      }
    };
    const clear = () => setCachedPageAt(null);
    window.addEventListener("erp:offline-page-served", onCachedPage);
    window.addEventListener("erp:offline-read-scope-verified", clear);
    return () => {
      window.removeEventListener("erp:offline-page-served", onCachedPage);
      window.removeEventListener("erp:offline-read-scope-verified", clear);
    };
  }, []);
  return { cachedPageAt, syntheticPreviewReadyCompany };
}

function OfflineDeliveryRecords({
  drawerOpen,
  snapshot,
  t,
}: {
  drawerOpen: boolean;
  snapshot: VisibleQueue;
  t: (key: keyof typeof applicationEnglishTranslations) => string;
}) {
  const { t: mt, tNode: mtNode } = useModuleTranslation(offlineWorkspaceCatalog);
  const legacy = snapshot.legacyCount;
  return (
    <div className="space-y-3 overflow-y-auto flex-1 py-3">
      {OFFLINE_PAGE_READS_ENABLED && drawerOpen && (
        <Suspense fallback={<p role="status">{mt("offline-workspace.loading")}</p>}>
          <OfflinePrepPanel />
        </Suspense>
      )}
      {(OFFLINE_MODE_ENABLED || OFFLINE_POS_CASH_ENABLED) && <OfflineModePanel />}
      {legacy > 0 && (
        <div role="alert" className="border rounded-md p-3 space-y-1" data-testid="offline-legacy-blocked">
          <p className="font-medium text-sm flex items-center gap-2">
            <AlertTriangle className="h-4 w-4" />
            {mtNode("offline-workspace.legacyRecordsBlocked", { legacy })}
          </p>
          <p className="text-xs text-muted-foreground">{mt("offline-workspace.oldBrowserQueuesLack")}</p>
        </div>
      )}
      {!snapshot.scoped && (
        <p role="status" className="text-sm text-muted-foreground">
          {t("offlineDelivery.verifyScope")}
        </p>
      )}
      {snapshot.scoped && snapshot.operations.length === 0 && (
        <p className="text-sm text-muted-foreground">{t("offlineDelivery.noRequests")}</p>
      )}
      {snapshot.scoped &&
        snapshot.operations
          .slice(-30)
          .reverse()
          .map((item) => (
            <div key={item.id} className="border rounded-md p-3 space-y-1" data-testid="offline-durable-record">
              <p className="font-mono text-xs flex items-center gap-2">
                <Clock className="h-3 w-3" /> {item.id.slice(0, 8)} · {item.clientDate}
              </p>
              <p className="text-xs">{operationSummary(item.state)}</p>
            </div>
          ))}
    </div>
  );
}

function shouldShowBanner(isOnline: boolean, cachedPageAt: number | null, drawerOpen: boolean, counts: number[]) {
  return !isOnline || cachedPageAt !== null || drawerOpen || counts.some((count) => count > 0);
}
