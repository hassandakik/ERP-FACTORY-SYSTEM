import { freightOnlyPatch } from "./lockedFreightRevision";
import { eq, and } from "drizzle-orm";
import { containerCharges, containers, intercompanyImportBatchContainers, purchaseOrders } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { assertTransactionCompanyScope } from "../../security/transactionCompanyScope";
import { MoneyDecimal, sumMoney } from "../../../lib/money";
import { cents, fullPoCost, signedPair, requireCostEqual } from "../payment-core/tradeRevisionMath";
import { readHistoricalFreightContext } from "../historicalFreightAccount";
import type { TradeData } from "../tradeSyncLoadTradeTx";
import { prepareFreightReallocationTx, type HistoricalFreightPayerChange } from "../historicalFreightReallocation";
import { normalizeFreightCreditor } from "@shared/historicalFreightReallocation";
import {
  historicalPostingTargets,
  historicalVoucherPoster,
  postHistoricalFreightTx,
  postHistoricalResaleTx,
  type HistoricalPostingInput,
} from "./historicalPoCostAdjustmentPosting";

export const historicalChargeFields = [
  "freight",
  "surcharge",
  "fumigation",
  "documentCharges",
  "discount",
  "otherCharges",
] as const;
export type HistoricalChargeField = (typeof historicalChargeFields)[number];
export type HistoricalChargeAmounts = Record<HistoricalChargeField, string>;
const displayType: Record<HistoricalChargeField, string> = {
  freight: "Freight",
  surcharge: "Surcharge",
  fumigation: "Fumigation",
  documentCharges: "Document Charges",
  discount: "Discount",
  otherCharges: "Other Charges",
};
const exactField = (raw: unknown) => {
  if (typeof raw !== "string" || !/^\d+(?:\.\d{1,2})?$/.test(raw) || raw.length > 20)
    throw new Error("Charge amounts must be nonnegative exact USD cents");
  return cents(raw).toFixed(2);
};
export function normalizeHistoricalCharges(values: HistoricalChargeAmounts): HistoricalChargeAmounts {
  return Object.fromEntries(
    historicalChargeFields.map((field) => [field, exactField(values[field])])
  ) as HistoricalChargeAmounts;
}
function storedCharges(po: Pick<typeof purchaseOrders.$inferSelect, HistoricalChargeField>): HistoricalChargeAmounts {
  return Object.fromEntries(
    historicalChargeFields.map((field) => [field, cents(po[field] ?? "0").toFixed(2)])
  ) as HistoricalChargeAmounts;
}
export function historicalChargeTotal(c: HistoricalChargeAmounts) {
  return sumMoney(
    historicalChargeFields.map((field) => (field === "discount" ? cents(c[field]).negated() : cents(c[field])))
  );
}

/** Preserve original payer and article identities. Split ONLY changed freight
 * from the supplier delta, and never charge the historical gross freight again.
 */
export function planHistoricalCostSplit(input: {
  before: HistoricalChargeAmounts;
  after: HistoricalChargeAmounts;
  goodsBefore: string;
  goodsAfter: string;
  parentFreight: boolean;
}) {
  const before = normalizeHistoricalCharges(input.before),
    after = normalizeHistoricalCharges(input.after);
  const goods = cents(input.goodsAfter),
    goodsDelta = goods.minus(cents(input.goodsBefore));
  const chargeDelta = historicalChargeTotal(after).minus(historicalChargeTotal(before));
  const totalDelta = goodsDelta.plus(chargeDelta);
  const freightDelta = input.parentFreight ? cents(after.freight).minus(cents(before.freight)) : new MoneyDecimal(0);
  const supplierDelta = totalDelta.minus(freightDelta);
  const landed = goods.plus(historicalChargeTotal(after));
  if (!goods.gt(0) || !landed.gt(0)) throw new Error("Revised purchase and landed cost must remain positive");
  return {
    before,
    after,
    goods: goods.toFixed(2),
    goodsDelta: goodsDelta.toFixed(2),
    chargeDelta: chargeDelta.toFixed(2),
    totalDelta: totalDelta.toFixed(2),
    freightDelta: freightDelta.toFixed(2),
    supplierDelta: supplierDelta.toFixed(2),
    landed: landed.toFixed(2),
    changed: historicalChargeFields.filter((field) => before[field] !== after[field]),
  };
}

