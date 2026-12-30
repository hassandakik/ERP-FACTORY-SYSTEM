import { db, pool } from "../../db";
import { sql } from "drizzle-orm";
import { logger } from "../../lib/logger";
import { runAsSystemAuditActor, runWithAuditReason } from "../audit/auditActorContext";
import { createTenantDatabaseScope, runWithDatabaseScopeRuntimeContext } from "../security/databaseScopeRuntimeContext";

/** One-time owner-approved repair. Never runs on a duplicate or another service. */
export async function maybeRunJnahFoldedReceiptRepair(): Promise<void> {
  if (process.env.RENDER_SERVICE_ID !== "srv-d6kibgtactks739u7vl0") return;
  try {
    const database = await pool.query<{ name: string }>("SELECT current_database() AS name");
    if (database.rows[0]?.name !== "erp_db_qscj_64lv_e7rz_8744_2lm3") return;
    const result = await runWithDatabaseScopeRuntimeContext(
      createTenantDatabaseScope(17, [13], "authorized-companies"),
      () =>
        runAsSystemAuditActor("jnah-269-ledger-restatement", () =>
          runWithAuditReason("Owner-approved correction of folded INV-012014 ledger; no new vouchers", () =>
            db.transaction(async (tx) => {
              const repair = await tx.execute<{ result: string }>(
                sql`SELECT public.ic_apply_jnah_269_folded_repair() AS result`
              );
              return repair.rows[0]?.result;
            })
          )
        )
    );
    logger.info("JNAH269_FOLDED_RECEIPT_REPAIR_RESULT", { result });
  } catch (error) {
    logger.error("JNAH269_FOLDED_RECEIPT_REPAIR_REFUSED", {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
