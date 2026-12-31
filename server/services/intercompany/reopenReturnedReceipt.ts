import { and, eq, sql } from "drizzle-orm";
import { containers, containerCharges, purchaseOrders, poLineItems, inventoryValueMovements } from "@shared/schema";
import { defined } from "@shared/defined";
import type { DbTransaction } from "../../db";
import { lockCompany } from "../../lib/companyLocks";
import { toMoney } from "../../lib/money";
import { reverseInventoryByExactValue } from "../../inventoryHelperHelpers";
import { canonicalStockMovements as journal } from "../inventory/canonicalStockMovementTables";
import { createDatabaseStockMovementAdapter, toMovementRecord } from "../inventory/databaseStockMovementAdapter";
import { postStockMovementTx } from "../inventory/stockMovementIntegrityService";
import { buildExactStockMovementReversal } from "../inventory/stockMovementReversal";
import { prepareDocumentCharge } from "./linkedArticleAdditionPlan";
import { beginRevisionTx, completeRevisionTx } from "./completeRevisionTx";
import { readLinkedPartialReturn } from "./linkedReceiptPartialReturnEvidence";
import { planPartialReturnReplay } from "./partialReturnReplayPlan";
import { reclassReturnTx } from "./returnTransitJournal";
import { loadTradeTx, type TradeData, type EditIdentity } from "./tradeSyncLoadTradeTx";
import type { verifyPristineLinkedReceiptStockTx } from "./verifyLinkedReceiptStock";

type Proof = Awaited<ReturnType<typeof verifyPristineLinkedReceiptStockTx>>;
export type Credit = NonNullable<Awaited<ReturnType<typeof readLinkedPartialReturn>>>;
type Row = Credit["rows"][number];

export async function prepareReopening(tx: DbTransaction, data: TradeData, reason: string) {
  const { trade, received } = data;
  const credit = await readLinkedPartialReturn(tx, trade.id);
  if (!credit) return null;
  if (reason !== `Reopen net purchase orders retaining credit ${credit.revisionId} version ${trade.version}` ||
      credit.receiptId !== received?.id || data.source.length !== 1 ||
      new Set(credit.rows.map(r => r.stockItemId)).size !== credit.rows.length)
    throw Error("Refresh and confirm the exact posted return before reopening");
  const amended = await tx.execute(sql`SELECT id FROM public.intercompany_audit_events
    WHERE event_key=${"ic-receipt-amendment:" + credit.revisionId}`);
  if (amended.rows.length) throw Error("Receipt already historically amended");
  for (const company of [trade.sourceCompanyId, trade.destinationCompanyId].sort((a,b) => a-b)) {
    await lockCompany(tx, "closedPeriod", company);
    for (const date of [received.postingDate, credit.postingDate])
      await tx.execute(sql`SELECT public.erp_assert_accounting_date_open(${company},${date}::date)`);
  }
  return credit;
}

async function originalIssue(tx: DbTransaction, proof: Proof, credit: Credit, item: Row) {
  const { receipt } = proof;
  const [row] = await tx.select().from(journal).where(and(eq(journal.id, item.movementId),
    eq(journal.companyId, receipt.destinationCompanyId), eq(journal.locationId, receipt.locationId),
    eq(journal.stockItemId, item.stockItemId), eq(journal.sourceId, String(credit.revisionId)),
    eq(journal.sourceType, "linked-receipt-partial-return"))).for("update");
  if (!row || row.movementKind !== "issue" || row.reversalOfMovementId != null ||
      !toMoney(row.quantityDelta).negated().eq(item.quantity) ||
      !proof.items.some(i => i.id === item.receiptItemId && i.stockItemId === item.stockItemId) ||
      !proof.sales.get(item.stockItemId)?.movementIds.includes(row.id))
    throw Error("Unverified return issue");
  return row;
}

