import type { Express, Request, Response } from "express";
import { sql } from "drizzle-orm";
import { db } from "../../db";
import { logger } from "../../lib/logger";
import { requireAuth, requireRole } from "../../auth";
import { validateMigrationPair } from "./migration-rehearsal/spMigrationRehearsalCommon";
import { getSuspenseReview } from "../../services/sp/migration-rehearsal/spMigrationRehearsalCommon";
import { pn } from "../../services/sp/migration-rehearsal/spMigrationRehearsalCommonHelpers";
import { importHistoricalSales } from "./migration-rehearsal/spMigrationRehearsalSales";
import { importContainers } from "./migration-rehearsal/spMigrationRehearsalContainers";
import { resultRows, firstRow } from "../../lib/queryResult";
import { validateRequest } from "../../lib/validateRequest";
import {
  importContainersInput,
  importHistoricalSalesInput,
  rollbackMigrationRunInput,
} from "./request-schemas/spMigrationRequestSchemas";
import { sendHttpError } from "../../lib/httpHandlers";

/** Children before the rows they point at. */
const ROLLBACK_TABLE_ORDER = [
  "sales_items",
  "sp_offload_charges",
  "sp_offloads",
  "sp_prepaid_charges",
  "voucher_entries",
  "vouchers",
  "sp_container_lines",
  "sp_containers",
  "ledger_accounts",
  "inventory",
  "sp_stock_movements",
  "stock_item_code_aliases",
  "stock_items",
  "stock_groups",
  "stock_grades",
  "stock_categories",
  "locations",
];

/** Tables whose rows carry their company themselves. */
const DIRECT_COMPANY_TABLES = new Set([
  "sp_offload_charges",
  "sp_offloads",
  "sp_prepaid_charges",
  "vouchers",
  "sp_container_lines",
  "sp_containers",
  "ledger_accounts",
  "inventory",
  "sp_stock_movements",
  "stock_item_code_aliases",
  "stock_items",
  "stock_groups",
  "stock_grades",
  "stock_categories",
  "locations",
]);

async function rollbackMigrationRun(req: Request, res: Response): Promise<unknown> {
  const runId = String(req.body?.runId ?? "");
  if (!runId) return res.status(400).json({ message: "runId is required" });
  if (isInvalidConfirmation()) {
    return res.status(400).json({ message: "Invalid rollback confirmation" });
  }

  const runResult = await db.execute(sql`
    SELECT id, source_company_id, target_company_id, status
    FROM sp_migration_rehearsal_runs
    WHERE id = ${runId}
    LIMIT 1
  `);
  const run = firstRow(runResult);
  if (!run) return res.status(404).json({ message: "Migration run not found" });
  if (run.status === "rolled_back") return res.status(409).json({ message: "Run is already rolled back" });
  if (run.status === "running") return res.status(409).json({ message: "A running migration cannot be rolled back" });

  const targetId = pn(run.target_company_id);
  const sourceId = pn(run.source_company_id);
  if (!targetId || targetId === sourceId) {
    return res.status(400).json({ message: "Rollback safety check failed" });
  }

  const trackedResult = await db.execute(sql`
    SELECT table_name, row_id
    FROM sp_migration_run_rows
    WHERE run_id = ${runId}
    ORDER BY id DESC
  `);
  const grouped = new Map<string, number[]>();
  collectRehearsalTables();

  async function belongsToTarget(table: string, id: number): Promise<boolean> {
    if (DIRECT_COMPANY_TABLES.has(table)) {
      const result = await db.execute(sql`SELECT company_id FROM ${sql.identifier(table)} WHERE id = ${id} LIMIT 1`);
      return pn(firstRow(result)?.company_id) === targetId;
    }
    if (table === "voucher_entries") {
      const result = await db.execute(sql`
        SELECT v.company_id
        FROM voucher_entries e
        JOIN vouchers v ON v.id = e.voucher_id
        WHERE e.id = ${id}
        LIMIT 1
      `);
      return pn(firstRow(result)?.company_id) === targetId;
    }
    if (table === "sales_items") {
      const result = await db.execute(sql`
        SELECT v.company_id
        FROM sales_items i
        JOIN vouchers v ON v.id = i.voucher_id
        WHERE i.id = ${id}
        LIMIT 1
      `);
      return pn(firstRow(result)?.company_id) === targetId;
    }
    return false;
  }

  let deleted = 0;
  for (const table of ROLLBACK_TABLE_ORDER) {
    for (const id of grouped.get(table) ?? []) {
      if (!(await belongsToTarget(table, id))) {
        logger.warn("[SP Phase 2 Rollback] Row skipped because target ownership could not be verified", {
          runId,
          table,
          id,
          targetId,
        });
        continue;
      }
      await db.execute(sql`DELETE FROM ${sql.identifier(table)} WHERE id = ${id}`);
      deleted++;
    }
  }

  await db.execute(sql`DELETE FROM sp_migration_container_charges WHERE run_id = ${runId}`);
  await db.execute(sql`DELETE FROM sp_migration_source_links WHERE run_id = ${runId}`);
  await db.execute(sql`
    UPDATE sp_migration_rehearsal_runs
    SET status = 'rolled_back', completed_at = now(),
        notes = COALESCE(notes, '') || ' | ROLLED BACK'
    WHERE id = ${runId}
  `);

  return res.json({ success: true, runId, rowsDeleted: deleted });

  function isInvalidConfirmation() {
    return req.body?.confirmation && req.body.confirmation !== "ROLLBACK";
  }

  function collectRehearsalTables() {
    for (const row of resultRows<{ table_name: string; row_id: number }>(trackedResult)) {
      grouped.set(row.table_name, [...(grouped.get(row.table_name) ?? []), pn(row.row_id)]);
    }
  }
}

