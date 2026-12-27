import { db } from "../../db";
import { sql } from "drizzle-orm";

export async function invalidateUserSessions(userId: string) {
  try {
    await db.execute(sql`DELETE FROM session WHERE sess::jsonb ->> 'userId' = ${userId}`);
  } catch {
    // Failure here is non-fatal and the surrounding flow continues deliberately.
  }
}
