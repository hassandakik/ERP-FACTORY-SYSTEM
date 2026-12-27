/**
 * Factory containers for the shared JSONCargo refresh. The date is `arrivalDate`; this
 * table has no column for where the date came from.
 */
import { and, eq } from "drizzle-orm";
import { factoryContainers } from "@shared/schema";
import { db } from "../../db";
import { jsonCargoEtaService } from "../json-cargo-tracking/jsonCargoEtaService";

const service = jsonCargoEtaService({
  async find(containerId, companyId) {
    const [row] = await db
      .select({
        id: factoryContainers.id,
        containerNumber: factoryContainers.containerNumber,
        status: factoryContainers.status,
        eta: factoryContainers.arrivalDate,
        trackingCarrierHint: factoryContainers.trackingCarrierHint,
        trackingEnabled: factoryContainers.trackingEnabled,
        jsonCargoLastCheckedAt: factoryContainers.jsonCargoLastCheckedAt,
      })
      .from(factoryContainers)
      .where(
        and(eq(factoryContainers.id, containerId), companyId ? eq(factoryContainers.companyId, companyId) : undefined)
      )
      .limit(1);
    return row;
  },
  list: (companyId) =>
    db
      .select({
        id: factoryContainers.id,
        status: factoryContainers.status,
        trackingCarrierHint: factoryContainers.trackingCarrierHint,
        trackingEnabled: factoryContainers.trackingEnabled,
        jsonCargoTrackingStatus: factoryContainers.jsonCargoTrackingStatus,
      })
      .from(factoryContainers)
      .where(companyId ? eq(factoryContainers.companyId, companyId) : undefined),
  save: (containerId, outcome, eta) =>
    db
      .update(factoryContainers)
      .set({ ...outcome, ...(eta ? { arrivalDate: eta } : {}) })
      .where(eq(factoryContainers.id, containerId)),
});

export const refreshFactoryContainerEta = service.refreshOne;
export const refreshMultipleFactoryContainerEtas = service.refreshMany;
export const getFactoryEtaTrackingSummary = service.summary;