export async function restoreReturns(tx: DbTransaction, proof: Proof, credit: Credit, actor: EditIdentity) {
  const { locationId, destinationCompanyId: companyId } = proof.receipt;
  for (const item of credit.rows) {
    const row = await originalIssue(tx, proof, credit, item);
    const sourceType = "ic-return-reopen", sourceId = String(credit.revisionId);
    const request = buildExactStockMovementReversal({
      original: toMovementRecord(row), occurredAt: row.occurredAt.toISOString(),
      source: { sourceType, sourceId, idempotencyKey: sourceType + ":" + row.id },
      actor: { userId: actor.actorUserId, reason: "Reopen net linked receipt" },
    });
    const posted = await postStockMovementTx(tx, request, createDatabaseStockMovementAdapter());
    if (posted.idempotent || posted.movements.length !== 1 ||
        !toMoney(posted.value).toDecimalPlaces(2).eq(item.inventoryRelief)) throw Error("Return inverse mismatch");
    const delta = await reverseInventoryByExactValue(tx, locationId, item.stockItemId,
      Number(row.quantityDelta), toMoney(item.inventoryRelief).negated(), companyId);
    if (!delta || !toMoney(delta.valueDelta).eq(item.inventoryRelief)) throw Error("Return value mismatch");
    await tx.insert(inventoryValueMovements).values({
      companyId, locationId, stockItemId: item.stockItemId, sourceType, sourceId,
      sourceNumber: "IC-RETURN-REOPEN-" + sourceId, movementDate: credit.postingDate,
      quantityDelta: item.quantity, valueDelta: item.inventoryRelief,
    });
  }
}

async function reduceLines(tx: DbTransaction, data: TradeData, item: Row) {
  const source = defined(data.source[0].lines.find(l => l.id === item.sourceLineId), "source");
  const dest = defined(data.destination.lines.find(l => l.id === item.destinationLineId), "destination");
  if (!toMoney(source.quantity).eq(dest.quantity) || !toMoney(source.rate).eq(dest.rate) ||
      !toMoney(source.lineTotal).eq(dest.lineTotal)) throw Error("Linked return lines differ");
  for (const line of [source, dest]) {
    const changed = await tx.update(poLineItems).set({
      quantity: toMoney(line.quantity).minus(item.quantity).toFixed(3),
      lineTotal: toMoney(line.lineTotal).minus(item.goodsCredit).toFixed(2),
    }).where(and(eq(poLineItems.id, line.id), eq(poLineItems.poId, line.poId),
      eq(poLineItems.quantity, line.quantity), eq(poLineItems.lineTotal, line.lineTotal))).returning();
    if (changed.length !== 1) throw Error("Purchase line changed");
  }
}

async function netOrders(tx: DbTransaction, data: TradeData, credit: Credit) {
  const plan = planPartialReturnReplay(data, credit);
  const charges = await prepareDocumentCharge(tx, data, credit.documentCharges);
  for (const item of credit.rows) await reduceLines(tx, data, item);
  for (const po of [data.source[0].po, data.destination.po]) {
    if (!toMoney(po.itemsTotal ?? "0").eq(plan.goodsBefore)) throw Error("Order goods changed");
    await tx.update(purchaseOrders).set({ itemsTotal: plan.goodsAfter,
      documentCharges: credit.documentCharges, chargesEdited: true }).where(eq(purchaseOrders.id, po.id));
  }
  if (!charges.delta.isZero()) await tx.update(containerCharges).set({ amount: credit.documentCharges })
    .where(eq(containerCharges.id, defined(charges.existing, "document charge")));
  await tx.update(containers).set({ itemsTotal: plan.goodsAfter, grandTotal: plan.landedAfter,
    chargesTotal: toMoney(data.physical.chargesTotal ?? "0").plus(charges.delta).toFixed(2),
  }).where(eq(containers.id, data.physical.id));
}

export async function foldReturn(tx: DbTransaction, data: TradeData, credit: Credit, actor: EditIdentity) {
  const evidence = { foldedPartialReturnId: credit.revisionId, receiptId: credit.receiptId,
    originalCredit: credit, source: data.source, destination: data.destination };
  const revision = await beginRevisionTx(tx, data, {
    expectedVersion: data.trade.version, requestKey: "reopen-return:" + credit.revisionId,
    actorUserId: actor.actorUserId, initiatingCompanyId: actor.initiatingCompanyId,
    kind: "line_edit", amountAfter: credit.netLandedCost, postingDate: credit.postingDate,
    reason: "Carry posted supplier credit into both reopened purchase orders", evidence,
  });
  await netOrders(tx, data, credit);
  const voucher = await reclassReturnTx(tx, data, credit, actor);
  await completeRevisionTx(tx, data, revision.id, credit.netLandedCost, [voucher], actor, "line_edit", {
    foldedPartialReturnId: credit.revisionId, receiptId: credit.receiptId, retainedCredits: credit.voucherIds,
  });
  const reopened = await loadTradeTx(tx, data.trade.id, true);
  if (reopened.received || reopened.trade.version !== data.trade.version + 1) throw Error("Reopening incomplete");
}
