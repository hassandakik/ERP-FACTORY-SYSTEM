import { cutoverWriterIsRehearsal } from "../propertiesTestCutoverAuthority";
import { and, eq, inArray, or } from "drizzle-orm";
import {
  intercompanyAccountLinks,
  intercompanyAuditEvents,
  ledgerAccounts,
  propertiesSupplierAliases,
} from "@shared/schema";
import { companyScopedSuppliers } from "@shared/schema/supplierCompanyScope";
import type { DbTransaction } from "../../../db";
import { createSupplierTx } from "../../../routes/suppliers/supplierServiceHelpers";
import { postErpVoucherTx, type ErpVoucherLine } from "../../accounting/erp-voucher-posting/erpVoucherPosting";
import { assertTransactionCompanyScope } from "../../security/transactionCompanyScope";
import { collectCutoverCompanyControls } from "./collectCutoverCompanyControls";
import { projectSupplierTransferBridge, reconcileSupplierClearing } from "../supplierTransferReconciliation";
import { assertOriginalVoucherEvidence } from "./assertOriginalVoucherEvidence";
import { auditDigest, exactAmount } from "./cutoverAuditCore";
import {
  prepareSupplierTransferPlan,
  type CutoverBaseline,
  type SupplierTransferRequest,
  type TransferLine,
} from "./supplierTransferPlan";
import {
  buildSupplierHistoryEvidence,
  previouslyTransferredSupplierIds,
  SUPPLIER_HISTORY_EVENT,
  supplierHistoryKey,
} from "./supplierHistoryEvidence";
import { defined } from "@shared/defined";

export type CutoverActor = { userId: string; username: string; role: string };

async function clearingAccount(tx: DbTransaction, companyId: number, counterpartyId: number) {
  await assertTransactionCompanyScope(tx, companyId);
  const code = `SUP-CUTOVER-${counterpartyId}`;
  const [existing] = await tx
    .select()
    .from(ledgerAccounts)
    .where(and(eq(ledgerAccounts.companyId, companyId), eq(ledgerAccounts.code, code)))
    .for("update");
  if (existing) {
    if (
      !existing.active ||
      existing.deletedAt ||
      existing.accountType !== "Intercompany" ||
      existing.name !== `Supplier migration clearing — company #${counterpartyId}` ||
      existing.parentId !== null ||
      !exactAmount(existing.openingBalance ?? "0").isZero() ||
      (existing.openingBalanceBaseAmount !== null && !exactAmount(existing.openingBalanceBaseAmount).isZero()) ||
      (existing.openingBalanceNativeAmount !== null && !exactAmount(existing.openingBalanceNativeAmount).isZero())
    ) {
      throw new Error("Existing clearing account is not an approved zero-opening migration account");
    }
    return { id: existing.id, created: false };
  }
  const [created] = await tx
    .insert(ledgerAccounts)
    .values({
      companyId,
      code,
      name: `Supplier migration clearing — company #${counterpartyId}`,
      accountType: "Intercompany",
      openingBalance: "0.00",
      openingBalanceSide: "Dr",
      active: true,
    })
    .returning({ id: ledgerAccounts.id });
  return { id: created.id, created: true };
}

