import { and, eq } from "drizzle-orm";
import type { DbTransaction } from "../../../db";
import { customerLedgerAccountTx } from "../../accounting/perpetualInventory/factoryInvoice";

import { postFactoryVoucherTx } from "../factory-voucher-posting/factoryVoucherPosting";
import { customerOrderCharges } from "@shared/schema";
import {
  loadCombinedInvoicePlanTx,
  money,
  numberId,
  raise,
  type CombinedInvoiceScope,
} from "../../../routes/factory/customer-orders/loading-dispatch-combined-invoice/loadCombinedInvoicePlanTx";
import { type CombinedInvoiceFinalResult } from "../../../routes/factory/customer-orders/loading-dispatch-combined-invoice/loadingDispatchCombinedInvoiceServiceHelpers";
import { defined } from "@shared/defined";

type Snapshot = Record<string, unknown>;
type Plan = Awaited<ReturnType<typeof loadCombinedInvoicePlanTx>>["plan"];
export function replayInvoice(
  order: Snapshot,
  consolidation: Snapshot,
  expectedFingerprint: string,
  s: CombinedInvoiceScope
): CombinedInvoiceFinalResult {
  if (
    !order.invoiceNumber ||
    order.status !== "FINALIZED" ||
    order.invoiceNumber !== consolidation.invoiceNumber ||
    consolidation.fingerprint !== expectedFingerprint ||
    !consolidation.details ||
    typeof consolidation.details !== "object"
  ) {
    raise(
      "COMBINED_INVOICE_REPLAY_CONFLICT",
      "Existing invoice and signed consolidation do not match; accounting review required"
    );
  }
  const detail = consolidation.details as Record<string, unknown>;
  return {
    invoiceNumber: String(consolidation.invoiceNumber),
    invoiceTotal: String(detail.finalInvoiceTotal),
    orderId: s.orderId,
    goodsSubtotal: String(detail.goodsSubtotal),
    voucherIds: Array.isArray(detail.voucherIds) ? detail.voucherIds.map(numberId) : [],
    includedPostingIds: Array.isArray(detail.includedPostingIds) ? detail.includedPostingIds.map(String) : [],
    tripCount: Number(detail.tripCount),
    replayed: true,
  };
}

export function checkSignedDraft(consolidation: Snapshot | undefined, expectedFingerprint: string) {
  if (
    !consolidation ||
    consolidation.status !== "DRAFT" ||
    !consolidation.fingerprint ||
    consolidation.fingerprint !== expectedFingerprint
  ) {
    raise("COMBINED_INVOICE_RECONCILIATION_CHANGED", "Reconcile and approve all truck trips again before invoicing");
  }
}
export function checkPostingPlan(plan: Plan, expectedFingerprint: string, s: CombinedInvoiceScope) {
  if (!plan.ready) raise("COMBINED_INVOICE_BLOCKED", plan.blockingReasons.join("; "));
  if (plan.fingerprint !== expectedFingerprint)
    raise("COMBINED_INVOICE_SOURCE_CHANGED", "Financial source changed since preview");
  if (
    s.postingDate.length !== 10 ||
    !/^\d{4}-\d{2}-\d{2}$/.test(s.postingDate) ||
    Number.isNaN(Date.parse(s.postingDate + "T00:00:00Z"))
  ) {
    raise("COMBINED_INVOICE_DATE_INVALID", "Select a valid invoice posting date", 400);
  }
}
export async function reconcileOriginalCharges(
  tx: DbTransaction,
  plan: Plan,
  s: CombinedInvoiceScope,
  customerId: number
) {
  // Original charges may already be posted as pre-invoice charges; do not post
  // them again. Missing ones get exactly one engine source identity per charge.
  // The final invoice must preserve ALL original charge voucher identities,
  // not only vouchers created during Phase 8. Pre-posted charge vouchers are
  // part of the same immutable combined invoice and must be guarded too.
  const originalChargesVoucherIds: number[] = plan.originalCharges.flatMap((c) =>
    money(c.amount).gt(0) && c.alreadyPosted && c.voucherId !== null ? [c.voucherId] : []
  );
  if (new Set(originalChargesVoucherIds).size !== originalChargesVoucherIds.length) {
    raise(
      "COMBINED_INVOICE_DUPLICATE_ORIGINAL_CHARGE_VOUCHER",
      "Multiple original loading charges reference the same existing voucher; manual accounting reconciliation required"
    );
  }
  if (plan.originalCharges.some((c) => money(c.amount).gt(0) && !c.alreadyPosted)) {
    const customerLedger = await customerLedgerAccountTx(tx, s.companyId, customerId);
    for (const c of plan.originalCharges) {
      if (money(c.amount).isZero() || c.alreadyPosted) continue;
      const { voucher } = await postFactoryVoucherTx(tx, {
        companyId: s.companyId,
        voucherNumber: `FDOC-${s.companyId}-${s.orderId}-${c.id}`,
        voucherDate: s.postingDate,
        description: `Original order charge: ${c.name}, consolidated loading ${s.orderId}`,
        source: {
          sourceType: "factory-dispatch-order-charge",
          sourceId: `${s.companyId}:${s.orderId}:${c.id}`,
          phase: "invoice",
        },
        actor: { userId: s.userId, username: s.username },
        lines: [
          { ledgerAccountId: customerLedger, customerId, debit: money(c.amount), narration: c.name },
          {
            ledgerAccountId: defined(c.ledgerAccountId, "charge ledger account"),
            credit: money(c.amount),
            narration: c.name,
          },
        ],
      });
      originalChargesVoucherIds.push(voucher.id);
      await tx
        .update(customerOrderCharges)
        .set({ voucherId: voucher.id })
        .where(and(eq(customerOrderCharges.id, c.id), eq(customerOrderCharges.orderId, s.orderId)));
    }
  }
  return originalChargesVoucherIds;
}
