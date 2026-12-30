// Extracted from ./FactoryLoadingDispatchScanner.tsx to keep that module under the source-size cap.
import { hasRolePermissionIgnoringCase } from "@shared/accessControlV2RolePermissions";
import { type KeyboardEvent, useCallback, useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { useQuery } from "@tanstack/react-query";
import type { CameraScanFeedback } from "@/components/MobileBarcodeScanner";
import { useDateFormat } from "@/contexts/DateFormatContext";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { companyQueryKey } from "@/lib/companyQueryScope";
import {
  PAGE_CHUNK,
  MAX_PENDING,
  scanError,
  type DispatchScan,
  type ScanHistoryResponse,
  type DispatchScanError,
  type Props,
} from "./useFactoryLoadingDispatchScannerStateHelpers";
import { verifiedScanFeedback, type VerifiedDispatchScan } from "./dispatchScanFeedback";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog, factoryLoadingText } from "@/i18n/catalog/factory-loading";
export { PAGE_CHUNK, fmtCount, type Props } from "./useFactoryLoadingDispatchScannerStateHelpers";

export function useFactoryLoadingDispatchScannerState({
  orderId,
  dispatchId,
  companyId,
  status,
  role,
  onChanged,
}: Props) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  const { toast } = useToast();
  const { formatDisplayDateTime } = useDateFormat();
  const baseUrl = "/api/factory/customer-orders/" + orderId + "/loading-dispatches/" + dispatchId;
  const scansUrl = baseUrl + "/scans";
  const scanKey = companyQueryKey(scansUrl, companyId);
  const loadingListKey = companyQueryKey("/api/factory/customer-orders/" + orderId + "/loading-dispatches", companyId);
  const writable = status === "OPEN" && !["view only", "create only"].includes(role.toLowerCase());
  const canCorrect = status === "OPEN" && hasRolePermissionIgnoringCase(role, "company.privileged");

  const inputRef = useRef<HTMLInputElement | null>(null);
  const pendingRef = useRef<string[]>([]);
  const processingRef = useRef(false);
  const [scanText, setScanText] = useState("");
  const [pendingCount, setPendingCount] = useState(0);
  const [feedback, setFeedback] = useState<CameraScanFeedback | null>(null);
  const [filterText, setFilterText] = useState("");
  const [visibleCount, setVisibleCount] = useState(PAGE_CHUNK);
  const [removedVisible, setRemovedVisible] = useState(false);
  const [correction, setCorrection] = useState<DispatchScan | null>(null);
  const [correcting, setCorrecting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [bulkMode, setBulkMode] = useState<"selected" | "all" | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);

  const { data, isLoading, isError, error, refetch } = useQuery<ScanHistoryResponse>({
    queryKey: scanKey,
    queryFn: async () => {
      const res = await fetch(scansUrl, { credentials: "include" });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.message || t("factory-loading.unableToLoadDispatch3"));
      }
      return res.json() as Promise<ScanHistoryResponse>;
    },
    enabled: Boolean(companyId) && orderId > 0 && dispatchId > 0,
    refetchInterval: 5000,
  });

  const scans = useMemo(() => data?.scans ?? [], [data?.scans]);
  const active = useMemo(() => scans.filter((item) => !item.removedAt), [scans]);
  const corrected = useMemo(() => scans.filter((item) => Boolean(item.removedAt)), [scans]);
  const filtered = useMemo(() => {
    const term = filterText.trim().toLocaleLowerCase();
    if (!term) return active;
    return active.filter((item) =>
      [item.baleReference, item.articleCode ?? "", item.productName ?? "", item.scannedByUsername].some((text) =>
        text.toLocaleLowerCase().includes(term)
      )
    );
  }, [active, filterText]);
  const visibleScans = filtered.slice(0, visibleCount);
  const activeSelection = useMemo(
    () => active.map((scan) => String(scan.id)).filter((id) => selectedIds.has(id)),
    [active, selectedIds]
  );
  const allFilteredSelected = filtered.length > 0 && filtered.every((scan) => selectedIds.has(String(scan.id)));
  const toggleSelection = (id: string, checked: boolean) =>
    setSelectedIds((current) => {
      const next = new Set(current);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  const selectAllFiltered = createSelectAllFiltered({ setSelectedIds, filtered });

  const removeBulk = async () => {
    if (!bulkMode || !canCorrect || bulkBusy || pendingCount > 0) return;
    const reason =
      bulkMode === "all"
        ? "Removal of all dispatch scans confirmed by the operator"
        : "Removal of selected dispatch scans confirmed by the operator";
    if (bulkMode === "selected" && !activeSelection.length) return;
    setBulkBusy(true);
    try {
      const response = await apiRequest("POST", scansUrl + "/bulk-remove", {
        reason,
        ...(bulkMode === "all" ? { all: true } : { scanIds: activeSelection }),
      });
      const result: { count: number } = await response.json();
      setBulkMode(null);
      setSelectedIds(new Set<string>());
      void queryClient.invalidateQueries({ queryKey: scanKey });
      void queryClient.invalidateQueries({ queryKey: loadingListKey });
      onChanged();
      toast({
        title: t("factory-loading.scansRemoved", { count: Number(result.count), count2: String(result.count) }),
        description: t("factory-loading.scansRemainInCorrection"),
      });
    } catch (error) {
      toast({
        title: t("factory-loading.unableToRemoveDispatch"),
        description: error instanceof Error ? error.message : t("factory-loading.unknownError"),
        variant: "destructive",
      });
    } finally {
      setBulkBusy(false);
    }
  };

  const flushQueue = useCallback(async () => {
    if (processingRef.current) return;
    processingRef.current = true;
    try {
      while (pendingRef.current.length) {
        const code = pendingRef.current.shift();
        if (code === undefined) break;
        setPendingCount(pendingRef.current.length + 1);
        try {
          const response = await apiRequest("POST", scansUrl, { scanCode: code });
          const item: VerifiedDispatchScan = await response.json();
          setFeedback(verifiedScanFeedback(item, code));
          // Refetch the saved facts; we never count an unconfirmed scan.
          void queryClient.invalidateQueries({ queryKey: scanKey });
          void queryClient.invalidateQueries({ queryKey: loadingListKey });
          onChanged();
        } catch (error) {
          const resolved = scanError(error);
          setFeedback({ type: resolved.type, referenceNumber: code, message: resolved.message });
          if (resolved.type !== "duplicate") {
            toast({
              title: factoryLoadingText("factory-loading.baleNotVerified"),
              description: resolved.message,
              variant: "destructive",
            });
          }
          if ((error as DispatchScanError)?.code === "DISPATCH_NOT_OPEN") {
            pendingRef.current = [];
            onChanged();
          }
        } finally {
          setPendingCount(pendingRef.current.length);
        }
      }
    } finally {
      processingRef.current = false;
      setPendingCount(0);
    }
  }, [scansUrl, scanKey, loadingListKey, onChanged, toast]);

  const submitBarcode = useCallback(
    (code: string) => {
      if (!writable) return;
      const value = code.trim();
      if (!value) return;
      if (value.length > 120) {
        setFeedback({
          type: "error",
          referenceNumber: value.slice(0, 120),
          message: factoryLoadingText("factory-loading.baleBarcodeExceeds120"),
        });
        return;
      }
      if (pendingRef.current.length >= MAX_PENDING) {
        setFeedback({
          type: "warn",
          referenceNumber: value,
          message: factoryLoadingText("factory-loading.scannerQueueFullCheck"),
        });
        return;
      }
      pendingRef.current.push(value);
      setPendingCount(pendingRef.current.length + (processingRef.current ? 1 : 0));
      void flushQueue();
    },
    [writable, flushQueue]
  );

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    const value = scanText;
    setScanText("");
    submitBarcode(value);
    inputRef.current?.focus();
  };

  const removeScan = async () => {
    if (!correction || !canCorrect || correcting) return;
    const reason = "Dispatch scan removal confirmed by the operator";
    setCorrecting(true);
    try {
      await apiRequest("POST", scansUrl + "/" + correction.id + "/remove", { reason });
      setCorrection(null);
      setSelectedIds((previous) => {
        const next = new Set(previous);
        next.delete(String(correction.id));
        return next;
      });
      void queryClient.invalidateQueries({ queryKey: scanKey });
      void queryClient.invalidateQueries({ queryKey: loadingListKey });
      onChanged();
      toast({
        title: t("factory-loading.dispatchScanCorrected"),
        description: t("factory-loading.thePreviousScanStays"),
      });
    } catch (error) {
      toast({
        title: t("factory-loading.unableToCorrectScan"),
        description: error instanceof Error ? error.message : t("factory-loading.unknownError"),
        variant: "destructive",
      });
    } finally {
      setCorrecting(false);
    }
  };
  return {
    active,
    activeSelection,
    allFilteredSelected,
    bulkBusy,
    bulkMode,
    canCorrect,
    corrected,
    correcting,
    correction,
    data,
    error,
    feedback,
    filterText,
    filtered,
    formatDisplayDateTime,
    inputRef,
    isError,
    isLoading,
    onKeyDown,
    pendingCount,
    refetch,
    removeBulk,
    removeScan,
    removedVisible,
    scanText,
    selectAllFiltered,
    selectedIds,
    setBulkMode,
    setCorrection,
    setFilterText,
    setRemovedVisible,
    setScanText,
    setSelectedIds,
    setVisibleCount,
    status,
    submitBarcode,
    toggleSelection,
    visibleCount,
    visibleScans,
    writable,
  };
}

function createSelectAllFiltered({
  setSelectedIds,
  filtered,
}: {
  setSelectedIds: Dispatch<SetStateAction<Set<string>>>;
  filtered: DispatchScan[];
}) {
  return (checked: boolean) =>
    setSelectedIds((current) => {
      const next = new Set(current);
      filtered.forEach((scan) => {
        if (checked) next.add(String(scan.id));
        else next.delete(String(scan.id));
      });
      return next;
    });
}
