import type { Express, Request, Response } from "express";
import { eq } from "drizzle-orm";
import { companies, userCompanyRoles, userCredentialVersions, users } from "@shared/schema";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { requireAuth, requireRole } from "../../auth";
import { db } from "../../db";
import { sendHttpError } from "../../lib/httpHandlers";
import { emptyBody, emptyQuery, validateRequest } from "../../lib/validateRequest";
import { resolveCanonicalContext } from "../../security/access/companyScopeStageHelpers";
import type { CredentialVersionSession } from "../../services/security/credentialVersionService";

async function readVerifiedIdentity(req: Request) {
  const session: CredentialVersionSession = req.session;
  const userId = session.userId;
  if (!userId || req.user?.id !== userId || !hasRolePermission(req.session.currentRole, "system.developer"))
    return null;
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
  if (!identity?.active || identity.username !== "dev" || identity.credentialVersion !== session.credentialVersion)
    return null;
  const context = await resolveCanonicalContext(req, false);
  return context.userId === identity.id && hasRolePermission(context.role, "system.developer") ? identity.id : null;
}

async function readOwnCorrectionMemberships(req: Request, res: Response) {
  res.setHeader("Cache-Control", "no-store");
  try {
    const userId = await readVerifiedIdentity(req);
    if (!userId) return res.status(403).json({ message: "Access denied" });
    // Read the authenticated account's actual assignments, never synthetic picker roles.
    const roles = await db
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
    return res.json(roles);
  } catch (error: unknown) {
    return sendHttpError(res, error);
  }
}

/** Private self diagnostic, not a general user-directory or role-grant API. */
export function registerJnahOwnCorrectionMembershipRoute(app: Express) {
  app.get(
    "/api/auth/me/jnah-correction-memberships",
    requireAuth,
    requireRole("Developer"),
    validateRequest({ query: emptyQuery, body: emptyBody }),
    readOwnCorrectionMemberships
  );
}
