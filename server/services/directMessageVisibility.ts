/** Which staff messages belong to a conversation and are still shown to a person. */
import { and, eq, or, sql, type SQL } from "drizzle-orm";
import { directMessageClears, directMessages } from "@shared/schema";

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
