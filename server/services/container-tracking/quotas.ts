import { db } from "../../db";
import { getErrorMessage } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { containerTrackingChecks } from "../../../shared/schema";
import { and, eq, inArray, gte, sql } from "drizzle-orm";
import * as seventeenTrack from "../../lib/trackingProviders/seventeenTrackProvider";
import type { CarrierTrackResult } from "../../lib/trackingProviders/types";

export { anyProviderConfigured } from "./tracking-rules";

export async function getParcelsAppUsageStats(): Promise<{ used: number; limit: number }> {
  const limit = Math.max(1, parseInt(process.env.PARCELSAPP_MONTHLY_LIMIT ?? "500") || 500);

  try {
    const now = new Date();
    const startOfMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

    const result = await db
      .select({ count: sql<number>`COUNT(*)::int` })
      .from(containerTrackingChecks)
      .where(
        and(
          eq(containerTrackingChecks.provider, "parcelsapp"),
          inArray(containerTrackingChecks.status, ["success", "error", "timeout"]),
          gte(containerTrackingChecks.checkedAt, startOfMonth)
        )
      );

    const used = result[0]?.count ?? 0;
    return { used, limit };
  } catch (err: unknown) {
    logger.warn("[ContainerTracking] Could not read quota from DB:", { error: getErrorMessage(err) });
    return { used: 0, limit };
  }
}

export async function checkParcelsAppQuota(): Promise<boolean> {
  const { used, limit } = await getParcelsAppUsageStats();
  return used < limit;
}

/**
 * Count 17track credits used this calendar month.
 * Only 'success' and 'error' rows count (same pattern as ParcelsApp).
 */
export async function get17trackUsageStats(): Promise<{ used: number; limit: number }> {
  const limit = seventeenTrack.getMonthlyLimit();
  try {
    const now = new Date();
    const startOfMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const result = await db
      .select({ count: sql<number>`COUNT(*)::int` })
      .from(containerTrackingChecks)
      .where(
        and(
          eq(containerTrackingChecks.provider, "17track"),
          inArray(containerTrackingChecks.status, ["success", "error"]),
          gte(containerTrackingChecks.checkedAt, startOfMonth)
        )
      );
    return { used: result[0]?.count ?? 0, limit };
  } catch {
    return { used: 0, limit };
  }
}

export async function check17trackQuota(): Promise<boolean> {
  const { used, limit } = await get17trackUsageStats();
  return used < limit;
}

// ── Fallback reason derivation ────────────────────────────────────────────────

export function deriveFallbackReason(result: CarrierTrackResult): string {
  const p = result.provider;
  if (result.notConfigured) return `${p}_not_configured`;
  if (result.blocked) return `${p}_blocked`;
  if (result.noData) return `${p}_no_data`;
  return `${p}_error`;
}

export { setSchedulerMeta } from "./persistence";
