import { pool } from "../../db";
import { logger } from "../../lib/logger";
import { JNAH27_REPAIR_CONFIRMATION, runJnahDispatch27Repair } from "./jnahDispatch27Repair";

/** Disabled by default. An operator enables only the named, already reviewed repair. */
export async function maybeRunJnahDispatch27RepairFromEnv(): Promise<void> {
  const mode = process.env.FACTORY_JNAH27_REPAIR_MODE?.trim() ?? "off";
  if (!mode || mode === "off") return;

  try {
    if (mode !== "preflight" && mode !== "apply") throw new Error("JNAH27_REPAIR_MODE_INVALID");
    if (process.env.RENDER_SERVICE_ID !== "srv-d6kibgtactks739u7vl0") {
      throw new Error("JNAH27_REPAIR_WRONG_SERVICE");
    }
    const database = await pool.query<{ name: string }>("SELECT current_database() AS name");
    if (database.rows[0]?.name !== "erp_db_qscj_64lv_e7rz_8744_2lm3") {
      throw new Error("JNAH27_REPAIR_WRONG_DATABASE");
    }
    const confirmation = process.env.FACTORY_JNAH27_REPAIR_CONFIRMATION;
    if (mode === "apply" && confirmation !== JNAH27_REPAIR_CONFIRMATION) {
      throw new Error("JNAH27_REPAIR_CONFIRMATION_REQUIRED");
    }
    const result = await runJnahDispatch27Repair({ apply: mode === "apply", confirmation });
    logger.info("JNAH27_REPAIR_RESULT", { mode, ...result });
  } catch (error) {
    // The repair transaction rolls back on refusal. A repair-only failure must
    // not take the ERP offline. Inspect the financial revision before a retry,
    // because a post-commit verification can fail after the apply succeeded.
    logger.error("JNAH27_REPAIR_REQUIRES_REVIEW", {
      mode, error: error instanceof Error ? error.message : String(error),
    });
  }
}
