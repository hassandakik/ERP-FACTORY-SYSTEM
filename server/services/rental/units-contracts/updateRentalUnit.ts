import { db } from "../../../db";
import { propertyUnits } from "@shared/schema";
import { and, eq } from "drizzle-orm";
import { logAudit } from "../../../routes/helpers/_helpers";
import type { RentalModule } from "../../../routes/rental/shared";

interface UpdateRentalUnitInput {
  updates: Partial<{
    companyId: number;
    unitType: string;
    locationGroup: string;
    unitNumber: string;
    id?: number | undefined;
    active?: boolean | undefined;
    size?: string | null | undefined;
    createdAt?: Date | undefined;
    notes?: string | null | undefined;
    sortOrder?: number | undefined;
    module?: string | undefined;
    dimensions?: string | null | undefined;
  }>;
  id: number;
  companyId: number;
  module: RentalModule;
  existing: {
    id: number;
    companyId: number;
    module: string;
    unitType: string;
    locationGroup: string;
    unitNumber: string;
    size: string | null;
    dimensions: string | null;
    notes: string | null;
    active: boolean;
    sortOrder: number;
    createdAt: Date;
  };
  userId: string;
  sessionUsername: string | undefined;
}

export function updateRentalUnit({
  updates,
  id,
  companyId,
  module,
  existing,
  userId,
  sessionUsername,
}: UpdateRentalUnitInput) {
  return db.transaction(async (tx) => {
    const [written] = await tx
      .update(propertyUnits)
      .set(updates)
      .where(and(eq(propertyUnits.id, id), eq(propertyUnits.companyId, companyId), eq(propertyUnits.module, module)))
      .returning();

    const changes: Record<string, { old: unknown; new: unknown }> = {};
    for (const k of Object.keys(updates)) {
      changes[k] = {
        old: (existing as Record<string, unknown>)[k] ?? null,
        new: (updates as Record<string, unknown>)[k],
      };
    }
    await logAudit(
      {
        userId,
        username: sessionUsername || "unknown",
        companyId,
        action: "update",
        tableName: "property_units",
        recordId: id,
        recordIdentifier: existing.unitNumber || String(id),
        changes,
      },
      tx
    );
    return written;
  });
}
