import { and, eq } from "drizzle-orm";
import { intercompanyAuditEvents } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { auditDigest } from "../cutoverAuditJson";
import type { HistoricalStockAssignment } from "./historicalOtwStockMapping";

const EVENT_TYPE = "properties-historical-stock-source-identity";

/** Existing append-only audit table and unique event key bind the original
 * scan identity to the new Properties stock row in the same transaction. */
export async function recordScopedHistoricalStock(
  tx: DbTransaction,
  propertiesId: number,
  propertiesStockItemId: number,
  item: HistoricalStockAssignment,
  applied: Set<string>
) {
  if (!item.scopedIdentity) return;
  const eventKey = `properties-historical-stock:v1:${propertiesId}:${item.erpCompanyId}:${item.erpStockItemId}`;
  const payload = {
    version: "properties-historical-stock-source-identity-v1",
    erpCompanyId: item.erpCompanyId,
    erpStockItemId: item.erpStockItemId,
    propertiesCompanyId: propertiesId,
    propertiesStockItemId,
    storageCode: item.code,
    storageGroup: item.group,
    original: { ...item.scopedIdentity, category: item.category ?? null },
  };
  const digest = auditDigest(payload);
  const cacheKey = eventKey + ":" + digest;
  if (applied.has(cacheKey)) return;
  const [existing] = await tx
    .select({ type: intercompanyAuditEvents.eventType, payload: intercompanyAuditEvents.payload })
    .from(intercompanyAuditEvents)
    .where(
      and(eq(intercompanyAuditEvents.sourceCompanyId, propertiesId), eq(intercompanyAuditEvents.eventKey, eventKey))
    );
  if (existing) {
    if (existing.type !== EVENT_TYPE || auditDigest(existing.payload) !== digest) {
      throw new Error("Historical stock source provenance changed; reconcile before retrying");
    }
  } else {
    await tx.insert(intercompanyAuditEvents).values({
      sourceCompanyId: propertiesId,
      eventKey,
      eventType: EVENT_TYPE,
      sourceReference: `${item.erpCompanyId}:${item.erpStockItemId}`,
      payload,
    });
  }
  applied.add(cacheKey);
}
