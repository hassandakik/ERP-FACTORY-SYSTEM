import { db } from "../../db";
import { factorySuppliers } from "@shared/schema";
import { eq, and } from "drizzle-orm";
export function freightSuppliers(companyId: number, effectiveFreightSupplierId: number) {
  return db
    .select({ id: factorySuppliers.id })
    .from(factorySuppliers)
    .where(and(eq(factorySuppliers.id, effectiveFreightSupplierId), eq(factorySuppliers.companyId, companyId)))
    .limit(1);
}
