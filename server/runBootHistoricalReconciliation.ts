// Extracted from ./index.ts
import { pool } from "./db";
import { logger } from "./lib/logger";
import { getErrorMessage } from "./lib/httpHandlers";
import { inspectHistoricalProductionBonusExpenseAccounts } from "./services/factory/productionBonusExpenseReclassification";
import { runWithDatabaseMaintenanceScope } from "./services/security/databaseScopeRuntimeContext";
import { repairCompletedOrderBaleStatuses } from "./startup/repairCompletedOrderBaleStatuses";

export async function runBootHistoricalReconciliation() {
  // The one-time historical bonus reclassification has already been applied.
  // Never rerun a historical voucher mutation on every server startup.
  // A later legitimate voucher edit can change a paid amount while its old
  // claim still reflects the original value. Report that discrepancy for
  // audited reconciliation; do not change accounting or take ERP offline.
  if (process.env.RENDER_SERVICE_ID === "srv-d6kibgtactks739u7vl0") {
    try {
      const database = await pool.query<{ name: string }>("SELECT current_database() AS name");
      if (database.rows[0]?.name !== "erp_db_qscj_64lv_e7rz_8744_2lm3") {
        logger.warn("[startup] Historical bonus inspection skipped on unexpected database");
      } else {
        const inspection = await inspectHistoricalProductionBonusExpenseAccounts();
        if (inspection.inspected !== 9 || inspection.discrepancies.length > 0) {
          logger.warn("[startup] Historical production bonus claims require manual reconciliation", inspection);
        } else {
          logger.info("[startup] Historical production bonus expense accounts reconciled", inspection);
        }
      }
    } catch (inspectionError: unknown) {
      logger.warn(
        "[startup] Historical production bonus inspection unavailable; serving without changing posted vouchers",
        {
          error: getErrorMessage(inspectionError),
        }
      );
    }
  }
  // Before accepting requests, reconcile old completed-order bales still
  // marked IN_STOCK (audited; the guard trigger is part of the schema). It
  // covers every company, so it needs the maintenance scope.
  await runWithDatabaseMaintenanceScope("startup:completed-order-bales", () => repairCompletedOrderBaleStatuses(pool));
}
