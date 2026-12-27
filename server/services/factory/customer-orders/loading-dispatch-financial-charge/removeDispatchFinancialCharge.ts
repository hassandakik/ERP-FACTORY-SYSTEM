import { db } from "../../../../db";
import {
  orderAndTripLock,
  editableFinancial,
  fail,
  loadCharges,
  relevantRevision,
  logChange,
  type Scope,
} from "./loadingDispatchFinancialChargeHelpers";
import { loadDispatchTripFinancialSource } from "../../dispatchTripFinancialSource";
import { requireFingerprint } from "./dispatchChargeAccounts";
import { resultRows } from "../../../../lib/queryResult";
import { sql } from "drizzle-orm";

interface RemoveDispatchFinancialChargeInput {
  scope: Scope;
  body: Record<string, unknown>;
  chargeId: number;
}

export function removeDispatchFinancialCharge({ scope, body, chargeId }: RemoveDispatchFinancialChargeInput) {
  return db.transaction(async (tx) => {
    await orderAndTripLock(tx, scope);
    const source = await loadDispatchTripFinancialSource(tx, scope.companyId, scope.orderId, scope.dispatchId);
    const financial = await editableFinancial(tx, scope);
    if (!financial) fail(404, "CHARGE_NOT_FOUND", "This trip has no draft charges");
    const charges = await loadCharges(tx, scope, financial);
    requireFingerprint(body, charges, source.sourceFingerprint);
    const previous = charges.find((c) => c.id === chargeId && !c.lockedAt);
    if (!previous) fail(404, "CHARGE_NOT_EDITABLE", "Charge is missing or belongs to a locked revision");
    const removed = resultRows(
      await tx.execute(sql`
          DELETE FROM factory_dispatch_trip_charges
           WHERE financial_id = ${financial.id} AND company_id = ${scope.companyId}
             AND order_id = ${scope.orderId} AND dispatch_id = ${scope.dispatchId}
             AND id = ${chargeId} AND revision = ${relevantRevision(financial)}
             AND locked_at IS NULL RETURNING id
        `)
    );
    if (!removed[0]) fail(409, "CHARGE_CHANGED", "Charge changed; refresh your preview");
    await logChange(tx, scope, financial.id, "TRIP_CHARGE_REMOVED", {
      chargeId,
      previous,
      sourceFingerprint: source.sourceFingerprint,
    });
  });
}
