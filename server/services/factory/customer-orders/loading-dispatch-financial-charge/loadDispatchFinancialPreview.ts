import { db } from "../../../../db";
import { sql } from "drizzle-orm";
import {
  loadFinancial,
  loadCharges,
  loadAccounts,
  relevantRevision,
  type Scope,
} from "./loadingDispatchFinancialChargeHelpers";
import { loadDispatchTripFinancialSource, DispatchFinancialSourceError } from "../../dispatchTripFinancialSource";
import {
  buildTripChargePreview,
  tripChargeFingerprint,
} from "../../../../routes/factory/customer-orders/loadingDispatchFinancialChargeModel";

export function loadDispatchFinancialPreview(scope: Scope) {
  return db.transaction(async (tx) => {
    await tx.execute(sql`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY`);
    // The financial table may not exist until the owner runs the final SQL.
    const financial = await loadFinancial(tx, scope);
    const [charges, accounts] = await Promise.all([
      loadCharges(tx, scope, financial),
      loadAccounts(tx, scope.companyId),
    ]);
    let source: Awaited<ReturnType<typeof loadDispatchTripFinancialSource>> | null = null;
    let sourceError: { code: string; message: string } | null = null;
    try {
      source = await loadDispatchTripFinancialSource(tx, scope.companyId, scope.orderId, scope.dispatchId);
    } catch (error) {
      if (!(error instanceof DispatchFinancialSourceError)) throw error;
      sourceError = { code: error.code, message: error.message };
    }
    const totals = source ? buildTripChargePreview(source.goodsSubtotal, charges) : null;
    return {
      status: financial?.status ?? "DRAFT",
      currency: financial?.currency ?? "USD",
      revision: relevantRevision(financial),
      source,
      sourceError,
      totals,
      charges,
      chargeFingerprint: tripChargeFingerprint(charges),
      accounts,
      canEdit: Boolean(source && (!financial || ["DRAFT", "REVERSED"].includes(financial.status))),
      postingEnabled: false,
      postingNotice: "Financial finalization and account posting will be enabled in Phase 4.",
    };
  });
}
