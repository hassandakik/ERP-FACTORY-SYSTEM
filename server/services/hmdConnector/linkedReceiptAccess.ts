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
export async function receiptRoles(database: DbTransaction, actor: ConnectorActor, trade: TradePair) {
  if (!(await activePair(database, trade))) return null;
  const memberships = await database
    .select({ companyId: userCompanyRoles.companyId, role: userCompanyRoles.role, active: users.active })
    .from(userCompanyRoles)
    .innerJoin(users, eq(users.id, userCompanyRoles.userId))
    .where(
      and(
        eq(userCompanyRoles.userId, actor.employeeId),
        inArray(userCompanyRoles.companyId, [trade.sourceCompanyId, trade.destinationCompanyId])
      )
    )
    .for("share");
  const sourceMembership = memberships.find((row) => row.companyId === trade.sourceCompanyId),
    destinationMembership = memberships.find((row) => row.companyId === trade.destinationCompanyId);
  if (
    !sourceMembership?.active ||
    !destinationMembership?.active ||
    !privileged(sourceMembership.role) ||
    !privileged(destinationMembership.role)
  )
    return null;
  return { sourceMembership, destinationMembership };
}
