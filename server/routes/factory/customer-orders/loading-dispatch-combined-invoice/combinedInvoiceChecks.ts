import type { OrderReconciliationResult } from "../../../../services/factory/customer-orders/loading-dispatch-order-reconciliation-data/loadingDispatchOrderReconciliationModel";
import { money, raise, sameIds } from "./loadCombinedInvoicePlanTxHelpers";

export function collectInvoiceIssues(current: OrderReconciliationResult, signed: Record<string, unknown>) {
  const issues = [...current.blockingReasons];
  if (!current.ready || current.fingerprint !== signed.fingerprint) {
    issues.push("The approved all-truck fingerprint no longer matches live physical and financial evidence");
  }
  if (!sameIds(current.includedPostingIds, Array.isArray(signed.postingIds) ? signed.postingIds.map(String) : [])) {
    issues.push("Signed financial posting IDs no longer match the approved order");
  }
  for (const [name, a, b] of [
    ["goods", current.summary.goodsSubtotal, signed.goods],
    ["billable charges", current.summary.billableChargesTotal, signed.billable],
    ["discounts", current.summary.discountTotal, signed.discounts],
    ["customer total", current.summary.customerTotal, signed.total],
  ]) {
    if (!money(a).eq(money(b))) issues.push("Signed " + name + " changed");
  }
  return issues;
}

export function checkDispatchSignature(signed: Record<string, unknown>) {
  if (!signed || !signed.reconciledAt || signed.status !== "DRAFT") {
    raise(
      "COMBINED_INVOICE_RECONCILIATION_REQUIRED",
      "Approve the exact all-truck reconciliation before creating the combined invoice"
    );
  }
}
