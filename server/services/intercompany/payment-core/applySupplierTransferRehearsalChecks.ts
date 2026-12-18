import type { DbTransaction } from "../../../db";
import { assertTransactionCompanyScope } from "../../security/transactionCompanyScope";
import { collectCutoverCompanyControls } from "./collectCutoverCompanyControls";
import { projectSupplierTransferBridge, reconcileSupplierClearing } from "../supplierTransferReconciliation";
import { auditDigest, exactAmount } from "./cutoverAuditCore";
import type { CutoverBaseline } from "./supplierTransferPlan";
import type { SupplierTransferContext, SupplierTransferResult } from "./applySupplierTransferRehearsalSteps";
import { defined } from "@shared/defined";

type Controls = Awaited<ReturnType<typeof collectCutoverCompanyControls>>;
type BaselineControls = CutoverBaseline["data"]["controls"][number];

export function assertSupplierBalancesMoved(
  after: { sourceAfter: Controls; targetAfter: Controls },
  results: SupplierTransferResult[],
  expectedTargets: SupplierTransferContext["expectedTargets"]
) {
  const { sourceAfter, targetAfter } = after;
  const zero = (company: typeof sourceAfter, supplierId: number) =>
    company.ledger.find((l) => l.kind === "supplier" && l.id === supplierId)?.historicalBaseClosing ?? "0.00";
  for (const row of results)
    if (zero(sourceAfter, row.sourceSupplierId) !== "0.00") throw new Error("Source supplier balance did not clear");
  for (const [supplierId, expected] of expectedTargets)
    if (zero(targetAfter, supplierId) !== expected.toFixed(2))
      throw new Error("Target supplier balance did not reconcile");
}

function assertOpeningsUnchanged(before: BaselineControls, after: Controls, permitted: Set<number>) {
  for (const supplierId of permitted) {
    const old = before.ledger.find((l) => l.kind === "supplier" && l.id === supplierId);
    const current = after.ledger.find((l) => l.kind === "supplier" && l.id === supplierId);
    if ((old?.masterOpening ?? "0.00") !== (current?.masterOpening ?? "0.00"))
      throw new Error("Existing supplier opening changed");
  }
}

function assertUnrelatedUnchanged(
  before: BaselineControls,
  after: Controls,
  permitted: Set<number>,
  clearingId: number | undefined
) {
  const unchanged = (c: BaselineControls | Controls) =>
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
}

function assertClearingMovement(
  before: BaselineControls,
  after: Controls,
  clearingId: number,
  expected: ReturnType<typeof exactAmount>
) {
  const beforeBalance =
    before.ledger.find((l) => l.kind === "ledger" && l.id === clearingId)?.historicalBaseClosing ?? "0.00";
  const afterBalance =
    after.ledger.find((l) => l.kind === "ledger" && l.id === clearingId)?.historicalBaseClosing ?? "0.00";
  if (!exactAmount(afterBalance).minus(exactAmount(beforeBalance)).eq(expected))
    throw new Error("Migration clearing balance mismatch");
}

export function assertTransferControls(
  ctx: SupplierTransferContext,
  companies: Controls[],
  results: SupplierTransferResult[],
  transferred: ReturnType<typeof exactAmount>
) {
  const { baseline, source, pair } = ctx;
  for (const after of companies) {
    const before = baseline.data.controls.find((c) => c.companyId === after.companyId);
    if (!before) throw new Error("Original company controls unavailable");
    const permitted = new Set(
      after.companyId === source
        ? results.map((row) => row.sourceSupplierId)
        : results.map((row) => row.targetSupplierId)
    );
    assertOpeningsUnchanged(before, after, permitted);
    const clearingId = after.companyId === source ? pair?.sourceId : pair?.targetId;
    assertUnrelatedUnchanged(before, after, permitted, clearingId);
    if (clearingId)
      assertClearingMovement(
        before,
        after,
        clearingId,
        after.companyId === source ? transferred : transferred.negated()
      );
  }
}

export function supplierClearingBridge(
  ctx: SupplierTransferContext,
  after: { sourceAfter: Controls; targetAfter: Controls },
  results: SupplierTransferResult[]
) {
  const { baseline, source, target, pair } = ctx;
  const projected = projectSupplierTransferBridge(
    results.map((r) => ({ sourceSupplierId: r.sourceSupplierId, balance: r.signedBalance }))
  );
  const ledgerClosing = (company: BaselineControls | Controls, id: number | undefined) =>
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
    sourceAfter: ledgerClosing(after.sourceAfter, pair?.sourceId),
    targetBefore: ledgerClosing(
      defined(
        baseline.data.controls.find((c) => c.companyId === target),
        "target baseline controls"
      ),
      pair?.targetId
    ),
    targetAfter: ledgerClosing(after.targetAfter, pair?.targetId),
  });
  return { projected, bridge };
}

export async function assertOtherCompaniesUnchangedTx(
  tx: DbTransaction,
  baseline: CutoverBaseline,
  scope: { source: number; target: number; asOf: string }
) {
  const { source, target, asOf } = scope;
  for (const original of baseline.data.controls.filter((c) => c.companyId !== source && c.companyId !== target)) {
    await assertTransactionCompanyScope(tx, original.companyId);
    const current = await collectCutoverCompanyControls(tx, original.companyId, asOf);
    if (auditDigest(original) !== auditDigest(current))
      throw new Error("Unrelated posting company controls changed: " + original.companyId);
  }
}
