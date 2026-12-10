import { and, eq, inArray, isNull, ne } from "drizzle-orm";
import {
  customerOrderBales,
  customerOrders,
  customerDispatchBaleScans,
  factoryContainerPlanBales,
  factoryV3LoadBales,
  factoryV3Loads,
} from "@shared/schema";
import type { DbTransaction } from "../../../db";

/** A physical bale with any live loading/dispatch/planner link must not be
 * transferred, marked lost or recovered until its commitment is released. */
export async function committedFactoryBaleIds(
  tx: DbTransaction, companyId: number, ids: number[],
): Promise<Set<number>> {
  if (!ids.length) return new Set();
  const orderLinks = await tx.select({ baleId: customerOrderBales.baleId })
    .from(customerOrderBales)
    .innerJoin(customerOrders, eq(customerOrders.id, customerOrderBales.orderId))
    .where(and(eq(customerOrders.companyId, companyId), isNull(customerOrders.deletedAt),
      ne(customerOrders.status, "CANCELLED"), inArray(customerOrderBales.baleId, ids)));
  const legacyLinks = await tx.select({ baleId: factoryV3LoadBales.baleId })
    .from(factoryV3LoadBales)
    .innerJoin(factoryV3Loads, eq(factoryV3Loads.id, factoryV3LoadBales.loadId))
    .where(and(eq(factoryV3Loads.companyId, companyId), isNull(factoryV3LoadBales.removedAt),
      inArray(factoryV3Loads.status, ["expected_to_load", "loading"]), inArray(factoryV3LoadBales.baleId, ids)));
  const planned = await tx.select({ baleId: factoryContainerPlanBales.baleId })
    .from(factoryContainerPlanBales)
    .where(and(eq(factoryContainerPlanBales.companyId, companyId), inArray(factoryContainerPlanBales.baleId, ids)));
  const dispatched = await tx.select({ baleId: customerDispatchBaleScans.baleId })
    .from(customerDispatchBaleScans)
    .where(and(eq(customerDispatchBaleScans.companyId, companyId), isNull(customerDispatchBaleScans.removedAt),
      inArray(customerDispatchBaleScans.baleId, ids)));
  return new Set([...orderLinks, ...legacyLinks, ...planned, ...dispatched].flatMap(row => row.baleId == null ? [] : [row.baleId]));
}
