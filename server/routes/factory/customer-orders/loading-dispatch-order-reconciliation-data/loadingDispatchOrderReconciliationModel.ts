/**
 * Phase 7 — deterministic order-wide reconciliation.
 * No expected bale allocations per truck: physically signed scans are evidence.
 * This pure builder refuses mismatched goods, unexpected/duplicate barcodes,
 * missing order bales, unposted trips, and incorrect signed financial snapshots.
 */
import { createHash } from "node:crypto";
import { sumMoney } from "../../../../lib/money";
import {
  initializeOrderReview,
  indexPhysicalDispatches,
  checkScannedBales,
  checkFinancialPosting,
  indexSignedBales,
  compareSignedScans,
  checkGoodsSubtotal,
  addPurchaseOrderWarning,
  safeMoney,
  amount,
} from "./dispatchReconciliationEvidence";
import type {
  OrderFinancialTripEvidence,
  OrderReconciliationInput,
  OrderReconciliationResult,
  OrderReconciliationTrip,
} from "./dispatchReconciliationEvidence";
export type {
  FinancialTripStatus,
  OrderFinancialTripEvidence,
  OrderReconciliationInput,
  OrderReconciliationResult,
  OrderReconciliationTrip,
} from "./dispatchReconciliationEvidence";
export { OrderReconciliationError } from "./dispatchReconciliationEvidence";
export function calculateOrderDispatchReconciliation(input: OrderReconciliationInput): OrderReconciliationResult {
  const { issues, warnings } = initializeOrderReview(input);
  const { tripMap, loaded } = indexPhysicalDispatches(input, issues);
  const { scanned, duplicateScans, unexpectedScans } = checkScannedBales(input, loaded, tripMap, issues);
  const missingBales = input.loaded.filter((b) => !scanned.has(b.baleId)).sort((a, b) => a.baleId - b.baleId);
  if (missingBales.length)
    issues.add("Remove or resolve unshipped Pending Loading bales before approving the final order");
  if (scanned.size === 0) issues.add("No physically scanned bales on any trip");
  const financialMap = new Map<string, OrderFinancialTripEvidence>();
  for (const f of input.financials) {
    const matchesFinancialHasDispatchId = () => financialMap.has(f.dispatchId) || !tripMap.has(f.dispatchId);
    if (matchesFinancialHasDispatchId())
      issues.add("Unexpected or repeated financial trip record");
    financialMap.set(f.dispatchId, f);
  }
  const postingIds: string[] = [];
  const tr: OrderReconciliationTrip[] = [];
  const billedBaleIds = new Set<number>();
  for (const trip of input.trips) {
    const f = financialMap.get(trip.id);
    const scansForTrip = input.scans.filter((s) => s.dispatchId === trip.id);
    checkFinancialPosting(f, issues);
    const { financialBales, signedMap } = indexSignedBales(f, postingIds, issues, billedBaleIds, scansForTrip);
    compareSignedScans(scansForTrip, signedMap, loaded, issues);
    checkGoodsSubtotal(f, financialBales, issues);
    const resolveErpPoFileStatus = () => f?.exportedAt ? "GENERATED_NOT_CONFIRMED_IMPORTED" : "NOT_GENERATED";
    const resolveFinancialStatus = () => f?.status ?? "MISSING";
    const resolveFinancialId = () => f?.financialId ?? null;
    const resolvePostingId = () => f?.postingId ?? null;
    tr.push({
      dispatchId: trip.id,
      dispatchNumber: trip.dispatchNumber,
      physicalStatus: trip.status,
      financialStatus: resolveFinancialStatus(),
      financialId: resolveFinancialId(),
      postingId: resolvePostingId(),
      revision: f?.revision ?? 0,
      physicallyScannedBales: scansForTrip.length,
      postedBales: financialBales.length,
      goodsSubtotal: f?.goodsSubtotal ?? "0.00",
      billableChargesTotal: f?.billableChargesTotal ?? "0.00",
      discountTotal: f?.discountTotal ?? "0.00",
      customerTotal: f?.customerTotal ?? "0.00",
      erpPoFileStatus: resolveErpPoFileStatus(),
      exportedPoNumber: f?.exportedPoNumber ?? null,
    });
  }
  if (billedBaleIds.size !== scanned.size) issues.add("Signed financial coverage differs from physical truck scans");
  if (new Set(postingIds).size !== postingIds.length)
    issues.add("The same financial posting was assigned to multiple trips");
  const goodsSubtotal = sumMoney(tr.map((t) => safeMoney(t.goodsSubtotal))).toFixed(2);
  const billableChargesTotal = sumMoney(tr.map((t) => safeMoney(t.billableChargesTotal))).toFixed(2);
  const discountTotal = sumMoney(tr.map((t) => safeMoney(t.discountTotal))).toFixed(2);
  const customerTotal = sumMoney(tr.map((t) => safeMoney(t.customerTotal))).toFixed(2);
  const orderChargesTotal = sumMoney(input.orderCharges.map((c) => safeMoney(c.amount))).toFixed(2);
  if (input.orderCharges.some((c) => amount(c.amount).gt(0))) {
    warnings.push(
      "This loading has separate order-level charges. Phase 8 must classify them once and prevent duplicate customer billing; they are NOT included in signed trip totals."
    );
  }
  addPurchaseOrderWarning(tr, warnings);
  const includedPostingIds = postingIds.slice().sort((a, b) => Number(a) - Number(b));
  const fingerprint = createHash("sha256")
    .update(
      JSON.stringify({
        version: 1,
        companyId: input.companyId,
        orderId: input.orderId,
        status: input.status,
        loaded: [...input.loaded].sort((a, b) => a.baleId - b.baleId),
        scans: [...input.scans].sort((a, b) => a.scanId.localeCompare(b.scanId)),
        trips: [...input.trips].sort((a, b) => a.id.localeCompare(b.id)),
        // ERP PO file generation is independent and can occur after the Factory
        // order is signed. Exclude export metadata from the approval fingerprint.
        financials: [...input.financials]
          .sort((a, b) => a.dispatchId.localeCompare(b.dispatchId))
          .map((f) => ({
            ...f,
            exportedPoNumber: null,
            exportedAt: null,
            financialBales: [...f.financialBales].sort((a, b) => a.baleId - b.baleId),
          })),
        orderCharges: input.orderCharges.slice().sort((a, b) => a.id - b.id),
      })
    )
    .digest("hex");
  return {
    fingerprint,
    ready: issues.size === 0,
    blockingReasons: [...issues],
    summary: {
      originalLoadedBales: input.loaded.length,
      physicallyScannedBales: input.scans.length,
      signedFinancialBales: [...input.financials].reduce((n, f) => n + f.financialBales.length, 0),
      unshippedBales: missingBales.length,
      unexpectedScans: unexpectedScans.length,
      duplicateScans: duplicateScans.length,
      goodsSubtotal,
      billableChargesTotal,
      discountTotal,
      customerTotal,
      existingOrderChargeTotal: orderChargesTotal,
      tripCount: input.trips.length,
      postedTrips: tr.filter((t) => t.financialStatus === "POSTED" || t.financialStatus === "CONSOLIDATED").length,
      openTrips: tr.filter((t) => t.physicalStatus !== "CLOSED").length,
    },
    missingBales,
    unexpectedScans,
    duplicateScans,
    trips: tr,
    includedPostingIds,
    warnings,
  };
}
