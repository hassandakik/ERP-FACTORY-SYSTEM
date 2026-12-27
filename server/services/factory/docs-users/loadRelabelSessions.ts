import { db } from "../../../db";
import { baleRecodeSessions, baleRecodeItems } from "@shared/schema";
import { eq, desc, inArray } from "drizzle-orm";

export async function loadRelabelSessions(companyId: number) {
  const sessions = await db
    .select()
    .from(baleRecodeSessions)
    .where(eq(baleRecodeSessions.companyId, companyId))
    .orderBy(desc(baleRecodeSessions.createdAt))
    .limit(10);

  // attach items counts
  const sessionIds = sessions.map((s) => s.id);
  const itemsBySession: Record<number, (typeof baleRecodeItems.$inferSelect)[]> = {};
  if (sessionIds.length > 0) {
    const items = await db.select().from(baleRecodeItems).where(inArray(baleRecodeItems.sessionId, sessionIds));
    for (const item of items) {
      if (!itemsBySession[item.sessionId]) itemsBySession[item.sessionId] = [];
      itemsBySession[item.sessionId].push(item);
    }
  }

  const enriched = sessions.map((s) => ({
    ...s,
    items: itemsBySession[s.id] || [],
  }));
  return enriched;
}
