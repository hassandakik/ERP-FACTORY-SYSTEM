import { canUseLocation, client, locationGrants, locationPermissions } from "./locationAccess";

import { and, eq } from "drizzle-orm";
import { connectorTransaction } from "./connectorTransaction";

import { companies, userCompanyRoles, users } from "@shared/schema";
import { canAccessPage } from "../../lib/permissionHelpers";

type Actor = { employeeId: string };

/** Re-evaluate exact membership, Retail company, location and named stock-item view access. */
export async function authorizeRetailStockCountRead(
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
  const { permissions, effective } = await locationPermissions(context, actor, companyId, membership, grants);

  return (
    effective.decisions["retail.stock_items"].view.allowed && canAccessPage(membership.role, "page_pos", permissions)
  );
}
