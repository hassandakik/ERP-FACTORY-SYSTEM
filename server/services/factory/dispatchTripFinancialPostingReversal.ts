import { isJnah27, jnah27 } from "./jnahDispatch27PriceAmendment";
// Extracted from ./dispatchTripFinancialPosting.ts
import { sql } from "drizzle-orm";
import { hasRetailSackClaimTx } from "./hasRetailSackClaimTx";
import type { DbTransaction } from "../../db";
import { mirroredUsdLines, postFactoryVoucherTx } from "./factory-voucher-posting/factoryVoucherPosting";
import {
  assertHardenedFinancialSchemaTx,
  keyOf,
  lockTripOrder,
  numberId,
  readFinancial,
  refuse,
  requireDate,
  rows,
  writeAudit,
  type DispatchPostingScope,
} from "./assertHardenedFinancialSchemaTx";

type TripFinancial = NonNullable<Awaited<ReturnType<typeof readFinancial>>>;
type Reversal = {
  tx: DbTransaction;
  scope: DispatchPostingScope;
  financial: TripFinancial;
  args: { date: string; reason: string };
};
async function requireUndoableTrip({ tx, scope, financial }: Reversal) {
  if (await hasRetailSackClaimTx(tx, scope.companyId, financial.id)) {
    refuse(
      "TRIP_RETAIL_SACK_CLAIMED",
      "This trip contains a bale reserved for Retail; use the linked sack correction workflow."
    );
  }
  if (isJnah27(scope)) {
    const [amendment] = await rows(
      tx,
      sql`
      SELECT id FROM factory_dispatch_financial_events
       WHERE company_id=${scope.companyId} AND order_id=${scope.orderId} AND dispatch_id=${scope.dispatchId}
         AND event_type=${jnah27.event} LIMIT 1
    `
    );
    if (amendment)
      refuse(
        "TRIP_EXPORTED_LOCKED",
        "Jnah has already received the purchase; this corrected trip requires accounting review before any further reversal"
      );
  }
  const [exported] = await rows(
    tx,
    sql`
    SELECT id FROM factory_dispatch_trip_exports WHERE financial_id=${financial.id} LIMIT 1
  `
  );
  if (exported)
    refuse(
      "TRIP_EXPORTED_LOCKED",
      "This trip has already been exported to ERP; use a controlled cross-company correction"
    );
}

async function requireUnsettledTrip({ tx, scope, financial }: Reversal, reconciledPairedPaymentIds: readonly number[]) {
  const [settlement] = await rows(
    tx,
    sql`
    SELECT id FROM customer_balances
     WHERE company_id=${scope.companyId} AND reference_type='INVOICE'
       AND reference_id=${scope.orderId} AND transaction_type='PAYMENT' LIMIT 1
  `
  );
  if (settlement)
    refuse("TRIP_SETTLEMENT_LOCKED", "Payments linked to this loading must be reversed before financial correction");
  // A receipt or credit may be recorded directly against the customer's
  // ledger rather than the order-specific customer_balances cache. Refuse a
  // potentially settled reversal instead of guessing which credit applied.
  // An earlier receipt on the same business date predates this trip; compare
  // later business dates strictly, while created_at catches same-day and
  // backdated credits entered after the financial posting.
  const [customerCredit] = await rows(
    tx,
    sql`
    SELECT 1
      FROM customer_orders o
      JOIN factory_dispatch_trip_financials f
        ON f.company_id=o.company_id AND f.order_id=o.id
      JOIN voucher_entries ve ON ve.customer_id=o.customer_id
      JOIN vouchers v ON v.id=ve.voucher_id AND v.company_id=o.company_id
     WHERE o.company_id=${scope.companyId} AND o.id=${scope.orderId}
       AND f.id=${financial.id} AND v.deleted_at IS NULL
       AND COALESCE(v.optional, FALSE)=FALSE
       AND COALESCE(ve.credit_amount, 0) > 0
       ${
         reconciledPairedPaymentIds.length
           ? sql`AND v.id NOT IN (${sql.join(
               reconciledPairedPaymentIds.map((id) => sql`${id}`),
               sql`, `
             )})`
           : sql``
       }
       AND (
         COALESCE(v.effective_date,v.voucher_date) > f.valuation_date
         OR v.created_at >= f.posted_at
       )
     LIMIT 1
  `
  );
  if (customerCredit) {
    refuse(
      "TRIP_CUSTOMER_CREDIT_RECONCILIATION_REQUIRED",
      "A customer payment or credit exists after this trip was posted. Reconcile or reverse that credit first."
    );
  }
}

async function readTripPosting({ tx, financial }: Reversal) {
  const [original] = await rows(
    tx,
    sql`
    SELECT id,voucher_ids AS "voucherIds",source_fingerprint AS "sourceFingerprint"
      FROM factory_dispatch_trip_postings WHERE financial_id=${financial.id}
        AND posting_revision=${financial.postingRevision} AND kind='POST' LIMIT 1
  `
  );
  if (!original || !Array.isArray(original.voucherIds)) {
    return refuse("TRIP_POSTING_INCOMPLETE", "Original immutable posting evidence is missing");
  }
  return { id: original.id, sourceFingerprint: original.sourceFingerprint, voucherIds: original.voucherIds };
}

