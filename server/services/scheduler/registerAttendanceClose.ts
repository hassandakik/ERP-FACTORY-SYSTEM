import cron from "node-cron";
import { createSchedulerTick } from "./schedulerTickGuard";
export function registerAttendanceClose() {
  // UTC quarter-hours include every Beirut midnight. Use the Beirut calendar
  // inside the job so skipped midnights and interrupted deploys catch up.
  const tick = createSchedulerTick(
    "beirutAttendanceClose",
    async () => {
      const { runBeirutAttendanceClose } = await import("./beirutAttendance");
      await runBeirutAttendanceClose();
    },
    { quiet: true }
  );
  cron.schedule("*/15 * * * *", tick, { timezone: "UTC" });
  void tick();
}
