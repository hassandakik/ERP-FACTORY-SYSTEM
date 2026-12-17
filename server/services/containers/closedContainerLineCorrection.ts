import { sql } from "drizzle-orm";
import { db, type DbTransaction, type DatabaseOrTransaction } from "../../db";
import { allocateCents, toMoney } from "../../lib/money";
import { postErpVoucherTx, type ErpVoucherLine } from "../accounting/erp-voucher-posting/erpVoucherPosting";
import { isPerpetualInventoryActive } from "../accounting/perpetualInventory/cutover";
import { systemAccountIdsTx } from "../accounting/perpetualInventory/linkedJournal";
import { getOrCreateInventoryControlAccount } from "../accounting/inventoryControlAccount";
import {
  beginSourceCorrection,
  readSourceRevisions,
  checkSourceRevision,
  recordSourceRevision,
  MANAGEMENT_SOURCE_MODULE,
  sourceRefuse,
  type SourceActor,
} from "../accounting/managementSourceRevisions";
import { companyClosedThroughTx } from "../accounting/voucherCorrection";
import {
  applyReviewedStockRevaluationTx,
  exactAmount,
  type ReviewedAllocation,
  type ReviewedAllocationEvidence,
} from "./reviewedStockRevaluation";
import {
  readEligibleContainerLineTx,
  readSingleOffloadItemTx,
  verifyOriginalPurchaseVoucherTx,
  type ContainerLineSource,
} from "./closedContainerLineSource";
import { defined } from "@shared/defined";

export type ContainerLinePayload = {
  poId: number;
  poLineId: number;
  containerId: number;
  offloadIds: number[];
  offloadItemId: number;
  stockItemId: number;
  supplierId: number;
  quantity: string;
  returnedQuantity: string;
  beforeRate: string;
  afterRate: string;
  delta: string;
  supplierDelta: string;
  returnedDelta: string;
  stockDelta: string;
  soldDelta: string;
  purchasesAccountId: number;
  allocations: ReviewedAllocationEvidence[];
  periodic: boolean;
};
export async function readContainerLineCorrections(executor: DatabaseOrTransaction, companyId: number, poId: number) {
  const r = await executor.execute<{
    poLineId: number;
    revision: number;
    voucherId: number;
    date: string;
    payload: ContainerLinePayload;
    reason: string;
    actorId: string;
    createdAt: string;
  }>(sql`SELECT source_id AS "poLineId",revision,correction_voucher_id AS "voucherId",posting_date::text AS date,payload,reason,actor_id AS "actorId",created_at AS "createdAt"
 FROM erp_management_source_revisions WHERE company_id=${companyId} AND source_kind='container-line' AND payload->>'poId'=${String(poId)} ORDER BY source_id,revision`);
  return r.rows;
}

/** Original PO lines with the effective (latest corrected) unit cost; the
 * stored line is never rewritten once its period is closed. */
export async function readContainerLineCorrectionOptions(companyId: number, poId: number) {
  const through = await companyClosedThroughTx(db, companyId);
  const lines =
    await db.execute(sql`SELECT l.id,l.stock_item_id AS "stockItemId",si.code,si.name,l.quantity::text AS quantity,l.rate::text AS rate
 FROM po_line_items l JOIN purchase_orders po ON po.id=l.po_id AND po.company_id=${companyId} JOIN stock_items si ON si.id=l.stock_item_id
 WHERE po.id=${poId} ORDER BY l.id`);
  const history = await readContainerLineCorrections(db, companyId, poId);
  return {
    closedThrough: through,
    history,
    lines: lines.rows.map((l) => {
      const last = history.filter((h) => h.poLineId === l.id).at(-1);
      return { ...l, effectiveRate: last?.payload.afterRate ?? l.rate, revision: last?.revision ?? 0 };
    }),
  };
}

