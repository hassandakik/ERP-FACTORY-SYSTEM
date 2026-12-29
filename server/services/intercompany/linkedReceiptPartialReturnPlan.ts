import { and, eq } from "drizzle-orm";
import { intercompanyDestinationReceiptItems, intercompanyTradeRevisions, inventory, stockItems } from "@shared/schema";
import type { DbTransaction } from "../../db";
import { sumMoney, toMoney } from "../../lib/money";
import { defined } from "@shared/defined";
import { cents, exactNonnegativeRate, exactPositiveQuantity, fullPoCost } from "./payment-core/tradeRevisionMath";
import { isNettedIntercompanyTradeTx, rejectEdit, type TradeData, type EditIdentity } from "./tradeSyncLoadTradeTx";
import { loadLinkedReceiptHoldStateTx } from "./holdLinkedReceiptTx";
import { prepareDocumentCharge } from "./linkedArticleAdditionPlan";
import { companyBusinessDate } from "../accounting/companyBusinessDate";

export type PartialReturnInput = {
  tradeId: number;
  expectedVersion: number;
  requestKey: string;
  postingDate: string;
  reason: string;
  partialReturn: {
    receiptId: number;
    documentCharges: string;
    documentReference: string;
    confirmed: true;
    rows: { receiptItemId: number; quantity: string; reference: string }[];
  };
};

function assertReceiptProvenance(data: TradeData, input: PartialReturnInput, actor: EditIdentity) {
  const r = data.received;
  if (
    actor.initiatingCompanyId !== data.trade.destinationCompanyId ||
    !r ||
    r.id !== input.partialReturn.receiptId ||
    r.accountingBasis !== "git" ||
    !cents(r.localChargeTotal).isZero() ||
    r.localChargeVoucherId !== null
  )
    rejectEdit("Return requires the current uncharged receiving-company receipt", "IC_PARTIAL_RETURN_SCOPE");
  return r;
}
async function requireReturnScope(tx: DbTransaction, data: TradeData, input: PartialReturnInput, actor: EditIdentity) {
  const r = assertReceiptProvenance(data, input, actor);
  if (
    data.originKind !== "excel" ||
    data.source.length !== 1 ||
    data.physical.deletedAt ||
    !data.policy.tradeEnabled ||
    data.trade.version !== input.expectedVersion ||
    !(await isNettedIntercompanyTradeTx(tx, data.trade.id))
  )
    rejectEdit("Return requires an active netted Excel receipt", "IC_PARTIAL_RETURN_SCOPE");
  await assertReturnLifecycle(tx, r, input, actor);
  await assertNewReturn(tx, data, input);
  return r;
}
async function assertReturnLifecycle(
  tx: DbTransaction,
  r: NonNullable<TradeData["received"]>,
  input: PartialReturnInput,
  actor: EditIdentity
) {
  const lifecycle = await loadLinkedReceiptHoldStateTx(tx, { companyId: actor.initiatingCompanyId, receiptId: r.id });
  if (
    lifecycle.state !== "active" ||
    lifecycle.version !== 1 ||
    !lifecycle.postingDate ||
    input.postingDate < lifecycle.postingDate ||
    input.postingDate > (await companyBusinessDate(actor.initiatingCompanyId, tx))
  )
    rejectEdit("Return must be on or after the original active receipt, not in the future", "IC_PARTIAL_RETURN_DATE");
}
async function assertNewReturn(tx: DbTransaction, data: TradeData, input: PartialReturnInput) {
  const prior = await tx
    .select({ id: intercompanyTradeRevisions.id })
    .from(intercompanyTradeRevisions)
    .where(
      and(eq(intercompanyTradeRevisions.tradeId, data.trade.id), eq(intercompanyTradeRevisions.kind, "partial_return"))
    );
  if (prior.length)
    rejectEdit(
      "This receipt has already been partially returned; review the existing credit",
      "IC_PARTIAL_RETURN_EXISTS"
    );
  if (
    !input.partialReturn.confirmed ||
    input.reason.trim().length < 8 ||
    input.partialReturn.documentReference.trim().length < 5
  )
    rejectEdit("Confirm the real supplier credit and returned references", "IC_PARTIAL_RETURN_EVIDENCE");
}

function matchedPurchaseLine(data: TradeData, stockId: number) {
  const destination = data.destination.lines.filter((l) => l.stockItemId === stockId);
  const links = destination.length === 1 ? data.links.filter((l) => l.destinationLineId === destination[0].id) : [];
  const source = links.length === 1 ? data.source[0].lines.filter((l) => l.id === links[0].sourceLineId) : [];
  if (
    destination.length !== 1 ||
    source.length !== 1 ||
    !toMoney(destination[0].quantity).eq(source[0].quantity) ||
    !cents(destination[0].rate).eq(source[0].rate) ||
    !cents(destination[0].lineTotal).eq(source[0].lineTotal)
  )
    rejectEdit("Return requires one exact matching purchase line in each company", "IC_PARTIAL_RETURN_LINES");
  return { source: source[0], destination: destination[0] };
}

