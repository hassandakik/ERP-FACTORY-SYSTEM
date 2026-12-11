import { and, eq, sql } from "drizzle-orm";
import {
  containerOffloads,
  containerOffloadItems,
  containers,
  ledgerAccounts,
  voucherEntries,
  vouchers,
} from "@shared/schema";
import { db, type DbTransaction, type DatabaseOrTransaction } from "../../db";
import { allocateCents, toMoney, sumMoney } from "../../lib/money";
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
import { dateOnly } from "../accounting/voucherCorrectionHelpers";
import { readLinkedChargeSource, readLinkedChargeOptions } from "./closedLinkedChargeSource";
import { applyReviewedStockRevaluationTx, exactAmount as exact } from "./reviewedStockRevaluation";
import { ledgerAccountByCodeTx, systemAccountIdsTx } from "../accounting/perpetualInventory/linkedJournal";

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
  const r =
    await executor.execute(sql`SELECT source_id AS "sourceId",revision,correction_voucher_id AS "voucherId",posting_date::text AS date,payload,reason
 FROM erp_management_source_revisions WHERE company_id=${companyId} AND source_kind='container-charge' AND payload->>'offloadId'=${String(offloadId)} ORDER BY source_id,revision`);
  return r.rows as unknown as {
    sourceId: number;
    revision: number;
    voucherId: number;
    date: string;
    payload: Payload;
    reason: string;
  }[];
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

/** Historical cost correction with explicitly reviewed remaining quantities.
 * All received/sold/transfer evidence stays dated as originally posted. */
