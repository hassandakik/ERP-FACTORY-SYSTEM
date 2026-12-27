import { db } from "../../../../db";
import {
  orderAndTripLock,
  editableFinancial,
  loadCharges,
  loadAccounts,
  relevantRevision,
  safeId,
  text,
  logChange,
  type Scope,
} from "./loadingDispatchFinancialChargeHelpers";
import { loadDispatchTripFinancialSource } from "../../dispatchTripFinancialSource";
import { requireFingerprint, validateAccounts } from "./dispatchChargeAccounts";
import {
  buildTripChargePreview,
  type TripChargeKind,
  type ErpChargeType,
} from "../../../../routes/factory/customer-orders/loadingDispatchFinancialChargeModel";
import { resultRows } from "../../../../lib/queryResult";
import { sql } from "drizzle-orm";

interface AddDispatchFinancialChargeInput {
  scope: Scope;
  body: Record<string, unknown>;
  charge: {
    name: string;
    kind: TripChargeKind;
    amount: string;
    ledgerAccountId: number;
    offsetLedgerAccountId: number | null;
    erpChargeType: ErpChargeType;
    notes: string | null;
  };
}

export function addDispatchFinancialCharge({ scope, body, charge }: AddDispatchFinancialChargeInput) {
  return db.transaction(async (tx) => {
    await orderAndTripLock(tx, scope);
    const source = await loadDispatchTripFinancialSource(tx, scope.companyId, scope.orderId, scope.dispatchId);
    let financial = await editableFinancial(tx, scope);
    const charges = await loadCharges(tx, scope, financial);
    requireFingerprint(body, charges, source.sourceFingerprint);
    const accounts = await loadAccounts(tx, scope.companyId);
    validateAccounts(charge, accounts);
    buildTripChargePreview(source.goodsSubtotal, [
      ...charges,
      { ...charge, id: -1, currency: "USD", revision: relevantRevision(financial), lockedAt: null },
    ]);
    if (!financial) {
      const rows = resultRows(
        await tx.execute(sql`
            INSERT INTO factory_dispatch_trip_financials (company_id, order_id, dispatch_id, status)
            VALUES (${scope.companyId}, ${scope.orderId}, ${scope.dispatchId}, 'DRAFT')
            RETURNING id, status, posting_revision AS "postingRevision", currency
          `)
      );
      const row = rows[0];
      financial = {
        id: safeId(row.id),
        status: text(row.status),
        postingRevision: Number(row.postingRevision),
        currency: text(row.currency),
      };
    }
    const inserted = resultRows(
      await tx.execute(sql`
          INSERT INTO factory_dispatch_trip_charges (
            financial_id, company_id, order_id, dispatch_id,
            revision, name, kind, amount, currency,
            ledger_account_id, offset_ledger_account_id, erp_charge_type, notes
          ) VALUES (
            ${financial.id}, ${scope.companyId}, ${scope.orderId}, ${scope.dispatchId},
            ${relevantRevision(financial)}, ${charge.name}, ${charge.kind}, ${charge.amount}, 'USD',
            ${charge.ledgerAccountId}, ${charge.offsetLedgerAccountId}, ${charge.erpChargeType}, ${charge.notes}
          ) RETURNING id
        `)
    );
    await logChange(tx, scope, financial.id, "TRIP_CHARGE_CREATED", {
      chargeId: text(inserted[0]?.id),
      ...charge,
      sourceFingerprint: source.sourceFingerprint,
    });
    return { chargeId: text(inserted[0]?.id) };
  });
}
