import { sql } from "drizzle-orm";
import { auditLog, historicalPoFreightAdjustments } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { toMoney } from "../../../lib/money";
import { companyBusinessDate } from "../companyBusinessDate";
import { postErpVoucherTx } from "../erp-voucher-posting/erpVoucherPosting";
import { assertTransactionCompanyScope } from "../../security/transactionCompanyScope";
import { AccountMigrationConflict } from "./accountMigrationConflict";
import { handoverDigest } from "./statementHandoverPlan";

/**
 * A legacy offloaded PO whose freight was credited to a parent freight
 * creditor that has since been handed over (statement handover) keeps its
 * protected original vouchers. An authorized freight change is posted as a
 * new paired adjustment instead of rewriting them:
 *
 *   PO company : Dr its PO purchase account / Cr its Properties credit account
 *   Properties : Dr its receivable from that company / Cr successor freight
 *
 * (signs swap for a reduction). Each change is recorded once, with a
 * sequence and request fingerprint, in historical_po_freight_adjustments.
 */
export type LegacyFreightInput = { poId: number; freightAfter: string };

export async function previewLegacyPoFreightAdjustmentTx(tx: DbTransaction, input: LegacyFreightInput) {
  const after = toMoney(input.freightAfter);
  if (!after.isFinite() || after.isNegative() || after.decimalPlaces() > 2)
    throw new AccountMigrationConflict("Freight must be a non-negative amount with at most 2 decimals.", 400);
  const poRows = await tx.execute<{
    id: number;
    poNumber: string;
    companyId: number;
    voucherId: number | null;
    freight: string;
    paidBy: string | null;
    parentAccountId: number | null;
    historical: boolean;
  }>(sql`
    SELECT p.id, p.po_number AS "poNumber", p.company_id AS "companyId", p.voucher_id AS "voucherId", p.freight::text AS freight,
           p.freight_paid_by AS "paidBy", p.freight_parent_account_id AS "parentAccountId",
           EXISTS(SELECT 1 FROM public.properties_cutover_po_history h WHERE h.po_id=p.id) AS historical
      FROM public.purchase_orders p WHERE p.id=${input.poId} FOR UPDATE`);
  const po = poRows.rows[0];
  if (!po) throw new AccountMigrationConflict("Purchase order not found.", 404);
  if (!po.historical || po.paidBy !== "parent" || !po.parentAccountId || !po.voucherId) {
    throw new AccountMigrationConflict(
      "Only a protected legacy PO whose freight was paid by the parent uses this adjustment."
    );
  }
  const handoverRows = await tx.execute<{
    id: number;
    propertiesId: number;
    successorAccountId: number;
    successorName: string;
  }>(sql`
    SELECT h.id, h.destination_company_id AS "propertiesId", h.successor_account_id AS "successorAccountId", a.name AS "successorName"
      FROM public.account_statement_handovers h JOIN public.ledger_accounts a ON a.id=h.successor_account_id
     WHERE h.original_account_id=${po.parentAccountId} AND a.active AND a.deleted_at IS NULL`);
  const handover = handoverRows.rows[0];
  if (!handover)
    throw new AccountMigrationConflict(
      "The PO's freight creditor has not been handed over; it cannot take a freight adjustment yet."
    );
  const prior = await tx.execute<{ n: number; last: string | null }>(sql`
    SELECT count(*)::int AS n, (array_agg(freight_after::text ORDER BY sequence DESC))[1] AS last
      FROM public.historical_po_freight_adjustments WHERE po_id=${po.id}`);
  const before = toMoney(prior.rows[0]?.last ?? po.freight ?? "0");
  const delta = after.minus(before);
  if (delta.isZero()) throw new AccountMigrationConflict("The freight is unchanged.", 400);
  const purchase = await tx.execute<{ id: number }>(sql`
    SELECT DISTINCT e.ledger_account_id AS id FROM public.voucher_entries e
     WHERE e.voucher_id=${po.voucherId} AND e.debit_amount>0 AND e.ledger_account_id IS NOT NULL`);
  if (purchase.rows.length !== 1)
    throw new AccountMigrationConflict(`PO voucher #${po.voucherId} must debit exactly one purchase account.`);
  const credit = await tx.execute<{ childCreditId: number | null; receivableId: number | null }>(sql`
    SELECT s.parent_credit_account_id AS "childCreditId",
           (SELECT l.source_ledger_account_id FROM public.intercompany_account_links l
             WHERE l.active AND l.source_company_id=${handover.propertiesId} AND l.dest_company_id=${po.companyId}
               AND l.dest_ledger_account_id=s.parent_credit_account_id LIMIT 1) AS "receivableId"
      FROM public.company_settings s WHERE s.company_id=${po.companyId}`);
  const link = credit.rows[0];
  assertLinkedCreditAccounts(link);
  const data = {
    poId: po.id,
    poNumber: po.poNumber,
    poCompanyId: po.companyId,
    propertiesId: handover.propertiesId,
    handoverId: handover.id,
    sequence: Number(prior.rows[0]?.n ?? 0) + 1,
    freightBefore: before.toFixed(2),
    freightAfter: after.toFixed(2),
    delta: delta.toFixed(2),
    purchaseAccountId: purchase.rows[0].id,
    childCreditAccountId: link.childCreditId,
    receivableAccountId: link.receivableId,
    successorAccountId: handover.successorAccountId,
    successorName: handover.successorName,
    postingDate: await companyBusinessDate(po.companyId, tx),
  };
  return { data, digest: handoverDigest(data) };
}

