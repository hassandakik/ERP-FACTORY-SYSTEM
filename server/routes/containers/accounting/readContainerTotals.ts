// Extracted from ./costing.ts
import { db } from "../../../db";
import { containers } from "@shared/schema";
import { eq } from "drizzle-orm";

export async function readContainerTotals(cid: number) {
  const [existingContainer] = await db
    .select({
      id: containers.id,
      itemsTotal: containers.itemsTotal,
      chargesTotal: containers.chargesTotal,
      grandTotal: containers.grandTotal,
    })
    .from(containers)
    .where(eq(containers.id, cid))
    .limit(1);
  return existingContainer;
}
