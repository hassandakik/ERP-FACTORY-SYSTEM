import { db } from "../../../db";
import { propertyUnits } from "@shared/schema";
import { and, eq } from "drizzle-orm";
import { logAudit } from "../../../routes/helpers/_helpers";
import type { RentalModule } from "../../../routes/rental/shared";

interface DeleteRentalUnitInput {
  id: number;
  companyId: number;
  module: RentalModule;
  unitToDelete: { unitNumber: string };
  userId: string;
  sessionUsername: string | undefined;
}

export function deleteRentalUnit({
  id,
  companyId,
  module,
  unitToDelete,
  userId,
  sessionUsername,
}: DeleteRentalUnitInput) {
  return db.transaction(async (tx) => {
    await tx
      .update(propertyUnits)
      .set({ active: false })
      .where(and(eq(propertyUnits.id, id), eq(propertyUnits.companyId, companyId), eq(propertyUnits.module, module)));

    await logAudit(
      {
        userId,
        username: sessionUsername || "unknown",
        companyId,
        action: "delete",
        tableName: "property_units",
        recordId: id,
        recordIdentifier: unitToDelete?.unitNumber || String(id),
        changes: { active: { old: true, new: false } },
      },
      tx
    );
  });
}