type Money = ReturnType<typeof toMoney>;
type LineCorrectionInput = {
  companyId: number;
  poLineId: number;
  newRate: string;
  allocations: ReviewedAllocation[];
  expectedRevision: number;
  reason: string;
  actor: SourceActor;
};
type LineCorrectionPlan = {
  input: LineCorrectionInput;
  date: string;
  s: ContainerLineSource;
  offloadId: number;
  offloadItemId: number;
  originalVoucherId: number;
  purchasesAccountId: number;
  quantity: Money;
  returned: Money;
  beforeRate: Money;
  afterRate: Money;
  delta: Money;
  keptDelta: Money;
  returnedDelta: Money;
};

// Returned goods were credited to the supplier at the original rate; the
// supplier owes the same price difference on them, so only the kept share
// changes the payable, and the returned share never touches stock.
async function splitReturnedShareTx(
  tx: DbTransaction,
  companyId: number,
  offloadItemId: number,
  quantity: Money,
  delta: Money
) {
  const returned = toMoney(
    (
      (
        await tx.execute(sql`SELECT COALESCE(sum(quantity),0)::text AS q FROM erp_supplier_return_lines
 WHERE company_id=${companyId} AND offload_item_id=${offloadItemId}`)
      ).rows[0] as { q: string }
    ).q
  );
  if (returned.gt(quantity)) sourceRefuse("Supplier returns exceed the received quantity.");
  const [keptDelta, returnedDelta] = returned.isZero()
    ? [delta, toMoney(0)]
    : allocateCents([quantity.minus(returned), returned], delta);
  if (keptDelta.isZero())
    sourceRefuse("The whole line was returned; the price difference belongs on the supplier return.");
  return { returned, keptDelta, returnedDelta };
}

async function buildLineCorrectionLinesTx(
  tx: DbTransaction,
  plan: LineCorrectionPlan,
  amounts: { stockDelta: Money; sold: Money; perpetual: boolean; narration: string }
) {
  const { companyId } = plan.input;
  const { stockDelta, sold, narration } = amounts;
  const signed = (target: Partial<ErpVoucherLine>, amount: Money): ErpVoucherLine => ({
    ...target,
    debit: amount.gt(0) ? amount.toFixed(2) : "0",
    credit: amount.lt(0) ? amount.abs().toFixed(2) : "0",
    narration,
  });
  const lines: ErpVoucherLine[] = [signed({ supplierId: plan.s.supplierId }, plan.keptDelta.negated())];
  if (amounts.perpetual) {
    const inventoryId = (await getOrCreateInventoryControlAccount(tx, companyId)).id,
      cogsId = defined((await systemAccountIdsTx(tx, companyId, ["COGS"])).get("COGS"), "COGS system account");
    if (!stockDelta.isZero()) lines.push(signed({ ledgerAccountId: inventoryId }, stockDelta));
    if (!sold.isZero()) lines.push(signed({ ledgerAccountId: cogsId }, sold));
  } else lines.push(signed({ ledgerAccountId: plan.purchasesAccountId }, plan.keptDelta));
  return lines;
}

function lineCorrectionPayload(
  plan: LineCorrectionPlan,
  outcome: { stockDelta: Money; sold: Money; evidence: ReviewedAllocationEvidence[]; perpetual: boolean }
): ContainerLinePayload {
  const { s } = plan;
  return {
    poId: s.poId,
    poLineId: plan.input.poLineId,
    containerId: s.containerId,
    offloadIds: [plan.offloadId],
    offloadItemId: plan.offloadItemId,
    stockItemId: s.stockItemId,
    supplierId: s.supplierId,
    quantity: plan.quantity.toFixed(3),
    returnedQuantity: plan.returned.toFixed(3),
    beforeRate: plan.beforeRate.toFixed(2),
    afterRate: plan.afterRate.toFixed(2),
    delta: plan.delta.toFixed(2),
    supplierDelta: plan.keptDelta.toFixed(2),
    returnedDelta: plan.returnedDelta.toFixed(2),
    stockDelta: outcome.stockDelta.toFixed(2),
    soldDelta: outcome.sold.toFixed(2),
    purchasesAccountId: plan.purchasesAccountId,
    allocations: outcome.evidence,
    periodic: !outcome.perpetual,
  };
}

