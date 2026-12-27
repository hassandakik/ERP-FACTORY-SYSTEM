import { resolveActiveCompanyId } from "../../helpers/resolveActiveCompanyId";
import type { Express, Request, Response } from "express";
import { requireAuth } from "../../../auth";
import { getVesselTracking, listVesselPositionHistory } from "../../../services/ais/aisRepository";
import { getAisHealth } from "../../../services/ais/aisHealth";
import { sendNoCompanySelected } from "../../../lib/noCompanySelected";
import { validId, visibleContainer, calculatedEta } from "../../../services/factory/containers/vessel-tracking";

function companyIdFor(req: Request): number | null {
  return resolveActiveCompanyId(req);
}

/** Carrier tracking remains authoritative; AIS is deliberately returned separately. */
export function registerFactoryContainerVesselTrackingRoutes(app: Express) {
  app.get("/api/factory/containers/:id/vessel-tracking", requireAuth, async (req: Request, res: Response) => {
    const companyId = companyIdFor(req);
    if (!companyId) return sendNoCompanySelected(res);
    const containerId = validId(req.params.id);
    if (!containerId) return res.status(400).json({ message: "Invalid container id" });
    const container = await visibleContainer(containerId, companyId);
    if (!container) return res.status(404).json({ message: "Container not found" });
    const vessel = await getVesselTracking(containerId, companyId);
    const aisEstimate = calculatedEta(container, vessel);
    return res.json({
      container: {
        id: container.id,
        containerNumber: container.containerNumber,
        status: container.trackingLastStatus,
        lastEventDate: container.trackingLastEventDate,
        lastDescription: container.trackingLastDescription,
        eta: container.arrivalDate,
        etaSource: container.trackingProvider || "stored",
        carrier: container.trackingDetectedCarrier,
      },
      vessel: vessel
        ? {
            name: vessel.vesselName,
            imo: vessel.imo,
            mmsi: vessel.mmsi,
            voyage: vessel.voyageNumber,
            carrier: vessel.carrier,
            mappingSource: vessel.mappingSource,
            mappingConfidence: vessel.mappingConfidence,
          }
        : null,
      ais: vessel
        ? {
            latitude: vessel.latitude,
            longitude: vessel.longitude,
            speedKnots: vessel.speedKnots,
            course: vessel.course,
            heading: vessel.heading,
            navigationStatus: vessel.navigationStatus,
            destination: vessel.aisDestination,
            aisEta: vessel.aisEta,
            lastPositionAt: vessel.lastPositionAt,
            lastUpdateAt: vessel.lastAisUpdateAt,
            calculatedEta: aisEstimate,
          }
        : null,
    });
  });
  app.get("/api/factory/containers/:id/ais-position", requireAuth, async (req: Request, res: Response) => {
    const companyId = companyIdFor(req);
    if (!companyId) return sendNoCompanySelected(res);
    const containerId = validId(req.params.id);
    if (!containerId) return res.status(400).json({ message: "Invalid container id" });
    const container = await visibleContainer(containerId, companyId);
    if (!container) return res.status(404).json({ message: "Container not found" });
    const vessel = await getVesselTracking(containerId, companyId);
    if (!vessel?.mmsi) return res.status(404).json({ message: "No vessel mapped to this container" });
    return res.json({
      mmsi: vessel.mmsi,
      vesselName: vessel.vesselName,
      latitude: vessel.latitude,
      longitude: vessel.longitude,
      speedKnots: vessel.speedKnots,
      course: vessel.course,
      heading: vessel.heading,
      navigationStatus: vessel.navigationStatus,
      lastPositionAt: vessel.lastPositionAt,
      lastUpdateAt: vessel.lastAisUpdateAt,
      calculatedEta: calculatedEta(container, vessel),
    });
  });
  app.get("/api/factory/containers/:id/vessel-history", requireAuth, async (req: Request, res: Response) => {
    const companyId = companyIdFor(req);
    if (!companyId) return sendNoCompanySelected(res);
    const containerId = validId(req.params.id);
    if (!containerId) return res.status(400).json({ message: "Invalid container id" });
    if (!(await visibleContainer(containerId, companyId)))
      return res.status(404).json({ message: "Container not found" });
    const points = await listVesselPositionHistory(containerId, companyId, Number(req.query.limit) || 500);
    return res.json({ containerId, points });
  });
  app.get("/api/factory/ais/health", requireAuth, (_req: Request, res: Response) => res.json(getAisHealth()));
}
