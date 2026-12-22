/**
 * Individual access overrides: storage and the per-person permission map.
 *
 * Rules and hard limits live in shared/userAccessOverrides.ts. Every role
 * permission check on the server reads the person's map through
 * loadUserPermissionMap. Role rows and overrides are held for a few seconds in
 * permissionMapCache; every write here invalidates it, so an override made on
 * this instance applies on the next request in every session.
 */
import { and, eq } from "drizzle-orm";
import { db, type DatabaseOrTransaction, type DbTransaction } from "../../db";
import { storage } from "../../storage";
import { userCompanyRoles, userFeatureOverrides } from "@shared/schema";
import { buildPermissionMap, type PermissionRow } from "../../lib/permissionHelpers";
import {
  applyUserFeatureOverrides,
  isUserOverrideEligibleRole,
  type UserFeatureOverride,
} from "@shared/userAccessOverrides";
import { getUserFeatureOverrides } from "./userFeatureOverrideReader";
import { invalidatePermissionCache, permissionMapCache } from "./permissionMapCache";

export {
  getApplicableUserFeatureOverrides,
  getUserFeatureOverrides,
  type StoredUserFeatureOverride,
} from "./userFeatureOverrideReader";

/** The transaction withLockedCompanyMember hands to its callback. */
export type OverrideTransaction = DbTransaction;

/** The person's role in the company, or null when they are not a member. */
export async function companyMemberRole(companyId: number, userId: string): Promise<string | null> {
  const [membership] = await db
    .select({ role: userCompanyRoles.role })
    .from(userCompanyRoles)
    .where(and(eq(userCompanyRoles.companyId, companyId), eq(userCompanyRoles.userId, userId)))
    .limit(1);
  return membership?.role ?? null;
}

/**
 * Run `work` in one transaction with the person's company membership row
 * locked (FOR UPDATE), so a concurrent role change waits for it. `role` is
 * null when the person is not a member of the company.
 */
export async function withLockedCompanyMember<T>(
  companyId: number,
  userId: string,
  work: (tx: OverrideTransaction, role: string | null) => Promise<T>
): Promise<T> {
  const result = await db.transaction(async (tx) => {
    const [membership] = await tx
      .select({ role: userCompanyRoles.role })
      .from(userCompanyRoles)
      .where(and(eq(userCompanyRoles.companyId, companyId), eq(userCompanyRoles.userId, userId)))
      .for("update")
      .limit(1);
    return work(tx, membership?.role ?? null);
  });
  // After commit: a permission read during the transaction may have cached the old rows.
  invalidatePermissionCache({ companyId, userId });
  return result;
}

/** Role rows for the company with this person's overrides applied. */
export async function loadUserPermissionMap(
  companyId: number,
  role: string,
  userId: string | null | undefined,
  roleRows?: readonly PermissionRow[]
): Promise<Map<string, boolean>> {
  const [rows, overrides] = await Promise.all([
    roleRows
      ? Promise.resolve(roleRows)
      : permissionMapCache.roleFeaturePermissions(companyId, () => storage.getRoleFeaturePermissions(companyId)),
    // Same rule as getApplicableUserFeatureOverrides; the role is checked on
    // every call so a cached entry never outlives a role change.
    userId && isUserOverrideEligibleRole(role)
      ? permissionMapCache.userFeatureOverrides(
          companyId,
          userId,
          () => getUserFeatureOverrides(companyId, userId, db, role),
          role
        )
      : Promise.resolve([]),
  ]);
  return applyUserFeatureOverrides(buildPermissionMap([...rows], role), role, overrides);
}

export interface UserFeatureOverrideChange {
  featureKey: string;
  old: boolean | null;
  new: boolean | null;
}

/**
 * Replace one person's overrides with exactly `next` inside the caller's
 * transaction. Returns the changes (added, flipped and removed keys).
 */
export async function replaceUserFeatureOverrides(
  tx: DatabaseOrTransaction,
  input: {
    companyId: number;
    userId: string;
    overrides: readonly UserFeatureOverride[];
    actorId: string;
    reason: string | null;
  }
): Promise<UserFeatureOverrideChange[]> {
  const current = await getUserFeatureOverrides(input.companyId, input.userId, tx);
  const before = new Map(current.map((row) => [row.featureKey, row.enabled]));
  const after = new Map(input.overrides.map((row) => [row.featureKey, row.enabled]));

  const changes: UserFeatureOverrideChange[] = [];
  for (const [featureKey, enabled] of before) {
    if (!after.has(featureKey)) changes.push({ featureKey, old: enabled, new: null });
  }
  for (const [featureKey, enabled] of after) {
    const previous = before.get(featureKey);
    if (previous !== enabled) changes.push({ featureKey, old: previous ?? null, new: enabled });
  }
  if (changes.length === 0) return changes;
  // withLockedCompanyMember invalidates again after its transaction commits.
  invalidatePermissionCache({ companyId: input.companyId, userId: input.userId });

  const scope = and(eq(userFeatureOverrides.companyId, input.companyId), eq(userFeatureOverrides.userId, input.userId));
  for (const change of changes) {
    const keyScope = and(scope, eq(userFeatureOverrides.featureKey, change.featureKey));
    if (change.new === null) {
      await tx.delete(userFeatureOverrides).where(keyScope);
    } else if (change.old === null) {
      await tx.insert(userFeatureOverrides).values({
        companyId: input.companyId,
        userId: input.userId,
        featureKey: change.featureKey,
        enabled: change.new,
        reason: input.reason,
        updatedBy: input.actorId,
      });
    } else {
      await tx
        .update(userFeatureOverrides)
        .set({ enabled: change.new, reason: input.reason, updatedBy: input.actorId, updatedAt: new Date() })
        .where(keyScope);
    }
  }
  changes.sort((a, b) => a.featureKey.localeCompare(b.featureKey));
  return changes;
}
