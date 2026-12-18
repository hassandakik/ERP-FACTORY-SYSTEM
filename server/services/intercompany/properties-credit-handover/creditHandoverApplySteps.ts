import { and, eq, inArray } from "drizzle-orm";
import { companySettings, intercompanyAccountLinks, intercompanyAuditEvents } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { assertTransactionCompanyScope } from "../../security/transactionCompanyScope";
import { getPartyBalance } from "../../accounting/balances/ledgerBalanceEngine";
import { postErpVoucherTx } from "../../accounting/erp-voucher-posting/erpVoucherPosting";
import { auditDigest, exactAmount } from "../payment-core/cutoverAuditCore";
import type { capturePropertiesConsolidationTx } from "../payment-core/propertiesCutoverPinnedReports";
import { signedPair } from "../payment-core/tradeRevisionMath";
import { defined } from "@shared/defined";
import { historyOf, key, type Mapping, type prepare } from "./prepareCreditHandover";

type Review = Awaited<ReturnType<typeof prepare>>["data"];
type Consolidation = Awaited<ReturnType<typeof capturePropertiesConsolidationTx>>;
export type CarriedMapping = Mapping & { carryBalance: string; postedVoucherIds: number[]; effectiveLinkId: number };
export type HandoverActor = { userId: string; username: string };

export async function assertHandoverBalance(tx: DbTransaction, companyId: number, accountId: number, expected: string) {
  await assertTransactionCompanyScope(tx, companyId);
  const b = await getPartyBalance(tx, { companyId, kind: "ledger", id: accountId });
  if (!b || !exactAmount(b.closing).eq(expected) || !exactAmount(b.historicalBaseClosing).eq(expected))
    throw new Error(`Credit handover balance mismatch: ${accountId}`);
}

type CarryContext = { tx: DbTransaction; d: Review; actor: HandoverActor; postedVoucherIds: number[] };

async function postHandoverJournal(
  ctx: CarryContext,
  m: Mapping,
  voucher: { companyId: number; type: string; lines: ReturnType<typeof signedPair> },
  posted: number[]
) {
  const { tx, d, actor } = ctx;
  const { companyId, type, lines } = voucher;
  await assertTransactionCompanyScope(tx, companyId);
  const v = await postErpVoucherTx(tx, {
    companyId,
    voucherType: "Journal",
    voucherDate: d.asOf,
    currency: "USD",
    sourceModule: "INTERCOMPANY_CONTAINER",
    source: { type, id: m.companyId },
    description: "Properties parent credit handover — " + m.name + " / original account #" + m.formerReceivableId,
    actor: { userId: actor.userId, username: actor.username, reason: "Approved original parent credit handover" },
    lines,
  });
  if (v.replayed) throw new Error("Credit handover voucher already exists");
  posted.push(v.voucher.id);
  ctx.postedVoucherIds.push(v.voucher.id);
}

async function postCarryJournals(ctx: CarryContext, m: Mapping, amount: ReturnType<typeof exactAmount>) {
  const { d } = ctx;
  const posted: number[] = [];
  if (amount.isZero()) return posted;
  const releaseLines = signedPair(
    { ledgerAccountId: d.clearing.formerId },
    { ledgerAccountId: m.formerReceivableId },
    amount,
    "Release original receivable"
  );
  await postHandoverJournal(
    ctx,
    m,
    { companyId: d.formerParentId, type: "properties-parent-credit-out", lines: releaseLines },
    posted
  );
  const carryLines = signedPair(
    { ledgerAccountId: m.propertiesReceivableId },
    { ledgerAccountId: d.clearing.propertiesId },
    amount,
    "Carry original receivable to Properties"
  );
  await postHandoverJournal(
    ctx,
    m,
    { companyId: d.propertiesId, type: "properties-parent-credit-in", lines: carryLines },
    posted
  );
  return posted;
}

async function replaceCreditLink(tx: DbTransaction, d: Review, m: Mapping) {
  await assertTransactionCompanyScope(tx, d.propertiesId);
  await tx
    .update(intercompanyAccountLinks)
    .set({ active: false })
    .where(inArray(intercompanyAccountLinks.id, m.retiredLinkIds));
  const [link] = await tx
    .insert(intercompanyAccountLinks)
    .values({
      sourceCompanyId: d.propertiesId,
      sourceLedgerAccountId: m.propertiesReceivableId,
      destCompanyId: m.companyId,
      destLedgerAccountId: m.originalChildAccountId,
      active: true,
      label: "Properties original credit continuity",
    })
    .returning();
  if (!link) throw new Error("Effective credit link was not created");
  return link;
}

