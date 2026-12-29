import cron from "node-cron";
import { createSchedulerTick } from "./schedulerTickGuard";

/** Daily at 02:20 UTC: old rows of the offline PC change feed; nothing where it is not installed. */
export function startPcSyncCleanup(): void {
  const tick = createSchedulerTick("pcSyncChangeCleanup", async () => {
    const { cleanPcSyncChanges } = await import("../../offline/pcSync/changeFeedCleanup");
    const { pool } = await import("../../db");
    await cleanPcSyncChanges(pool);
  });
  cron.schedule("20 2 * * *", tick, { timezone: "UTC" });
}
