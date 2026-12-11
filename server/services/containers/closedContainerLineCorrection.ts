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
type Source = {
  poId: number;
  poNumber: string;
  supplierId: number;
  voucherId: number | null;
  containerId: number;
  containerNumber: string;
  containerStatus: string;
  offloadDate: string | null;
  rate: string;
  quantity: string;
  nativeRate: string | null;
  stockItemId: number;
  parentCompanyId: number | null;
};

async function readSource(executor: DatabaseOrTransaction, companyId: number, poLineId: number, lock: boolean) {
  const r = await executor.execute(sql`
 SELECT po.id AS "poId",po.po_number AS "poNumber",po.supplier_id AS "supplierId",po.voucher_id AS "voucherId",
 c.id AS "containerId",c.container_number AS "containerNumber",c.status AS "containerStatus",c.offload_date::text AS "offloadDate",
 l.rate::text AS rate,l.quantity::text AS quantity,l.native_rate::text AS "nativeRate",l.stock_item_id AS "stockItemId",
 co.parent_company_id AS "parentCompanyId"
 FROM po_line_items l JOIN purchase_orders po ON po.id=l.po_id AND po.company_id=${companyId}
 JOIN containers c ON c.id=po.container_id AND c.company_id=${companyId} AND c.deleted_at IS NULL
 JOIN companies co ON co.id=${companyId}
 WHERE l.id=${poLineId} ${lock ? sql`FOR UPDATE OF l,po,c` : sql``}`);
  return r.rows[0] as unknown as Source | undefined;
}

