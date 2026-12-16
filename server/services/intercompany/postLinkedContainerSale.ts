import { and, eq, sql } from "drizzle-orm";
import { containerSales, intercompanyAuditEvents, inventory } from "@shared/schema";
import { db, type DbTransaction } from "../../db";
import { reverseInventoryByExactValue } from "../../inventoryHelper";
import { MoneyDecimal } from "../../lib/money";
import { postErpVoucherTx } from "../accounting/erp-voucher-posting/erpVoucherPosting";
import { companyBusinessDate } from "../accounting/companyBusinessDate";
import { createDatabaseStockMovementAdapter } from "../inventory/databaseStockMovementAdapter";
import { postStockMovementTx } from "../inventory/stockMovementIntegrityService";
import { assertTransactionCompanyScope } from "../security/transactionCompanyScope";
import { auditDigest, validCutoverDate } from "./payment-core/cutoverAuditCore";
import { assertHistoricalReceiptAccountingTx } from "./historical-receipt/historicalReceiptAccounting";
import { withCommittedHistoricalLifecycleTx } from "./historical-receipt/committedHistoricalLifecycleAuthority";
import { linkedContainerSaleAccountsTx } from "./linkedContainerSaleAccounts";
import { planLinkedContainerSale } from "./planLinkedContainerSale";
import { verifyPristineLinkedReceiptStockTx } from "./verifyLinkedReceiptStock";
import { verifyLinkedReceiptJournalsTx } from "./verifyLinkedReceiptJournals";
import { assertTradeAccess, rejectEdit, withTradeScope, type EditIdentity, loadTradeTx } from "./tradeSync";
import { IMPORT_LOCK, type Trade } from "./tradeSyncLoadTradeTx";
import { requireReceivingPairPermission } from "./receivingAccess";
import { defined } from "@shared/defined";

export const linkedSaleEventKey = (tradeId: number) => "ic-linked-container-sold:" + tradeId;
export const LINKED_SALE_EVENT = "intercompany-linked-container-sold";

export type LinkedSaleInput = {
  tradeId: number;
  expectedVersion: number;
  receiptId: number;
  containerId: number;
  customerId: number;
  saleDate: string;
  commission: string;
  commissionAccountId?: number | null;
  containerCost: string;
  totalAmount: string;
  reason?: string | null;
};

function validate(input: LinkedSaleInput) {
  const ids = [input.tradeId, input.expectedVersion, input.receiptId, input.containerId, input.customerId];
  if (
    ids.some((id) => !Number.isSafeInteger(id) || id <= 0) ||
    !validCutoverDate(input.saleDate) ||
    [input.commission, input.containerCost, input.totalAmount].some(
      (amount) => !/^\d{1,13}(?:\.\d{1,2})?$/.test(amount)
    ) ||
    (input.reason?.length ?? 0) > 1000
  )
    rejectEdit("Enter a verified receipt, customer, sale date and exact USD amounts", "IC_LINKED_SALE_INPUT", 422);
}

async function issueReceiptStockTx(
  tx: DbTransaction,
  proof: Awaited<ReturnType<typeof verifyPristineLinkedReceiptStockTx>>,
  saleId: number,
  day: string,
  actor: EditIdentity
) {
  const { receipt, items, images } = proof;
  const adapter = createDatabaseStockMovementAdapter();
  const movementIds: number[] = [];
  for (const row of items) {
    const image = defined(images.get(row.stockItemId), `receipt stock image ${row.stockItemId}`);
    const removed = await reverseInventoryByExactValue(
      tx,
      receipt.locationId,
      row.stockItemId,
      Number(row.quantity),
      row.valueMoved,
      receipt.destinationCompanyId,
      "intercompany-linked-container-sale",
      saleId
    );
    const [remaining] = await tx
      .select()
      .from(inventory)
      .where(
        and(
          eq(inventory.companyId, receipt.destinationCompanyId),
          eq(inventory.locationId, receipt.locationId),
          eq(inventory.stockItemId, row.stockItemId)
        )
      );
    if (
      !removed ||
      !new MoneyDecimal(removed.valueDelta).eq(new MoneyDecimal(row.valueMoved).negated()) ||
      !remaining ||
      !new MoneyDecimal(remaining.quantity).eq(image.before.quantity) ||
      !new MoneyDecimal(remaining.totalValue).eq(image.before.totalValue)
    )
      throw new Error("Sale stock relief does not equal the verified original receipt quantity and value");
    const movement = await postStockMovementTx(
      tx,
      {
        companyId: receipt.destinationCompanyId,
        stockItemId: row.stockItemId,
        kind: "issue",
        fromLocationId: receipt.locationId,
        quantity: row.quantity,
        unitCost: new MoneyDecimal(row.valueMoved).div(row.quantity).toFixed(6),
        occurredAt: day + "T12:00:00.000Z",
        allowNegativeStock: false,
        source: {
          sourceType: "intercompany-linked-container-sale",
          sourceId: String(saleId),
          idempotencyKey: "ic-linked-sale:" + saleId + ":" + row.stockItemId,
        },
        actor: { userId: actor.actorUserId, reason: "Sell complete verified destination receipt" },
      },
      adapter
    );
    if (
      movement.idempotent ||
      movement.movements.length !== 1 ||
      !new MoneyDecimal(movement.value).toDecimalPlaces(2).eq(row.valueMoved)
    )
      throw new Error("Linked sale canonical stock issue does not match receipt value");
    movementIds.push(movement.movements[0].id);
  }
  return movementIds;
}

