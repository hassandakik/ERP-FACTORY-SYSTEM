// Extracted from ./FactoryDispatchBatchScan.tsx to keep that module under the source-size cap.
import { formatNumber } from "@/lib/format";
import { visibleTabInterval } from "@/lib/queryPolicies";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
  type RefObject,
} from "react";
import { useLocation, useRoute } from "wouter";
import { MobileBarcodeScanner } from "@/components/MobileBarcodeScanner";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient, getAppDate } from "@/lib/queryClient";
import { OFFLINE_MODE_ENABLED } from "@/lib/featureFlags";
import { isKnownOffline } from "@/lib/offline/connectivityState";
import { queueFactoryBrowserScan, assertFactoryScansConfirmed } from "@/lib/offline/factoryBrowserScanCapture";
import { ScanLine } from "lucide-react";
import type { BatchDetail, AuditScan } from "./useFactoryDispatchBatchScanStateTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog, factoryLoadingText } from "@/i18n/catalog/factory-loading";
import { saveErrorToast } from "@/lib/saveErrorToast";

const NO_SCANS: AuditScan[] = [];

/**
 * The ride's live scans, their totals and the proforma progress, derived once
 * per server response rather than on every keystroke in the scan field.
 */
export function deriveDispatchRideScanView(auditScans: AuditScan[], rideId: number | null, batchData?: BatchDetail) {
  const rideScans = auditScans.filter((s) => s.truckRideId === rideId && !s.removedAt);
  const totalWeight = rideScans.reduce((s, sc) => s + parseFloat(sc.weightKg || "0"), 0);
  const totalAmount = rideScans.reduce((s, sc) => s + parseFloat(sc.amount || "0"), 0);
  const scannedByArticle = new Map<string, number | string>();
  for (const at of batchData?.articleTotals || []) {
    if (!scannedByArticle.has(at.articleCode)) scannedByArticle.set(at.articleCode, at.scannedQty);
  }
  const proformaProgress = (batchData?.proformaLines || []).map((pl) => {
    const scanned = parseInt(String(scannedByArticle.get(pl.articleCode) || 0));
    return {
      articleCode: pl.articleCode,
      productName: pl.productName,
      proformaQty: pl.quantity,
      scannedQty: scanned,
      remaining: pl.quantity - scanned,
      isOver: scanned > pl.quantity,
    };
  });
  return { rideScans, totalWeight, totalAmount, proformaProgress };
}

type ScanFlash = "success" | "error" | "warn";

/** Shows scan feedback for 2.2 seconds; the timer is cleared on unmount. */
function useScanFlash() {
  const [flash, setFlash] = useState<ScanFlash | null>(null);
  const [flashMsg, setFlashMsg] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const flashFeedback = useCallback((type: ScanFlash, msg: string) => {
    setFlash(type);
    setFlashMsg(msg);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setFlash(null), 2200);
  }, []);
  return { flash, flashMsg, flashFeedback };
}

export function useFactoryDispatchBatchScanState() {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  const [, navigate] = useLocation();
  const [, params] = useRoute("/factory/dispatch-batches/:batchId/rides/:rideId/scan");
  const batchId = params?.batchId ? parseInt(params.batchId) : null;
  const rideId = params?.rideId ? parseInt(params.rideId) : null;
  const { toast } = useToast();

  const scanRef = useRef<HTMLInputElement>(null);
  const [scanInput, setScanInput] = useState("");
  const { flash, flashMsg, flashFeedback } = useScanFlash();
  const [dispatchOpen, setDispatchOpen] = useState(false);
  const [removeScanId, setRemoveScanId] = useState<number | null>(null);

  const { batchData, batchLoading, auditScans } = useDispatchBatchScanQueries(batchId);

  const { rideScans, totalWeight, totalAmount, proformaProgress } = useMemo(
    () => deriveDispatchRideScanView(auditScans, rideId, batchData),
    [auditScans, rideId, batchData]
  );
  const thisRide = batchData?.rides.find((r) => r.id === rideId);
  const batch = batchData?.batch;
  const isDispatched = thisRide?.status === "DISPATCHED";
  const isCancelled = thisRide?.status === "CANCELLED";
  const canScan = !isDispatched && !isCancelled && batch?.status !== "INVOICED" && batch?.status !== "CANCELLED";

  useEffect(() => {
    if (canScan && scanRef.current) scanRef.current.focus();
  }, [canScan, rideScans.length]);

  const scanMutation = useMutation({
    networkMode: OFFLINE_MODE_ENABLED ? "always" : "online",
    mutationFn: async (barcode: string) => {
      if (OFFLINE_MODE_ENABLED && isKnownOffline()) {
        const fingerprint = batchData?.offlineScanFingerprints?.[String(rideId)];
        if (!batchId || !rideId || !batch?.companyId || !thisRide || !canScan || !fingerprint) {
          throw new Error(t("factory-loading.prepareThisTruckRide"));
        }
        await queueFactoryBrowserScan({
          scanType: "dispatch",
          companyId: batch.companyId,
          businessDate: getAppDate(),
          batchId,
          rideId,
          referenceNumber: barcode.trim(),
          dispatchFingerprint: fingerprint,
        });
      }
      const res = await apiRequest("POST", `/api/factory/dispatch-truck-rides/${rideId}/scan-bale`, { barcode });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message);
      return data;
    },
    onSuccess: (data) => {
      setScanInput("");
      void queryClient.invalidateQueries({ queryKey: [`/api/factory/dispatch-batches/${batchId}/audit`] });
      void queryClient.invalidateQueries({ queryKey: [`/api/factory/dispatch-batches/${batchId}`] });
      if (data.overageWarning) {
        flashFeedback("warn", `⚠ ${data.message}`);
      } else {
        flashFeedback(
          "success",
          t("factory-loading.kg7", {
            referenceNumber: String(data.bale?.referenceNumber),
            articleCode: String(data.bale?.articleCode),
            weightKg: String(formatNumber(data.bale?.weightKg)),
          })
        );
      }
      setTimeout(() => scanRef.current?.focus(), 40);
    },
    onError: createScanOnError({ setScanInput, flashFeedback, t, scanRef }),
  });

  const removeMutation = useMutation({
    mutationFn: async (scanId: number) => {
      const res = await apiRequest("DELETE", `/api/factory/dispatch-bale-scans/${scanId}`, {});
      return res.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [`/api/factory/dispatch-batches/${batchId}/audit`] });
      void queryClient.invalidateQueries({ queryKey: [`/api/factory/dispatch-batches/${batchId}`] });
      toast({ title: t("factory-loading.baleRemoved"), description: t("factory-loading.baleReturnedToIn") });
      setRemoveScanId(null);
      setTimeout(() => scanRef.current?.focus(), 40);
    },
    onError: (err) => {
      saveErrorToast(toast, { title: t("factory-loading.removeFailed") })(err);
      setRemoveScanId(null);
    },
  });

  const dispatchMutation = useMutation({
    networkMode: OFFLINE_MODE_ENABLED ? "always" : "online",
    mutationFn: async () => {
      if (OFFLINE_MODE_ENABLED) await assertFactoryScansConfirmed();
      const res = await apiRequest("POST", `/api/factory/dispatch-truck-rides/${rideId}/dispatch`, {});
      return res.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [`/api/factory/dispatch-batches/${batchId}`] });
      void queryClient.invalidateQueries({ queryKey: [`/api/factory/dispatch-batches/${batchId}/audit`] });
      toast({ title: t("factory-loading.truckDispatched"), description: t("factory-loading.rideIsNowMarked") });
      setDispatchOpen(false);
      navigate(`/factory/dispatch-batches/${batchId}`);
    },
    onError: (err) => {
      saveErrorToast(toast, { title: t("factory-loading.updateFailed") })(err);
      setDispatchOpen(false);
    },
  });

  function handleScanKey(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter" && scanInput.trim() && canScan && !scanMutation.isPending) {
      scanMutation.mutate(scanInput.trim());
    }
  }
  return {
    batch,
    batchData,
    batchId,
    batchLoading,
    canScan,
    dispatchMutation,
    dispatchOpen,
    flash,
    flashMsg,
    handleScanKey,
    isCancelled,
    isDispatched,
    navigate,
    proformaProgress,
    removeMutation,
    removeScanId,
    rideScans,
    scanInput,
    scanMutation,
    scanRef,
    setDispatchOpen,
    setRemoveScanId,
    setScanInput,
    thisRide,
    totalAmount,
    totalWeight,
  };
}

