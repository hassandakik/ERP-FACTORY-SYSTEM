import { db } from "../../../db";
import { users, userCompanyRoles, factoryUserProfiles, factoryUserPageAccess } from "@shared/schema";
import { and, eq } from "drizzle-orm";
import { requesterIsDeveloper } from "./usersAccessRoutesLoadCompanyMembership";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { groupPageKeysByUser } from "./factoryUsersAccessData";
import {
  normalizeFactoryHiddenFields,
  normalizePersistedFactoryPageKeysFailClosed,
} from "@shared/factoryPermissionCatalog";

interface LoadFactoryUsersInput {
  companyId: number;
  currentRole: string | undefined;
  requestRole: string | undefined;
}

export async function loadFactoryUsers({ companyId, currentRole, requestRole }: LoadFactoryUsersInput) {
  const companyUsers = await db
    .select({
      id: users.id,
      username: users.username,
      active: users.active,
      createdAt: users.createdAt,
      companyRole: userCompanyRoles.role,
    })
    .from(users)
    .innerJoin(userCompanyRoles, and(eq(userCompanyRoles.userId, users.id), eq(userCompanyRoles.companyId, companyId)));

  const isDeveloper = requesterIsDeveloper(currentRole, requestRole);
  const visibleUsers = companyUsers.filter(
    (user) => isDeveloper || !hasRolePermission(user.companyRole, "system.developer")
  );

  const profiles = await db.select().from(factoryUserProfiles).where(eq(factoryUserProfiles.companyId, companyId));
  const access = await db.select().from(factoryUserPageAccess).where(eq(factoryUserPageAccess.companyId, companyId));

  const profileMap = new Map(profiles.map((profile) => [profile.userId, profile]));
  const accessMap = groupPageKeysByUser(access);

  const result = visibleUsers.map(({ companyRole, ...user }) => {
    const profile = profileMap.get(user.id);
    return {
      ...user,
      role: companyRole,
      displayName: profile?.displayName || null,
      hasErpAccess: profile?.hasErpAccess ?? true,
      hasFactoryAccess: profile?.hasFactoryAccess ?? true,
      hiddenCostFields: normalizeFactoryHiddenFields(profile?.hiddenCostFields),
      hideAllCosts: profile?.hideAllCosts ?? false,
      pageAccess: normalizePersistedFactoryPageKeysFailClosed(accessMap.get(user.id) || []),
    };
  });
  return result;
}