/** Revalues reviewed stock, posts the dated journal and records the revision. */
async function postLineCorrectionTx(tx: DbTransaction, plan: LineCorrectionPlan) {
  const { companyId, poLineId, actor, reason } = plan.input;
  const { date, s } = plan;
  const revision = plan.input.expectedRevision + 1;
  const { stockDelta, evidence } = await applyReviewedStockRevaluationTx(tx, {
    companyId,
    date,
    sourceType: "management-container-line",
    sourceId: poLineId + ":" + revision,
    sourceNumber: "MG-LINE-" + poLineId + "-" + revision,
    items: [{ stockItemId: s.stockItemId, quantity: plan.quantity.minus(plan.returned), share: plan.keptDelta }],
    allocations: plan.input.allocations,
  });
  const sold = plan.keptDelta.minus(stockDelta),
    perpetual = await isPerpetualInventoryActive(tx, companyId, date);
  const narration = "Purchase price correction " + s.poNumber + " / " + s.containerNumber;
  const lines = await buildLineCorrectionLinesTx(tx, plan, { stockDelta, sold, perpetual, narration });
  const posted = await postErpVoucherTx(tx, {
    companyId,
    voucherType: "Journal",
    voucherDate: date,
    effectiveDate: date,
    currency: "USD",
    sourceModule: MANAGEMENT_SOURCE_MODULE,
    description: narration,
    lines,
    source: { type: "management-container-line", id: companyId + ":" + poLineId, revision },
    actor: { ...actor, reason },
  });
  if (posted.replayed) sourceRefuse("Purchase price correction already posted; reload.");
  const payload = lineCorrectionPayload(plan, { stockDelta, sold, evidence, perpetual });
  await recordSourceRevision(tx, {
    companyId,
    kind: "container-line",
    id: poLineId,
    revision,
    originalVoucherId: plan.originalVoucherId,
    voucherId: posted.voucher.id,
    date,
    payload,
    actor,
    reason,
  });
  return { changed: true, revision, voucherId: posted.voucher.id, date, ...payload };
}

/**
 * Corrects the purchase price of a closed-period PO line whose goods were
 * received. The PO, its voucher and the offload stay untouched; one dated
 * journal in the open period moves the supplier payable by the share not
 * already returned, revalues reviewed on-hand stock, and expenses the share
 * that left stock (periodic: Purchases; perpetual: COGS / return variance).
 */
export async function correctClosedContainerLineTx(tx: DbTransaction, p: LineCorrectionInput) {
  const { companyId, poLineId, actor, reason, expectedRevision } = p;
  const { through, date } = await beginSourceCorrection(tx, {
    companyId,
    kind: "container-line",
    id: poLineId,
    actor,
    reason,
    expectedRevision,
  });
  const s = await readEligibleContainerLineTx(tx, companyId, poLineId, through);
  const { offloadId, item } = await readSingleOffloadItemTx(tx, companyId, s);
  const original = await verifyOriginalPurchaseVoucherTx(tx, companyId, s, through);

  const prior = await readSourceRevisions<ContainerLinePayload>(tx, companyId, "container-line", poLineId);
  checkSourceRevision(prior, expectedRevision);
  const beforeRate = toMoney(prior.at(-1)?.payload.afterRate ?? s.rate),
    afterRate = exactAmount(p.newRate, 2);
  const quantity = toMoney(s.quantity);
  const delta = afterRate.minus(beforeRate).times(quantity).toDecimalPlaces(2);
  if (delta.isZero()) return { changed: false, revision: expectedRevision, delta: "0.00" };

  const split = await splitReturnedShareTx(tx, companyId, item.id, quantity, delta);
  return postLineCorrectionTx(tx, {
    input: p,
    date,
    s,
    offloadId,
    offloadItemId: item.id,
    originalVoucherId: original.voucherId,
    purchasesAccountId: original.purchasesAccountId,
    quantity,
    beforeRate,
    afterRate,
    delta,
    ...split,
  });
}
