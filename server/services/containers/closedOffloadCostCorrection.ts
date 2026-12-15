import { sql } from "drizzle-orm";
import { db, type DbTransaction, type DatabaseOrTransaction } from "../../db";
import { allocateCents, toMoney } from "../../lib/money";
import { postErpVoucherTx, type ErpVoucherLine } from "../accounting/erp-voucher-posting/erpVoucherPosting";
import { isPerpetualInventoryActive } from "../accounting/perpetualInventory/cutover";
import { getOrCreateInventoryControlAccount } from "../accounting/inventoryControlAccount";
import { parseContainerChargeVoucherNumber } from "./offload-lifecycle/charge-voucher-sync";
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
import { readLinkedChargeOptions } from "./closedLinkedChargeSource";
import { applyReviewedStockRevaluationTx, exactAmount as exact } from "./reviewedStockRevaluation";
import { ledgerAccountByCodeTx, systemAccountIdsTx } from "../accounting/perpetualInventory/linkedJournal";
import {
  assertCompleteOffloadEvidence,
  loadOffloadCostSourceTx,
  loadOriginalChargeVoucherTx,
  verifyChargeAccountsTx,
  type OffloadCostContext,
  type OffloadCostSource,
} from "./closedOffloadCostSource";
import { defined } from "@shared/defined";

type Allocation = { stockItemId: number; locationId: number; quantity: string };
type Payload = {
  offloadId: number;
  containerId: number;
  prefix: string;
  before: string;
  after: string;
  delta: string;
  stockDelta: string;
  soldDelta: string;
  returnedDelta?: string;
  expenseAccountId: number;
  allocations: (Allocation & { valueDelta: string })[];
  periodic: boolean;
};
export async function readOffloadCostCorrections(
  executor: DatabaseOrTransaction,
  companyId: number,
  offloadId: number
) {
  const r = await executor.execute<{
    sourceId: number;
    revision: number;
    voucherId: number;
    date: string;
    payload: Payload;
    reason: string;
  }>(sql`SELECT source_id AS "sourceId",revision,correction_voucher_id AS "voucherId",posting_date::text AS date,payload,reason
 FROM erp_management_source_revisions WHERE company_id=${companyId} AND source_kind='container-charge' AND payload->>'offloadId'=${String(offloadId)} ORDER BY source_id,revision`);
  return r.rows;
}
export async function readOffloadCostCorrectionOptions(companyId: number, offloadId: number) {
  if (offloadId < 0)
    return readLinkedChargeOptions(companyId, -offloadId, await readOffloadCostCorrections(db, companyId, offloadId));
  const r =
    await db.execute(sql`SELECT c.id AS "containerId",c.container_number AS "containerNumber",COALESCE(c.offload_date,o.offloaded_at::date)::text AS date,o.optional
 FROM container_offloads o JOIN containers c ON c.id=o.container_id WHERE c.company_id=${companyId} AND o.id=${offloadId} AND c.deleted_at IS NULL AND c.status='OFFLOADED'`);
  const offload = r.rows[0] as
    { containerId: number; containerNumber: string; date: string; optional: boolean } | undefined;
  const through = await companyClosedThroughTx(db, companyId);
  if (!offload || offload.optional || !through || offload.date > through) return null;
  const [details, history, chargeRows] = await Promise.all([
    db.execute(sql`SELECT oi.stock_item_id AS "stockItemId",si.code,si.name,oi.quantity::text AS "received",l.id AS "locationId",l.name AS "locationName",i.quantity::text AS "available"
 FROM container_offload_items oi JOIN stock_items si ON si.id=oi.stock_item_id AND si.company_id=${companyId}
 LEFT JOIN inventory i ON i.stock_item_id=si.id AND i.company_id=si.company_id AND i.quantity>0
 LEFT JOIN locations l ON l.id=i.location_id AND l.company_id=${companyId} AND l.deleted_at IS NULL
 WHERE oi.offload_id=${offloadId} ORDER BY si.code,l.id`),
    readOffloadCostCorrections(db, companyId, offloadId),
    db.execute(sql`SELECT id,voucher_number AS number,total_amount::text AS amount FROM vouchers WHERE company_id=${companyId} AND deleted_at IS NULL AND NOT optional AND currency='USD'
 AND voucher_type IN ('Payment','Journal') AND COALESCE(effective_date,voucher_date)<=${through}::date AND voucher_number ~ '^(DUTY|OFFICE|TRANS|XFER|CHG)-' ORDER BY id`),
  ]);
  const charges = chargeRows.rows
    .filter((v) => parseContainerChargeVoucherNumber(String(v.number))?.containerNumber === offload.containerNumber)
    .map((v) => {
      const last = history.filter((h) => h.sourceId === v.id).at(-1);
      return { ...v, amount: last?.payload.after ?? v.amount, revision: last?.revision ?? 0 };
    });
  return { charges, stock: details.rows, history };
}

