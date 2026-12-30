// Extracted from ./usersAccessRoutes.ts to keep that module under the source-size cap.
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { db } from "../../../db";
import { userCompanyRoles } from "@shared/schema";
import { and, eq } from "drizzle-orm";
import { isPrivilegedRole } from "../../../lib/privilegedRoles";

export function requesterIsDeveloper(currentRole: unknown, requestRole: unknown): boolean {
  return hasRolePermission(currentRole, "system.developer") || hasRolePermission(requestRole, "system.developer");
}

export function canManageFactoryUsers(currentRole: unknown, requestRole: unknown): boolean {
  return isPrivilegedRole(String(currentRole ?? "")) || hasRolePermission(String(requestRole ?? ""), "system.admin");
}

export async function loadCompanyMembership(userId: string, companyId: number) {
  const [membership] = await db
    .select({ role: userCompanyRoles.role })
    .from(userCompanyRoles)
    .where(and(eq(userCompanyRoles.userId, userId), eq(userCompanyRoles.companyId, companyId)))
    .limit(1);
  return membership ?? null;
}
