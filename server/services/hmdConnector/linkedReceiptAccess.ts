import { and, eq, inArray } from "drizzle-orm";

import { companies, intercompanyTrades, userCompanyRoles, users } from "@shared/schema";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { DbTransaction } from "../../db";

type ConnectorActor = { employeeId: string };
function privileged(role: string): boolean {
  return hasRolePermission(role, "company.owner_or_developer") || hasRolePermission(role, "company.admin");
}

type TradePair = Pick<typeof intercompanyTrades.$inferSelect, "sourceCompanyId" | "destinationCompanyId">;
async function activePair(database: DbTransaction, trade: TradePair) {
  const pair = await database
    .select({ id: companies.id, type: companies.companyType, active: companies.active })
    .from(companies)
    .where(inArray(companies.id, [trade.sourceCompanyId, trade.destinationCompanyId]))
    .for("share");
  const source = pair.find((row) => row.id === trade.sourceCompanyId),
    destination = pair.find((row) => row.id === trade.destinationCompanyId);
  if (!source?.active || source.type !== "properties" || !destination?.active || destination.type !== "erp")
    return false;
  return true;
}
export async function activeMemberships(database: DbTransaction, actor: ConnectorActor, companyIds: number[]) {
  const rows = await database
    .select({
      companyId: userCompanyRoles.companyId,
      role: userCompanyRoles.role,
      active: users.active,
      location: userCompanyRoles.assignedLocationId,
      viewOnly: userCompanyRoles.posViewOnly,
      hidden: users.hiddenErpCostFields,
    })
    .from(userCompanyRoles)
    .innerJoin(users, eq(users.id, userCompanyRoles.userId))
    .where(and(eq(userCompanyRoles.userId, actor.employeeId), inArray(userCompanyRoles.companyId, companyIds)))
    .for("share");
  return rows.filter(
    (row) =>
      row.active && privileged(row.role) && row.location === null && row.viewOnly === false && row.hidden?.length === 0
  );
}

export async function receiptRoles(database: DbTransaction, actor: ConnectorActor, trade: TradePair) {
  if (!(await activePair(database, trade))) return null;
  if (trade.sourceCompanyId === trade.destinationCompanyId) return null;
  const memberships = await activeMemberships(database, actor, [trade.sourceCompanyId, trade.destinationCompanyId]);
  const sourceMembership = memberships.find((row) => row.companyId === trade.sourceCompanyId),
    destinationMembership = memberships.find((row) => row.companyId === trade.destinationCompanyId);
  if (!sourceMembership || !destinationMembership) return null;
  return { sourceMembership, destinationMembership };
}