export function FactoryDispatchBatchScanSection({
  handleScanKey,
  scanInput,
  scanMutation,
  scanRef,
  setScanInput,
}: Pick<
  ReturnType<typeof useFactoryDispatchBatchScanState>,
  "handleScanKey" | "scanInput" | "scanMutation" | "scanRef" | "setScanInput"
>) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <div className="flex min-w-0 items-center gap-2">
      <div className="relative min-w-0 flex-1">
        <ScanLine className="absolute start-3 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
        <Input
          ref={scanRef}
          value={scanInput}
          onChange={(e) => setScanInput(e.target.value)}
          onKeyDown={handleScanKey}
          placeholder={t("factory-loading.scanBarcodeOrType")}
          className="h-12 min-w-0 ps-10 font-mono text-base"
          disabled={scanMutation.isPending}
          autoFocus
          data-testid="input-scan-barcode"
        />
        {scanMutation.isPending && (
          <span className="absolute end-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground animate-pulse">
            {t("factory-loading.scanning")}
          </span>
        )}
      </div>
      <MobileBarcodeScanner
        onScan={(code) => scanMutation.mutate(code)}
        disabled={scanMutation.isPending}
        className="h-12 w-12 shrink-0"
      />
    </div>
  );
}

function useDispatchBatchScanQueries(batchId: number | null) {
  const { data: batchData, isLoading: batchLoading } = useQuery<BatchDetail>({
    queryKey: [`/api/factory/dispatch-batches/${batchId}`],
    queryFn: async () => {
      const res = await fetch(`/api/factory/dispatch-batches/${batchId}`, { credentials: "include" });
      if (!res.ok) throw new Error((await res.json()).message);
      return res.json();
    },
    enabled: !!batchId,
    refetchInterval: visibleTabInterval(15_000),
  });

  const { data: auditScans = NO_SCANS } = useQuery<AuditScan[]>({
    queryKey: [`/api/factory/dispatch-batches/${batchId}/audit`],
    queryFn: async () => {
      const res = await fetch(`/api/factory/dispatch-batches/${batchId}/audit`, { credentials: "include" });
      if (!res.ok) throw new Error((await res.json()).message);
      return res.json();
    },
    enabled: !!batchId,
    refetchInterval: visibleTabInterval(10_000),
  });

  return { batchData, batchLoading, auditScans };
}

function createScanOnError({
  setScanInput,
  flashFeedback,
  t,
  scanRef,
}: {
  setScanInput: Dispatch<SetStateAction<string>>;
  flashFeedback: ReturnType<typeof useScanFlash>["flashFeedback"];
  t: typeof factoryLoadingText;
  scanRef: RefObject<HTMLInputElement | null>;
}) {
  return (err: Error) => {
    setScanInput("");
    if (err.name === "OfflineQueued") flashFeedback("warn", t("factory-loading.savedOfflinePendingTruck"));
    else flashFeedback("error", err.message);
    setTimeout(() => scanRef.current?.focus(), 40);
  };
}