export async function executeLegacyPoFreightAdjustmentTx(
  tx: DbTransaction,
  input: LegacyFreightInput & { expectedDigest: string; reason: string; documentEvidence: string },
  actor: { userId: string; username: string }
) {
  if (input.reason.trim().length < 5 || input.documentEvidence.trim().length < 5)
    throw new AccountMigrationConflict("A reason and document evidence are required.", 400);
  const { data, digest } = await previewLegacyPoFreightAdjustmentTx(tx, input);
  if (digest !== input.expectedDigest)
    throw new AccountMigrationConflict("The PO freight changed after the preview; preview it again.");
  const amount = toMoney(data.delta).abs().toFixed(2);
  const up = toMoney(data.delta).isPositive();
  const side = (debit: boolean) => (debit ? { debit: amount } : { credit: amount });
  const description = `Freight adjustment ${data.poNumber}: ${data.freightBefore} → ${data.freightAfter} (${input.reason.trim()})`;
  const postingActor = { userId: actor.userId, username: actor.username, reason: input.reason.trim() };
  const post = async (companyId: number, key: string, lines: Parameters<typeof postErpVoucherTx>[1]["lines"]) => {
    await assertTransactionCompanyScope(tx, companyId);
    const result = await postErpVoucherTx(tx, {
      companyId,
      voucherType: "Journal",
      voucherDate: data.postingDate,
      description,
      currency: "USD",
      sourceModule: "ERP",
      lines,
      source: { type: "historical-po-freight-adjustment", id: `${data.poId}:${data.sequence}:${key}` },
      actor: postingActor,
    });
    if (result.replayed) throw new AccountMigrationConflict("This freight adjustment was already posted.");
    return result.voucher.id;
  };
  const childVoucherId = await post(data.poCompanyId, "po", [
    { ledgerAccountId: data.purchaseAccountId, ...side(up), narration: description },
    { ledgerAccountId: data.childCreditAccountId, ...side(!up), narration: description },
  ]);
  const propertiesVoucherId = await post(data.propertiesId, "properties", [
    { ledgerAccountId: data.receivableAccountId, ...side(up), narration: description },
    { ledgerAccountId: data.successorAccountId, ...side(!up), narration: description },
  ]);
  const [row] = await tx
    .insert(historicalPoFreightAdjustments)
    .values({
      poId: data.poId,
      poCompanyId: data.poCompanyId,
      propertiesCompanyId: data.propertiesId,
      handoverId: data.handoverId,
      sequence: data.sequence,
      freightBefore: data.freightBefore,
      freightAfter: data.freightAfter,
      childVoucherId,
      propertiesVoucherId,
      postingDate: data.postingDate,
      requestFingerprint: digest,
      reason: input.reason.trim(),
      documentEvidence: input.documentEvidence.trim(),
      actorUserId: actor.userId,
    })
    .returning();
  await tx.insert(auditLog).values({
    userId: actor.userId,
    username: actor.username,
    companyId: data.poCompanyId,
    action: "HISTORICAL_PO_FREIGHT_ADJUSTMENT",
    tableName: "purchase_orders",
    recordId: data.poId,
    recordIdentifier: `${data.poNumber}#${data.sequence}`,
    changes: { adjustmentId: row.id, ...data, childVoucherId, propertiesVoucherId },
  });
  return { adjustmentId: row.id, ...data, childVoucherId, propertiesVoucherId };
}

function assertLinkedCreditAccounts(link: { childCreditId: number | null; receivableId: number | null }) {
  if (!link?.childCreditId || !link.receivableId) {
    throw new AccountMigrationConflict("The PO company has no verified Properties credit account link.");
  }
}
