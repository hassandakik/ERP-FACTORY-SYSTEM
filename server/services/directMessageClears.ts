/**
 * Clearing a staff conversation hides it for the person who cleared it. The
 * other person keeps their copy until they clear it too; then it is deleted.
 */
import { and, eq, lte, sql } from "drizzle-orm";
import { directMessageClears, directMessages } from "@shared/schema";
import { db } from "../db";
import { deleteAttachmentsOf } from "./chatAttachments";
import { betweenPeople } from "./directMessageVisibility";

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
    const deleted = await tx
      .delete(directMessages)
      .where(and(betweenPeople(userId, partnerId), lte(directMessages.id, clearedByBoth)))
      .returning({ fileUrl: directMessages.fileUrl });
    await deleteAttachmentsOf(
      tx,
      deleted.map((message) => message.fileUrl)
    );
  });
}
