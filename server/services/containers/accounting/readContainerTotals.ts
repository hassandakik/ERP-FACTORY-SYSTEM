import { db } from "../../../db";
import { containers } from "@shared/schema";
import { and, eq, inArray } from "drizzle-orm";

export async function readContainerTotals(cid: number, companyIds: number[]) {
  const [existingContainer] = await db
    .select({
      id: containers.id,
      itemsTotal: containers.itemsTotal,
      chargesTotal: containers.chargesTotal,
      grandTotal: containers.grandTotal,
    })
    .from(containers)
    .where(and(eq(containers.id, cid), inArray(containers.companyId, companyIds)))
    .limit(1);
  return existingContainer;
}
