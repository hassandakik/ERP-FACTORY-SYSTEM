import type { OtwContainerDetail } from "./loadOtwStockByItemHelpers";
import { plusMoney, toMoney } from "../../lib/money";
import { type Aggressiveness } from "./loadOtwStockByItem";

export function summarizeTransfers(
  oldTransferTotalCount: number,
  sourceLoc: { id: number; name: string }[],
  destLoc: { id: number; name: string }[]
) {
  const oldTransferSummaryOverall =
    oldTransferTotalCount > 0
      ? `${oldTransferTotalCount} previous transfer line(s) found from ${sourceLoc[0].name} to ${destLoc[0].name}.`
      : `No previous transfers found from ${sourceLoc[0].name} to ${destLoc[0].name}.`;
  return oldTransferSummaryOverall;
}

export function appendHistoryReasons(
  oldTransfer: { qty: number; count: number; lastDate: string | null } | undefined,
  reasonParts: string[],
  oldTransferSummary: string,
  otwSummary: string | undefined,
  etaSoon: boolean
) {
  if (oldTransfer) reasonParts.push(oldTransferSummary);
  if (otwSummary) {
    reasonParts.push(otwSummary);
    if (etaSoon) reasonParts.push("OTW arriving soon, reduced suggested qty accordingly");
  }
}

export function appendStockoutReasons(
  destStockoutRisk: boolean,
  reasonParts: string[],
  destLoc: { id: number; name: string }[],
  destQty: number,
  destDays: number
) {
  if (destStockoutRisk) {
    reasonParts.push(`${destLoc[0].name} stock (${destQty}) covers less than ${destDays} days of sales`);
  }
}

export function scoreTransfer(
  oldTransfer: { qty: number; count: number; lastDate: string | null } | undefined,
  destSalesQty: number,
  otwQty: number,
  otwDetails: OtwContainerDetail[] | undefined
) {
  let confidence = 0.55;
  let oldTransferSummary = "No previous transfers found between these locations for this item.";
  if (oldTransfer) {
    oldTransferSummary = `Transferred ${oldTransfer.count} time(s) before, ${oldTransfer.qty.toFixed(0)} total units, last on ${oldTransfer.lastDate}.`;
    if (destSalesQty > 0) {
      confidence += 0.2;
      oldTransferSummary += " Destination sold this item well after previous transfers.";
    } else {
      confidence -= 0.15;
      oldTransferSummary += " Destination sales stayed low after previous transfers.";
    }
  }
  confidence = Math.max(0.1, Math.min(0.95, confidence));

  // ── OTW-aware conservatism: if OTW covering this destination has a very
  // near ETA (<= 7 days out), trust it more and shave a bit more off the
  // suggested qty rather than over-transferring right before it lands.
  let etaSoon = false;
  if (otwQty > 0 && otwDetails) {
    const relevantEtas = otwDetails
      .filter((d) => d.matchType !== "other" && d.eta)
      .map((d) => new Date(d.eta as string).getTime())
      .filter((t) => !Number.isNaN(t));
    if (relevantEtas.length > 0) {
      const soonestEta = Math.min(...relevantEtas);
      const daysToEta = (soonestEta - Date.now()) / (1000 * 60 * 60 * 24);
      etaSoon = daysToEta >= 0 && daysToEta <= 7;
    }
  }
  return { confidence, oldTransferSummary, etaSoon };
}

export function calculateSourceSurplus(
  sourceRate: number,
  sourceProtectionDays: number,
  sourceSalesQty: number,
  sourceQty: number
) {
  const sourceSafetyStock = Math.max(sourceRate * sourceProtectionDays, sourceSalesQty > 0 ? 1 : 0);
  const sourceSurplus = sourceQty - sourceSafetyStock;
  return sourceSurplus;
}

export function resolveQuantities(
  invMap: Map<string, number>,
  fromLocationId: number,
  item: { id: number; name: string; code: string },
  toLocationId: number,
  salesMap: Map<string, number>
) {
  const sourceQty = invMap.get(`${fromLocationId}:${item.id}`) || 0;
  const destQty = invMap.get(`${toLocationId}:${item.id}`) || 0;
  const sourceSalesQty = salesMap.get(`${fromLocationId}:${item.id}`) || 0;
  const destSalesQty = salesMap.get(`${toLocationId}:${item.id}`) || 0;
  return { sourceQty, destQty, sourceSalesQty, destSalesQty };
}

export function resolveOtwCoverage(otwAvailable: boolean) {
  const otwSkippedReason = otwAvailable
    ? "Included Stock OTW from Inventory."
    : "No OTW found for these suggested items.";
  return otwSkippedReason;
}

export function indexInventory(
  invRows: { stockItemId: number; locationId: number; quantity: string }[],
  salesRows: { stockItemId: number; locationId: number | null; quantity: string }[],
  oldTransferRows: {
    stockItemId: number;
    quantity: string;
    voucherDate: string;
    sourceLocationId: number | null;
    destinationLocationId: number;
  }[]
) {
  const invMap = new Map<string, number>();
  for (const r of invRows) {
    invMap.set(`${r.locationId}:${r.stockItemId}`, toMoney(r.quantity).toNumber());
  }
  const salesMap = new Map<string, number>();
  for (const r of salesRows) {
    if (!r.locationId) continue;
    const key = `${r.locationId}:${r.stockItemId}`;
    salesMap.set(key, plusMoney(salesMap.get(key) || 0, r.quantity));
  }
  const oldTransferByItem = new Map<number, { qty: number; count: number; lastDate: string | null }>();
  for (const r of oldTransferRows) {
    const cur = oldTransferByItem.get(r.stockItemId) || { qty: 0, count: 0, lastDate: null };
    cur.qty = plusMoney(cur.qty, r.quantity);
    cur.count += 1;
    if (!cur.lastDate || r.voucherDate > cur.lastDate) cur.lastDate = r.voucherDate;
    oldTransferByItem.set(r.stockItemId, cur);
  }
  return { invMap, salesMap, oldTransferByItem };
}

export function validateLocations(sourceLoc: { id: number; name: string }[], destLoc: { id: number; name: string }[]) {
  if (!sourceLoc[0]) throw new Error("Source location not found for this company");
  if (!destLoc[0]) throw new Error("Destination location not found for this company");
}

export function normalizeTransferCriteria(
  fromLocationId: number,
  toLocationId: number,
  options: { aggressiveness?: Aggressiveness; itemLimit?: number } | undefined
) {
  if (fromLocationId === toLocationId) {
    throw new Error("Source and destination locations must be different");
  }

  const aggressiveness: Aggressiveness = options?.aggressiveness || "normal";
  return aggressiveness;
}
