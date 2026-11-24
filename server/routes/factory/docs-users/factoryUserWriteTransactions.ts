// Extracted from ./registerFactoryUserWriteRoutes.ts (factory user create/update persistence).
import type { z } from "zod";
import { db, type DbTransaction } from "../../../db";
import { factoryUserPageAccess, factoryUserProfiles, userCompanyRoles, users } from "@shared/schema";
import { and, eq } from "drizzle-orm";
import { hashPassword } from "../../_helpers";
import { bumpCredentialVersion } from "../../../services/security/credentialVersionService";
import { normalizeAssignableFactoryPageKeys, normalizeFactoryHiddenFields } from "@shared/factoryPermissionCatalog";
import type { createFactoryUserInput, updateFactoryUserInput } from "./factoryUsersWriteSchemas";

type CreateFactoryUserBody = z.infer<typeof createFactoryUserInput.body>;
type UpdateFactoryUserBody = z.infer<typeof updateFactoryUserInput.body>;
type FactoryUserUpdateRejection = { status: 400 | 403; message: string };

/** The handler's own required/length answers for a new user's credentials. */
export function newFactoryUserCredentialError(username: string | undefined, password: string | undefined) {
  if (!username || !password) {
    return "Username and password are required";
  }
  if (password.length < 4) {
    return "Password must be at least 4 characters";
  }
  return null;
}

export async function createFactoryUser(
  companyId: number,
  body: CreateFactoryUserBody & { username: string; password: string },
  normalizedPageAccess: string[]
) {
  const { username, password, displayName, hasErpAccess, hasFactoryAccess } = body;
  return db.transaction(async (tx) => {
    const [created] = await tx
      .insert(users)
      .values({
        username,
        password: await hashPassword(password),
        active: true,
      })
      .returning();

    // Factory users are governed by their page list; "Normal User" is the
    // deny-by-default ERP role. The retired "User" role is not recognised.
    await tx.insert(userCompanyRoles).values({
      userId: created.id,
      companyId,
      role: "Normal User",
    });

    await tx.insert(factoryUserProfiles).values({
      companyId,
      userId: created.id,
      displayName: displayName || username,
      hasErpAccess: hasErpAccess ?? true,
      hasFactoryAccess: hasFactoryAccess ?? true,
    });

    if (normalizedPageAccess.length > 0) {
      await tx.insert(factoryUserPageAccess).values(
        normalizedPageAccess.map((pageKey) => ({
          companyId,
          userId: created.id,
          pageKey,
        }))
      );
    }
    return created;
  });
}

/**
 * Refusals for an update of an existing member, checked in the handler's
 * original order: protected Developer accounts, global credential changes,
 * then the password length.
 */
export function rejectFactoryUserUpdate(
  membershipRole: string,
  isDeveloper: boolean,
  body: UpdateFactoryUserBody
): FactoryUserUpdateRejection | null {
  const { password, username } = body;
  if (membershipRole === "Developer" && !isDeveloper) {
    return { status: 403, message: "Cannot modify this account" };
  }
  // Username/password live on the global identity record, not on a tenant
  // membership. A tenant Admin/Owner must not be able to mutate credentials
  // that may also authorize the same identity in another company.
  if (!isDeveloper && (password !== undefined || username !== undefined)) {
    return { status: 403, message: "Only Developer can change global user credentials" };
  }
  if (password !== undefined && password && password.length < 4) {
    return { status: 400, message: "Password must be at least 4 characters" };
  }
  return null;
}

/** What an accepted update touches: the replacement page list (null keeps it) and whether credentials change. */
export function planFactoryUserUpdate(body: UpdateFactoryUserBody) {
  const { pageAccess, password, username } = body;
  const normalizedPageAccess = Array.isArray(pageAccess) ? normalizeAssignableFactoryPageKeys(pageAccess) : null;
  const credentialChanged = Boolean(password || (typeof username === "string" && username.trim()));
  return { normalizedPageAccess, credentialChanged };
}

