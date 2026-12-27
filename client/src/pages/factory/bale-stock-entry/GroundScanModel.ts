// Extracted from ./GroundScan.tsx: state, queries and handlers for GroundScan.
import { useCallback, useEffect, useRef } from "react";
import { getErrorDetails } from "@shared/errorUtils";
import { apiRequest } from "@/lib/queryClient";
import { normalizeGroundScanReference, STORAGE_KEY } from "../groundscan/utils";
import { useGroundScanState } from "./useGroundScanState";
import { exportGroundScanWorkbook } from "./groundScanExport";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog, factoryProductionText } from "@/i18n/catalog/factory-production";

type GroundScanItemMap = ReturnType<typeof useGroundScanState>["itemByReference"];

// Stable across keystrokes so the memoized table does not re-render while typing.
function useStableRemoveScan(itemByReference: GroundScanItemMap, removeMutate: (id: number) => void) {
  const itemByReferenceRef = useRef(itemByReference);
  useEffect(() => {
    itemByReferenceRef.current = itemByReference;
  }, [itemByReference]);
  return useCallback(
    (refCode: string) => {
      const item = itemByReferenceRef.current.get(refCode);
      if (item) removeMutate(item.id);
    },
    [removeMutate]
  );
}

// The bale fields the ground-scan list stores, read from a reference lookup.
interface ReferenceLookup {
  baleInfo?: {
    articleCode?: string;
    productName?: string;
    weightKg?: string;
    status?: string;
    isInLoadingOrder?: boolean;
  } | null;
  product?: { articleCode?: string; name?: string } | null;
  labelPrint?: { articleCode?: string; approxWeightKg?: string } | null;
}

function baleFieldsFromLookup(data: ReferenceLookup) {
  const { baleInfo, product, labelPrint } = data;
  return {
    articleCode: product?.articleCode || labelPrint?.articleCode || baleInfo?.articleCode || "",
    productName: baleInfo?.productName || product?.name || factoryProductionText("factory-production.unknown"),
    weightKg: parseFloat(baleInfo?.weightKg || labelPrint?.approxWeightKg || "0"),
    status: baleInfo?.status || "",
    isInLoadingOrder: baleInfo?.isInLoadingOrder === true,
  };
}

const discardNotice = () => ({
  title: factoryProductionText("factory-production.localScansDiscarded"),
  description: factoryProductionText("factory-production.yourLocallyStoredScans"),
});

function uploadSummary(inserted: number, skipped: number) {
  const skippedNote =
    skipped > 0 ? factoryProductionText("factory-production.skippedDuplicates", { skipped: String(skipped) }) : "";
  return factoryProductionText("factory-production.balesUploaded", { inserted: String(inserted), value: skippedNote });
}

/** Saves a looked-up bale as found on the ground at the chosen location. */
async function recordGroundScan(
  referenceNumber: string,
  locationId: string,
  lookup: Parameters<typeof baleFieldsFromLookup>[0]
) {
  const bale = baleFieldsFromLookup(lookup);
  await apiRequest("POST", "/api/factory/ground-scan-items", { locationId, referenceNumber, ...bale });
  return bale;
}

