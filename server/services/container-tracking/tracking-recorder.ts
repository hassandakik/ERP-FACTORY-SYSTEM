/** Saves what a tracking check found, for ERP and Factory containers. A failed save is logged, never thrown. */
import { getErrorMessage } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { normaliseEvents, type ParcelsAppShipment } from "../../lib/parcelsAppClient";
import type { CarrierTrackResult } from "../../lib/trackingProviders/types";

interface TrackingEventValues {
  containerId: number;
  provider: string;
  eventTime: Date | null;
  eventStatus: string | null;
  eventLocation: string | null;
  eventDescription: string | null;
  rawEventJson: unknown;
}

interface TrackingCheckValues {
  containerId: number;
  provider: string;
  status: string;
  checkedAt: Date;
  errorMessage: string | null;
  rawResponseJson: unknown;
}

/** Where one side keeps its tracking records. */
export interface TrackingTables {
  /** Starts every log line, such as "[ContainerTracking]". */
  logPrefix: string;
  /** Must ignore an event that is already stored. */
  insertEvent(values: TrackingEventValues): PromiseLike<unknown>;
  insertCheck(values: TrackingCheckValues): PromiseLike<unknown>;
  updateSchedule(
    containerId: number,
    patch: { trackingLastSkipReason: string | null; trackingNextCheckAt?: Date | null }
  ): PromiseLike<unknown>;
}

function parsedDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return isNaN(date.getTime()) ? null : date;
}

export function trackingRecorder(tables: TrackingTables) {
  async function attempt(what: string, save: () => PromiseLike<unknown>): Promise<void> {
    try {
      await save();
    } catch (err: unknown) {
      logger.warn(`${tables.logPrefix} ${what} warn:`, { error: getErrorMessage(err) });
    }
  }

  return {
    async saveDirectEvents(containerId: number, { provider, events }: CarrierTrackResult): Promise<void> {
      for (const event of events) {
        await attempt("Direct event save", () =>
          tables.insertEvent({
            containerId,
            provider,
            eventTime: event.date,
            eventStatus: event.status,
            eventLocation: event.location,
            eventDescription: event.description,
            rawEventJson: { provider, ...event },
          })
        );
      }
    },

    async saveParcelsAppEvents(containerId: number, shipment: ParcelsAppShipment): Promise<void> {
      for (const event of normaliseEvents(shipment)) {
        await attempt("ParcelsApp event save", () =>
          tables.insertEvent({
            containerId,
            provider: "parcelsapp",
            eventTime: parsedDate(event.date),
            eventStatus: event.status,
            eventLocation: event.location,
            eventDescription: event.description,
            rawEventJson: event,
          })
        );
      }
    },

    saveTrackingCheck: (
      containerId: number,
      provider: string,
      status: string,
      errorMessage: string | null,
      rawResponseJson: unknown
    ): Promise<void> =>
      attempt("Check record save", () =>
        tables.insertCheck({ containerId, provider, status, checkedAt: new Date(), errorMessage, rawResponseJson })
      ),

    /** Record why a check was skipped. Leave `nextCheckAt` undefined to keep the planned time. */
    setSchedulerMeta: (
      containerId: number,
      skipReason: string | null,
      nextCheckAt: Date | null | undefined
    ): Promise<void> =>
      attempt("setSchedulerMeta", () =>
        tables.updateSchedule(containerId, {
          trackingLastSkipReason: skipReason,
          ...(nextCheckAt === undefined ? {} : { trackingNextCheckAt: nextCheckAt }),
        })
      ),
  };
}