/** Applies username/password changes and returns the bumped credential version, or null when none changed. */
async function applyUserCredentialUpdates(tx: DbTransaction, userId: string, body: UpdateFactoryUserBody) {
  const { password, username } = body;
  let credentialVersion: number | null = null;
  const userUpdates: Record<string, unknown> = {};
  if (password) userUpdates.password = await hashPassword(password);
  if (typeof username === "string" && username.trim()) {
    const normalizedUsername = username.trim();
    const existingWithUsername = await tx
      .select({ id: users.id })
      .from(users)
      .where(eq(users.username, normalizedUsername))
      .limit(1);
    if (existingWithUsername.length > 0 && existingWithUsername[0].id !== userId) {
      throw new Error("Username already taken");
    }
    userUpdates.username = normalizedUsername;
  }
  if (Object.keys(userUpdates).length > 0) {
    await tx.update(users).set(userUpdates).where(eq(users.id, userId));
    credentialVersion = await bumpCredentialVersion(tx, userId);
  }
  return credentialVersion;
}

function buildFactoryProfileUpdates(body: UpdateFactoryUserBody) {
  const { displayName, hasErpAccess, hasFactoryAccess, hiddenCostFields, hideAllCosts } = body;
  const profileUpdates: Record<string, unknown> = { updatedAt: new Date() };
  if (displayName !== undefined) profileUpdates.displayName = displayName;
  if (hasErpAccess !== undefined) profileUpdates.hasErpAccess = hasErpAccess;
  if (hasFactoryAccess !== undefined) profileUpdates.hasFactoryAccess = hasFactoryAccess;
  if (Array.isArray(hiddenCostFields)) profileUpdates.hiddenCostFields = normalizeFactoryHiddenFields(hiddenCostFields);
  if (hideAllCosts !== undefined) profileUpdates.hideAllCosts = !!hideAllCosts;
  return profileUpdates;
}

async function upsertFactoryUserProfile(
  tx: DbTransaction,
  companyId: number,
  userId: string,
  body: UpdateFactoryUserBody
) {
  const { displayName, hasErpAccess, hasFactoryAccess, hiddenCostFields, hideAllCosts } = body;
  const profileUpdates = buildFactoryProfileUpdates(body);

  const existingProfile = await tx
    .select({ userId: factoryUserProfiles.userId })
    .from(factoryUserProfiles)
    .where(and(eq(factoryUserProfiles.companyId, companyId), eq(factoryUserProfiles.userId, userId)))
    .limit(1);

  if (existingProfile.length > 0) {
    await tx
      .update(factoryUserProfiles)
      .set(profileUpdates)
      .where(and(eq(factoryUserProfiles.companyId, companyId), eq(factoryUserProfiles.userId, userId)));
  } else {
    await tx.insert(factoryUserProfiles).values({
      companyId,
      userId,
      displayName: displayName || "User",
      hasErpAccess: hasErpAccess ?? true,
      hasFactoryAccess: hasFactoryAccess ?? true,
      hiddenCostFields: normalizeFactoryHiddenFields(hiddenCostFields),
      hideAllCosts: !!hideAllCosts,
    });
  }
}

async function replaceFactoryUserPageAccess(
  tx: DbTransaction,
  companyId: number,
  userId: string,
  normalizedPageAccess: string[] | null
) {
  if (normalizedPageAccess !== null) {
    await tx
      .delete(factoryUserPageAccess)
      .where(and(eq(factoryUserPageAccess.companyId, companyId), eq(factoryUserPageAccess.userId, userId)));

    if (normalizedPageAccess.length > 0) {
      await tx.insert(factoryUserPageAccess).values(
        normalizedPageAccess.map((pageKey) => ({
          companyId,
          userId,
          pageKey,
        }))
      );
    }
  }
}

/** Updates credentials, profile and page access in one transaction; returns the new credential version or null. */
export async function updateFactoryUser(
  companyId: number,
  userId: string,
  body: UpdateFactoryUserBody,
  normalizedPageAccess: string[] | null
) {
  return db.transaction(async (tx) => {
    const credentialVersion = await applyUserCredentialUpdates(tx, userId, body);
    await upsertFactoryUserProfile(tx, companyId, userId, body);
    await replaceFactoryUserPageAccess(tx, companyId, userId, normalizedPageAccess);
    return credentialVersion;
  });
}
