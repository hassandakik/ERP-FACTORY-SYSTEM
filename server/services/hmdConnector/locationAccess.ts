import { and, eq, isNull } from "drizzle-orm";
import { connectorTransaction } from "./connectorTransaction";
import type { PoolClient } from "pg";

import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { computeEffectivePermissions, LEGACY_MODULE_KEYS } from "@shared/effectivePermissions";
import { locations, roleFeaturePermissions, userFeatureOverrides, userLocations } from "@shared/schema";
import { applyUserFeatureOverrides, isUserOverrideEligibleRole } from "@shared/userAccessOverrides";
import { buildPermissionMap, canAccessModule } from "../../lib/permissionHelpers";
import { loadV2PolicySnapshot } from "../security/effectivePermissionStore";
import { isV2EnforcementEnabled } from "../security/permissionsV2Activation";

type Actor = { employeeId: string };

export function client(context: unknown): PoolClient {
  if (!context || typeof (context as PoolClient).query !== "function") throw new Error("HMD transaction required");
  return context as PoolClient;
}
export async function canUseLocation(
  tx: ReturnType<typeof connectorTransaction>,
  actor: Actor,
  companyId: number,
  locationId: number,
  membership: { role: string; assignedLocationId: number | null }
) {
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
  return true;
}
export async function locationGrants(
  tx: ReturnType<typeof connectorTransaction>,
  actor: Actor,
  companyId: number,
  membership: { role: string }
) {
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
  return { rows, overrides };
}
export async function locationPermissions(
  context: unknown,
  actor: Actor,
  companyId: number,
  membership: { role: string },
  { rows, overrides }: Awaited<ReturnType<typeof locationGrants>>
) {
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
  return { permissions, effective };
}
