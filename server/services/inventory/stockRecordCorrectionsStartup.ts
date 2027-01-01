import { sql } from "drizzle-orm";
import { db, pool, type DbTransaction } from "../../db";
import { getErrorMessage } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { runAsSystemAuditActor, runWithAuditReason } from "../audit/auditActorContext";
import { createTenantDatabaseScope, runWithDatabaseScopeRuntimeContext } from "../security/databaseScopeRuntimeContext";
import { matchSaleCostToStockTx, type CorrectionActor } from "./stock-corrections/bookSaleCost";
import { removeSilentProductionTx } from "./stock-corrections/removeSilentProduction";
import { setMissingStockCostTx } from "./stock-corrections/setMissingStockCost";

const SERVICE = "srv-d6kibgtactks739u7vl0";
const DATABASE = "erp_db_qscj_64lv_e7rz_8744_2lm3";

interface Correction {
  name: string;
  companyId: number;
  reason: string;
  apply: (tx: DbTransaction, actor: CorrectionActor) => Promise<unknown>;
}

/** Owner-approved on 1 January 2027. Each runs once: a second start finds nothing left to correct. */
export const STOCK_RECORD_CORRECTIONS: readonly Correction[] = [
  {
    name: "jnah-silent-production",
    companyId: 17,
    reason: "90 bales entered at no cost on 30 December, before their delivery was received on 31 December",
    apply: (tx, actor) =>
      removeSilentProductionTx(
        tx,
        { companyId: 17, operationId: "6a53b3f7-7b24-404a-8d0f-a490dbaccc2e", lines: 38, quantity: "90" },
        actor
      ),
  },
  {
    name: "lubumbashi-sale-cost",
    companyId: 1,
    reason: "SV-1-2026-000303 kept its first cost when it was edited on 10 December",
    apply: (tx, actor) => matchSaleCostToStockTx(tx, 1, 19962, actor),
  },
  {
    name: "kinshasa-missing-cost",
    companyId: 8,
    reason: "Two bales without a cost valued at the opening rate of $0.10",
    apply: (tx, actor) =>
      setMissingStockCostTx(
        tx,
        { companyId: 8, locationId: 122, stockItemIds: [5514, 5932], rate: "0.10", date: "2026-12-31" },
        actor
      ),
  },
];

async function runCorrection({ name, companyId, reason, apply }: Correction) {
  const actor = { userId: "system", username: `stock-correction:${name}`, reason };
  try {
    const result = await runWithDatabaseScopeRuntimeContext(
      createTenantDatabaseScope(companyId, [], "authorized-companies"),
      () =>
        runAsSystemAuditActor(actor.username, () =>
          runWithAuditReason(reason, () =>
            db.transaction(async (tx) => {
              // Two starting instances must not both correct the same rows.
              await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${actor.username}))`);
              return apply(tx, actor);
            })
          )
        )
    );
    logger.info("STOCK_RECORD_CORRECTION_RESULT", { name, result });
  } catch (error) {
    logger.error("STOCK_RECORD_CORRECTION_REFUSED", {
      name,
      error: getErrorMessage(error),
      cause: error instanceof Error ? error.cause : undefined,
    });
  }
}

/** Only on the live service and database, never on a copy. A refused correction changes nothing. */
export async function runStockRecordCorrections(): Promise<void> {
  if (process.env.RENDER_SERVICE_ID !== SERVICE) return;
  const database = await pool.query<{ name: string }>("SELECT current_database() AS name");
  if (database.rows[0]?.name !== DATABASE) return;
  for (const correction of STOCK_RECORD_CORRECTIONS) await runCorrection(correction);
}
