import { eq } from "drizzle-orm";
import { companies, userCompanyRoles, userCredentialVersions, users } from "@shared/schema";
import { db } from "../../db";

/** What the account's stored row says today, to compare with the session. Undefined when there is none. */
export async function loadStoredIdentity(userId: string) {
  const [identity] = await db
    .select({
      id: users.id,
      username: users.username,
      active: users.active,
      credentialVersion: userCredentialVersions.credentialVersion,
    })
    .from(users)
    .innerJoin(userCredentialVersions, eq(userCredentialVersions.userId, users.id))
    .where(eq(users.id, userId))
    .limit(1);
  return identity;
}

/** The account's actual assignments, also in inactive companies; never the picker's synthetic roles. */
export function listStoredMemberships(userId: string) {
  return db
    .select({
      id: userCompanyRoles.id,
      userId: userCompanyRoles.userId,
      companyId: userCompanyRoles.companyId,
      role: userCompanyRoles.role,
      companyActive: companies.active,
    })
    .from(userCompanyRoles)
    .innerJoin(companies, eq(companies.id, userCompanyRoles.companyId))
    .where(eq(userCompanyRoles.userId, userId))
    .orderBy(userCompanyRoles.id);
}
