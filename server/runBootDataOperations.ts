// Extracted from ./index.ts
import { readFactoryEdgeConfiguration, shouldStartEdgeBackgroundJobs } from "./edge/edgeRuntimePolicy.mjs";
import { pool } from "./db";
import { logger } from "./lib/logger";
import { getErrorMessage } from "./lib/httpHandlers";
import { recordFactoryRowHistoryBaselines } from "./services/audit/factoryRowHistory";
import { ensureRequiredSystemAccountsForAllCompanies } from "./services/accounting/system-accounts/systemAccounts";
import { bootstrapRecurringJournalFromEnvironment } from "./services/accounting/recurringJournalBootstrap";

export async function runBootDataOperations() {
  // Data operations formerly embedded in the (removed) runtime schema
  // repairs, kept in their original order. None changes the schema.
  // The payroll daybook pass rewrites the factory daybook mirror only (no
  // voucher, line or account).
  const { runPhase3PayrollDaybookRepair } = await import("./services/accounting/payrollDaybookRepair");
  await runPhase3PayrollDaybookRepair();
  // Immutable inventory valuation cutover snapshots, captured after the
  // daybook pass while startup still blocks traffic to the new instance.
  const { ensurePhase3InventoryValuationBaselines } = await import("./services/accounting/inventoryValuation");
  const baselinesCreated = await ensurePhase3InventoryValuationBaselines(pool);
  logger.info("[startup] ✓ Phase 3 inventory valuation cutovers ensured", { baselinesCreated });
  // Disabled by default: an explicitly reviewed one-shot historical-sales repair.
  const { maybeRunHistoricalSalesCostRepairFromEnv } =
    await import("./services/inventory/historicalSalesCostRepairStartup");
  await maybeRunHistoricalSalesCostRepairFromEnv();
  // Factory row history baseline snapshots (historical Net Position). Data
  // only; the history triggers are part of the schema. Never fatal.
  await recordFactoryRowHistoryBaselines(pool);
  await ensureRequiredSystemAccountsForAllCompanies().catch((error: unknown) => {
    logger.error("[startup] ✗ System account provisioning failed", { error: getErrorMessage(error) });
  });
  if (shouldStartEdgeBackgroundJobs(readFactoryEdgeConfiguration())) {
    await bootstrapRecurringJournalFromEnvironment();
    const { maybeRunJnahDispatch27RepairFromEnv } = await import("./services/factory/jnahDispatch27RepairStartup");
    await maybeRunJnahDispatch27RepairFromEnv();
    const { maybeRunJnahFoldedReceiptRepair } = await import("./services/intercompany/jnahFoldedReceiptRepairStartup");
    await maybeRunJnahFoldedReceiptRepair();
    const { correctFactoryLease62 } = await import("./services/rental/correctFactoryLease62");
    await correctFactoryLease62();
    const { runStockRecordCorrections } = await import("./services/inventory/stockRecordCorrectionsStartup");
    await runStockRecordCorrections();
  }
}
