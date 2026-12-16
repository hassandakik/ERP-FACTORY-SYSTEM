import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { eq, and, desc, gt, ne, notExists, sql } from "drizzle-orm";
import { db } from "../../db";
import { companies, factoryUserProfiles, userCompanyRoles, userPresence, users } from "@shared/schema";

export async function loadDbInsert({
  sessionId,
  userId,
  username,
  route,
  companyId,
  companyName,
  role,
}: {
  sessionId: string;
  userId: string;
  username: string;
  route: string;
  companyId: number | null;
  companyName: string | null;
  role: string | null;
}) {
  await db
    .insert(userPresence)
    .values({
      sessionId,
      userId,
      username,
      currentRoute: route,
      companyId,
      companyName,
      role,
      lastSeen: sql`now()`,
    })
    .onConflictDoUpdate({
      target: userPresence.sessionId,
      set: {
        currentRoute: route,
        companyId,
        companyName,
        role,
        lastSeen: sql`now()`,
      },
    });
}

export async function loadActiveUsers(companyId: number) {
  const threeMinutesAgo = new Date(Date.now() - 3 * 60 * 1000);
  const scope = and(
    gt(userPresence.lastSeen, threeMinutesAgo),
    ne(userPresence.role, "Developer"),
    eq(userPresence.companyId, companyId)
  );

  const activeUsers = await db.select().from(userPresence).where(scope).orderBy(desc(userPresence.lastSeen));
  return activeUsers;
}

export async function loadRows(userRole: string | undefined) {
  const cutoff = new Date(Date.now() - 3 * 60 * 1000);
  // Match the system user administration policy: Developer identities are
  // hidden from ordinary administrators, even in other company roles.
  const hiddenDeveloper = db
    .select({ userId: userCompanyRoles.userId })
    .from(userCompanyRoles)
    .where(and(eq(userCompanyRoles.userId, userPresence.userId), eq(userCompanyRoles.role, "Developer")));
  const scope = and(
    gt(userPresence.lastSeen, cutoff),
    eq(users.active, true),
    hasRolePermission(userRole, "system.developer") ? undefined : notExists(hiddenDeveloper),
    hasRolePermission(userRole, "system.developer") ? undefined : sql`${userPresence.role} IS DISTINCT FROM 'Developer'`
  );
  const rows = await db
    .selectDistinctOn([userPresence.userId], {
      // Prefer the active company's real display name. Ignore blank names
      // and the legacy "User" placeholder before falling back to another profile.
      name: sql<string | null>`(
              select nullif(btrim(${factoryUserProfiles.displayName}), '')
              from ${factoryUserProfiles}
              where ${factoryUserProfiles.userId} = ${userPresence.userId}
                and lower(btrim(${factoryUserProfiles.displayName})) not in ('', 'user')
              order by case when ${factoryUserProfiles.companyId} = ${userPresence.companyId} then 0 else 1 end,
                ${factoryUserProfiles.updatedAt} desc, ${factoryUserProfiles.id} desc
              limit 1
            )`,
      companyName: sql<string | null>`coalesce(${companies.name}, ${userPresence.companyName})`,
    })
    .from(userPresence)
    .innerJoin(users, eq(users.id, userPresence.userId))
    .leftJoin(companies, eq(companies.id, userPresence.companyId))
    .where(scope)
    .orderBy(userPresence.userId, desc(userPresence.lastSeen), desc(userPresence.id));
  return rows;
}
