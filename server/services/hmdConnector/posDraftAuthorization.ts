import { and, eq, isNull } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import type { PoolClient } from "pg";

import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { AccessControlAction } from "@shared/accessControlV2";
import { computeEffectivePermissions, LEGACY_MODULE_KEYS } from "@shared/effectivePermissions";
import {
  locations,
  roleFeaturePermissions,
  userCompanyRoles,
  userFeatureOverrides,
  userLocations,
  users,
} from "@shared/schema";
import { applyUserFeatureOverrides, isUserOverrideEligibleRole } from "@shared/userAccessOverrides";
import type { DbTransaction } from "../../db";
import { buildPermissionMap, canAccessModule, canAccessPage } from "../../lib/permissionHelpers";
import { loadV2PolicySnapshot } from "../security/effectivePermissionStore";
import { isV2EnforcementEnabled } from "../security/permissionsV2Activation";

type Actor = { employeeId: string };
const WRITE_DENIED_ROLES = new Set(["View Only", "Create Only"]);

function client(context: unknown): PoolClient {
  if (!context || typeof (context as PoolClient).query !== "function") throw new Error("HMD transaction required");
  return context as PoolClient;
}

/** Re-evaluate current legacy, individual, V2, company and location scope in the caller's transaction. */
export async function authorizePosDraft(
  context: unknown,
  actor: Actor,
  companyId: number,
  locationId: number,
  action: Extract<AccessControlAction, "view" | "create" | "edit" | "delete">
): Promise<boolean> {
  if (!actor?.employeeId || !Number.isSafeInteger(companyId) || companyId <= 0 || !Number.isSafeInteger(locationId)) {
    return false;
  }
  const write = action !== "view";
  const tx = drizzle(client(context)) as unknown as DbTransaction;
  const [membership] = await tx
    .select({
      active: users.active,
      role: userCompanyRoles.role,
      assignedLocationId: userCompanyRoles.assignedLocationId,
      posViewOnly: userCompanyRoles.posViewOnly,
    })
    .from(userCompanyRoles)
    .innerJoin(users, eq(users.id, userCompanyRoles.userId))
    .where(and(eq(userCompanyRoles.userId, actor.employeeId), eq(userCompanyRoles.companyId, companyId)))
    .for("share")
    .limit(1);
  if (!membership?.active || (write && (membership.posViewOnly || WRITE_DENIED_ROLES.has(membership.role)))) {
    return false;
  }

  const [location] = await tx
    .select({ id: locations.id })
    .from(locations)
    .where(
      and(
        eq(locations.id, locationId),
        eq(locations.companyId, companyId),
        eq(locations.active, true),
        isNull(locations.deletedAt)
      )
    )
    .for("share")
    .limit(1);
  if (!location) return false;
  if (membership.assignedLocationId !== null && membership.assignedLocationId !== locationId) return false;
  if (hasRolePermission(membership.role, "pos.terminal") && membership.assignedLocationId === null) {
    const [assigned] = await tx
      .select({ id: userLocations.id })
      .from(userLocations)
      .where(
        and(
          eq(userLocations.userId, actor.employeeId),
          eq(userLocations.companyId, companyId),
          eq(userLocations.locationId, locationId)
        )
      )
      .for("share")
      .limit(1);
    if (!assigned) return false;
  }

  const rows = await tx
    .select({
      role: roleFeaturePermissions.role,
      featureKey: roleFeaturePermissions.featureKey,
      enabled: roleFeaturePermissions.enabled,
    })
    .from(roleFeaturePermissions)
    .where(and(eq(roleFeaturePermissions.companyId, companyId), eq(roleFeaturePermissions.role, membership.role)))
    .for("share");
  const overrides = isUserOverrideEligibleRole(membership.role)
    ? await tx
        .select({ featureKey: userFeatureOverrides.featureKey, enabled: userFeatureOverrides.enabled })
        .from(userFeatureOverrides)
        .where(and(eq(userFeatureOverrides.companyId, companyId), eq(userFeatureOverrides.userId, actor.employeeId)))
        .for("share")
    : [];
  const permissions = applyUserFeatureOverrides(buildPermissionMap(rows, membership.role), membership.role, overrides);
  const legacyModules = Object.fromEntries(
    LEGACY_MODULE_KEYS.map((key) => [key, canAccessModule(membership.role, key, permissions)])
  );
  const effective = computeEffectivePermissions({
    companyId,
    userId: actor.employeeId,
    role: membership.role,
    legacyModules,
    v2: await loadV2PolicySnapshot(companyId, membership.role, actor.employeeId, client(context)),
    enforcementEnabled: isV2EnforcementEnabled(),
  });
  return effective.decisions["retail.pos"][action].allowed && canAccessPage(membership.role, "page_pos", permissions);
}