export async function prepareHistoricalCostAdjustment(
  tx: DbTransaction,
  { data, goodsAfter, requested, postingDate, payerChange }: AdjustmentContext
) {
  validateHistoricalOrigin(data);
  const source = data.source[0].po,
    destination = data.destination.po;
  const hasLinkedResalePayerFields = () => source.freightPaidBy !== "supplier" ||
    destination.freightPaidBy !== "supplier" ||
    source.freightOwnAccountId ||
    source.freightParentAccountId ||
    destination.freightOwnAccountId ||
    destination.freightParentAccountId;
  if (hasLinkedResalePayerFields())
    throw new Error("Linked resale payer fields do not match immutable conversion");
  const before = storedCharges(source),
    other = storedCharges(destination);
  if (historicalChargeFields.some((field) => before[field] !== other[field]))
    throw new Error("Linked source and destination charge fields disagree");
  const freight = await readHistoricalFreightContext(tx, {
    tradeId: data.trade.id,
    containerId: data.physical.id,
    propertiesId: data.trade.sourceCompanyId,
  });
  const plan = planHistoricalCostSplit({
    before,
    after: requested ?? before,
    goodsBefore: source.itemsTotal ?? "0",
    goodsAfter,
    parentFreight: freight.payer === "parent",
  });
  requireCostEqual("Revised full PO cost", cents(plan.landed), fullPoCost(source).plus(plan.totalDelta));
  if (payerChange || freight.effectiveCorrection) {
    if (!freight.freightEditable)
      throw new Error("Complete original freight account migration before reclassifying its creditor");
    const prior = normalizeFreightCreditor({ payer: freight.payer, accountId: freight.successorAccountId });
    const split = await prepareFreightReallocationTx(
      tx,
      data,
      prior,
      payerChange,
      before.freight,
      plan.after.freight,
      plan.totalDelta,
      postingDate
    );
    const revised = { ...plan, supplierDelta: split.supplierDelta, freightDelta: split.freightDelta };
    const evidence = {
      version: 3 as const,
      before: revised.before,
      after: revised.after,
      goodsDelta: revised.goodsDelta,
      chargeDelta: revised.chargeDelta,
      totalDelta: revised.totalDelta,
      supplierDelta: revised.supplierDelta,
      freightDelta: revised.freightDelta,
      originalFreightAccountId: freight.originalAccountId,
      originalSuccessorAccountId: freight.originalSuccessorAccountId,
      freightHandoverEventId: freight.handoverEventId,
      payerBefore: split.before,
      payerAfter: split.after,
      freightLegs: split.freightLegs,
      confirmedUnpaidFreight: split.changed && payerChange?.confirmedUnpaidFreight === true,
    };
    return { plan: revised, freight, evidence, payerChanged: split.changed };
  }
  if (
    !cents(plan.freightDelta).isZero() &&
    (!freight.freightEditable || !freight.successorAccountId || !freight.handoverEventId)
  )
    throw new Error(
      "Migrate original parent freight account #" +
        freight.originalAccountId +
        " to Properties using the historical freight handover in Account Migration before changing freight."
    );
  const evidence = {
    version: 2 as const,
    before: plan.before,
    after: plan.after,
    goodsDelta: plan.goodsDelta,
    chargeDelta: plan.chargeDelta,
    totalDelta: plan.totalDelta,
    supplierDelta: plan.supplierDelta,
    freightDelta: plan.freightDelta,
    originalFreightAccountId: freight.originalAccountId,
    freightAccountId: cents(plan.freightDelta).isZero() ? null : freight.successorAccountId,
    freightHandoverEventId: cents(plan.freightDelta).isZero() ? null : freight.handoverEventId,
  };
  return { plan, freight, evidence, payerChanged: false };
}

