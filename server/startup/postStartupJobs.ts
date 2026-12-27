/**
 * Post-startup background jobs, run once the port is open. They work across every
 * company, so a job that touches company rows runs in the maintenance scope.
 */
import { pool } from "../db";
import { getErrorMessage } from "../lib/httpHandlers";
import { clusterSingletonTick } from "../lib/clusterJobLease";
import { logger } from "../lib/logger";
import { checkAndRecoverDailyExport } from "../services/scheduler";
import { runWithDatabaseMaintenanceScope } from "../services/security/databaseScopeRuntimeContext";
import { voidAsync } from "@shared/voidAsync";

let installed = false;
let hungCleanupInFlight = false;

function unrefTimer(timer: ReturnType<typeof setTimeout> | ReturnType<typeof setInterval>): void {
  timer.unref?.();
}

type CountResult = { rows: Array<{ n?: string | null }> };
type MigrationCounts = [CountResult, CountResult, CountResult, CountResult, CountResult];

/** Logs the role-migration counts (POS, POS with station, Normal User, old roles, can_delete_records column). */
function logMigrationDiagnostic([
  posRows,
  posWithStation,
  normalUserRows,
  oldRoleRows,
  canDeleteCol,
]: MigrationCounts): void {
  const posCount = parseInt(posRows.rows[0]?.n ?? "0", 10);
  const posWithStn = parseInt(posWithStation.rows[0]?.n ?? "0", 10);
  const normalCount = parseInt(normalUserRows.rows[0]?.n ?? "0", 10);
  const oldRoleCount = parseInt(oldRoleRows.rows[0]?.n ?? "0", 10);
  const canDeleteOk = parseInt(canDeleteCol.rows[0]?.n ?? "0", 10) > 0;
  logger.info(
    `[MigrationDiag] POS roles: ${posCount} (${posWithStn} with pos_station set) | Normal User roles: ${normalCount} | Old roles remaining: ${oldRoleCount} | can_delete_records column: ${canDeleteOk ? "✓ present" : "✗ MISSING"}`
  );
  if (oldRoleCount > 0)
    logger.warn(
      `[MigrationDiag] ⚠️  ${oldRoleCount} row(s) still have old roles (POS1–POS6 or User) — check /api/admin/deployment-diagnostics`
    );
}

