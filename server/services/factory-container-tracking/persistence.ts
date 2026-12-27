import { eq } from "drizzle-orm";
import { db } from "../../db";
import {
  factoryContainers,
  factoryContainerTrackingEvents,
  factoryContainerTrackingChecks,
} from "../../../shared/schema";
import { trackingRecorder } from "../container-tracking/tracking-recorder";

export { resolveEtaFromProvider, resolveEtaFromShipment } from "../container-tracking/tracking-rules";

const recorder = trackingRecorder({
  logPrefix: "[FactoryTracking]",
  insertEvent: (values) => db.insert(factoryContainerTrackingEvents).values(values).onConflictDoNothing(),
  insertCheck: (values) => db.insert(factoryContainerTrackingChecks).values(values),
  updateSchedule: (containerId, patch) =>
    db.update(factoryContainers).set(patch).where(eq(factoryContainers.id, containerId)),
});

export const { saveDirectEvents, saveParcelsAppEvents, saveTrackingCheck, setSchedulerMeta } = recorder;