type Prepared = Awaited<ReturnType<typeof prepareHistoricalCostAdjustment>>;
/** Called only by the already authorized historical revision transaction.
 * Source supplier and freight creditors are posted separately; the internal
 * resale changes by the net landed difference, never by a second gross cost.
 */
export async function applyHistoricalCostAdjustmentTx(
  tx: DbTransaction,
  data: TradeData,
  prepared: Prepared,
  input: HistoricalPostingInput
) {
  const { plan } = prepared,
    source = data.source[0].po;
  const supplierDelta = cents(plan.supplierDelta),
    freightDelta = cents(plan.freightDelta),
    total = cents(plan.totalDelta);
  const sourceId = data.trade.sourceCompanyId,
    destId = data.trade.destinationCompanyId;
  const targets = historicalPostingTargets(data),
    purchase = targets.purchase;
  const vouchers: number[] = [];
  const post = historicalVoucherPoster(tx, data, prepared, input, vouchers);
  if (!supplierDelta.isZero())
    await post(
      sourceId,
      "supplier",
      signedPair(
        { ledgerAccountId: purchase },
        { supplierId: source.supplierId },
        supplierDelta,
        "External supplier cost adjustment"
      )
    );
  await postHistoricalFreightTx(tx, data, prepared, post, { purchase, freightDelta });
  await postHistoricalResaleTx(data, post, targets, total);
  const patch = freightOnlyPatch(plan) ?? { ...plan.after, itemsTotal: plan.goods, chargesEdited: true };
  await assertTransactionCompanyScope(tx, sourceId);
  await tx
    .update(purchaseOrders)
    .set(patch)
    .where(and(eq(purchaseOrders.id, source.id), eq(purchaseOrders.companyId, sourceId)));
  await assertTransactionCompanyScope(tx, destId);
  await tx
    .update(purchaseOrders)
    .set(patch)
    .where(and(eq(purchaseOrders.id, data.destination.po.id), eq(purchaseOrders.companyId, destId)));
  await assertTransactionCompanyScope(tx, sourceId);
  for (const field of plan.changed) {
    const change = cents(plan.after[field]).minus(plan.before[field]);
    // Append signed charge deltas: the immutable original manifest and charge
    // entries remain intact. Discount reduces landed cost.
    await tx.insert(containerCharges).values({
      containerId: data.physical.id,
      chargeType: displayType[field],
      amount: (field === "discount" ? change.negated() : change).toFixed(2),
      ledgerAccountId: null,
    });
  }
  await tx
    .update(containers)
    .set({
      itemsTotal: plan.goods,
      chargesTotal: historicalChargeTotal(plan.after).toFixed(2),
      grandTotal: plan.landed,
    })
    .where(and(eq(containers.id, data.physical.id), eq(containers.companyId, sourceId)));
  await tx
    .update(intercompanyImportBatchContainers)
    .set({
      confirmedLandedCost: plan.landed,
      chargesConfirmed: true,
      chargeEvidenceReference: data.imported.chargeEvidenceReference ?? input.reason,
    })
    .where(eq(intercompanyImportBatchContainers.id, data.imported.id));
  return { amountAfter: plan.landed, vouchers };
}

function validateHistoricalOrigin(data: TradeData) {
  if (data.originKind !== "historical-po" || data.source.length !== 1 || !data.historicalReceiptBasis)
    throw new Error("Historical single-PO cost evidence required");
}

type AdjustmentContext = {
  data: TradeData;
  goodsAfter: string;
  requested: HistoricalChargeAmounts | undefined;
  postingDate: string;
  payerChange?: HistoricalFreightPayerChange;
};
