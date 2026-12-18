import { canUseLocation, client, locationGrants, locationPermissions } from "./locationAccess";

import { and, eq } from "drizzle-orm";
import { connectorTransaction } from "./connectorTransaction";

import { companies, userCompanyRoles, userSecurityPermissions, users } from "@shared/schema";
import { canAccessPage } from "../../lib/permissionHelpers";

type Actor = { employeeId: string };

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
  const tx = connectorTransaction(client(context));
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

  if (!(await canUseLocation(tx, actor, companyId, locationId, membership))) return false;
  const grants = await locationGrants(tx, actor, companyId, membership);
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
  const { permissions, effective } = await locationPermissions(context, actor, companyId, membership, grants);
  return effective.decisions["retail.pos"].view.allowed && canAccessPage(membership.role, "page_pos", permissions);
}
