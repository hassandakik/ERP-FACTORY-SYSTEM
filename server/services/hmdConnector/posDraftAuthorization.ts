import { canUseLocation, client, locationGrants, locationPermissions } from "./locationAccess";

import { and, eq } from "drizzle-orm";
import { connectorTransaction } from "./connectorTransaction";

import type { AccessControlAction } from "@shared/accessControlV2";
import { userCompanyRoles, users } from "@shared/schema";
import { canAccessPage } from "../../lib/permissionHelpers";

type Actor = { employeeId: string };
const WRITE_DENIED_ROLES = new Set(["View Only", "Create Only"]);

/** Re-evaluate current legacy, individual, V2, company and location scope in the caller's transaction. */
export async function authorizePosDraft(
  context: unknown,
  actor: Actor,
  companyId: number,
  locationId: number,
  action: Extract<AccessControlAction, "view" | "create" | "edit" | "delete" | "approve">
): Promise<boolean> {
  if (!actor?.employeeId || !Number.isSafeInteger(companyId) || companyId <= 0 || !Number.isSafeInteger(locationId)) {
    return false;
  }
  const write = action !== "view";
  const tx = connectorTransaction(client(context));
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
  if (!membership?.active || (write && deniesDraftWrite(membership))) {
    return false;
  }

  if (!(await canUseLocation(tx, actor, companyId, locationId, membership))) return false;
  const grants = await locationGrants(tx, actor, companyId, membership);
  const { permissions, effective } = await locationPermissions(context, actor, companyId, membership, grants);

  return effective.decisions["retail.pos"][action].allowed && canAccessPage(membership.role, "page_pos", permissions);
}
function deniesDraftWrite(membership: { posViewOnly: boolean | null; role: string }) {
  return membership.posViewOnly || WRITE_DENIED_ROLES.has(membership.role);
}
