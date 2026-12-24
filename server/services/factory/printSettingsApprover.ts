import { eq } from "drizzle-orm";
import { users, userCompanyRoles } from "@shared/schema";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { db } from "../../db";
import { chooseActiveCompanyRole } from "../security/activeCompanyPermissionPolicy";
import { verifyLoginPassword } from "../../routes/helpers/passwordHelpers";

/**
 * The id of an active user whose password matches and who holds a privileged
 * role in this company, or null. It never changes any session.
 */
export async function findPrintSettingsApprover(
  companyId: number,
  username: string,
  password: string
): Promise<string | null> {
  const [approver] = await db
    .select({ id: users.id, active: users.active, password: users.password })
    .from(users)
    .where(eq(users.username, username))
    .limit(1);
  // The password is always checked, so a missing user takes as long as a wrong password.
  const passwordValid = await verifyLoginPassword(password, approver?.password);
  if (!approver?.active || !passwordValid) return null;
  const roles = await db
    .select({ companyId: userCompanyRoles.companyId, role: userCompanyRoles.role })
    .from(userCompanyRoles)
    .where(eq(userCompanyRoles.userId, approver.id));
  const role = chooseActiveCompanyRole(companyId, roles)?.role;
  return hasRolePermission(role, "company.privileged") ? String(approver.id) : null;
}
