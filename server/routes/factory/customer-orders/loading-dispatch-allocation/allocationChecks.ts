import type {
  Source,
  Loaded,
  parsePlan,
} from "../../../../services/factory/customer-orders/loading-dispatch-allocation/loadingDispatchAllocationRoutesParsePlan";
import {
  fail,
  num,
} from "../../../../services/factory/customer-orders/loading-dispatch-allocation/loadingDispatchAllocationRoutesParsePlan";
import { buildOverview } from "./loadingDispatchAllocationRoutesBuildOverview";
import { defined } from "@shared/defined";

export function indexSelfScans(
  selfScans: Source["scans"],
  loadedById: Map<number, Loaded>,
  requested: Map<string, number>,
  otherOccupied: Map<number, { dispatchId: string; dispatchNumber: number } | null>,
  chosen: Set<number>
) {
  for (const scan of selfScans) {
    const b = loadedById.get(num(scan.baleId));
    if (!b)
      fail(409, "LOADING_CHANGED", "A scanned bale was removed from the loading. Correct the scan before planning.");
    if ((requested.get(b.articleCode) ?? 0) === 0)
      fail(409, "TARGET_BELOW_SCANS", "Keep a target for " + b.articleCode + "; this truck already has verified bales");
    const conflict = otherOccupied.get(b.baleId);
    if (conflict)
      fail(
        409,
        "WRONG_TRIP_SCAN",
        "Bale " +
          b.baleReference +
          " was scanned here but reserved for Dispatch #" +
          conflict.dispatchNumber +
          ". Correct the other trip's plan before assigning it."
      );
    chosen.add(b.baleId);
  }

  const countSelected = () => {
    const m = new Map<string, number>();
    for (const id of chosen) {
      const article = defined(loadedById.get(id), "chosen loaded bale").articleCode;
      m.set(article, (m.get(article) ?? 0) + 1);
    }
    return m;
  };
  const counts = countSelected();
  for (const [article, count] of counts)
    if (count > (requested.get(article) ?? 0))
      fail(
        409,
        "TARGET_BELOW_SELECTED",
        "Article " + article + " has " + count + " selected/scanned bale references, above the target"
      );
  return counts;
}

export function requireLoadedBale(
  bale: Loaded | undefined,
  baleId: number,
  otherOccupied: Map<number, { dispatchId: string; dispatchNumber: number } | null>
): asserts bale is Loaded {
  if (!bale) fail(409, "BALE_NOT_LOADED", "Bale #" + baleId + " is not currently in this loading");
  const conflict = otherOccupied.get(baleId);
  if (conflict)
    fail(
      409,
      "BALE_ALREADY_ASSIGNED",
      "Bale " + bale.baleReference + " belongs to Dispatch #" + conflict?.dispatchNumber
    );
}

export function validateOrder(s: Source, dispatchId: number, orderId: number, plan: ReturnType<typeof parsePlan>) {
  if (s.order.deletedAt || s.order.status === "CANCELLED")
    fail(409, "LOADING_INACTIVE", "Cannot allocate a deleted or cancelled loading");
  if (s.trip.status !== "OPEN") fail(409, "DISPATCH_NOT_OPEN", "Only open truck trips can be allocated");
  const overview = buildOverview(s, dispatchId, orderId);
  const loadedById = new Map(s.loaded.map((b) => [b.baleId, b]));
  const requested = new Map(plan.lines.map((line) => [line.articleCode, line.expectedQty]));
  const otherOccupied = new Map(
    overview.candidates.filter((b) => b.assignedElsewhere).map((b) => [b.baleId, b.assignedElsewhere])
  );
  for (const line of plan.lines) {
    const available = overview.articles.find((row) => row.articleCode === line.articleCode);
    if (!available) fail(409, "ARTICLE_NOT_LOADED", "Article " + line.articleCode + " has no bales in this loading");
    if (line.expectedQty > available.availableQty) {
      fail(
        409,
        "ARTICLE_OVERALLOCATED",
        "Article " +
          line.articleCode +
          " has only " +
          available.availableQty +
          " bales available after other trucks' reservations and scans"
      );
    }
  }
  return { overview, loadedById, requested, otherOccupied };
}