async function readOriginalVoucherLines({ tx, scope }: Reversal, voucherId: number) {
  const [voucher] = await rows(
    tx,
    sql`
      SELECT id,deleted_at AS "deletedAt", voucher_date AS "voucherDate"
        FROM vouchers WHERE id=${voucherId} AND company_id=${scope.companyId} FOR UPDATE
    `
  );
  if (!voucher || voucher.deletedAt) refuse("TRIP_POSTING_INCOMPLETE", "Original voucher is no longer live");
  const lines = await rows(
    tx,
    sql`
      SELECT ledger_account_id AS "ledgerAccountId",customer_id AS "customerId",
             supplier_id AS "supplierId",employee_id AS "employeeId",
             bank_account_id AS "bankAccountId",fixed_asset_id AS "fixedAssetId",
             factory_supplier_id AS "factorySupplierId", debit_amount::text AS "debitAmount",
             credit_amount::text AS "creditAmount", narration
        FROM voucher_entries WHERE voucher_id=${voucherId} ORDER BY id
    `
  );
  return lines;
}

async function reverseTripVoucher(reversal: Reversal, voucherId: number) {
  const { tx, scope, financial, args } = reversal;
  const lines = await readOriginalVoucherLines(reversal, voucherId);
  const mirror = mirroredUsdLines(
    lines.map((line) => ({
      ledgerAccountId: line.ledgerAccountId == null ? null : numberId(line.ledgerAccountId),
      customerId: line.customerId == null ? null : numberId(line.customerId),
      supplierId: line.supplierId == null ? null : numberId(line.supplierId),
      employeeId: line.employeeId == null ? null : numberId(line.employeeId),
      bankAccountId: line.bankAccountId == null ? null : numberId(line.bankAccountId),
      fixedAssetId: line.fixedAssetId == null ? null : numberId(line.fixedAssetId),
      factorySupplierId: line.factorySupplierId == null ? null : numberId(line.factorySupplierId),
      debitAmount: String(line.debitAmount),
      creditAmount: String(line.creditAmount),
      narration: String(line.narration ?? ""),
    })),
    "Reversal of dispatch trip voucher " + voucherId
  );
  const result = await postFactoryVoucherTx(tx, {
    companyId: scope.companyId,
    voucherNumber: `FDTR-REV-${scope.companyId}-${scope.dispatchId}-${financial.postingRevision}-${voucherId}`,
    voucherDate: args.date,
    description: `Reverse Factory dispatch trip ${scope.dispatchId}: ${args.reason.trim()}`,
    sourceModule: "FACTORY",
    source: {
      sourceType: "factory-dispatch-trip-reversal",
      sourceId: `${financial.id}:${financial.postingRevision}:${voucherId}`,
      phase: "reversal",
    },
    lines: mirror,
    actor: { userId: scope.userId, username: scope.username, reason: args.reason.trim() },
  });
  return result.voucher.id;
}

async function recordTripReversal(
  { tx, scope, financial, args }: Reversal,
  original: Awaited<ReturnType<typeof readTripPosting>>,
  reversedVoucherIds: number[]
) {
  await tx.execute(sql`
    INSERT INTO factory_dispatch_trip_postings
      (financial_id,company_id,order_id,dispatch_id,posting_revision,kind,idempotency_key,
       source_fingerprint,amount,voucher_ids,reverses_posting_id,reason,posted_by_user_id)
    VALUES (${financial.id},${scope.companyId},${scope.orderId},${scope.dispatchId},
            ${financial.postingRevision},'REVERSAL',
            ${keyOf(scope.companyId, scope.dispatchId, financial.postingRevision, "reversal")},
            ${String(original.sourceFingerprint)},${financial.customerTotal},
            ${JSON.stringify(reversedVoucherIds)}::jsonb,${numberId(original.id)},${args.reason.trim()},${scope.userId})
  `);
  await tx.execute(sql`
    UPDATE factory_dispatch_trip_financials SET status='REVERSED',updated_at=NOW()
     WHERE id=${financial.id} AND status='POSTED'
  `);
  await writeAudit(
    tx,
    scope,
    financial.id,
    "TRIP_POSTING_REVERSED",
    {
      revision: financial.postingRevision,
      originalVoucherIds: original.voucherIds,
      reversedVoucherIds,
    },
    args.reason.trim()
  );
  return { status: "REVERSED" as const, revision: financial.postingRevision, reversedVoucherIds };
}

/**
 * Conservative reversal: only before ERP PO export or consolidation, with
 * no customer payment against the order. Correct through mirror vouchers;
 * historical bales/charges/postings stay immutable. Never delete a voucher.
 */
export async function reverseDispatchTripFinancialTx(
  tx: DbTransaction,
  scope: DispatchPostingScope,
  args: { date: string; reason: string },
  reconciledPairedPaymentIds: readonly number[] = []
) {
  requireDate(args.date);
  await assertHardenedFinancialSchemaTx(tx);
  if (args.reason.trim().length < 10 || args.reason.trim().length > 1000) {
    refuse("TRIP_REVERSAL_REASON_REQUIRED", "Enter an explanation between 10 and 1,000 characters");
  }
  await lockTripOrder(tx, scope);
  const financial = await readFinancial(tx, scope);
  if (!financial || financial.status !== "POSTED") {
    return refuse("TRIP_NOT_POSTED", "Only a financially posted, unconsolidated trip can be reversed");
  }

  const reversal = { tx, scope, financial, args };
  await requireUndoableTrip(reversal);
  await requireUnsettledTrip(reversal, reconciledPairedPaymentIds);
  const original = await readTripPosting(reversal);
  const reversedVoucherIds: number[] = [];
  for (const value of original.voucherIds) reversedVoucherIds.push(await reverseTripVoucher(reversal, numberId(value)));
  return recordTripReversal(reversal, original, reversedVoucherIds);
}
