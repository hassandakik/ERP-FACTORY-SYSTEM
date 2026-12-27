import { db } from "../../db";
import { logger } from "../../lib/logger";
import { containers } from "../../../shared/schema";
import { eq } from "drizzle-orm";

export { resolveEtaFromProvider, resolveEtaFromShipment } from "./tracking-rules";

/** Log ETA resolution so field updates are visible in server output.
 *  Does NOT log raw API payloads or secrets. */
export function logEtaResolution(
  containerNumber: string,
  provider: string,
  currentEta: string | null,
  providerEta: string | null,
  finalEta: string | null,
  source: string | null
): void {
  const changed = finalEta !== null && finalEta !== currentEta;
  logger.info(
    `[ETA] ${containerNumber} provider=${provider}` +
      ` old=${currentEta ?? "—"} providerEta=${providerEta ?? "—"}` +
      ` final=${finalEta ?? "—"} src=${source ?? "—"}` +
      (changed ? " [UPDATED]" : "")
  );
}

/**
 * Log the ETA decision and confirm the persisted value from the DB.
 * Called after every db.update() that may change the ETA column.
 */
export async function logAndConfirmEta(
  containerId: number,
  containerNumber: string,
  oldEta: string | null,
  newEta: string | null,
  source: string | null,
  provider: string,
  noUpdateReason?: string
): Promise<void> {
  if (noUpdateReason) {
    logger.info(
      `[ContainerTracking ETA] container=${containerNumber} NO UPDATE — ${noUpdateReason} ` +
        `(existing=${oldEta ?? "null"}) provider=${provider}`
    );
    return;
  }
  logger.info(
    `[ContainerTracking ETA] container=${containerNumber} oldEta=${oldEta ?? "null"} ` +
      `→ newEta=${newEta ?? "null"} source=${source ?? "none"} provider=${provider}`
  );
  const [saved] = await db
    .select({ eta: containers.eta })
    .from(containers)
    .where(eq(containers.id, containerId))
    .limit(1);
  logger.info(`[ContainerTracking ETA] DB-confirmed: container=${containerNumber} eta=${saved?.eta ?? "null"}`);
}

// ─── Internal tracking implementation ─────────────────────────────────────────
