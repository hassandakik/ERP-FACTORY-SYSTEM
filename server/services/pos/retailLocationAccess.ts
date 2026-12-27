import { and, eq } from "drizzle-orm";
import { userLocations } from "@shared/schema";
import { db } from "../../db";

export async function assignedRetailLocations(userId: string, companyId: number) {
  const rows = await db
    .select({ locationId: userLocations.locationId })
    .from(userLocations)
    .where(and(eq(userLocations.userId, userId), eq(userLocations.companyId, companyId)));
  return new Set(rows.map((row) => row.locationId));
}