export async function readContainerLineCorrections(executor: DatabaseOrTransaction, companyId: number, poId: number) {
  const r =
    await executor.execute(sql`SELECT source_id AS "poLineId",revision,correction_voucher_id AS "voucherId",posting_date::text AS date,payload,reason,actor_id AS "actorId",created_at AS "createdAt"
 FROM erp_management_source_revisions WHERE company_id=${companyId} AND source_kind='container-line' AND payload->>'poId'=${String(poId)} ORDER BY source_id,revision`);
  return r.rows as unknown as {
    poLineId: number;
    revision: number;
    voucherId: number;
    date: string;
    payload: ContainerLinePayload;
    reason: string;
    actorId: string;
    createdAt: string;
  }[];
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

/**
 * Corrects the purchase price of a closed-period PO line whose goods were
 * received. The PO, its voucher and the offload stay untouched; one dated
 * journal in the open period moves the supplier payable by the share not
 * already returned, revalues reviewed on-hand stock, and expenses the share
 * that left stock (periodic: Purchases; perpetual: COGS / return variance).
 */
export async function correctClosedContainerLineTx(
  tx: DbTransaction,
  p: {
    companyId: number;
    poLineId: number;
    newRate: string;
    allocations: ReviewedAllocation[];
    expectedRevision: number;
    reason: string;
    actor: SourceActor;
  }
) {
  const { companyId, poLineId, actor, reason, expectedRevision } = p;
  const { through, date } = await beginSourceCorrection(tx, {
    companyId,
    kind: "container-line",
    id: poLineId,
    actor,
    reason,
    expectedRevision,
  });
  const s = await readSource(tx, companyId, poLineId, true);
  if (!s) sourceRefuse("Purchase order line not found.");
  if (s.parentCompanyId != null)
    sourceRefuse(
      "Subsidiary purchase orders carry a paired parent voucher; correct them through a reviewed intercompany adjustment."
    );
  if (s.nativeRate != null)
    sourceRefuse(
      "Native-currency purchase lines need their approved historical rate; correct them through the reviewed foreign-currency journal correction."
    );
  if (s.containerStatus !== "OFFLOADED" || !s.offloadDate || s.offloadDate > through)
    sourceRefuse("Choose a purchase line whose container was offloaded in the closed period.");
  const linked = await tx.execute(
    sql`SELECT 1 FROM intercompany_trades WHERE physical_container_id=${s.containerId} AND (source_company_id=${companyId} OR destination_company_id=${companyId}) LIMIT 1`
  );
  if (linked.rows.length)
    sourceRefuse("Linked-company containers are corrected on both sides through the intercompany cost revision.");
  const offloads = (
    await tx.execute(
      sql`SELECT id,optional FROM container_offloads WHERE container_id=${s.containerId} ORDER BY id FOR UPDATE`
    )
  ).rows as { id: number; optional: boolean }[];
  if (offloads.length !== 1 || offloads[0].optional)
    sourceRefuse("Exactly one active offload is required; restore or review suspended offloads first.");
  const offloadId = offloads[0].id;
  const sameItem =
    await tx.execute(sql`SELECT count(*)::int AS n FROM po_line_items l JOIN purchase_orders po ON po.id=l.po_id
 WHERE po.container_id=${s.containerId} AND po.company_id=${companyId} AND l.stock_item_id=${s.stockItemId}`);
  if (Number(sameItem.rows[0]?.n) !== 1)
    sourceRefuse("Several purchase lines share this product; a reviewed allocation is required.");
  const [item] = (
    await tx.execute(sql`SELECT id,quantity::text AS quantity,value_moved::text AS "valueMoved" FROM container_offload_items
 WHERE offload_id=${offloadId} AND stock_item_id=${s.stockItemId} FOR UPDATE`)
  ).rows as { id: number; quantity: string; valueMoved: string | null }[];
  if (!item || item.valueMoved == null || !toMoney(item.quantity).eq(s.quantity))
    sourceRefuse("Received quantity differs from the ordered quantity; a reviewed shortage allocation is required.");

  // The original purchase voucher must be a verified Purchases debit and supplier credit.
  if (!s.voucherId) sourceRefuse("The purchase order has no original voucher.");
  const voucher = (
    await tx.execute(sql`SELECT v.id,v.currency,v.deleted_at IS NOT NULL AS deleted,v.optional,COALESCE(v.effective_date,v.voucher_date)::text AS date,
 EXISTS(SELECT 1 FROM vouchers x WHERE x.company_id=v.company_id AND x.reversal_of_voucher_id=v.id AND x.deleted_at IS NULL) AS reversed
 FROM vouchers v WHERE v.id=${s.voucherId} AND v.company_id=${companyId} FOR UPDATE`)
  ).rows[0] as { currency: string; deleted: boolean; optional: boolean; date: string; reversed: boolean } | undefined;
  if (
    !voucher ||
    voucher.deleted ||
    voucher.optional ||
    voucher.reversed ||
    voucher.currency !== "USD" ||
    voucher.date > through
  )
    sourceRefuse("An unreversed closed-period USD purchase voucher is required.");
  const entries = (
    await tx.execute(sql`SELECT e.supplier_id AS "supplierId",e.ledger_account_id AS "ledgerAccountId",a.code,
 COALESCE(e.base_debit_amount,e.debit_amount)::text AS debit,COALESCE(e.base_credit_amount,e.credit_amount)::text AS credit,COALESCE(e.transaction_currency,'USD') AS currency
 FROM voucher_entries e LEFT JOIN ledger_accounts a ON a.id=e.ledger_account_id WHERE e.voucher_id=${s.voucherId} AND e.company_id=${companyId}`)
  ).rows as {
    supplierId: number | null;
    ledgerAccountId: number | null;
    code: string | null;
    debit: string;
    credit: string;
    currency: string;
  }[];
  const supplierCredits = entries.filter((e) => e.supplierId === s.supplierId && toMoney(e.credit).gt(0));
  const purchaseDebits = entries.filter((e) => toMoney(e.debit).gt(0));
  if (
    supplierCredits.length !== 1 ||
    !purchaseDebits.length ||
    purchaseDebits.some((e) => e.code !== "PURCHASES" || e.supplierId != null) ||
    entries.some((e) => e.currency !== "USD") ||
    new Set(purchaseDebits.map((e) => e.ledgerAccountId)).size !== 1
  )
    sourceRefuse("The original purchase voucher is not a verified Purchases and supplier pair.");
  const purchasesAccountId = purchaseDebits[0].ledgerAccountId!;

  const prior = await readSourceRevisions<ContainerLinePayload>(tx, companyId, "container-line", poLineId);
  checkSourceRevision(prior, expectedRevision);
  const beforeRate = toMoney(prior.at(-1)?.payload.afterRate ?? s.rate),
    afterRate = exactAmount(p.newRate, 2);
  const quantity = toMoney(s.quantity);
  const delta = afterRate.minus(beforeRate).times(quantity).toDecimalPlaces(2);
  if (delta.isZero()) return { changed: false, revision: expectedRevision, delta: "0.00" };

  // Returned goods were credited to the supplier at the original rate; the
  // supplier owes the same price difference on them, so only the kept share
  // changes the payable, and the returned share never touches stock.
  const returned = toMoney(
    (
      (
        await tx.execute(sql`SELECT COALESCE(sum(quantity),0)::text AS q FROM erp_supplier_return_lines
 WHERE company_id=${companyId} AND offload_item_id=${item.id}`)
      ).rows[0] as { q: string }
    ).q
  );
  if (returned.gt(quantity)) sourceRefuse("Supplier returns exceed the received quantity.");
  const [keptDelta, returnedDelta] = returned.isZero()
    ? [delta, toMoney(0)]
    : allocateCents([quantity.minus(returned), returned], delta);
  if (keptDelta.isZero())
    sourceRefuse("The whole line was returned; the price difference belongs on the supplier return.");
  const revision = expectedRevision + 1;
  const { stockDelta, evidence } = await applyReviewedStockRevaluationTx(tx, {
    companyId,
    date,
    sourceType: "management-container-line",
    sourceId: poLineId + ":" + revision,
    sourceNumber: "MG-LINE-" + poLineId + "-" + revision,
    items: [{ stockItemId: s.stockItemId, quantity: quantity.minus(returned), share: keptDelta }],
    allocations: p.allocations,
  });
  const sold = keptDelta.minus(stockDelta),
    perpetual = await isPerpetualInventoryActive(tx, companyId, date);
  const narration = "Purchase price correction " + s.poNumber + " / " + s.containerNumber;
  const signed = (target: Partial<ErpVoucherLine>, amount: ReturnType<typeof toMoney>): ErpVoucherLine => ({
    ...target,
    debit: amount.gt(0) ? amount.toFixed(2) : "0",
    credit: amount.lt(0) ? amount.abs().toFixed(2) : "0",
    narration,
  });
  const lines: ErpVoucherLine[] = [signed({ supplierId: s.supplierId }, keptDelta.negated())];
  if (perpetual) {
    const inventoryId = (await getOrCreateInventoryControlAccount(tx, companyId)).id,
      cogsId = (await systemAccountIdsTx(tx, companyId, ["COGS"])).get("COGS")!;
    if (!stockDelta.isZero()) lines.push(signed({ ledgerAccountId: inventoryId }, stockDelta));
    if (!sold.isZero()) lines.push(signed({ ledgerAccountId: cogsId }, sold));
  } else lines.push(signed({ ledgerAccountId: purchasesAccountId }, keptDelta));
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
  const payload: ContainerLinePayload = {
    poId: s.poId,
    poLineId,
    containerId: s.containerId,
    offloadIds: [offloadId],
    offloadItemId: item.id,
    stockItemId: s.stockItemId,
    supplierId: s.supplierId,
    quantity: quantity.toFixed(3),
    returnedQuantity: returned.toFixed(3),
    beforeRate: beforeRate.toFixed(2),
    afterRate: afterRate.toFixed(2),
    delta: delta.toFixed(2),
    supplierDelta: keptDelta.toFixed(2),
    returnedDelta: returnedDelta.toFixed(2),
    stockDelta: stockDelta.toFixed(2),
    soldDelta: sold.toFixed(2),
    purchasesAccountId,
    allocations: evidence,
    periodic: !perpetual,
  };
  await recordSourceRevision(tx, {
    companyId,
    kind: "container-line",
    id: poLineId,
    revision,
    originalVoucherId: s.voucherId,
    voucherId: posted.voucher.id,
    date,
    payload,
    actor,
    reason,
  });
  return { changed: true, revision, voucherId: posted.voucher.id, date, ...payload };
}