export function runPostStartupJobs(): void {
  if (installed) return;
  installed = true;

  // Live vessel/AIS tracking is intentionally disabled. Container movement is
  // maintained manually or through Excel imports.

  // Defense in depth: clear legacy enable flags on both container systems at
  // every startup. No provider calls are made; manual/Excel fields are untouched.
  void runWithDatabaseMaintenanceScope("startup:container-tracking-off", async () => {
    try {
      const [erp, factory] = await Promise.all([
        pool.query(
          `UPDATE containers
             SET tracking_enabled = false, tracking_auto_update = false
           WHERE tracking_enabled = true OR tracking_auto_update = true`
        ),
        pool.query(
          `UPDATE factory_containers
             SET tracking_enabled = false, tracking_auto_update = false
           WHERE tracking_enabled = true OR tracking_auto_update = true`
        ),
      ]);
      const disabled = (erp.rowCount ?? 0) + (factory.rowCount ?? 0);
      if (disabled > 0) {
        logger.info(`[ContainerTracking] Disabled automated tracking on ${disabled} legacy container row(s)`);
      }
    } catch (e: unknown) {
      logger.warn("[ContainerTracking] Could not enforce disabled tracking flags:", { error: getErrorMessage(e) });
    }
  });

  const migrationDiagTimer = setTimeout(
    voidAsync(async () => {
      try {
        const counts = await Promise.all([
          pool.query(`SELECT COUNT(*) AS n FROM user_company_roles WHERE role = 'POS'`),
          pool.query(`SELECT COUNT(*) AS n FROM user_company_roles WHERE role = 'POS' AND pos_station IS NOT NULL`),
          pool.query(`SELECT COUNT(*) AS n FROM user_company_roles WHERE role = 'Normal User'`),
          pool.query(
            `SELECT COUNT(*) AS n FROM user_company_roles WHERE role IN ('POS1','POS2','POS3','POS4','POS5','POS6','User')`
          ),
          pool.query(
            `SELECT COUNT(*) AS n FROM information_schema.columns WHERE table_name = 'user_company_roles' AND column_name = 'can_delete_records'`
          ),
        ]);
        logMigrationDiagnostic(counts);
      } catch (e: unknown) {
        logger.warn("[MigrationDiag] Could not run startup diagnostic:", { error: getErrorMessage(e) });
      }
    }),
    30000
  );
  unrefTimer(migrationDiagTimer);

  void runWithDatabaseMaintenanceScope("startup:deleted-bale-status", async () => {
    try {
      const r = await pool.query(`
      UPDATE factory_bales
         SET status = 'DELETED', updated_at = NOW()
       WHERE deleted_at IS NOT NULL
         AND status != 'DELETED'
      RETURNING id, reference_number
    `);
      if (r.rowCount && r.rowCount > 0) {
        logger.info(`[BaleStatusFix] Fixed ${r.rowCount} bale(s) with deletedAt set but status != DELETED`, {
          detail: r.rows.map((x) => x.reference_number).join(", "),
        });
      }
    } catch (e: unknown) {
      logger.warn("[BaleStatusFix] Could not fix inconsistent bale statuses:", { error: getErrorMessage(e) });
    }
  });

  const cleanupOrphanedRuns = async () => {
    try {
      const r = await pool.query(`
      UPDATE daily_export_runs
         SET status         = 'failed',
             finished_at    = NOW(),
             skipped_reason = 'Server restarted or timed out while export was in progress'
       WHERE status         = 'running'
         AND started_at     < NOW() - INTERVAL '5 minutes'
      RETURNING id, run_type
    `);
      if (r.rowCount && r.rowCount > 0) {
        logger.info(`[ExportRun] Startup: marked ${r.rowCount} orphaned run(s) as failed`, {
          detail: r.rows.map((x) => `#${x.id} ${x.run_type}`).join(", "),
        });
      }
    } catch (e: unknown) {
      logger.warn("[ExportRun] Startup orphan-cleanup failed:", { error: getErrorMessage(e) });
    }
  };

  const cleanupHungRuns = async () => {
    if (hungCleanupInFlight) {
      logger.warn("[ExportRun] Periodic hung-run cleanup skipped because the previous sweep is still running.");
      return;
    }
    hungCleanupInFlight = true;
    try {
      const r = await pool.query(`
      UPDATE daily_export_runs
         SET status         = 'failed',
             finished_at    = NOW(),
             skipped_reason = 'Export timed out — exceeded 3-hour safety limit'
       WHERE status         = 'running'
         AND started_at     < NOW() - INTERVAL '3 hours'
      RETURNING id, run_type
    `);
      if (r.rowCount && r.rowCount > 0) {
        logger.info(`[ExportRun] Periodic: timed out ${r.rowCount} hung run(s)`, {
          detail: r.rows.map((x) => `#${x.id} ${x.run_type}`).join(", "),
        });
      }
    } catch (e: unknown) {
      logger.warn("[ExportRun] Periodic hung-run cleanup failed:", { error: getErrorMessage(e) });
    } finally {
      hungCleanupInFlight = false;
    }
  };

  // Audit 4.8: the orphan cleanup and the recovery share the daily export's
  // cross-instance lease. During a rolling deploy the new instance must not
  // mark the old instance's export, still running, as orphaned, nor start a
  // recovery export beside it. The 3-hour hung-run cleanup has its own lease:
  // a hung export must not be able to block it.
  const exportLease = (work: () => Promise<unknown>) => clusterSingletonTick("scheduledDailyExport", work);
  const orphanCleanupTimer = setTimeout(() => void exportLease(cleanupOrphanedRuns)(), 3000);
  const hungCleanupTick = clusterSingletonTick("dailyExportHungRunCleanup", cleanupHungRuns);
  const hungCleanupTimer = setInterval(() => void hungCleanupTick(), 30 * 60 * 1000);
  unrefTimer(orphanCleanupTimer);
  unrefTimer(hungCleanupTimer);

  // The lease tick swallows errors from its work, so the recovery logs its own failure.
  const recoverDailyExport = () =>
    checkAndRecoverDailyExport().catch((e: unknown) =>
      logger.warn("[DailyExport] Startup recovery call failed:", { error: getErrorMessage(e) })
    );
  const exportRecoveryTimer = setTimeout(() => void exportLease(recoverDailyExport)(), 90 * 1000);
  unrefTimer(exportRecoveryTimer);
}
