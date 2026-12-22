// Extracted from ./rentalPaymentsAccrualRoutes.ts to keep that module under the source-size cap.
import { getErrorMessage } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { type RentalModule } from "../../routes/rental/shared";
import { db } from "../../db";
import { and, eq } from "drizzle-orm";
import { propertyContracts, propertyUnits } from "@shared/schema";

export async function loadRentalDetailUnit(companyId: number, unitId: number, module: RentalModule, tag: string) {
  let isShared = false;
  let [unit] = await db
    .select()
    .from(propertyUnits)
    .where(and(eq(propertyUnits.id, unitId), eq(propertyUnits.companyId, companyId), eq(propertyUnits.module, module)));

  // Same-company internal Factory shops appear in Properties without copying
  // units, contracts, ledgers or payment rows.
  if (!unit && module === "PROPERTIES") {
    const [factoryUnit] = await db
      .select()
      .from(propertyUnits)
      .where(
        and(
          eq(propertyUnits.id, unitId),
          eq(propertyUnits.companyId, companyId),
          eq(propertyUnits.module, "FACTORY"),
          eq(propertyUnits.unitType, "SHOP"),
          eq(propertyUnits.active, true)
        )
      );
    if (factoryUnit) {
      const [internalContract] = await db
        .select({ id: propertyContracts.id })
        .from(propertyContracts)
        .where(
          and(
            eq(propertyContracts.unitId, unitId),
            eq(propertyContracts.companyId, companyId),
            eq(propertyContracts.module, "FACTORY"),
            eq(propertyContracts.status, "ACTIVE"),
            eq(propertyContracts.isInternal, true)
          )
        );
      if (internalContract) {
        unit = factoryUnit;
        isShared = true;
      }
    }
  }

  if (!unit) {
    try {
      const [sharedContract] = await db
        .select()
        .from(propertyContracts)
        .where(
          and(
            eq(propertyContracts.unitId, unitId),
            eq(propertyContracts.linkedCompanyId, companyId),
            eq(propertyContracts.status, "ACTIVE")
          )
        );
      if (sharedContract) {
        const [ownerUnit] = await db.select().from(propertyUnits).where(eq(propertyUnits.id, unitId));
        if (ownerUnit) {
          unit = ownerUnit;
          isShared = true;
        }
      }
    } catch (sharedErr: unknown) {
      logger.warn(`${tag} shared-detail skipped:`, { error: getErrorMessage(sharedErr).split("\n")[0] });
    }
  }
  return { unit, isShared };
}