export async function clearingPair(tx: DbTransaction, source: number, target: number) {
  const sourceAccount = await clearingAccount(tx, source, target);
  const targetAccount = await clearingAccount(tx, target, source);
  const sourceId = sourceAccount.id;
  const targetId = targetAccount.id;
  await assertTransactionCompanyScope(tx, target);
  const existing = await tx
    .select()
    .from(intercompanyAccountLinks)
    .where(
      or(
        inArray(intercompanyAccountLinks.sourceLedgerAccountId, [sourceId, targetId]),
        inArray(intercompanyAccountLinks.destLedgerAccountId, [sourceId, targetId])
      )
    );
  if (
    existing.length > 1 ||
    existing.some(
      (row) =>
        !row.active ||
        row.sourceCompanyId !== source ||
        row.sourceLedgerAccountId !== sourceId ||
        row.destCompanyId !== target ||
        row.destLedgerAccountId !== targetId
    )
  ) {
    throw new Error("Clearing account link is ambiguous or belongs to another pair");
  }
  if (!existing.length) {
    if (!sourceAccount.created || !targetAccount.created)
      throw new Error("Existing clearing account lacks verified migration pairing");
    await tx.insert(intercompanyAccountLinks).values({
      sourceCompanyId: source,
      sourceLedgerAccountId: sourceId,
      destCompanyId: target,
      destLedgerAccountId: targetId,
      label: "Supplier centralization clearing — not a cash transfer",
      active: true,
    });
  }
  return { sourceId, targetId };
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

/** Rehearsal-only transactional writer. No HTTP or scheduled production path calls it.
 * The outer serializable rehearsal must capture the baseline in the SAME transaction
 * and roll it back. Phase 6 needs audited activation and history-edit fencing first.
 */
export async function applySupplierTransferRehearsalTx(
  tx: DbTransaction,
  baseline: CutoverBaseline,
  request: SupplierTransferRequest,
  expectedPlanDigest: string,
  selectedSourceIds: number[],
  actor: CutoverActor
) {
  const rehearsalOnly = cutoverWriterIsRehearsal(tx, actor);
  const { propertiesCompanyId: target, erpCompanyId: source, asOf } = baseline.data;
  const prior = await previouslyTransferredSupplierIds(
    tx,
    baseline.data.documents.supplierMasters.filter((s) => s.companyId === source).map((s) => s.id)
  );
  if (auditDigest(baseline.data) !== baseline.digest) throw new Error("Original supplier baseline integrity failed");
  const plan = prepareSupplierTransferPlan(baseline, request, prior);
  if (plan.digest !== expectedPlanDigest) throw new Error("Reviewed transfer plan changed");
  const wanted = [...new Set(selectedSourceIds)].sort((a, b) => a - b);
  if (!wanted.length || wanted.length !== selectedSourceIds.length || wanted.length > 100)
    throw new Error("Choose 1–100 distinct suppliers");
  const rows = plan.data.rows.filter((row) => wanted.includes(row.sourceSupplierId));
  if (rows.length !== wanted.length || rows.some((row) => row.heldReasons.length || row.mapping.action === "hold"))
    throw new Error("Selected suppliers include held/unverified records");
  // These records are company-owned; do not bypass central posting ownership for legacy foreign balances.
  const controlledCompanyIds = baseline.data.controls.map((c) => c.companyId).sort((a, b) => a - b);
  await assertOriginalVoucherEvidence(tx, baseline, controlledCompanyIds);
  await assertTransactionCompanyScope(tx, source);
  const locked = await tx
    .select()
    .from(companyScopedSuppliers)
    .where(and(eq(companyScopedSuppliers.companyId, source), inArray(companyScopedSuppliers.id, wanted)))
    .orderBy(companyScopedSuppliers.id)
    .for("update");
  if (locked.length !== wanted.length) throw new Error("Source supplier master changed");
  const pair = rows.some((row) => !exactAmount(row.balance).isZero()) ? await clearingPair(tx, source, target) : null;
  const expectedTargets = new Map<number, ReturnType<typeof exactAmount>>();
  const results: Array<{
    sourceSupplierId: number;
    targetSupplierId: number;
    signedBalance: string;
    sourceVoucherId: number | null;
    targetVoucherId: number | null;
    historyDigest: string;
  }> = [];
  for (const row of rows) {
    const old = defined(
      locked.find((s) => s.id === row.sourceSupplierId),
      `locked source supplier ${row.sourceSupplierId}`
    );
    if (old.deletedAt) throw new Error("Deleted source supplier requires separate review");
    await assertTransactionCompanyScope(tx, target);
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
    const expected = expectedTargets.get(targetSupplierId) ?? exactAmount(row.targetBefore);
    expectedTargets.set(targetSupplierId, expected.plus(exactAmount(row.balance)));
    const evidence = buildSupplierHistoryEvidence(baseline, row.sourceSupplierId, targetSupplierId);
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
          rehearsalOnly,
        },
      })
      .returning({ id: intercompanyAuditEvents.id });
    await tx
      .insert(propertiesSupplierAliases)
      .values({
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
    results.push(result);
  }
  await assertTransactionCompanyScope(tx, source);
  const sourceAfter = await collectCutoverCompanyControls(tx, source, asOf);
  await assertTransactionCompanyScope(tx, target);
  const targetAfter = await collectCutoverCompanyControls(tx, target, asOf);
  const zero = (company: typeof sourceAfter, supplierId: number) =>
    company.ledger.find((l) => l.kind === "supplier" && l.id === supplierId)?.historicalBaseClosing ?? "0.00";
  for (const row of results)
    if (zero(sourceAfter, row.sourceSupplierId) !== "0.00") throw new Error("Source supplier balance did not clear");
  for (const [supplierId, expected] of expectedTargets)
    if (zero(targetAfter, supplierId) !== expected.toFixed(2))
      throw new Error("Target supplier balance did not reconcile");
  const transferred = results.reduce((sum, row) => sum.plus(exactAmount(row.signedBalance)), exactAmount("0"));
  for (const after of [sourceAfter, targetAfter]) {
    const before = baseline.data.controls.find((c) => c.companyId === after.companyId);
    if (!before) throw new Error("Original company controls unavailable");
    const permitted = new Set(
      after.companyId === source
        ? results.map((row) => row.sourceSupplierId)
        : results.map((row) => row.targetSupplierId)
    );
    for (const supplierId of permitted) {
      const old = before.ledger.find((l) => l.kind === "supplier" && l.id === supplierId);
      const current = after.ledger.find((l) => l.kind === "supplier" && l.id === supplierId);
      if ((old?.masterOpening ?? "0.00") !== (current?.masterOpening ?? "0.00"))
        throw new Error("Existing supplier opening changed");
    }
    const clearingId = after.companyId === source ? pair?.sourceId : pair?.targetId;
    const unchanged = (c: typeof after) =>
      c.ledger.filter(
        (row) =>
          !(row.kind === "supplier" && row.id !== null && permitted.has(row.id)) &&
          !(row.kind === "ledger" && row.id === clearingId)
      );
    if (
      auditDigest(unchanged(before)) !== auditDigest(unchanged(after)) ||
      auditDigest(before.stock) !== auditDigest(after.stock) ||
      before.totals.closingNet !== after.totals.closingNet ||
      before.totals.openingNet !== after.totals.openingNet ||
      auditDigest(before.totals.pnlByClass) !== auditDigest(after.totals.pnlByClass)
    )
      throw new Error("Unrelated ledger, cash, stock, opening or P&L changed");
    if (clearingId) {
      const beforeBalance =
        before.ledger.find((l) => l.kind === "ledger" && l.id === clearingId)?.historicalBaseClosing ?? "0.00";
      const afterBalance =
        after.ledger.find((l) => l.kind === "ledger" && l.id === clearingId)?.historicalBaseClosing ?? "0.00";
      const expected = after.companyId === source ? transferred : transferred.negated();
      if (!exactAmount(afterBalance).minus(exactAmount(beforeBalance)).eq(expected))
        throw new Error("Migration clearing balance mismatch");
    }
  }
  const projected = projectSupplierTransferBridge(
    results.map((r) => ({ sourceSupplierId: r.sourceSupplierId, balance: r.signedBalance }))
  );
  const ledgerClosing = (company: typeof sourceAfter, id: number | undefined) =>
    company.ledger.find((r) => r.kind === "ledger" && r.id === id)?.historicalBaseClosing ?? "0.00";
  const bridge = reconcileSupplierClearing({
    projected,
    sourceBefore: ledgerClosing(
      defined(
        baseline.data.controls.find((c) => c.companyId === source),
        "source baseline controls"
      ),
      pair?.sourceId
    ),
    sourceAfter: ledgerClosing(sourceAfter, pair?.sourceId),
    targetBefore: ledgerClosing(
      defined(
        baseline.data.controls.find((c) => c.companyId === target),
        "target baseline controls"
      ),
      pair?.targetId
    ),
    targetAfter: ledgerClosing(targetAfter, pair?.targetId),
  });
  for (const original of baseline.data.controls.filter((c) => c.companyId !== source && c.companyId !== target)) {
    await assertTransactionCompanyScope(tx, original.companyId);
    const current = await collectCutoverCompanyControls(tx, original.companyId, asOf);
    if (auditDigest(original) !== auditDigest(current))
      throw new Error("Unrelated posting company controls changed: " + original.companyId);
  }
  await assertOriginalVoucherEvidence(tx, baseline, controlledCompanyIds);
  await assertTransactionCompanyScope(tx, target);
  return {
    planDigest: plan.digest,
    results,
    bridge,
    projected,
    signedTransferTotal: transferred.toFixed(2),
    noCashOrStockChange: true,
    noOpeningBalanceEdit: true,
    rehearsalOnly,
  };
}