type Money = ReturnType<typeof toMoney>;
type CostCorrectionInput = {
  companyId: number;
  offloadId: number;
  voucherId: number;
  newAmount: string;
  allocations: Allocation[];
  expectedRevision: number;
  reason: string;
  actor: SourceActor;
};
type RevaluedItem = { stockItemId: number; quantity: Money; share: Money };
type CostCorrectionPlan = {
  ctx: OffloadCostContext;
  container: OffloadCostSource["container"];
  prefix: string;
  expense: number;
  funding: number;
  before: Money;
  after: Money;
  delta: Money;
  revalued: RevaluedItem[];
  returnedDelta: Money;
};

// Goods already returned to the supplier left stock at their recorded cost;
// their share of a later charge change is a return cost variance.
async function splitReturnedSharesTx(
  tx: DbTransaction,
  ctx: OffloadCostContext,
  source: OffloadCostSource,
  delta: Money
) {
  const { items } = source;
  const shares = allocateCents(
    items.map((i) => i.quantity),
    delta
  );
  const returnedRows = source.linked
    ? []
    : ((
        await tx.execute(sql`SELECT offload_item_id AS id,sum(quantity)::text AS qty FROM erp_supplier_return_lines
 WHERE company_id=${ctx.companyId} AND offload_id=${ctx.offloadId} GROUP BY offload_item_id`)
      ).rows as { id: number; qty: string }[]);
  let returnedDelta = toMoney(0);
  const revalued = items.map((item, k) => {
    const received = toMoney(item.quantity),
      returned = toMoney(returnedRows.find((r) => item.id != null && Number(r.id) === item.id)?.qty ?? 0);
    if (returned.gt(received)) sourceRefuse("Supplier returns exceed the original received quantity.");
    const [kept, back] = returned.isZero()
      ? [shares[k], toMoney(0)]
      : allocateCents([received.minus(returned), returned], shares[k]);
    returnedDelta = returnedDelta.plus(back);
    return { stockItemId: item.stockItemId, quantity: received.minus(returned), share: kept };
  });
  return { revalued, returnedDelta };
}

async function buildCostCorrectionLinesTx(
  tx: DbTransaction,
  plan: CostCorrectionPlan,
  amounts: { stockDelta: Money; sold: Money; perpetual: boolean }
) {
  const { companyId } = plan.ctx;
  const { stockDelta, sold } = amounts;
  const signed = (id: number, amount: Money): ErpVoucherLine => ({
    ledgerAccountId: id,
    debit: amount.gt(0) ? amount.toFixed(2) : "0",
    credit: amount.lt(0) ? amount.abs().toFixed(2) : "0",
    narration: "Landed cost correction for " + plan.container.containerNumber,
  });
  const lines: ErpVoucherLine[] = [signed(plan.funding, plan.delta.negated())];
  if (!amounts.perpetual) {
    lines.push(signed(plan.expense, plan.delta));
    return lines;
  }
  const inventoryId = (await getOrCreateInventoryControlAccount(tx, companyId)).id,
    cogsId = defined((await systemAccountIdsTx(tx, companyId, ["COGS"])).get("COGS"), "COGS system account");
  if (!stockDelta.isZero()) lines.push(signed(inventoryId, stockDelta));
  if (!sold.isZero()) lines.push(signed(cogsId, sold));
  if (!plan.returnedDelta.isZero())
    lines.push(
      signed(
        await ledgerAccountByCodeTx(
          tx,
          companyId,
          "SUPPLIER_RETURN_COST_VARIANCE",
          "Supplier Return Landed-Cost Variance",
          "Indirect Expense"
        ),
        plan.returnedDelta
      )
    );
  return lines;
}