export function registerSpMigrationPhase2Routes(app: Express): void {
  // Phase 2's auxiliary charge-review table depends on startup-migration tables
  // such as sp_migration_rehearsal_runs. Create it lazily from the handlers that
  // use it, after server startup migrations have completed, rather than racing
  // those ordered migrations while routes are being registered.

  // registerSpRoutes runs before the legacy migration router, so these focused
  // handlers replace the older incomplete Step 6/7 and rollback implementations.
  app.post(
    "/api/sp/migration/gc-sales-readonly",
    requireAuth,
    requireRole("Developer"),
    validateRequest(importHistoricalSalesInput),
    importHistoricalSales
  );
  app.post(
    "/api/sp/migration/gc-containers",
    requireAuth,
    requireRole("Developer"),
    validateRequest(importContainersInput),
    importContainers
  );
  app.post(
    "/api/sp/migration/rollback",
    requireAuth,
    requireRole("Developer"),
    validateRequest(rollbackMigrationRunInput),
    rollbackMigrationRun
  );

  app.get(
    "/api/sp/migration/gc-suspense-review",
    requireAuth,
    requireRole("Developer"),
    async (req: Request, res: Response) => {
      try {
        const pair = await validateMigrationPair(req, res, false);
        if (!pair) return;
        return res.json(await getSuspenseReview(pair.sourceId, pair.targetId));
      } catch (error) {
        logger.error("[SP Phase 2] Suspense review failed", { error });
        return sendHttpError(res, error, { message: "Failed to load migration suspense review" });
      }
    }
  );

  app.get(
    "/api/sp/migration/gc-container-charge-review",
    requireAuth,
    requireRole("Developer"),
    async (req: Request, res: Response) => {
      try {
        const pair = await validateMigrationPair(req, res, false);
        if (!pair) return;
        const result = await db.execute(sql`
          SELECT m.*, a.code AS target_account_code, a.name AS target_account_name
          FROM sp_migration_container_charges m
          JOIN sp_migration_rehearsal_runs r ON r.id = m.run_id
          LEFT JOIN ledger_accounts a ON a.id = m.target_ledger_account_id
          WHERE m.source_company_id = ${pair.sourceId}
            AND m.target_company_id = ${pair.targetId}
            AND r.status <> 'rolled_back'
          ORDER BY m.review_status DESC, m.source_container_id ASC, m.id ASC
        `);
        const items = resultRows(result);
        return res.json({
          count: items.length,
          mapped: items.filter((item) => item.review_status === "mapped").length,
          review: items.filter((item) => item.review_status === "review").length,
          unmapped: items.filter((item) => item.review_status === "unmapped").length,
          totalAmountUsd: items.reduce((sum: number, item) => sum + pn(item.amount_usd), 0),
          items,
        });
      } catch (error) {
        logger.error("[SP Phase 2] Container charge review failed", { error });
        return sendHttpError(res, error, { message: "Failed to load migrated container charge review" });
      }
    }
  );
}
