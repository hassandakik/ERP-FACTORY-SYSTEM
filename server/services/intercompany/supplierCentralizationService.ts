import { sql } from "drizzle-orm";
import { db } from "../../db";
import { TradingImportError } from "./container-trading-workbook/containerTradingWorkbook";
import { loadPropertiesCutoverBaselineTx, withPropertiesCutoverAuditScope, type AuditInput } from "./capture-cutover-baseline/capturePropertiesCutoverBaseline";
import { prepareSupplierTransferPlan, type SupplierTransferRequest } from "./payment-core/supplierTransferPlan";
import { previouslyTransferredSupplierIds } from "./payment-core/supplierHistoryEvidence";
import { applySupplierTransferRehearsalTx } from "./payment-core/applySupplierTransferRehearsalTx";

type Request = AuditInput & SupplierTransferRequest;

export async function previewSupplierCentralization(input: Request) {
  return withPropertiesCutoverAuditScope(input, (ids) =>
    db.transaction(async (tx) => {
      const baseline = await loadPropertiesCutoverBaselineTx(tx, input, ids);
      if (baseline.digest !== input.baselineDigest) throw new TradingImportError(409, "Accounting evidence changed. Capture a new Phase 2 baseline.");
      const prior = await previouslyTransferredSupplierIds(tx, baseline.data.documents.supplierMasters.filter((s) => s.companyId === input.erpCompanyId).map((s) => s.id));
      try {
        return prepareSupplierTransferPlan(baseline, input, prior);
      } catch (error) {
        throw new TradingImportError(400, error instanceof Error ? error.message : "Invalid supplier transfer preview");
      }
    }, { isolationLevel: "repeatable read", accessMode: "read only" })
  );
}

/** Only callable in an isolated test environment; intentionally no HTTP route.
 * Throw the result through the transaction boundary to guarantee rollback.
 */
export async function rehearseSupplierCentralization(input: Request & { expectedPlanDigest: string; selectedSourceIds: number[]; username: string }) {
  if (process.env.NODE_ENV !== "test") throw new Error("Supplier transfer rehearsal is disabled outside disposable test databases");
  class RehearsalRollback extends Error {
    constructor(readonly result: Awaited<ReturnType<typeof applySupplierTransferRehearsalTx>>) { super("Rollback supplier transfer rehearsal"); }
  }
  return withPropertiesCutoverAuditScope(input, async (ids) => {
    try {
      await db.transaction(async (tx) => {
        await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${"properties-supplier-centralization:" + input.erpCompanyId}))`);
        const baseline = await loadPropertiesCutoverBaselineTx(tx, input, ids);
        if (baseline.digest !== input.baselineDigest) throw new TradingImportError(409, "Accounting evidence changed");
        const result = await applySupplierTransferRehearsalTx(tx, baseline, input, input.expectedPlanDigest, input.selectedSourceIds, input);
        throw new RehearsalRollback(result);
      }, { isolationLevel: "serializable" });
      throw new Error("Rehearsal did not reach rollback");
    } catch (error) {
      if (error instanceof RehearsalRollback) return { ...error.result, rolledBack: true };
      throw error;
    }
  });
}
