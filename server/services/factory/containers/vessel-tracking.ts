import { db } from "../../../db";
import { factoryContainers } from "@shared/schema";
import { and, eq, isNull } from "drizzle-orm";
import { getVesselTracking } from "../../ais/aisRepository";
import { estimateAisEta } from "../../ais/aisEtaEstimator";
import { resolveAisDestinationCoordinates } from "../../ais/aisDestinationResolver";

export async function visibleContainer(containerId: number, companyId: number) {
  const [row] = await db
    .select({
      id: factoryContainers.id,
      containerNumber: factoryContainers.containerNumber,
      arrivalDate: factoryContainers.arrivalDate,
      destination: factoryContainers.destination,
      trackingLastStatus: factoryContainers.trackingLastStatus,
      trackingLastEventDate: factoryContainers.trackingLastEventDate,
      trackingLastDescription: factoryContainers.trackingLastDescription,
      trackingProvider: factoryContainers.trackingProvider,
      trackingDetectedCarrier: factoryContainers.trackingDetectedCarrier,
    })
    .from(factoryContainers)
    .where(
      and(
        eq(factoryContainers.id, containerId),
        eq(factoryContainers.companyId, companyId),
        isNull(factoryContainers.deletedAt)
      )
    )
    .limit(1);
  return row ?? null;
}
export function validId(raw: string) {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

export function calculatedEta(
  container: Awaited<ReturnType<typeof visibleContainer>>,
  vessel: Awaited<ReturnType<typeof getVesselTracking>>
) {
  if (!container || !vessel) return null;
  const destination = resolveAisDestinationCoordinates(container.destination || vessel.aisDestination);
  const estimate = estimateAisEta({
    latitude: vessel.latitude,
    longitude: vessel.longitude,
    speedKnots: vessel.speedKnots,
    lastPositionAt: vessel.lastPositionAt,
    destinationLatitude: destination?.latitude,
    destinationLongitude: destination?.longitude,
  });
  return { ...estimate, destination: destination?.label ?? null };
}
