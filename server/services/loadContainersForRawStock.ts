import { db } from "../db";
import { productionRawStock, containers } from "@shared/schema";
import { eq, and } from "drizzle-orm";

export async function loadContainersForRawStock(companyId: number) {
  const offloadedIds = await db
    .select({ containerId: productionRawStock.containerId })
    .from(productionRawStock)
    .where(eq(productionRawStock.companyId, companyId));

  const offloadedIdList = offloadedIds.map((r) => r.containerId);

  const allContainers = await db
    .select()
    .from(containers)
    .where(and(eq(containers.companyId, companyId), eq(containers.status, "AVAILABLE")));

  const available = allContainers.filter((c) => !offloadedIdList.includes(c.id));
  return available;
}
