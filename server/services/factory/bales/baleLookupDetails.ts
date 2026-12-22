import { eq } from "drizzle-orm";
import { db } from "../../../db";
import { type factoryBales, factoryWorkers, locations } from "@shared/schema";

export async function lookupBaleLocation(locationId: number | null) {
  if (!locationId) return null;
  const [loc] = await db
    .select({ id: locations.id, name: locations.name, city: locations.city, state: locations.state })
    .from(locations)
    .where(eq(locations.id, locationId))
    .limit(1);

  return loc ?? null;
}

export async function lookupBaleWorker(bale: Pick<typeof factoryBales.$inferSelect, "workerName" | "finalizedBy">) {
  // Use stored workerName first (denormalized); fall back to join if not yet populated
  let workerName: string | null = bale.workerName ?? null;
  if (!workerName && bale.finalizedBy) {
    const [wk] = await db
      .select({ fullName: factoryWorkers.fullName })
      .from(factoryWorkers)
      .where(eq(factoryWorkers.id, bale.finalizedBy))
      .limit(1);
    if (wk) workerName = wk.fullName;
  }

  return workerName;
}
