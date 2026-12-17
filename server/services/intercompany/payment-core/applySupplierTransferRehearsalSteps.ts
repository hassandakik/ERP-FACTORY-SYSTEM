import { and, eq } from "drizzle-orm";
import { intercompanyAuditEvents, propertiesSupplierAliases } from "@shared/schema";
import { companyScopedSuppliers } from "@shared/schema/supplierCompanyScope";
import type { DbTransaction } from "../../../db";
import { createSupplierTx } from "../../../routes/suppliers/supplierServiceHelpers";
import { postErpVoucherTx, type ErpVoucherLine } from "../../accounting/erp-voucher-posting/erpVoucherPosting";
import { assertTransactionCompanyScope } from "../../security/transactionCompanyScope";
import { exactAmount } from "./cutoverAuditCore";
import type { CutoverBaseline, TransferLine, prepareSupplierTransferPlan } from "./supplierTransferPlan";
import { buildSupplierHistoryEvidence, SUPPLIER_HISTORY_EVENT, supplierHistoryKey } from "./supplierHistoryEvidence";
import { defined } from "@shared/defined";

export type CutoverActor = { userId: string; username: string; role: string };
type TransferPlan = ReturnType<typeof prepareSupplierTransferPlan>;
type TransferRow = TransferPlan["data"]["rows"][number];
type SourceSupplier = typeof companyScopedSuppliers.$inferSelect;
export type SupplierTransferResult = {
  sourceSupplierId: number;
  targetSupplierId: number;
  signedBalance: string;
  sourceVoucherId: number | null;
  targetVoucherId: number | null;
  historyDigest: string;
};
export type SupplierTransferContext = {
  tx: DbTransaction;
  baseline: CutoverBaseline;
  plan: TransferPlan;
  actor: CutoverActor;
  source: number;
  target: number;
  asOf: string;
  rehearsalOnly: boolean;
  pair: { sourceId: number; targetId: number } | null;
  locked: SourceSupplier[];
  expectedTargets: Map<number, ReturnType<typeof exactAmount>>;
};

export function selectedTransferRows(plan: TransferPlan, selectedSourceIds: number[]) {
  const wanted = [...new Set(selectedSourceIds)].sort((a, b) => a - b);
  if (!wanted.length || wanted.length !== selectedSourceIds.length || wanted.length > 100)
    throw new Error("Choose 1–100 distinct suppliers");
  const rows = plan.data.rows.filter((row) => wanted.includes(row.sourceSupplierId));
  if (rows.length !== wanted.length || rows.some((row) => row.heldReasons.length || row.mapping.action === "hold"))
    throw new Error("Selected suppliers include held/unverified records");
  return { wanted, rows };
}

function postingLines(
  lines: TransferLine[],
  supplierId: number,
  clearingId: number,
  description: string
): ErpVoucherLine[] {
  return lines.map((line) => ({
    ...(line.clearing ? { ledgerAccountId: clearingId } : { supplierId }),
    debit: line.debit,
    credit: line.credit,
    narration: description,
  }));
}

async function targetSupplierIdTx(ctx: SupplierTransferContext, row: TransferRow, old: SourceSupplier) {
  const { tx, target, actor } = ctx;
  let targetSupplierId = row.targetSupplierId;
  if (targetSupplierId === null) {
    const created = await createSupplierTx(
      tx,
      target,
      {
        code: old.code,
        legalName: old.legalName,
        email: old.email,
        phone: old.phone ?? "",
        address: old.address ?? "",
        taxId: old.taxId ?? "",
        paymentTerms: old.paymentTerms ?? "",
        active: true,
        openingBalance: "0.00",
        stockGroupId: null,
      },
      actor
    );
    targetSupplierId = created.id;
  } else {
    const [existing] = await tx
      .select()
      .from(companyScopedSuppliers)
      .where(and(eq(companyScopedSuppliers.id, targetSupplierId), eq(companyScopedSuppliers.companyId, target)))
      .for("update");
    if (!existing || !existing.active || existing.deletedAt) throw new Error("Target supplier unavailable");
  }
  return targetSupplierId;
}

