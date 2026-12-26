/**
 * Clearing a staff conversation hides it for the person who cleared it. The
 * other person keeps their copy until they clear it too; then it is deleted.
 */
import { and, eq, lte, or, sql, type SQL } from "drizzle-orm";
import { directMessageClears, directMessages } from "@shared/schema";
import { db } from "../db";

/** Every message the two people have exchanged. */
export function betweenPeople(userId: string, partnerId: string): SQL | undefined {
  return or(
    and(eq(directMessages.senderId, userId), eq(directMessages.receiverId, partnerId)),
    and(eq(directMessages.senderId, partnerId), eq(directMessages.receiverId, userId))
  );
}

/** Messages this person has not cleared from their own view. */
export function notClearedBy(userId: string): SQL {
  return sql`NOT EXISTS (
    SELECT 1 FROM ${directMessageClears}
    WHERE ${directMessageClears.userId} = ${userId}
      AND ${directMessageClears.partnerId} =
        CASE WHEN ${directMessages.senderId} = ${userId} THEN ${directMessages.receiverId} ELSE ${directMessages.senderId} END
      AND ${directMessages.id} <= ${directMessageClears.clearedThroughId}
  )`;
}

export async function clearConversationFor(userId: string, partnerId: string): Promise<void> {
  await db.transaction(async (tx) => {
    const [newest] = await tx
      .select({ id: sql<number | null>`max(${directMessages.id})` })
      .from(directMessages)
      .where(betweenPeople(userId, partnerId));
    if (!newest?.id) return;
    await tx
      .insert(directMessageClears)
      .values({ userId, partnerId, clearedThroughId: newest.id })
      .onConflictDoUpdate({
        target: [directMessageClears.userId, directMessageClears.partnerId],
        set: {
          clearedThroughId: sql`GREATEST(${directMessageClears.clearedThroughId}, excluded.cleared_through_id)`,
          clearedAt: sql`now()`,
        },
      });
    const [partner] = await tx
      .select({ clearedThroughId: directMessageClears.clearedThroughId })
      .from(directMessageClears)
      .where(and(eq(directMessageClears.userId, partnerId), eq(directMessageClears.partnerId, userId)));
    if (!partner) return;
    const clearedByBoth = Math.min(newest.id, partner.clearedThroughId);
    await tx.delete(directMessages).where(and(betweenPeople(userId, partnerId), lte(directMessages.id, clearedByBoth)));
  });
}
