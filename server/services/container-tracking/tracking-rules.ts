/** Tracking rules that are the same for ERP and Factory containers. */
import { isHttpScraperAvailable } from "../../lib/httpTrackingScraper";
import { isMaerskDirectScraperAvailable } from "../../lib/maerskDirectScraper";
import { deriveEstimatedDeliveryDate, type ParcelsAppShipment } from "../../lib/parcelsAppClient";
import { isScraperAvailable } from "../../lib/parcelsAppScraper";
import * as seventeenTrack from "../../lib/trackingProviders/seventeenTrackProvider";

/** An offloaded, closed or completed container is no longer tracked, in any letter case. */
export function isInactiveStatus(status: string): boolean {
  return ["offloaded", "closed", "completed"].includes(status.toLowerCase());
}

export function isValidContainerNumber(containerNumber: string | null | undefined): boolean {
  if (!containerNumber) return false;
  return /^[A-Z]{4}\d{7}$/.test(containerNumber.trim().toUpperCase());
}

export function anyProviderConfigured(): boolean {
  return (
    !!process.env.PARCELSAPP_API_KEY ||
    seventeenTrack.isConfigured() ||
    isScraperAvailable() ||
    isHttpScraperAvailable() ||
    isMaerskDirectScraperAvailable()
  );
}

type ResolvedEta = { eta: string | null; source: "api" | "manual" | null };

/** The carrier's date, or else the stored one. Never blanks an existing date. */
export function resolveEtaFromProvider(
  providerEta: string | null,
  _events: unknown[] | undefined,
  currentEta: string | null
): ResolvedEta {
  if (providerEta) return { eta: providerEta, source: "api" };
  if (currentEta) return { eta: currentEta, source: "manual" };
  return { eta: null, source: null };
}

/** As `resolveEtaFromProvider`, with the date taken from a ParcelsApp or scraper shipment. */
export function resolveEtaFromShipment(shipment: ParcelsAppShipment, currentEta: string | null): ResolvedEta {
  return resolveEtaFromProvider(deriveEstimatedDeliveryDate(shipment), undefined, currentEta);
}
