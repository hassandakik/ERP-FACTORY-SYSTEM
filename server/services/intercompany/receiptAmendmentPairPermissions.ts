import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { and, eq, inArray } from "drizzle-orm";
import { roleFeaturePermissions, userCompanyRoles } from "@shared/schema";
import { applyUserFeatureOverrides } from "@shared/userAccessOverrides";
import type { DbTransaction } from "../../db";
import { buildPermissionMap, canAccess } from "../../lib/permissionHelpers";
import { getUserFeatureOverrides } from "../security/userFeatureOverrideStore";
import { rejectEdit, type EditIdentity, type Trade } from "./tradeSyncLoadTradeTx";

export const AMENDMENT_PERMISSION_KEYS = [
  "mod_accounting",
  "act_create_voucher",
  "act_adjust_stock",
  "fld_cost_price",
] as const;

/** No session impersonation or global company expansion. The exact actor must
 * have an Owner/Developer membership and all financial/stock permissions in
 * both companies; load the role and override rows inside the apply transaction. */
export async function assertAmendmentPairPermissionsTx(tx: DbTransaction, actor: EditIdentity, trade: Trade) {
  const ids = [trade.sourceCompanyId, trade.destinationCompanyId];
  const members = await tx
    .select()
    .from(userCompanyRoles)
    .where(and(eq(userCompanyRoles.userId, actor.actorUserId), inArray(userCompanyRoles.companyId, ids)))
    .for("update");
  for (const companyId of ids) {
    const member = members.find((row) => row.companyId === companyId);
    if (!member || !hasRolePermission(member.role, "company.owner_or_developer"))
      rejectEdit("Historical amendment requires Owner or Developer membership in both companies", "IC_EDIT_SCOPE", 403);
    const rows = await tx
      .select()
      .from(roleFeaturePermissions)
      .where(and(eq(roleFeaturePermissions.companyId, companyId), eq(roleFeaturePermissions.role, member.role)));
    const overrides = await getUserFeatureOverrides(companyId, actor.actorUserId, tx, member.role);
    const map = applyUserFeatureOverrides(buildPermissionMap(rows, member.role), member.role, overrides);
    if (!AMENDMENT_PERMISSION_KEYS.every((key) => canAccess(member.role, key, map)))
      rejectEdit(
        "Historical amendment requires accounting and stock permissions in both companies",
        "IC_EDIT_SCOPE",
        403
      );
  }
}
