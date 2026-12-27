import { db } from "../../../db";
import { propertyUnits } from "@shared/schema";
import { logAudit } from "../../../routes/helpers/_helpers";
import type { RentalModule } from "../../../routes/rental/shared";

interface CreateRentalUnitInput {
  data: {
    companyId: number;
    unitType: "WAREHOUSE" | "SHOP";
    unitNumber: string;
    locationGroup: string;
    active?: boolean | undefined;
    size?: string | null | undefined;
    notes?: string | null | undefined;
    sortOrder?: number | undefined;
    module?: string | undefined;
    dimensions?: string | null | undefined;
  };
  module: RentalModule;
  companyId: number;
  userId: string;
  sessionUsername: string | undefined;
}

export function createRentalUnit({ data, module, companyId, userId, sessionUsername }: CreateRentalUnitInput) {
  return db.transaction(async (tx) => {
    const [written] = await tx
      .insert(propertyUnits)
      .values({ ...data, module })
      .returning();
    await logAudit(
      {
        userId,
        username: sessionUsername || "unknown",
        companyId,
        action: "create",
        tableName: "property_units",
        recordId: written.id,
        recordIdentifier: written.unitNumber || String(written.id),
        changes: { unitNumber: { old: null, new: written.unitNumber } },
      },
      tx
    );
    return written;
  });
}
