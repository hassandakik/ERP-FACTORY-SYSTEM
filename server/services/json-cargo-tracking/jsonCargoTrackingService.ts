/**
 * ERP containers for the shared JSONCargo refresh. The date is `eta`, and `etaSource`
 * records that it came from the carrier.
 */
import { and, eq } from "drizzle-orm";
import { containers } from "@shared/schema";
import { db } from "../../db";
import { jsonCargoEtaService } from "./jsonCargoEtaService";

const service = jsonCargoEtaService({
  async find(containerId, companyId) {
    const [row] = await db
      .select({
        id: containers.id,
        containerNumber: containers.containerNumber,
        status: containers.status,
        eta: containers.eta,
        trackingCarrierHint: containers.trackingCarrierHint,
        trackingEnabled: containers.trackingEnabled,
        jsonCargoLastCheckedAt: containers.jsonCargoLastCheckedAt,
      })
      .from(containers)
      .where(and(eq(containers.id, containerId), companyId ? eq(containers.companyId, companyId) : undefined))
      .limit(1);
    return row;
  },
  list: (companyId) =>
    db
      .select({
        id: containers.id,
        status: containers.status,
        trackingCarrierHint: containers.trackingCarrierHint,
        trackingEnabled: containers.trackingEnabled,
        jsonCargoTrackingStatus: containers.jsonCargoTrackingStatus,
      })
      .from(containers)
      .where(companyId ? eq(containers.companyId, companyId) : undefined),
  save: (containerId, outcome, eta) =>
    db
      .update(containers)
      .set({ ...outcome, ...(eta ? { eta, etaSource: "api" } : {}) })
      .where(eq(containers.id, containerId)),
});

export const refreshContainerEta = service.refreshOne;
export const refreshMultipleContainerEtas = service.refreshMany;
export const getEtaTrackingSummary = service.summary;
