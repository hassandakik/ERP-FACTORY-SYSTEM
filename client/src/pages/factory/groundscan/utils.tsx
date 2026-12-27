/**
 * Pure helpers and lookup tables for the GroundScan page.
 *
 * Extracted from GroundScan.tsx during the Phase 4 god-file split.
 */

import { factoryProductionText } from "@/i18n/catalog/factory-production";
import type { GroundScanItem, ScannedBale } from "./types";
import { normalizeGroundScanReference } from "@shared/groundScanReference";

export { normalizeGroundScanReference };

/** Defensive display guard: retain one server row per normalized physical reference. */
export function uniqueGroundScanItems(items: GroundScanItem[]): GroundScanItem[] {
  const byReference = new Map<string, GroundScanItem>();
  for (const item of items) {
    const ref = normalizeGroundScanReference(item.reference_number);
    const previous = byReference.get(ref);
    if (
      !previous ||
      (previous.location_id === null && item.location_id !== null) ||
      (previous.location_id === item.location_id && previous.reference_number !== ref && item.reference_number === ref)
    ) {
      byReference.set(ref, item);
    }
  }
  return [...byReference.values()].map((item) => {
    const reference_number = normalizeGroundScanReference(item.reference_number);
    return reference_number === item.reference_number ? item : { ...item, reference_number };
  });
}

/** Each selector value owns its own scan list, including the NULL/all list. */
export function groundScanItemsForLocation(items: GroundScanItem[], selectedLocationId: string): GroundScanItem[] {
  const locationId = selectedLocationId === "all" ? null : Number(selectedLocationId);
  return uniqueGroundScanItems(items.filter((item) => item.location_id === locationId));
}

export function rowToScannedBale(r: GroundScanItem): ScannedBale {
  return {
    refCode: normalizeGroundScanReference(r.reference_number),
    articleCode: r.article_code || "",
    productName: r.product_name || factoryProductionText("factory-production.unknown"),
    weightKg: parseFloat(r.weight_kg || "0"),
    status: r.status || "",
    isInLoadingOrder: r.is_in_loading_order,
    scannedAt: new Date(r.scanned_at),
    dateBaleProduced: r.date_bale_produced ?? null,
    workerName: r.worker_name ?? null,
  };
}

export interface GroundScanList {
  serverItems: GroundScanItem[];
  scannedBales: ScannedBale[];
  totalWeight: number;
  /** Normalized reference → server row, for O(1) duplicate checks and removal. */
  itemByReference: Map<string, GroundScanItem>;
}

/** Everything the page shows for one server response and selected location. */
export function deriveGroundScanList(items: GroundScanItem[], selectedLocationId: string): GroundScanList {
  const serverItems = groundScanItemsForLocation(items, selectedLocationId);
  const scannedBales = serverItems.map(rowToScannedBale);
  const itemByReference = new Map<string, GroundScanItem>();
  let totalWeight = 0;
  for (let i = 0; i < serverItems.length; i++) {
    itemByReference.set(scannedBales[i].refCode, serverItems[i]);
    totalWeight += scannedBales[i].weightKg;
  }
  return { serverItems, scannedBales, totalWeight, itemByReference };
}

export const STORAGE_KEY = "ground_scan_bales";

export const LOCATION_KEY = "ground_scan_locationId";

export function loadLocalBales(): ScannedBale[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as (Omit<ScannedBale, "scannedAt"> & { scannedAt: string })[];
    return parsed.map((b) => ({ ...b, scannedAt: new Date(b.scannedAt) }));
  } catch {
    return [];
  }
}