function costCorrectionPayload(
  plan: CostCorrectionPlan,
  outcome: { stockDelta: Money; sold: Money; evidence: Payload["allocations"]; perpetual: boolean }
): Payload {
  return {
    offloadId: plan.ctx.offloadId,
    containerId: plan.container.id,
    prefix: plan.prefix,
    before: plan.before.toFixed(2),
    after: plan.after.toFixed(2),
    delta: plan.delta.toFixed(2),
    stockDelta: outcome.stockDelta.toFixed(2),
    soldDelta: outcome.sold.toFixed(2),
    returnedDelta: plan.returnedDelta.toFixed(2),
    expenseAccountId: plan.expense,
    allocations: outcome.evidence,
    periodic: !outcome.perpetual,
  };
}

/** Revalues reviewed stock, posts the dated journal and records the revision. */
async function postCostCorrectionTx(tx: DbTransaction, p: CostCorrectionInput, plan: CostCorrectionPlan) {
  const { companyId, voucherId, date } = plan.ctx;
  const { actor, reason, expectedRevision } = p;
  const { stockDelta, evidence } = await applyReviewedStockRevaluationTx(tx, {
    companyId,
    date,
    sourceType: "management-container-cost",
    sourceId: voucherId + ":" + (expectedRevision + 1),
    sourceNumber: "MG-COST-" + voucherId + "-" + (expectedRevision + 1),
    items: plan.revalued,
    allocations: p.allocations,
  });
  const sold = plan.delta.minus(stockDelta).minus(plan.returnedDelta),
    perpetual = await isPerpetualInventoryActive(tx, companyId, date);
  const lines = await buildCostCorrectionLinesTx(tx, plan, { stockDelta, sold, perpetual });
  const revision = expectedRevision + 1;
  const posted = await postErpVoucherTx(tx, {
    companyId,
    voucherType: "Journal",
    voucherDate: date,
    effectiveDate: date,
    currency: "USD",
    sourceModule: MANAGEMENT_SOURCE_MODULE,
    description: "Landed cost correction — " + plan.container.containerNumber,
    lines,
    source: { type: "management-container-cost", id: companyId + ":" + voucherId, revision },
    actor: { ...actor, reason },
  });
  if (posted.replayed) sourceRefuse("Cost correction already posted; reload.");
  const payload = costCorrectionPayload(plan, { stockDelta, sold, evidence, perpetual });
  await recordSourceRevision(tx, {
    companyId,
    kind: "container-charge",
    id: voucherId,
    revision,
    originalVoucherId: voucherId,
    voucherId: posted.voucher.id,
    date,
    payload,
    actor,
    reason,
  });
  return { changed: true, revision, voucherId: posted.voucher.id, date, ...payload };
}

/** Historical cost correction with explicitly reviewed remaining quantities.
 * All received/sold/transfer evidence stays dated as originally posted. */
/** One dated management cost correction in its own transaction. */
export function correctClosedOffloadCost(p: CostCorrectionInput) {
  return db.transaction((tx) => correctClosedOffloadCostTx(tx, p));
}

export async function correctClosedOffloadCostTx(tx: DbTransaction, p: CostCorrectionInput) {
  const { companyId, offloadId, voucherId, actor, reason, expectedRevision } = p;
  const { through, date } = await beginSourceCorrection(tx, {
    companyId,
    kind: "container-charge",
    id: voucherId,
    actor,
    reason,
    expectedRevision,
  });
  const ctx: OffloadCostContext = { companyId, offloadId, voucherId, through, date };
  const source = await loadOffloadCostSourceTx(tx, ctx);
  const { original, parsed } = await loadOriginalChargeVoucherTx(tx, ctx, source);
  const { expense, funding } = await verifyChargeAccountsTx(tx, ctx, original, source.linked);
  const prior = await readSourceRevisions<Payload>(tx, companyId, "container-charge", voucherId);
  checkSourceRevision(prior, expectedRevision);
  if (prior.some((r) => r.payload.offloadId !== offloadId))
    sourceRefuse("Charge correction belongs to a different receipt.");
  const before = toMoney(prior.at(-1)?.payload.after ?? original.totalAmount),
    after = exact(p.newAmount, 2),
    delta = after.minus(before);
  if (delta.isZero()) return { changed: false, revision: expectedRevision, delta: "0.00" };
  assertCompleteOffloadEvidence(source.items, source.totalBales);
  const { revalued, returnedDelta } = await splitReturnedSharesTx(tx, ctx, source, delta);
  return postCostCorrectionTx(tx, p, {
    ctx,
    container: source.container,
    prefix: parsed.prefix,
    expense,
    funding,
    before,
    after,
    delta,
    revalued,
    returnedDelta,
  });
}
