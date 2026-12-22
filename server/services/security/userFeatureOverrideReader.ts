/**
 * Individual access overrides: the database read, kept apart from the
 * permission map so tests that stub the database can stub this one module.
 * Rules and hard limits: shared/userAccessOverrides.ts.
 */
import { CUSTOM_BASE, typeOverrides } from "@shared/customUserTypes";
import { assignedType } from "./customUserTypes";
import { and, asc, eq } from "drizzle-orm";
import { db, type DatabaseOrTransaction } from "../../db";
import { userFeatureOverrides } from "@shared/schema";
import { isUserOverrideEligibleRole, type UserFeatureOverride } from "@shared/userAccessOverrides";

export interface StoredUserFeatureOverride extends UserFeatureOverride {
  customType?: string;
  reason: string | null;
  updatedBy: string | null;
  updatedAt: Date;
}

/** Undefined table: the migration has not been applied yet, so there are no overrides. */
function isOverrideTableMissing(error: unknown): boolean {
  const seen = new Set<unknown>();
  let current: unknown = error;
  while (current && typeof current === "object" && !seen.has(current)) {
    seen.add(current);
    if ((current as { code?: unknown }).code === "42P01") return true;
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}

export async function getUserFeatureOverrides(
  companyId: number,
  userId: string,
  executor: DatabaseOrTransaction = db,
  role?: string
): Promise<StoredUserFeatureOverride[]> {
  const assignment =
    role === undefined || role === CUSTOM_BASE ? await assignedType(executor, companyId, userId) : null;
  if (assignment) {
    return typeOverrides(assignment.entry).map((item) => ({
      ...item,
      reason: assignment.entry.name,
      customType: assignment.entry.name,
      updatedBy: null,
      updatedAt: assignment.updatedAt,
    }));
  }
  try {
    const rows = await executor
      .select({
        featureKey: userFeatureOverrides.featureKey,
        enabled: userFeatureOverrides.enabled,
        reason: userFeatureOverrides.reason,
        updatedBy: userFeatureOverrides.updatedBy,
        updatedAt: userFeatureOverrides.updatedAt,
      })
      .from(userFeatureOverrides)
      .where(and(eq(userFeatureOverrides.companyId, companyId), eq(userFeatureOverrides.userId, userId)))
      .orderBy(asc(userFeatureOverrides.featureKey));
    return rows;
  } catch (error) {
    if (isOverrideTableMissing(error)) return [];
    throw error;
  }
}

/** The overrides that can affect this person; none for Admin, Developer and POS. */
export async function getApplicableUserFeatureOverrides(
  companyId: number,
  role: string,
  userId: string | null | undefined,
  executor: DatabaseOrTransaction = db
): Promise<UserFeatureOverride[]> {
  if (!userId || !isUserOverrideEligibleRole(role)) return [];
  return getUserFeatureOverrides(companyId, userId, executor, role);
}
