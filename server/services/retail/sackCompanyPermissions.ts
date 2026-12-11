import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { and, eq, inArray } from "drizzle-orm";
import { roleFeaturePermissions } from "@shared/schema";
import type { DbTransaction } from "../../db";
import { buildPermissionMap, canAccess } from "../../lib/permissionHelpers";

export class SackCompanyAccessError extends Error {}

/** Check the membership's own company, including the other side of a linked trip.
 * The caller has already selected and locked the unrestricted membership in this transaction. */
export async function hasSackCompanyPermissionsTx(
  tx: DbTransaction,
  companyId: number,
  role: string,
  required: readonly string[]
) {
  if (hasRolePermission(role, "system.admin")) return true;
  const rows = await tx
    .select({
      role: roleFeaturePermissions.role,
      featureKey: roleFeaturePermissions.featureKey,
      enabled: roleFeaturePermissions.enabled,
    })
    .from(roleFeaturePermissions)
    .where(
      and(
        eq(roleFeaturePermissions.companyId, companyId),
        eq(roleFeaturePermissions.role, role),
        inArray(roleFeaturePermissions.featureKey, [...required])
      )
    )
    .for("share");
  const permissions = buildPermissionMap(rows, role);
  return required.every((key) => canAccess(role, key, permissions));
}
