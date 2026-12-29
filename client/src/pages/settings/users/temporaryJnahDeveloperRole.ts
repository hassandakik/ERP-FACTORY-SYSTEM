import type { AuthMe } from "@shared/apiTypes";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";

/** Private Jnah receipt correction: expose only existing Developer self-access
 * grants for the two reviewed companies, using the normal scoped role API. */
export function canAddTemporaryJnahDeveloperRole(
  actor: AuthMe | undefined,
  targetUserId: string,
  companyId: number,
  editing: boolean
) {
  return (
    !editing &&
    !!actor &&
    String(actor.id) === targetUserId &&
    hasRolePermission(actor.currentRole ?? actor.role, "system.developer") &&
    (companyId === 13 || companyId === 17)
  );
}

export function resolveTemporaryDeveloperOptions(
  actor: AuthMe | undefined,
  targetUserId: string,
  editingRole: string | undefined,
  form: { companyId: number; role: string },
  standardOptions: string[]
) {
  const allowed = canAddTemporaryJnahDeveloperRole(actor, targetUserId, form.companyId, !!editingRole);
  return {
    roleOptions: allowed ? [...standardOptions, "Developer"] : standardOptions,
    invalidTemporaryRole:
      hasRolePermission(form.role, "system.developer") &&
      !allowed &&
      !hasRolePermission(editingRole, "system.developer"),
  };
}

export function isRoleSaveUnavailable(
  pending: boolean,
  outsideActiveCompany: boolean,
  invalidTemporaryRole: boolean,
  isPOS: boolean,
  form: { selectedLocationIds: number[]; posViewOnly: boolean }
) {
  return (
    pending ||
    outsideActiveCompany ||
    invalidTemporaryRole ||
    (isPOS && form.selectedLocationIds.length === 0 && !form.posViewOnly)
  );
}