async function postSupplierCentralizationTx(ctx: SupplierTransferContext, row: TransferRow, targetSupplierId: number) {
  const { tx, pair, source, target, asOf, actor, plan } = ctx;
  let sourceVoucherId: number | null = null,
    targetVoucherId: number | null = null;
  if (pair && !exactAmount(row.balance).isZero()) {
    const description = `Supplier balance centralization #${row.sourceSupplierId} → #${targetSupplierId} — non-cash`;
    const sourcePosting = await postErpVoucherTx(tx, {
      companyId: source,
      voucherType: "Journal",
      voucherDate: asOf,
      currency: "USD",
      description,
      lines: postingLines(row.legs.source, row.sourceSupplierId, pair.sourceId, description),
      source: { type: "properties-supplier-cutover-source", id: row.sourceSupplierId },
      actor: { ...actor, reason: plan.data.reason },
    });
    const targetPosting = await postErpVoucherTx(tx, {
      companyId: target,
      voucherType: "Journal",
      voucherDate: asOf,
      currency: "USD",
      description,
      lines: postingLines(row.legs.target, targetSupplierId, pair.targetId, description),
      source: { type: "properties-supplier-cutover-target", id: row.sourceSupplierId },
      actor: { ...actor, reason: plan.data.reason },
    });
    if (sourcePosting.replayed || targetPosting.replayed)
      throw new Error("Previously posted cutover requires reconciliation, not replay");
    sourceVoucherId = sourcePosting.voucher.id;
    targetVoucherId = targetPosting.voucher.id;
  }
  return { sourceVoucherId, targetVoucherId };
}

async function recordSupplierHistoryTx(
  ctx: SupplierTransferContext,
  row: TransferRow,
  result: SupplierTransferResult,
  evidence: ReturnType<typeof buildSupplierHistoryEvidence>
) {
  const { tx, target, source, actor, plan, pair, asOf } = ctx;
  const { targetSupplierId, sourceVoucherId, targetVoucherId } = result;
  const [historyEvent] = await tx
    .insert(intercompanyAuditEvents)
    .values({
      eventKey: supplierHistoryKey(row.sourceSupplierId),
      sourceCompanyId: target,
      actorUserId: actor.userId,
      eventType: SUPPLIER_HISTORY_EVENT,
      sourceReference: String(targetSupplierId),
      payload: {
        ...result,
        history: evidence.history,
        planDigest: plan.digest,
        mappingEvidence: row.mapping.evidence,
        clearingAccountIds: sourceVoucherId === null ? null : pair,
        rehearsalOnly: ctx.rehearsalOnly,
      },
    })
    .returning({ id: intercompanyAuditEvents.id });
  await tx.insert(propertiesSupplierAliases).values({
    sourceSupplierId: row.sourceSupplierId,
    sourceCompanyId: source,
    targetSupplierId,
    propertiesCompanyId: target,
    historyEventId: historyEvent.id,
    historyDigest: evidence.digest,
    sourceVoucherId,
    targetVoucherId,
    sourceClearingAccountId: sourceVoucherId === null ? null : defined(pair, "clearing pair").sourceId,
    targetClearingAccountId: targetVoucherId === null ? null : defined(pair, "clearing pair").targetId,
    effectiveDate: asOf,
  });
}

/** Moves one reviewed supplier's history and balance inside the caller's transaction. */
export async function transferSupplierRowTx(
  ctx: SupplierTransferContext,
  row: TransferRow
): Promise<SupplierTransferResult> {
  const { tx, target, baseline, expectedTargets } = ctx;
  const old = defined(
    ctx.locked.find((s) => s.id === row.sourceSupplierId),
    `locked source supplier ${row.sourceSupplierId}`
  );
  if (old.deletedAt) throw new Error("Deleted source supplier requires separate review");
  await assertTransactionCompanyScope(tx, target);
  const targetSupplierId = await targetSupplierIdTx(ctx, row, old);
  const expected = expectedTargets.get(targetSupplierId) ?? exactAmount(row.targetBefore);
  expectedTargets.set(targetSupplierId, expected.plus(exactAmount(row.balance)));
  const evidence = buildSupplierHistoryEvidence(baseline, row.sourceSupplierId, targetSupplierId);
  const { sourceVoucherId, targetVoucherId } = await postSupplierCentralizationTx(ctx, row, targetSupplierId);
  // Original supplier master and all original historical vouchers/POs remain unchanged.
  // Do not retire/disable it until Phase 4/5 have safely redirected outstanding operational references.
  await assertTransactionCompanyScope(tx, target);
  const result = {
    sourceSupplierId: row.sourceSupplierId,
    targetSupplierId,
    signedBalance: row.balance,
    sourceVoucherId,
    targetVoucherId,
    historyDigest: evidence.digest,
  };
  await recordSupplierHistoryTx(ctx, row, result, evidence);
  return result;
}
