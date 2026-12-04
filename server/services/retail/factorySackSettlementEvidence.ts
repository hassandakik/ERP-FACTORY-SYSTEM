import { hasSackCompanyPermissionsTx } from "./sackCompanyPermissions";
import { and, eq, inArray, sql } from "drizzle-orm";
import { retailStockOperations, userCompanyRoles } from "@shared/schema";
import type { DbTransaction } from "../../db";
import { resultRows } from "../../lib/queryResult";
import { assertTransactionCompanyScope } from "../security/transactionCompanyScope";
import {
  paymentLeg,
  assertSameTrip,
  paymentEvidence,
  reversalEvidence,
  sackPaymentEnabled,
  type TripIdentity,
} from "./factorySackPaymentContracts";
import {
  sackPaymentCents,
  sackPaymentMoney,
  allocateSackPayment,
} from "./factorySackPaymentModel.mjs";
import { verifiedPriorSackCorrectionsTx } from "./verifiedPriorSackCorrectionsTx";
import { assertCashLeg } from "./factorySackPaymentJournals";
import type { z } from "zod";

type Payment = z.infer<typeof paymentEvidence>;
export const PAYMENT = "sack_cash_payment",
  REVERSAL = "sack_cash_reversal";
export async function hasCashRoleTx(
  tx: DbTransaction,
  trip: TripIdentity,
  userId: string,
) {
  for (const companyId of [trip.factoryCompanyId, trip.retailCompanyId]) {
    await assertTransactionCompanyScope(tx, companyId);
    const [role] = await tx
      .select({
        role: userCompanyRoles.role,
        location: userCompanyRoles.assignedLocationId,
      })
      .from(userCompanyRoles)
      .where(
        and(
          eq(userCompanyRoles.companyId, companyId),
          eq(userCompanyRoles.userId, userId),
        ),
      )
      .limit(1)
      .for("share");
    if (
      !role ||
      role.location !== null ||
      !["owner", "developer"].includes(role.role.toLowerCase()) ||
      !(await hasSackCompanyPermissionsTx(tx, companyId, role.role, [
        "fld_cost_price", "mod_accounting", "act_create_voucher",
      ]))
    )
      return false;
  }
  return true;
}
export async function cashChoicesTx(tx: DbTransaction, companyId: number) {
  await assertTransactionCompanyScope(tx, companyId);
  return resultRows<{ type: "bank" | "cash"; id: number; name: string }>(
    await tx.execute(sql`
   SELECT 'bank' AS type,id,name FROM bank_accounts WHERE company_id=${companyId} AND active AND deleted_at IS NULL
   UNION ALL
   SELECT 'cash',a.id,a.name FROM ledger_accounts a WHERE a.company_id=${companyId} AND a.account_type='Cash'
     AND a.active AND a.deleted_at IS NULL AND NOT EXISTS (SELECT 1 FROM ledger_accounts child
       WHERE child.company_id=a.company_id AND child.parent_id=a.id AND child.deleted_at IS NULL)
   ORDER BY type,name,id`),
  );
}
/** Open amounts are source-specific. Never interpret an ordinary debit/credit or party opening balance as a paired payment. */
async function unmatchedCashActivityTx(
  tx: DbTransaction,
  trip: TripIdentity,
  factory: boolean,
  knownCorrections: number[],
) {
  const companyId = factory ? trip.factoryCompanyId : trip.retailCompanyId,
    partyId = factory ? trip.customerId : trip.supplierId;
  await assertTransactionCompanyScope(tx, companyId);
  const [party] = resultRows(
    await tx.execute(
      factory
        ? sql`SELECT opening_balance AS opening,ledger_account_id AS "ledger" FROM customers WHERE company_id=${companyId} AND id=${partyId} FOR UPDATE`
        : sql`SELECT opening_balance AS opening FROM suppliers WHERE company_id=${companyId} AND id=${partyId} FOR UPDATE`,
    ),
  );
  if (
    !party ||
    sackPaymentCents(String(party.opening ?? "0.00").replace(/^-/, "")) !== 0n
  )
    return true;

  const [unknown] = resultRows(
    await tx.execute(sql`
  SELECT 1 AS found FROM vouchers v JOIN voucher_entries e ON e.voucher_id=v.id AND e.company_id=v.company_id
  WHERE v.company_id=${companyId} AND v.deleted_at IS NULL AND NOT COALESCE(v.optional,FALSE)
   AND ${factory ? sql`(e.customer_id=${partyId} OR (e.customer_id IS NULL AND e.ledger_account_id=${party.ledger ?? null})) AND e.credit_amount>0` : sql`e.supplier_id=${partyId} AND e.debit_amount>0`}
   ${
     knownCorrections.length
       ? sql`AND v.id NOT IN (${sql.join(
           knownCorrections.map((id) => sql`${id}`),
           sql`,`,
         )})`
       : sql``
   }
   AND NOT EXISTS (SELECT 1 FROM accounting_posting_requests p
    WHERE p.company_id=v.company_id AND p.voucher_id=v.id AND p.source_type=${factory ? "sack-cash-factory" : "sack-cash-retail"}
     AND p.idempotency_key=p.source_type||':'||p.source_id
     AND v.voucher_number=${factory ? "RETAIL-SACK-CASH-F-" : "RETAIL-SACK-CASH-R-"}||p.source_id
     AND v.source_module='Retail' AND v.reversal_of_voucher_id IS NULL AND v.posted_by_engine
     AND EXISTS (SELECT 1 FROM retail_stock_operations evidence WHERE evidence.company_id=v.company_id
       AND ${
         factory
           ? sql`evidence.operation_type='sack_cash_factory_witness' AND evidence.metadata->>'paymentId'=p.source_id
         AND evidence.metadata->>'factoryVoucherId'=v.id::text AND evidence.metadata->>'customerId'=${String(partyId)}`
           : sql`evidence.operation_type='sack_cash_payment' AND evidence.id::text=p.source_id AND evidence.metadata->>'retailVoucherId'=v.id::text
         AND evidence.metadata->>'supplierId'=${String(partyId)}`
       }))
   AND NOT EXISTS(SELECT 1 FROM vouchers r WHERE r.company_id=v.company_id AND r.reversal_of_voucher_id=v.id AND r.deleted_at IS NULL AND NOT COALESCE(r.optional,FALSE))
   AND NOT EXISTS(SELECT 1 FROM vouchers o WHERE o.company_id=v.company_id AND o.id=v.reversal_of_voucher_id AND o.deleted_at IS NULL AND NOT COALESCE(o.optional,FALSE))
  LIMIT 1`),
  );
  return Boolean(unknown);
}
export async function readSettlementEvidenceTx(
  tx: DbTransaction,
  trip: TripIdentity,
  lines: readonly {
    receiptId: number | null;
    payableCost: string;
    status: string;
  }[],
  expected: string,
  booked: string,
  userId: string,
) {
  const opening: Record<string, string> = {};
  for (const line of lines)
    if (line.receiptId !== null && line.status === "confirmed")
      opening[line.receiptId] = line.payableCost;
  await assertTransactionCompanyScope(tx, trip.retailCompanyId);
  const events = await tx
    .select()
    .from(retailStockOperations)
    .where(
      and(
        eq(retailStockOperations.companyId, trip.retailCompanyId),
        inArray(retailStockOperations.operationType, [PAYMENT, REVERSAL]),
        eq(retailStockOperations.referenceId, String(trip.financialId)),
        sql`${retailStockOperations.metadata}->>'revision'=${String(trip.revision)}`,
      ),
    )
    .orderBy(retailStockOperations.id)
    .for("update");
  await assertTransactionCompanyScope(tx, trip.factoryCompanyId);
  const witnesses = await tx
    .select()
    .from(retailStockOperations)
    .where(
      and(
        eq(retailStockOperations.companyId, trip.factoryCompanyId),
        eq(retailStockOperations.operationType, "sack_cash_factory_witness"),
        eq(retailStockOperations.referenceId, String(trip.financialId)),
        sql`${retailStockOperations.metadata}->>'revision'=${String(trip.revision)}`,
      ),
    )
    .orderBy(retailStockOperations.id)
    .for("update");
  if (witnesses.length !== events.length)
    throw Error("Factory and Retail cash events do not match");
  for (const row of events) {
    const w = witnesses.find(
      (x) => x.idempotencyKey === "sack-witness:" + row.id,
    );
    if (
      !w ||
      w.metadata.eventId !== row.id ||
      w.metadata.eventType !== row.operationType ||
      w.metadata.requestFingerprint !== row.metadata.requestFingerprint ||
      w.metadata.retailVoucherId !== row.metadata.retailVoucherId ||
      w.metadata.factoryVoucherId !== row.metadata.factoryVoucherId ||
      w.metadata.retailCompanyId !== trip.retailCompanyId ||
      w.metadata.customerId !== trip.customerId ||
      w.metadata.paymentId !==
        (row.operationType === PAYMENT ? row.id : row.metadata.paymentId)
    )
      throw Error("Reciprocal settlement evidence does not reconcile");
  }
  const reversals = new Map<number, z.infer<typeof reversalEvidence>>();
  for (const row of events.filter((e) => e.operationType === REVERSAL)) {
    const r = reversalEvidence.parse(row.metadata);
    assertSameTrip(trip, r);
    if (
      reversals.has(r.paymentId) ||
      row.idempotencyKey !== "sack-cash-reverse:" + r.requestKey
    )
      throw Error("Duplicate or invalid paired cash reversal evidence");
    reversals.set(r.paymentId, r);
  }
  let paid = 0n,
    remaining = opening;
  const payments = [];
  // Replay in event order, including reversals, so even historical reversed payments must have valid allocations.
  const history = new Map<number, Payment>();
  for (const row of events) {
    if (row.operationType === REVERSAL) {
      const r = reversalEvidence.parse(row.metadata),
        p = history.get(r.paymentId);
      if (!p) throw Error("Unmatched paired cash reversal");
      for (const a of p.allocations)
        remaining[a.receiptId] = sackPaymentMoney(
          sackPaymentCents(remaining[a.receiptId]) + sackPaymentCents(a.amount),
        );
      paid -= sackPaymentCents(p.amount);
      continue;
    }
    const p = paymentEvidence.parse(row.metadata);
    assertSameTrip(trip, p);
    const rev = reversals.get(row.id);
    if (
      row.idempotencyKey !== "sack-cash-pay:" + p.requestKey ||
      (rev && rev.reversalDate < p.paymentDate)
    )
      throw Error("Invalid payment request or reversal date");
    for (const side of ["factory", "retail"] as const) {
      const leg = paymentLeg(p, row.id, side),
        v = side === "factory" ? p.factoryVoucherId : p.retailVoucherId;
      const rv =
        (side === "factory" ? rev?.factoryVoucherId : rev?.retailVoucherId) ??
        null;
      await assertCashLeg(tx, leg, v, p.paymentDate, null, rv);
      if (rev && rv !== null)
        await assertCashLeg(tx, leg, rv, rev.reversalDate, v, null);
    }
    remaining = allocateSackPayment(p.amount, p.allocations, remaining);
    history.set(row.id, p);
    paid += sackPaymentCents(p.amount);
    payments.push({
      paymentId: row.id,
      amount: p.amount,
      paymentDate: p.paymentDate,
      transferReference: p.transferReference,
      allocations: p.allocations,
      factoryVoucherId: p.factoryVoucherId,
      retailVoucherId: p.retailVoucherId,
      reversed: !!rev,
      factoryReversalVoucherId: rev?.factoryVoucherId ?? null,
      retailReversalVoucherId: rev?.retailVoucherId ?? null,
    });
  }
  const explained = await verifiedPriorSackCorrectionsTx(tx, trip);
  const factoryUnknown = await unmatchedCashActivityTx(
      tx,
      trip,
      true,
      explained.factoryVoucherIds,
    ),
    retailUnknown = await unmatchedCashActivityTx(
      tx,
      trip,
      false,
      explained.retailVoucherIds,
    );
  const allowed = await hasCashRoleTx(tx, trip, userId),
    paymentAvailable = allowed && sackPaymentEnabled();
  const paymentAccounts = paymentAvailable
    ? {
        factory: await cashChoicesTx(tx, trip.factoryCompanyId),
        retail: await cashChoicesTx(tx, trip.retailCompanyId),
      }
    : { factory: [], retail: [] };
  return {
    paymentAvailable,
    paymentAccounts,
    settlementReconciled: !factoryUnknown && !retailUnknown,
    settlement: {
      paid: sackPaymentMoney(paid),
      factoryOutstanding: sackPaymentMoney(sackPaymentCents(expected) - paid),
      retailOutstanding: sackPaymentMoney(sackPaymentCents(booked) - paid),
      remainingByReceipt: remaining,
      payments,
      unallocatedPartyActivity: factoryUnknown || retailUnknown,
    },
  };
}
