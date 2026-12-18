import {
  summarizeTransfers,
  appendHistoryReasons,
  appendStockoutReasons,
  scoreTransfer,
  calculateSourceSurplus,
  resolveQuantities,
  resolveOtwCoverage,
  indexInventory,
  validateLocations,
  normalizeTransferCriteria,
} from "./transferSuggestionMetrics";

// Extracted from ./stockTransferAnalysis.ts to keep that module under the source-size cap.
import { db } from "../../db";
import { and, desc, eq, gte, inArray, isNull, lte } from "drizzle-orm";
import {
  inventory,
  locations,
  salesItems,
  stockItems,
  stockTransferItems,
  stockTransferVouchers,
  vouchers,
} from "@shared/schema";

import {
  buildOtwSummary,
  loadOtwStockByItem,
  safetyDays,
  type Aggressiveness,
  type StockTransferSuggestionContext,
  type StockTransferSuggestionItem,
} from "./loadOtwStockByItem";

/**
 * Build a fully DB-backed stock-transfer suggestion context between two
 * locations. All quantities/rates come from SQL; nothing here is guessed.
 */
export async function buildStockTransferSuggestionContext(
  companyId: number,
  fromLocationId: number,
  toLocationId: number,
  dateFrom: string,
  dateTo: string,
  options?: { aggressiveness?: Aggressiveness; itemLimit?: number }
): Promise<StockTransferSuggestionContext> {
  const aggressiveness = normalizeTransferCriteria(fromLocationId, toLocationId, options);
  const { destDays, sourceProtectionDays } = safetyDays(aggressiveness);

  const [sourceLoc, destLoc] = await Promise.all([
    db
      .select({ id: locations.id, name: locations.name })
      .from(locations)
      .where(and(eq(locations.id, fromLocationId), eq(locations.companyId, companyId)))
      .limit(1),
    db
      .select({ id: locations.id, name: locations.name })
      .from(locations)
      .where(and(eq(locations.id, toLocationId), eq(locations.companyId, companyId)))
      .limit(1),
  ]);
  validateLocations(sourceLoc, destLoc);

  const days = Math.max(
    1,
    Math.round((new Date(dateTo).getTime() - new Date(dateFrom).getTime()) / (1000 * 60 * 60 * 24)) + 1
  );

  // ── Current inventory at both locations ──────────────────────────────
  const invRows = await db
    .select({
      stockItemId: inventory.stockItemId,
      locationId: inventory.locationId,
      quantity: inventory.quantity,
    })
    .from(inventory)
    .where(and(eq(inventory.companyId, companyId), inArray(inventory.locationId, [fromLocationId, toLocationId])));

  // ── Recent sales by item/location (same source pattern used by POS/location sales reports) ──
  const salesRows = await db
    .select({
      stockItemId: salesItems.stockItemId,
      locationId: vouchers.locationId,
      quantity: salesItems.quantity,
    })
    .from(salesItems)
    .innerJoin(vouchers, eq(salesItems.voucherId, vouchers.id))
    .where(
      and(
        eq(vouchers.companyId, companyId),
        eq(vouchers.voucherType, "Sales"),
        eq(vouchers.optional, false),
        isNull(vouchers.deletedAt),
        inArray(vouchers.locationId, [fromLocationId, toLocationId]),
        gte(vouchers.voucherDate, dateFrom),
        lte(vouchers.voucherDate, dateTo)
      )
    );

  // ── Active stock items for this company (limit to a sane batch) ─────
  const itemLimit = options?.itemLimit ?? 200;
  const items = await db
    .select({ id: stockItems.id, name: stockItems.name, code: stockItems.code })
    .from(stockItems)
    .where(and(eq(stockItems.companyId, companyId), eq(stockItems.active, true), isNull(stockItems.deletedAt)))
    .limit(itemLimit);

  // ── Old transfers between these two exact locations (either direction) ──
  const oldTransferRows = await db
    .select({
      stockItemId: stockTransferItems.stockItemId,
      quantity: stockTransferItems.quantity,
      voucherDate: vouchers.voucherDate,
      sourceLocationId: stockTransferVouchers.sourceLocationId,
      destinationLocationId: stockTransferVouchers.destinationLocationId,
    })
    .from(stockTransferItems)
    .innerJoin(stockTransferVouchers, eq(stockTransferItems.transferId, stockTransferVouchers.id))
    .innerJoin(vouchers, eq(stockTransferVouchers.voucherId, vouchers.id))
    .where(
      and(
        eq(vouchers.companyId, companyId),
        isNull(vouchers.deletedAt),
        eq(stockTransferVouchers.sourceLocationId, fromLocationId),
        eq(stockTransferVouchers.destinationLocationId, toLocationId)
      )
    )
    .orderBy(desc(vouchers.voucherDate));

  // ── Build lookup maps ─────────────────────────────────────────────────
  const { invMap, salesMap, oldTransferByItem } = indexInventory(invRows, salesRows, oldTransferRows);

  // ── Stock OTW (on-the-way) — same data source as client/src/pages/stockotw/StockOTW.tsx ──
  const { otwQtyByItem, otwDetailsByItem } = await loadOtwStockByItem(companyId, toLocationId);
  const otwAvailable = otwDetailsByItem.size > 0;
  const otwSkippedReason = resolveOtwCoverage(otwAvailable);

  const suggestions: StockTransferSuggestionItem[] = [];

  const suggestItem = (item: (typeof items)[number]) => {
    const { sourceQty, destQty, sourceSalesQty, destSalesQty } = resolveQuantities(
      invMap,
      fromLocationId,
      item,
      toLocationId,
      salesMap
    );

    const sourceRate = sourceSalesQty / days;
    const destRate = destSalesQty / days;

    if (sourceQty <= 0) return;

    const sourceSurplus = calculateSourceSurplus(sourceRate, sourceProtectionDays, sourceSalesQty, sourceQty);
    if (sourceSurplus <= 0) return;

    const otwQty: number = otwQtyByItem.get(item.id) || 0;
    const otwDetails = otwDetailsByItem.get(item.id);
    const proposal = suggestedTransfer(
      { qty: sourceQty, rate: sourceRate, surplus: sourceSurplus },
      { qty: destQty, rate: destRate, days: destDays, incoming: otwQty }
    );
    if (!proposal) return;
    const { destDemandHigher, destStockoutRisk } = proposal;

    const oldTransfer = oldTransferByItem.get(item.id);
    const { confidence, oldTransferSummary, etaSoon } = scoreTransfer(oldTransfer, destSalesQty, otwQty, otwDetails);
    const suggestedQty = etaSoon ? Math.floor(proposal.quantity * 0.8) : proposal.quantity;
    if (suggestedQty <= 0) return;

    const otwSummary = buildOtwSummary(otwDetails, destLoc[0].name);

    const reasonParts: string[] = [];
    if (destDemandHigher) {
      reasonParts.push(
        `${item.name} sells faster in ${destLoc[0].name} (${destRate.toFixed(2)}/day) than in ${sourceLoc[0].name} (${sourceRate.toFixed(2)}/day)`
      );
    }
    appendStockoutReasons(destStockoutRisk, reasonParts, destLoc, destQty, destDays);
    reasonParts.push(`${sourceLoc[0].name} has surplus of ${sourceSurplus.toFixed(0)} above its safety stock`);
    appendHistoryReasons(oldTransfer, reasonParts, oldTransferSummary, otwSummary, etaSoon);

    suggestions.push({
      stockItemId: item.id,
      stockItemName: item.name,
      stockItemCode: item.code,
      sourceQty,
      destinationQty: destQty,
      sourceSalesQty,
      destinationSalesQty: destSalesQty,
      sourceSalesRate: Math.round(sourceRate * 100) / 100,
      destinationSalesRate: Math.round(destRate * 100) / 100,
      otwQty,
      otwDetails,
      otwSummary,
      suggestedQty,
      reason: reasonParts.join("; "),
      confidence: Math.round(confidence * 100) / 100,
      previousTransferQty: oldTransfer?.qty || 0,
      previousTransferCount: oldTransfer?.count || 0,
      lastTransferDate: oldTransfer?.lastDate || null,
      oldTransferSummary,
    });
  };
  items.forEach(suggestItem);

  suggestions.sort((a, b) => b.confidence - a.confidence || b.suggestedQty - a.suggestedQty);

  const oldTransferTotalCount = oldTransferRows.length;
  const oldTransferSummaryOverall = summarizeTransfers(oldTransferTotalCount, sourceLoc, destLoc);

  const analysisSummary =
    suggestions.length > 0
      ? `Analyzed ${items.length} active item(s) over ${dateFrom} to ${dateTo} (${days} day(s), ${aggressiveness} mode). Found ${suggestions.length} item(s) worth transferring from ${sourceLoc[0].name} to ${destLoc[0].name}. ${oldTransferSummaryOverall} ${otwSkippedReason}`
      : `Analyzed ${items.length} active item(s) over ${dateFrom} to ${dateTo} (${days} day(s), ${aggressiveness} mode). No items currently qualify for transfer from ${sourceLoc[0].name} to ${destLoc[0].name} (no surplus, or destination demand does not justify a move, or Stock OTW already covers the need). ${oldTransferSummaryOverall} ${otwSkippedReason}`;

  return {
    sourceLocationId: fromLocationId,
    sourceLocationName: sourceLoc[0].name,
    destinationLocationId: toLocationId,
    destinationLocationName: destLoc[0].name,
    dateFrom,
    dateTo,
    days,
    aggressiveness,
    items: suggestions,
    analysisSummary,
    otwAvailable,
    otwSkippedReason,
    oldTransferSummary: oldTransferSummaryOverall,
  };
}

function suggestedTransfer(
  source: { qty: number; rate: number; surplus: number },
  destination: { qty: number; rate: number; days: number; incoming: number }
) {
  const destDemandHigher = destination.rate > source.rate;
  const destStockoutRisk =
    destination.rate > 0 && destination.qty / Math.max(destination.rate, 0.0001) < destination.days;
  if (!destDemandHigher && !destStockoutRisk) return null;
  // Already dispatched stock counts toward the target before another transfer is proposed.
  const need = destination.rate * destination.days - (destination.qty + destination.incoming);
  if (need <= 0) return null;
  const quantity = Math.floor(Math.min(source.surplus, need, source.qty));
  if (quantity <= 0) return null;
  return { destDemandHigher, destStockoutRisk, quantity };
}