export function useGroundScanModel() {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  const {
    clearMutation,
    exporting,
    hasMigrationData,
    invalidate,
    isLoading,
    itemByReference,
    localBales,
    removeMutation,
    scanError,
    scanInput,
    scanRef,
    scannedBales,
    scanning,
    selectedLocationId,
    serverItems,
    setExporting,
    setLocalBales,
    setScanError,
    setScanInput,
    setScanning,
    setSelectedLocationId,
    setUploading,
    stockLocations,
    toast,
    totalWeight,
    uploading,
  } = useGroundScanState();

  const scanInFlight = useRef(false);

  function showDuplicate(value: string) {
    const message = t("factory-production.thisBaleHasAlready", { value: String(value) });
    setScanError(message);
    setScanInput("");
    toast({ title: t("factory-production.duplicateScan"), description: message, variant: "destructive" });
    setTimeout(() => scanRef.current?.focus(), 50);
  }

  async function handleScan(code = scanInput) {
    const value = normalizeGroundScanReference(code);
    const matchesScanInFlight = () => !value || scanInFlight.current;
    if (matchesScanInFlight()) return;
    if (itemByReference.has(value)) {
      showDuplicate(value);
      return;
    }

    scanInFlight.current = true;
    setScanError("");
    setScanning(true);

    try {
      const res = await fetch(`/api/lookup/reference/${encodeURIComponent(value)}`, { credentials: "include" });

      if (!res.ok) {
        if (res.status === 404) {
          setScanError(t("factory-production.notFound", { value: String(value) }));
          toast({
            title: t("factory-production.baleNotFound"),
            description: t("factory-production.noBaleWithRef", { value: String(value) }),
            variant: "destructive",
          });
        } else {
          setScanError(t("factory-production.lookupFailedTryAgain"));
        }
        setScanInput("");
        return;
      }

      const { productName, status } = await recordGroundScan(value, selectedLocationId, await res.json());
      // apiRequest rejects HTTP errors before returning; handle 409/4xx in the
      // catch below instead of treating every business rejection as a network fault.
      setScanInput("");
      setScanError("");
      toast({ title: t("factory-production.baleScanned"), description: `${productName} — ${status}` });
      await invalidate();
    } catch (error) {
      const details = getErrorDetails(error);
      const matchesDetails500 = () => details.status && details.status < 500;
      if (details.status === 409) {
        showDuplicate(value);
        await invalidate();
      } else if (matchesDetails500()) {
        // Show actual validation/permission errors returned by the server.
        const resolveScanDetailsMessageRejected = () =>
          setScanError(details.message || t("factory-production.scanRejectedHttp", { status: String(details.status) }));
        resolveScanDetailsMessageRejected();
        toast({ title: t("factory-production.scanRejected"), description: details.message, variant: "destructive" });
      } else if (details.status) {
        setScanError(t("factory-production.serverErrorHttpRetry", { status: String(details.status) }));
      } else {
        setScanError(t("factory-production.connectionProblemCheckThe"));
      }
    } finally {
      scanInFlight.current = false;
      setScanning(false);
      setTimeout(() => scanRef.current?.focus(), 50);
    }
  }
  const removeScan = useStableRemoveScan(itemByReference, removeMutation.mutate);

  async function handleMigrateUpload() {
    if (localBales.length === 0) return;
    setUploading(true);
    try {
      const res = await apiRequest("POST", "/api/factory/ground-scan-items/bulk", {
        locationId: selectedLocationId,
        items: localBales,
      });
      const { inserted, skipped } = await res.json();
      localStorage.removeItem(STORAGE_KEY);
      setLocalBales([]);
      void invalidate();
      toast({
        title: t("factory-production.uploadComplete"),
        description: uploadSummary(inserted, skipped),
      });
    } catch (e) {
      toast({
        title: t("factory-production.uploadFailed"),
        description: getErrorDetails(e).message,
        variant: "destructive",
      });
    } finally {
      setUploading(false);
    }
  }

  function handleMigrateDiscard() {
    localStorage.removeItem(STORAGE_KEY);
    setLocalBales([]);
    toast(discardNotice());
  }

  async function exportExcel() {
    if (scannedBales.length === 0) return;
    setExporting(true);
    try {
      return await exportGroundScanWorkbook({ selectedLocationId, stockLocations });
    } catch (err) {
      toast({
        title: t("factory-production.exportFailed"),
        description: getErrorDetails(err).message,
        variant: "destructive",
      });
    } finally {
      setExporting(false);
    }
  }

  return {
    clearMutation,
    exporting,
    hasMigrationData,
    isLoading,
    localBales,
    removeMutation,
    removeScan,
    scanError,
    scanInput,
    scanRef,
    scannedBales,
    scanning,
    selectedLocationId,
    serverItems,
    setScanError,
    setScanInput,
    setSelectedLocationId,
    stockLocations,
    totalWeight,
    uploading,
    handleScan,
    handleMigrateUpload,
    handleMigrateDiscard,
    exportExcel,
  };
}

export type GroundScanModel = ReturnType<typeof useGroundScanModel>;
