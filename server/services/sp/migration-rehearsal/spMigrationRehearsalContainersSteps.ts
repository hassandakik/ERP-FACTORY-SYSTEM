import { sql } from "drizzle-orm";
import { db } from "../../../db";
import { validateMigrationPair } from "../../../routes/sp/migration-rehearsal/spMigrationRehearsalCommon";
import { createRun, loadStockItemMap, loadSourceAccounts } from "./spMigrationRehearsalCommon";
import { loadTargetAccounts } from "./spMigrationRehearsalCommonHelpers";

export type MigrationPair = NonNullable<Awaited<ReturnType<typeof validateMigrationPair>>>;
export type MigrationRunId = Awaited<ReturnType<typeof createRun>>;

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
