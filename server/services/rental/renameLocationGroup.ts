import { propertyUnits } from "@shared/schema";
import { and, eq } from "drizzle-orm";
import type { DbTransaction } from "../../db";
import { logAudit } from "../../routes/helpers/_helpers";

/** Renames the heading on every unit of the scope, unless another group already has the name. */
export async function renameLocationGroupTx(
  tx: DbTransaction,
  {
    scope,
    locationGroup,
    previousGroup,
    companyId,
  }: { scope: ReturnType<typeof and>; locationGroup: string; previousGroup: string; companyId: number },
  actor: { userId: string; username: string | undefined }
) {
  const collision = await tx
    .select({ id: propertyUnits.id })
    .from(propertyUnits)
    .where(and(scope, eq(propertyUnits.locationGroup, locationGroup)))
    .limit(1);
  if (collision.length) return { conflict: true as const };

  const updated = await tx
    .update(propertyUnits)
    .set({ locationGroup })
    .where(and(scope, eq(propertyUnits.locationGroup, previousGroup)))
    .returning({ id: propertyUnits.id, unitNumber: propertyUnits.unitNumber });
  for (const unit of updated) {
    await logAudit(
      {
        userId: actor.userId,
        username: actor.username || "unknown",
        companyId,
        action: "update",
        tableName: "property_units",
        recordId: unit.id,
        recordIdentifier: unit.unitNumber,
        changes: { locationGroup: { old: previousGroup, new: locationGroup } },
      },
      tx
    );
  }
  return { conflict: false as const, updatedCount: updated.length };
}