export async function correctClosedOffloadCostTx(
  tx: DbTransaction,
  p: {
    companyId: number;
    offloadId: number;
    voucherId: number;
    newAmount: string;
    allocations: Allocation[];
    expectedRevision: number;
    reason: string;
    actor: SourceActor;
  }
) {
  const { companyId, offloadId, voucherId, actor, reason, expectedRevision } = p;
  const { through, date } = await beginSourceCorrection(tx, {
    companyId,
    kind: "container-charge",
    id: voucherId,
    actor,
    reason,
    expectedRevision,
  });
  // A negative offload ID denotes an immutable destination receipt, never a source PO.
  const linked =
    offloadId < 0 ? await readLinkedChargeSource(tx, companyId, -offloadId, voucherId, through, true) : null;
  let container: { id: number; containerNumber: string }, totalBales: string | number | null;
  let items: { id?: number; stockItemId: number; quantity: string; valueMoved: string | null }[];
  if (linked) {
    container = { id: linked.containerId, containerNumber: linked.containerNumber };
    items = linked.items;
    totalBales = sumMoney(items.map((i) => i.quantity)).toFixed(3);
    if (await isPerpetualInventoryActive(tx, companyId, date))
      sourceRefuse("Receipt accounting basis changed; a reviewed perpetual correction is required.");
  } else {
    const [offload] = await tx
      .select()
      .from(containerOffloads)
      .where(eq(containerOffloads.id, offloadId))
      .for("update");
    if (!offload || offload.optional) sourceRefuse("An active owned offload is required.");
    const [ownedContainer] = await tx
      .select()
      .from(containers)
      .where(and(eq(containers.id, offload.containerId), eq(containers.companyId, companyId)))
      .for("update");
    const deleted = ownedContainer
      ? (
          await tx.execute(
            sql`SELECT deleted_at IS NOT NULL AS deleted FROM containers WHERE id=${ownedContainer.id} AND company_id=${companyId}`
          )
        ).rows[0]?.deleted === true
      : true;
    if (
      !ownedContainer ||
      deleted ||
      ownedContainer.status !== "OFFLOADED" ||
      !ownedContainer.offloadDate ||
      ownedContainer.offloadDate > through
    )
      sourceRefuse("Choose an offload in the closed period.");
    const blocked =
      await tx.execute(sql`SELECT (SELECT count(*) FROM container_offloads WHERE container_id=${ownedContainer.id})<>1
 OR EXISTS(SELECT 1 FROM intercompany_trades WHERE physical_container_id=${ownedContainer.id} AND (source_company_id=${companyId} OR destination_company_id=${companyId})) AS blocked`);
    if (blocked.rows[0]?.blocked)
      sourceRefuse("Multiple offloads or linked-company receipts require their own reviewed cost allocation.");

    container = ownedContainer;
    totalBales = offload.totalBales;
    items = await tx
      .select()
      .from(containerOffloadItems)
      .where(eq(containerOffloadItems.offloadId, offloadId))
      .orderBy(containerOffloadItems.stockItemId)
      .for("update");
  }
  const [original] = await tx
    .select()
    .from(vouchers)
    .where(and(eq(vouchers.id, voucherId), eq(vouchers.companyId, companyId)))
    .for("update");
  const parsed = linked
    ? { prefix: linked.prefix, containerNumber: linked.containerNumber }
    : parseContainerChargeVoucherNumber(original?.voucherNumber);
  if (
    !original ||
    original.deletedAt ||
    original.optional ||
    original.currency !== "USD" ||
    !parsed ||
    parsed.containerNumber !== container.containerNumber ||
    !dateOnly(original.effectiveDate ?? original.voucherDate) ||
    dateOnly(original.effectiveDate ?? original.voucherDate)! > through ||
    !["Payment", "Journal"].includes(original.voucherType) ||
    original.reversalOfVoucherId != null
  )
    sourceRefuse("An exact original USD landing charge voucher is required.");
  if (
    linked &&
    (original.sourceModule !== "INTERCOMPANY_CONTAINER" ||
      original.voucherType !== "Payment" ||
      !toMoney(original.totalAmount).eq(linked.amount))
  )
    sourceRefuse("Mapped receipt charge payment does not match the original posted amount.");
  const reverse = await tx.execute(
    sql`SELECT 1 FROM vouchers WHERE company_id=${companyId} AND reversal_of_voucher_id=${voucherId} AND deleted_at IS NULL LIMIT 1`
  );
  if (reverse.rows.length) sourceRefuse("Original charge has been reversed.");
  const entries = await tx
    .select()
    .from(voucherEntries)
    .where(and(eq(voucherEntries.companyId, companyId), eq(voucherEntries.voucherId, voucherId)));
  const debit = entries.filter((e) => toMoney(e.baseDebitAmount ?? e.debitAmount).gt(0)),
    credit = entries.filter((e) => toMoney(e.baseCreditAmount ?? e.creditAmount).gt(0));
  if (
    entries.length !== 2 ||
    debit.length !== 1 ||
    credit.length !== 1 ||
    !debit[0].ledgerAccountId ||
    !credit[0].ledgerAccountId ||
    debit[0].ledgerAccountId === credit[0].ledgerAccountId ||
    entries.some(
      (e) =>
        e.bankAccountId ||
        e.customerId ||
        e.supplierId ||
        e.employeeId ||
        e.factorySupplierId ||
        e.fixedAssetId ||
        (e.transactionCurrency ?? "USD") !== "USD"
    ) ||
    !toMoney(debit[0].baseDebitAmount ?? debit[0].debitAmount).eq(original.totalAmount ?? 0) ||
    !toMoney(credit[0].baseCreditAmount ?? credit[0].creditAmount).eq(original.totalAmount ?? 0)
  )
    sourceRefuse("The original landing charge does not have a verified single expense and funding pair.");
  const expense = debit[0].ledgerAccountId!,
    funding = credit[0].ledgerAccountId!;
  const accounts = await tx.select().from(ledgerAccounts).where(eq(ledgerAccounts.companyId, companyId));
  if (
    !accounts.some(
      (a) => a.id === expense && !a.deletedAt && /expense|purchases/i.test(a.accountType + " " + a.code)
    ) ||
    !accounts.some((a) => a.id === funding && !a.deletedAt)
  )
    sourceRefuse("Original charge accounts cannot be verified.");
  if (linked && !accounts.some((a) => a.id === expense && a.code === linked.expenseCode))
    sourceRefuse("Original linked expense account does not match the mapped charge kind.");
  const prior = await readSourceRevisions<Payload>(tx, companyId, "container-charge", voucherId);
  checkSourceRevision(prior, expectedRevision);
  if (prior.some((r) => r.payload.offloadId !== offloadId))
    sourceRefuse("Charge correction belongs to a different receipt.");
  const before = toMoney(prior.at(-1)?.payload.after ?? original.totalAmount),
    after = exact(p.newAmount, 2),
    delta = after.minus(before);
  if (delta.isZero()) return { changed: false, revision: expectedRevision, delta: "0.00" };
  if (
    !items.length ||
    items.some((i) => !toMoney(i.quantity).gt(0) || i.valueMoved == null) ||
    new Set(items.map((i) => i.stockItemId)).size !== items.length ||
    !sumMoney(items.map((i) => i.quantity)).eq(totalBales ?? 0)
  )
    sourceRefuse("Original offload quantities and exact cost evidence are incomplete.");
  const shares = allocateCents(
    items.map((i) => i.quantity),
    delta
  );
  // Goods already returned to the supplier left stock at their recorded cost;
  // their share of a later charge change is a return cost variance.
  const returnedRows = linked
    ? []
    : ((
        await tx.execute(sql`SELECT offload_item_id AS id,sum(quantity)::text AS qty FROM erp_supplier_return_lines
 WHERE company_id=${companyId} AND offload_id=${offloadId} GROUP BY offload_item_id`)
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
  const { stockDelta, evidence: allocationEvidence } = await applyReviewedStockRevaluationTx(tx, {
    companyId,
    date,
    sourceType: "management-container-cost",
    sourceId: voucherId + ":" + (expectedRevision + 1),
    sourceNumber: "MG-COST-" + voucherId + "-" + (expectedRevision + 1),
    items: revalued,
    allocations: p.allocations,
  });
  const sold = delta.minus(stockDelta).minus(returnedDelta),
    perpetual = await isPerpetualInventoryActive(tx, companyId, date);
  const signed = (id: number, amount: ReturnType<typeof toMoney>): ErpVoucherLine => ({
    ledgerAccountId: id,
    debit: amount.gt(0) ? amount.toFixed(2) : "0",
    credit: amount.lt(0) ? amount.abs().toFixed(2) : "0",
    narration: "Landed cost correction for " + container.containerNumber,
  });
  const lines: ErpVoucherLine[] = [signed(funding, delta.negated())];
  if (perpetual) {
    const inventoryId = (await getOrCreateInventoryControlAccount(tx, companyId)).id,
      cogsId = (await systemAccountIdsTx(tx, companyId, ["COGS"])).get("COGS")!;
    if (!stockDelta.isZero()) lines.push(signed(inventoryId, stockDelta));
    if (!sold.isZero()) lines.push(signed(cogsId, sold));
    if (!returnedDelta.isZero())
      lines.push(
        signed(
          await ledgerAccountByCodeTx(
            tx,
            companyId,
            "SUPPLIER_RETURN_COST_VARIANCE",
            "Supplier Return Landed-Cost Variance",
            "Indirect Expense"
          ),
          returnedDelta
        )
      );
  } else lines.push(signed(expense, delta));
  const revision = expectedRevision + 1;
  const posted = await postErpVoucherTx(tx, {
    companyId,
    voucherType: "Journal",
    voucherDate: date,
    effectiveDate: date,
    currency: "USD",
    sourceModule: MANAGEMENT_SOURCE_MODULE,
    description: "Landed cost correction — " + container.containerNumber,
    lines,
    source: { type: "management-container-cost", id: companyId + ":" + voucherId, revision },
    actor: { ...actor, reason },
  });
  if (posted.replayed) sourceRefuse("Cost correction already posted; reload.");
  const payload: Payload = {
    offloadId,
    containerId: container.id,
    prefix: parsed.prefix,
    before: before.toFixed(2),
    after: after.toFixed(2),
    delta: delta.toFixed(2),
    stockDelta: stockDelta.toFixed(2),
    soldDelta: sold.toFixed(2),
    returnedDelta: returnedDelta.toFixed(2),
    expenseAccountId: expense,
    allocations: allocationEvidence,
    periodic: !perpetual,
  };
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