function validateReturnRefs(
  row: PartialReturnInput["partialReturn"]["rows"][number],
  qty: ReturnType<typeof exactPositiveQuantity>,
  item: typeof intercompanyDestinationReceiptItems.$inferSelect,
  destination: TradeData["destination"]["lines"][number]
) {
  if (
    !qty.isInteger() ||
    qty.gt(item.quantity) ||
    qty.gt(destination.quantity) ||
    !toMoney(item.quantity).eq(destination.quantity)
  )
    rejectEdit("Return quantity cannot exceed the received whole bales", "IC_PARTIAL_RETURN_QUANTITY");
  const refs = row.reference.split(/[\s,;]+/).filter(Boolean);
  if (
    refs.length !== qty.toNumber() ||
    refs.some((ref) => !/^REF\d+$/i.test(ref)) ||
    new Set(refs.map((ref) => ref.toUpperCase())).size !== refs.length
  )
    rejectEdit("Enter one unique physical REF number per returned bale", "IC_PARTIAL_RETURN_REFERENCES");
  return refs;
}

async function prepareReturnRow(
  tx: DbTransaction,
  data: TradeData,
  receipt: NonNullable<TradeData["received"]>,
  row: PartialReturnInput["partialReturn"]["rows"][number]
) {
  const [item] = await tx
    .select()
    .from(intercompanyDestinationReceiptItems)
    .where(
      and(
        eq(intercompanyDestinationReceiptItems.receiptId, receipt.id),
        eq(intercompanyDestinationReceiptItems.id, row.receiptItemId)
      )
    )
    .for("update");
  if (!item) rejectEdit("Returned article is not on this receipt", "IC_PARTIAL_RETURN_ITEM");
  const qty = exactPositiveQuantity(row.quantity);
  const line = matchedPurchaseLine(data, item.stockItemId);
  const refs = validateReturnRefs(row, qty, item, line.destination);
  const [stock] = await tx
    .select()
    .from(inventory)
    .where(
      and(
        eq(inventory.companyId, receipt.destinationCompanyId),
        eq(inventory.locationId, receipt.locationId),
        eq(inventory.stockItemId, item.stockItemId)
      )
    )
    .for("update");
  if (!stock || toMoney(stock.quantity).lt(qty) || toMoney(stock.totalValue).lt(0))
    rejectEdit("Insufficient available stock for this return", "IC_PARTIAL_RETURN_STOCK");
  const [product] = await tx
    .select({ code: stockItems.code, name: stockItems.name })
    .from(stockItems)
    .where(and(eq(stockItems.companyId, receipt.destinationCompanyId), eq(stockItems.id, item.stockItemId)));
  if (!product) rejectEdit("Return article is not in the receiving company", "IC_PARTIAL_RETURN_ITEM");
  return {
    receiptItemId: item.id,
    stockItemId: item.stockItemId,
    sourceLineId: line.source.id,
    destinationLineId: line.destination.id,
    articleCode: product.code,
    itemName: product.name,
    quantity: qty.toFixed(3),
    reference: refs.map((ref) => ref.toUpperCase()).join(","),
    originalQuantity: item.quantity,
    goodsCredit: cents(qty.times(line.destination.rate)).toFixed(2),
    beforeQuantity: stock.quantity,
    beforeValue: stock.totalValue,
  };
}

export async function planPartialReturn(
  tx: DbTransaction,
  data: TradeData,
  input: PartialReturnInput,
  actor: EditIdentity
) {
  const receipt = await requireReturnScope(tx, data, input, actor);
  const requested = input.partialReturn.rows;
  if (!requested.length || new Set(requested.map((row) => row.receiptItemId)).size !== requested.length)
    rejectEdit("Choose distinct receipt items for return", "IC_PARTIAL_RETURN_LINES");
  const rows = [];
  for (const row of [...requested].sort((a, b) => a.receiptItemId - b.receiptItemId))
    rows.push(await prepareReturnRow(tx, data, receipt, row));
  const refs = rows.flatMap((row) => row.reference.split(","));
  if (new Set(refs).size !== refs.length)
    rejectEdit("A physical bale reference cannot be returned twice", "IC_PARTIAL_RETURN_REFERENCES");
  const source = defined(data.source[0], "original source PO").po;
  const oldDocumentCharges = cents(source.documentCharges ?? "0");
  const newDocumentCharges = exactNonnegativeRate(input.partialReturn.documentCharges);
  if (
    !oldDocumentCharges.eq(cents(data.destination.po.documentCharges ?? "0")) ||
    newDocumentCharges.gt(oldDocumentCharges)
  )
    rejectEdit(
      "Document charge credit must match both original POs and not increase charges",
      "IC_PARTIAL_RETURN_CHARGES"
    );
  await prepareDocumentCharge(tx, data, input.partialReturn.documentCharges);
  const goodsCredit = sumMoney(rows.map((row) => row.goodsCredit));
  const documentCredit = oldDocumentCharges.minus(newDocumentCharges);
  const totalCredit = goodsCredit.plus(documentCredit);
  const remaining = fullPoCost(data.destination.po).minus(totalCredit);
  assertPartialQuantity(data, rows, goodsCredit, remaining);
  return {
    receipt,
    source,
    rows,
    goodsCredit,
    documentCredit,
    totalCredit,
    remaining,
    newDocumentCharges,
    oldDocumentCharges,
  };
}

function assertPartialQuantity(
  data: TradeData,
  rows: { quantity: string }[],
  goodsCredit: ReturnType<typeof cents>,
  remaining: ReturnType<typeof cents>
) {
  if (
    !goodsCredit.gt(0) ||
    !remaining.gt(0) ||
    sumMoney(data.destination.lines.map((l) => l.quantity)).lte(sumMoney(rows.map((row) => row.quantity)))
  )
    rejectEdit("Use a separate cancellation workflow for a full return", "IC_PARTIAL_RETURN_FULL");
}
