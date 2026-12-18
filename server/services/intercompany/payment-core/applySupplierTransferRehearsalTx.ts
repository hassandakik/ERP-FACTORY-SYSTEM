import { cutoverWriterIsRehearsal } from "../propertiesTestCutoverAuthority";
import { and, eq, inArray, or } from "drizzle-orm";
import { intercompanyAccountLinks, ledgerAccounts } from "@shared/schema";
import { companyScopedSuppliers } from "@shared/schema/supplierCompanyScope";
import type { DbTransaction } from "../../../db";
import { assertTransactionCompanyScope } from "../../security/transactionCompanyScope";
import { collectCutoverCompanyControls } from "./collectCutoverCompanyControls";
import { assertOriginalVoucherEvidence } from "./assertOriginalVoucherEvidence";
import { auditDigest, exactAmount } from "./cutoverAuditCore";
import {
  prepareSupplierTransferPlan,
  type CutoverBaseline,
  type SupplierTransferRequest,
} from "./supplierTransferPlan";
import { previouslyTransferredSupplierIds } from "./supplierHistoryEvidence";
import {
  selectedTransferRows,
  transferSupplierRowTx,
  type CutoverActor,
  type SupplierTransferContext,
  type SupplierTransferResult,
} from "./applySupplierTransferRehearsalSteps";
import {
  assertOtherCompaniesUnchangedTx,
  assertSupplierBalancesMoved,
  assertTransferControls,
  supplierClearingBridge,
} from "./applySupplierTransferRehearsalChecks";

export type { CutoverActor };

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
  const { wanted, rows } = selectedTransferRows(plan, selectedSourceIds);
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
  const ctx: SupplierTransferContext = {
    tx,
    baseline,
    plan,
    actor,
    source,
    target,
    asOf,
    rehearsalOnly,
    pair,
    locked,
    expectedTargets: new Map(),
  };
  const results: SupplierTransferResult[] = [];
  for (const row of rows) results.push(await transferSupplierRowTx(ctx, row));
  await assertTransactionCompanyScope(tx, source);
  const sourceAfter = await collectCutoverCompanyControls(tx, source, asOf);
  await assertTransactionCompanyScope(tx, target);
  const targetAfter = await collectCutoverCompanyControls(tx, target, asOf);
  assertSupplierBalancesMoved({ sourceAfter, targetAfter }, results, ctx.expectedTargets);
  const transferred = results.reduce((sum, row) => sum.plus(exactAmount(row.signedBalance)), exactAmount("0"));
  assertTransferControls(ctx, [sourceAfter, targetAfter], results, transferred);
  const { projected, bridge } = supplierClearingBridge(ctx, { sourceAfter, targetAfter }, results);
  await assertOtherCompaniesUnchangedTx(tx, baseline, { source, target, asOf });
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
