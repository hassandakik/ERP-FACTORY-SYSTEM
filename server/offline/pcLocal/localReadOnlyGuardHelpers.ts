// Extracted from ./localReadOnlyGuard.ts
import { PHASE9_STOCK_ITEM_CREATE_KIND } from "../../edge/phase9StockItemLifecycleEnvelope.mjs";
import { PHASE9_PAYMENT_KIND } from "../../edge/phase9PaymentEnvelope.mjs";
import { PHASE9_STOCK_TRANSFER_KIND } from "../../edge/phase9StockEnvelope.mjs";

/**
 * Entries that keep the id of the row they created as their reference, so
 * later changes naming that row resolve in the cloud: where the id is in the
 * route's answer.
 */
export const OWN_ID_KINDS: ReadonlyMap<string, (body: Record<string, unknown>) => unknown> = new Map([
  [PHASE9_STOCK_ITEM_CREATE_KIND, (body) => body.id],
  [PHASE9_PAYMENT_KIND, (body) => (body.voucher as { id?: unknown } | undefined)?.id ?? body.id],
  [PHASE9_STOCK_TRANSFER_KIND, (body) => (body.transfer as { id?: unknown } | undefined)?.id],
]);

/**
 * Changes to records the PC already has. The live route builds the finished
 * envelope in its own transaction: Payment / Receipt edits and deletes, POS
 * sale edits and cancellations (any other voucher is refused here), stock item master edits and deletes
 * (fields the cloud alone may change are refused by the route), and stock
 * transfer edits, finalizes and revisions (finalizing any other voucher is
 * refused here), container offloads, file uploads, renames and moves, and new
 * customers (Phase C1; the customer service records them).
 */
export const PC_LOCAL_EVIDENCE_ROUTES: readonly RegExp[] = Object.freeze([
  /^PATCH \/api\/vouchers\/\d+\/payment-receipt$/,
  /^(PUT|PATCH) \/api\/vouchers\/\d+\/sales$/,
  /^DELETE \/api\/vouchers\/\d+$/,
  /^(PATCH|DELETE) \/api\/stock-items\/\d+$/,
  /^POST \/api\/stock-items\/\d+\/location-prices$/,
  /^PUT \/api\/stock-transfers\/\d+$/,
  /^POST \/api\/stock-transfers\/\d+\/(approve|revisions)$/,
  /^POST \/api\/stock-transfer-revisions\/\d+\/(approve|reject)$/,
  /^POST \/api\/vouchers\/\d+\/finalize$/,
  /^(POST|PATCH) \/api\/containers\/\d+\/offload$/,
  /^PATCH \/api\/files\/\d+$/,
  /^POST \/api\/files\/upload$/,
  /^POST \/api\/customers$/,
  /^(PUT|DELETE) \/api\/customers\/\d+$/,
  /^POST \/api\/suppliers$/,
  /^(PATCH|DELETE) \/api\/suppliers\/\d+$/,
  /^POST \/api\/ledger-accounts$/,
  /^PUT \/api\/ledger-accounts\/\d+$/,
  /^POST \/api\/credit-notes$/,
  /^PATCH \/api\/credit-notes\/\d+$/,
  /^PATCH \/api\/vouchers\/\d+\/journal$/,
  /^PATCH \/api\/vouchers\/\d+\/purchase$/,
  /^POST \/api\/vouchers\/\d+\/(reverse|exact-reversal)$/,
  /^POST \/api\/stock-items\/(update-names-by-code|bulk-assign-category|bulk-update-prices|import-opening-balances|bulk-update-uom|bulk-rename|import-barcodes|update-categories)$/,
]);

export async function withRetries(work: () => Promise<unknown>, attempts = 3): Promise<void> {
  for (let i = 1; ; i += 1) {
    try {
      await work();
      return;
    } catch (error) {
      if (i >= attempts) throw error;
      await new Promise((resolve) => setTimeout(resolve, 200 * i));
    }
  }
}
