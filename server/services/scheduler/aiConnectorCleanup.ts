import cron from "node-cron";
import { createSchedulerTick } from "./schedulerTickGuard";

/** Daily at 02:50 UTC: ended sign-ins of the AI connector. */
export function startAiConnectorCleanup(): void {
  const tick = createSchedulerTick("aiConnectorCleanup", async () => {
    const { cleanConnectorRecords } = await import("../hmdConnector/live/connectorCleanup");
    await cleanConnectorRecords();
  });
  cron.schedule("50 2 * * *", tick, { timezone: "UTC" });
}
