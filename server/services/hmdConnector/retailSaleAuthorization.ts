import { and, eq, isNull } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import type { PoolClient } from "pg";

import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { computeEffectivePermissions, LEGACY_MODULE_KEYS } from "@shared/effectivePermissions";
import {
  companies,
  locations,
  roleFeaturePermissions,
  userCompanyRoles,
  userFeatureOverrides,
  userLocations,
  userSecurityPermissions,
  users,
} from "@shared/schema";
import { applyUserFeatureOverrides, isUserOverrideEligibleRole } from "@shared/userAccessOverrides";
import type { DbTransaction } from "../../db";
import { buildPermissionMap, canAccessModule, canAccessPage } from "../../lib/permissionHelpers";
import { loadV2PolicySnapshot } from "../security/effectivePermissionStore";
import { isV2EnforcementEnabled } from "../security/permissionsV2Activation";

type Actor = { employeeId: string };

function client(context: unknown): PoolClient {
  if (!context || typeof (context as PoolClient).query !== "function") throw new Error("HMD transaction required");
  return context as PoolClient;
}

/** Re-evaluate membership, Retail/location scope, POS view and explicit cost access. */
export async function authorizeRetailSaleRead(
  context: unknown,
  actor: Actor,
  companyId: number,
  locationId: number
): Promise<boolean> {
  if (
    !actor?.employeeId ||
    !Number.isSafeInteger(companyId) ||
    companyId <= 0 ||
    !Number.isSafeInteger(locationId) ||
    locationId <= 0
  ) {
    return false;
  }
  const tx = drizzle(client(context)) as unknown as DbTransaction;
  const [membership] = await tx
    .select({
      active: users.active,
      role: userCompanyRoles.role,
      assignedLocationId: userCompanyRoles.assignedLocationId,
    })
    .from(userCompanyRoles)
    .innerJoin(users, eq(users.id, userCompanyRoles.userId))
    .innerJoin(companies, and(eq(companies.id, companyId), eq(companies.companyType, "retail")))
    .where(and(eq(userCompanyRoles.userId, actor.employeeId), eq(userCompanyRoles.companyId, companyId)))
    .for("share")
    .limit(1);
  if (!membership?.active) return false;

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
  const costPermission = await tx
    .select({ id: userSecurityPermissions.id })
    .from(userSecurityPermissions)
    .where(
      and(
        eq(userSecurityPermissions.companyId, companyId),
        eq(userSecurityPermissions.userId, actor.employeeId),
        eq(userSecurityPermissions.permission, "inventory.cost.view")
      )
    )
    .for("share")
    .limit(1);
  if (!costPermission[0]) return false;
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
  return effective.decisions["retail.pos"].view.allowed && canAccessPage(membership.role, "page_pos", permissions);
}
