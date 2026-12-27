import { db } from "../../db";
import { logger } from "../../lib/logger";
import { containers, containerTrackingEvents, containerTrackingChecks } from "../../../shared/schema";
import { and, eq, desc, isNotNull, isNull } from "drizzle-orm";
import { trackingRecorder } from "./tracking-recorder";

export async function backfillEtaFromEvents(containerId: number): Promise<void> {
  const [row] = await db
    .select({ eta: containers.eta })
    .from(containers)
    .where(and(eq(containers.id, containerId), isNull(containers.eta)));

  if (!row) return; // eta is already set — don't touch it

  const [latest] = await db
    .select({ eventTime: containerTrackingEvents.eventTime })
    .from(containerTrackingEvents)
    .where(and(eq(containerTrackingEvents.containerId, containerId), isNotNull(containerTrackingEvents.eventTime)))
    .orderBy(desc(containerTrackingEvents.eventTime))
    .limit(1);

  if (latest?.eventTime) {
    const eta = new Date(latest.eventTime).toISOString().slice(0, 10);
    await db.update(containers).set({ eta, etaSource: "event" }).where(eq(containers.id, containerId));
    logger.info(`[ContainerTracking] Backfilled ETA from stored events → ${eta} (container ${containerId})`);
  }
}

const recorder = trackingRecorder({
  logPrefix: "[ContainerTracking]",
  insertEvent: (values) => db.insert(containerTrackingEvents).values(values).onConflictDoNothing(),
  insertCheck: (values) => db.insert(containerTrackingChecks).values(values),
  updateSchedule: (containerId, patch) => db.update(containers).set(patch).where(eq(containers.id, containerId)),
});

export const { saveDirectEvents, saveParcelsAppEvents, saveTrackingCheck, setSchedulerMeta } = recorder;

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
