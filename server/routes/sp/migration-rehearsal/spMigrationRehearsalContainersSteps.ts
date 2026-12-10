// Extracted from ./spMigrationRehearsalContainers.ts
import type { Request, Response } from "express";
import { sql } from "drizzle-orm";
import { db } from "../../../db";
import { logger } from "../../../lib/logger";
import {
  validateMigrationPair,
  requireCompletedAction,
  createRun,
  completeRun,
  failRun,
  loadStockItemMap,
  loadTargetAccounts,
  loadSourceAccounts,
} from "./spMigrationRehearsalCommon";

type MigrationPair = NonNullable<Awaited<ReturnType<typeof validateMigrationPair>>>;
type MigrationRunId = Awaited<ReturnType<typeof createRun>>;

/** Reconciliation counters the container loop accumulates. */
export type ContainerImportCounts = {
  containersCreated: number;
  containersUpgraded: number;
  supplierMatched: number;
  supplierUnmatched: number;
  linesCreated: number;
  linesUnresolved: number;
  otwVouchersCreated: number;
  otwVouchersReused: number;
  chargeMapped: number;
  chargeReview: number;
  chargeUnmapped: number;
};

/** Pair validation, the gc_containers dependency and the migration run. */
export async function containersStart(req: Request, res: Response) {
  const pair = await validateMigrationPair(req, res, true);
  if (!pair) return { done: true as const, value: undefined };
  const dependencyError = await requireCompletedAction(pair.sourceId, pair.targetId, "gc_containers");
  if (dependencyError) return { done: true as const, value: res.status(409).json({ message: dependencyError }) };

  const runId = await createRun(
    pair.sourceId,
    pair.targetId,
    "gc_containers",
    `Phase 2 | User: ${req.session?.userId ?? "unknown"} | Source: ${pair.sourceCompany.name} | Target: ${pair.targetCompany.name}`
  );
  return { done: false as const, pair, runId };
}

/** Item map, source/target accounts and the source company's containers. */
export async function containersLoad(pair: MigrationPair) {
  const stockItemMap = await loadStockItemMap(pair.sourceId, pair.targetId);
  const sourceAccounts = await loadSourceAccounts(pair.sourceId);
  const targetAccounts = await loadTargetAccounts(pair.targetId);
  const otwAssetAccount = targetAccounts.bySubType.get("sp_goods_otw");
  const otwClearingAccount = targetAccounts.bySubType.get("sp_otw_clearing");

  const sourceContainersResult = await db.execute(sql`
      SELECT c.*, s.legal_name AS source_supplier_name
      FROM containers c
      LEFT JOIN suppliers s ON s.id = c.supplier_id
      WHERE c.company_id = ${pair.sourceId}
      ORDER BY c.import_date ASC, c.id ASC
    `);

  return {
    stockItemMap,
    sourceAccounts,
    targetAccounts,
    otwAssetAccount,
    otwClearingAccount,
    sourceContainersResult,
  };
}

/** Summary, closing warnings, run completion and the response. */
export async function containersFinish(
  res: Response,
  runId: MigrationRunId,
  rowsCreated: number,
  warnings: string[],
  counts: ContainerImportCounts
) {
  const {
    containersCreated,
    containersUpgraded,
    supplierMatched,
    supplierUnmatched,
    linesCreated,
    linesUnresolved,
    otwVouchersCreated,
    otwVouchersReused,
    chargeMapped,
    chargeReview,
    chargeUnmapped,
  } = counts;
  const summary: string[] = [];

  summary.push(
    `${containersCreated} container(s) created; ${containersUpgraded} existing migrated container(s) upgraded.`
  );
  summary.push(`${supplierMatched} supplier link(s) matched automatically; ${supplierUnmatched} unresolved.`);
  summary.push(
    `${linesCreated} container line(s) created; ${linesUnresolved} container(s) still have no recoverable line source.`
  );
  summary.push(
    `${otwVouchersCreated} OTW voucher(s) created; ${otwVouchersReused} existing OTW voucher(s) linked/reused.`
  );
  summary.push(
    `${chargeMapped} charge mapping(s) exact; ${chargeReview} default/review mapping(s); ${chargeUnmapped} unmapped.`
  );

  if (chargeReview || chargeUnmapped) {
    warnings.push("Review defaulted and unmapped container charges before production cutover.");
  }
  warnings.push(
    "Offloaded container stock remains supplied by Step 5 opening stock; Phase 2 does not duplicate stock movements."
  );

  await completeRun(runId, rowsCreated, `Charge review: ${chargeReview}; unmapped: ${chargeUnmapped}`);
  return res.json({
    success: true,
    runId,
    rowsCreated,
    summary,
    warnings: Array.from(new Set(warnings)),
    reconciliation: {
      containersCreated,
      containersUpgraded,
      supplierMatched,
      supplierUnmatched,
      linesCreated,
      linesUnresolved,
      otwVouchersCreated,
      otwVouchersReused,
      chargeMapped,
      chargeReview,
      chargeUnmapped,
    },
  });
}

/** The failure path: mark the run failed, log and answer 500. */
export async function containersFail(res: Response, runId: MigrationRunId, pair: MigrationPair, error: unknown) {
  await failRun(runId, error);
  logger.error("[SP Phase 2] Container migration failed", {
    error,
    runId,
    sourceId: pair.sourceId,
    targetId: pair.targetId,
  });
  return res.status(500).json({
    message: `Container migration failed: ${error instanceof Error ? error.message : String(error)}`,
    runId,
  });
}