/** Carry one child's original receivable to Properties and re-link the original child credit account. */
export async function carryMappingCredit(ctx: CarryContext, m: Mapping): Promise<CarriedMapping> {
  const { tx, d } = ctx;
  const row = defined(
    d.plan.rows.find((r) => r.companyId === m.companyId),
    `handover plan row ${m.companyId}`
  );
  const amount = exactAmount(row.carryBalance);
  const posted = await postCarryJournals(ctx, m, amount);
  await assertHandoverBalance(tx, d.formerParentId, m.formerReceivableId, "0.00");
  await assertHandoverBalance(tx, d.propertiesId, m.propertiesReceivableId, row.carryBalance);
  await assertHandoverBalance(tx, m.companyId, m.originalChildAccountId, amount.negated().toFixed(2));
  await assertHandoverBalance(tx, m.companyId, m.unusedChildAccountId, "0.00");
  const link = await replaceCreditLink(tx, d, m);
  return { ...m, carryBalance: row.carryBalance, postedVoucherIds: posted, effectiveLinkId: link.id };
}

export async function assertClearingAndHistory(tx: DbTransaction, d: Review, postedVoucherIds: number[]) {
  const total = exactAmount(d.plan.signedTransferTotal);
  await assertHandoverBalance(
    tx,
    d.formerParentId,
    d.clearing.formerId,
    exactAmount(d.clearing.formerBalance).plus(total).toFixed(2)
  );
  await assertHandoverBalance(
    tx,
    d.propertiesId,
    d.clearing.propertiesId,
    exactAmount(d.clearing.propertiesBalance).minus(total).toFixed(2)
  );
  for (const h of d.historyDigests) {
    await assertTransactionCompanyScope(tx, h.companyId);
    if (auditDigest(await historyOf(tx, h.companyId, h.accountId, postedVoucherIds)) !== h.digest)
      throw new Error(`Original statement history changed: ${h.accountId}`);
  }
}

export async function restoreOriginalChildCredits(tx: DbTransaction, rows: CarriedMapping[]) {
  for (const m of rows) {
    await assertTransactionCompanyScope(tx, m.companyId);
    const [updated] = await tx
      .update(companySettings)
      .set({ parentCreditAccountId: m.originalChildAccountId, updatedAt: new Date() })
      .where(
        and(
          eq(companySettings.companyId, m.companyId),
          eq(companySettings.parentCreditAccountId, m.unusedChildAccountId)
        )
      )
      .returning();
    if (!updated) throw new Error("Child credit setting changed before handover");
  }
}

function readinessChanged(before: Consolidation, after: Consolidation) {
  return (
    !exactAmount(before.totals.assetsUsd)
      .minus(before.totals.liabilitiesUsd)
      .eq(exactAmount(after.totals.assetsUsd).minus(after.totals.liabilitiesUsd)) ||
    !before.certification.historicalFxResolved ||
    !after.certification.historicalFxResolved ||
    before.certification.unknownBalanceRows !== after.certification.unknownBalanceRows ||
    !exactAmount(before.certification.unknownAmountUsd).eq(after.certification.unknownAmountUsd)
  );
}

export function assertConsolidationPreserved(before: Consolidation, after: Consolidation) {
  for (const k of [
    "grossUnbalancedUsd",
    "adjustedUnbalancedUsd",
    "equityUsd",
    "periodResultBeforeInternalSalesEliminationUsd",
  ] as const)
    if (!exactAmount(before.totals[k]).eq(after.totals[k]))
      throw new Error(`Consolidated ${k} changed during credit handover`);
  if (readinessChanged(before, after)) throw new Error("Consolidated net assets or financial readiness changed");
}

function pairUnreconciled(pair: Consolidation["pairs"][number] | undefined, kind: string, balance: string) {
  return (
    !pair ||
    pair.exactPairKind !== kind ||
    pair.status !== "matched" ||
    pair.reason !== null ||
    !exactAmount(pair.differenceUsd).isZero() ||
    !exactAmount(pair.appliedUsd).eq(balance)
  );
}

export function assertEffectiveCreditPairs(after: Consolidation, rows: CarriedMapping[]) {
  for (const m of rows) {
    const expected = [
      [m.newPairId, "new-credit", exactAmount(m.carryBalance).abs().toFixed(2)],
      [m.legacyPairId, "retired-credit", "0.00"],
    ] as const;
    for (const [id, kind, balance] of expected) {
      const pair = after.pairs.find((x) => x.exactPairKey === "properties-cutover:" + id);
      if (pairUnreconciled(pair, kind, balance))
        throw new Error(`Independent effective credit pair did not reconcile: ${id}`);
    }
  }
}

export async function recordHandoverReconciled(
  tx: DbTransaction,
  d: Review,
  event: { id: number; actorUserId: string; before: Consolidation; after: Consolidation }
) {
  await assertTransactionCompanyScope(tx, d.propertiesId);
  await tx.insert(intercompanyAuditEvents).values({
    eventKey: key(d.propertiesId, d.formerParentId) + ":reconciled",
    eventType: "properties-parent-credit-handover-reconciled",
    sourceCompanyId: d.propertiesId,
    actorUserId: event.actorUserId,
    sourceReference: String(event.id),
    payload: { eventId: event.id, passed: true, beforeTotals: event.before.totals, afterTotals: event.after.totals },
  });
}