async function existingSaleTx(tx: DbTransaction, trade: Trade, input: LinkedSaleInput, fingerprint: string) {
  const [event] = await tx
    .select()
    .from(intercompanyAuditEvents)
    .where(eq(intercompanyAuditEvents.eventKey, linkedSaleEventKey(trade.id)));
  const [sale] = await tx
    .select()
    .from(containerSales)
    .where(
      and(eq(containerSales.companyId, trade.destinationCompanyId), eq(containerSales.containerId, input.containerId))
    )
    .for("update");
  if (!event && !sale) return null;
  const payload = event?.payload as { saleId?: number; fingerprint?: string; salesVoucherId?: number } | undefined;
  if (
    !sale ||
    event?.eventType !== LINKED_SALE_EVENT ||
    event.sourceCompanyId !== trade.sourceCompanyId ||
    event.relationshipId !== trade.relationshipId ||
    payload?.saleId !== sale.id ||
    payload.fingerprint !== fingerprint ||
    payload.salesVoucherId !== sale.voucherId
  )
    rejectEdit("Linked container sale already exists with different or incomplete evidence");
  return sale;
}

async function postSaleTx(tx: DbTransaction, trade: Trade, input: LinkedSaleInput, actor: EditIdentity) {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(${IMPORT_LOCK},${trade.sourceCompanyId})`);
  const fingerprint = auditDigest({ ...input, reason: input.reason?.trim() ?? "" });
  const previous = await existingSaleTx(tx, trade, input, fingerprint);
  if (previous) return previous;
  const {data,basis,proof}=await verifyLinkedSaleReceiptTx(tx,trade,input);
  const accounts = await linkedContainerSaleAccountsTx(tx, {
    companyId: trade.destinationCompanyId,
    customerId: input.customerId,
    commissionAccountId: input.commissionAccountId,
    hasCommission: new MoneyDecimal(input.commission).gt(0),
    inventoryAccountId: proof.receipt.inventoryAccountId,
    git: basis === "git",
  });
  const plan = planLinkedContainerSale({
    tradeId: trade.id,
    receiptId: proof.receipt.id,
    companyId: actor.initiatingCompanyId,
    destinationCompanyId: trade.destinationCompanyId,
    currentTradeVersion: data.trade.version,
    expectedTradeVersion: input.expectedVersion,
    activeReceipt: true,
    alreadySold: false,
    periodOpen: true,
    verifiedReceiptAndStock: true,
    basis,
    landedCost: proof.receipt.landedCost,
    localChargeTotal: proof.receipt.localChargeTotal,
    commission: input.commission,
    ...accounts,
    items: proof.items.map((row) => (buildStockItemIdFields(row))),
  });
  if (
    !new MoneyDecimal(input.containerCost).eq(plan.containerCost) ||
    !new MoneyDecimal(input.totalAmount).eq(plan.totalAmount)
  )
    rejectEdit("Receipt landed cost or commission changed; refresh the sale amount");
  const companyId = trade.destinationCompanyId;
  const description = "Linked container sale " + data.physical.containerNumber;
  const posting = {
    companyId,
    voucherDate: input.saleDate,
    currency: "USD",
    sourceModule: "INTERCOMPANY_CONTAINER",
    actor: { userId: actor.actorUserId, reason: input.reason?.trim() || description },
    locationId: proof.receipt.locationId,
  };
  const revenue = await postErpVoucherTx(tx, {
    ...posting,
    voucherType: "Sales",
    description,
    source: { type: "ic-linked-container-sale", id: trade.id },
    lines: plan.sales,
  });
  const cogs = plan.cogs.length
    ? await postErpVoucherTx(tx, {
        ...posting,
        voucherType: "Journal",
        voucherNumber: "COGS-" + revenue.voucher.id,
        description: "Exact linked container stock cost",
        source: { type: "ic-linked-container-sale-cogs", id: trade.id },
        lines: plan.cogs,
      })
    : null;
  if (revenue.replayed || cogs?.replayed) throw new Error("Unreconciled linked sale posting already exists");
  const [sale] = await tx
    .insert(containerSales)
    .values({
      companyId,
      containerId: input.containerId,
      customerId: input.customerId,
      saleDate: input.saleDate,
      containerCost: plan.containerCost,
      commission: plan.commission,
      commissionAccountId: accounts.commissionAccountId,
      totalAmount: plan.totalAmount,
      currency: "USD",
      paymentStatus: "PENDING",
      paidAmount: "0.00",
      voucherId: revenue.voucher.id,
      notes: input.reason?.trim() || null,
    })
    .returning();
  const movementIds = await issueReceiptStockTx(tx, proof, sale.id, input.saleDate, actor);
  await assertTransactionCompanyScope(tx, trade.sourceCompanyId);
  await tx.insert(intercompanyAuditEvents).values({
    eventKey: linkedSaleEventKey(trade.id),
    eventType: LINKED_SALE_EVENT,
    relationshipId: trade.relationshipId,
    sourceCompanyId: trade.sourceCompanyId,
    actorUserId: actor.actorUserId,
    sourceReference: String(trade.id),
    payload: {
      tradeId: trade.id,
      receiptId: proof.receipt.id,
      containerId: input.containerId,
      destinationCompanyId: companyId,
      saleId: sale.id,
      saleDate: input.saleDate,
      fingerprint,
      salesVoucherId: revenue.voucher.id,
      cogsVoucherId: cogs?.voucher.id ?? null,
      movementIds,
      containerCost: plan.containerCost,
      noPropertiesStockOrSupplierChanges: true,
    },
  });
  return sale;
}

function buildStockItemIdFields(row: {
  id: number;
  receiptId: number;
  stockItemId: number;
  quantity: string;
  landedValue: string;
  valueMoved: string;
  canonicalMovementId: number;
}) {
  return {
    stockItemId: row.stockItemId,
    movementId: row.canonicalMovementId,
    quantity: row.quantity,
    value: row.valueMoved,
  };
}

/** Isolated committed historical database only. Preserve the canonical
 * Properties container and immutable receipt; sale belongs to destination. */
export async function sellLinkedContainer(input: LinkedSaleInput, actor: EditIdentity) {
  validate(input);
  const trade = await assertTradeAccess(input.tradeId, actor);
  if (trade.destinationCompanyId !== actor.initiatingCompanyId || trade.physicalContainerId !== input.containerId)
    rejectEdit("Sell linked goods from the receiving ERP company only", "IC_LINKED_SALE_SCOPE", 403);
  await requireReceivingPairPermission(trade, actor);
  return withTradeScope(actor, [trade.sourceCompanyId, trade.destinationCompanyId], () =>
    db.transaction(
      (tx) => withCommittedHistoricalLifecycleTx(tx, trade, actor, "sale", () => postSaleTx(tx, trade, input, actor)),
      { isolationLevel: "serializable" }
    )
  );
}

async function verifyLinkedSaleReceiptTx(tx: DbTransaction, trade: Trade, input: LinkedSaleInput) {
  const data = await loadTradeTx(tx, trade.id, true, true);
  if (
    data.trade.version !== input.expectedVersion ||
    data.received?.id !== input.receiptId ||
    data.physical.id !== input.containerId ||
    data.physical.deletedAt ||
    data.physical.status !== "OTW" ||
    data.physical.offloadDate !== null ||
    data.originKind !== "historical-po"
  )
    rejectEdit("Linked sale requires an unchanged current historical receipt");
  if (
    input.saleDate < data.received.postingDate ||
    input.saleDate > (await companyBusinessDate(trade.destinationCompanyId, tx))
  )
    rejectEdit("Sale date must be on or after receipt and not in the future");
  const basis = await assertHistoricalReceiptAccountingTx(tx, data, input.saleDate);
  if (basis !== data.received.accountingBasis) rejectEdit("Original receipt accounting basis changed");
  const proof = await verifyPristineLinkedReceiptStockTx(tx, data);
  await verifyLinkedReceiptJournalsTx(tx, proof.receipt, proof.localCharges);
  return { data, basis, proof };
}
