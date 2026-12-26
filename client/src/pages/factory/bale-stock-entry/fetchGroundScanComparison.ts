// Extracted from ./groundScanExport.ts
import type { useGroundScanState } from "./useGroundScanState";
import type { GroundScanItem } from "../groundscan/types";
import { groundScanItemsForLocation, rowToScannedBale } from "../groundscan/utils";
import { reconcileGroundScan, type GroundExpectedBale } from "../groundscan/reconciliation";
import { factoryProductionText } from "@/i18n/catalog/factory-production";

export async function fetchGroundScanComparison(
  selectedLocationId: {
    selectedLocationId: ReturnType<typeof useGroundScanState>["selectedLocationId"];
    stockLocations: ReturnType<typeof useGroundScanState>["stockLocations"];
  }["selectedLocationId"]
) {
  // The report must use live verification rows, not a potentially stale UI
  // query or scans previously taken before bales were loaded onto a truck.
  const locationQuery = selectedLocationId !== "all" ? `&locationId=${encodeURIComponent(selectedLocationId)}` : "";
  const [stockResponse, scanResponse] = await Promise.all([
    fetch(`/api/factory/stock-entry/in-stock?groundScan=1${locationQuery}`, { credentials: "include" }),
    fetch(`/api/factory/ground-scan-items?locationId=${encodeURIComponent(selectedLocationId)}`, {
      credentials: "include",
      cache: "no-store",
    }),
  ]);
  if (!stockResponse.ok) throw new Error(factoryProductionText("factory-production.failedToFetchAvailable"));
  if (!scanResponse.ok) throw new Error(factoryProductionText("factory-production.failedToFetchCurrent"));

  const expected: GroundExpectedBale[] = await stockResponse.json();
  const freshScans = groundScanItemsForLocation(
    (await scanResponse.json()) as GroundScanItem[],
    selectedLocationId
  ).map(rowToScannedBale);
  const {
    systemBales,
    scannedBales,
    missingBales,
    extraBales,
    summaryArticles,
    totalSystemWt,
    totalMissingWt,
    totalScannedWt: totalWeight,
  } = reconcileGroundScan(expected, freshScans);
  return {
    systemBales,
    scannedBales,
    missingBales,
    extraBales,
    summaryArticles,
    totalSystemWt,
    totalMissingWt,
    totalWeight,
  };
}
