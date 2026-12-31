import { and, asc, eq, sql } from "drizzle-orm";
import { hmdConnectorSecurityRecords as records, userCompanyRoles, users } from "@shared/schema";
import { db } from "../../../db";

const namedAs = and(eq(records.namespace, "enrollment"), eq(records.recordKey, users.id));
const isNamed = sql<boolean>`coalesce((${records.payload} ->> 'enabled')::boolean, false)`;

/** Active users of one company, with whether each may connect an AI assistant. */
export function connectorPeople(companyId: number) {
  return db
    .selectDistinct({ id: users.id, username: users.username, role: userCompanyRoles.role, enabled: isNamed })
    .from(userCompanyRoles)
    .innerJoin(users, eq(users.id, userCompanyRoles.userId))
    .leftJoin(records, namedAs)
    .where(and(eq(userCompanyRoles.companyId, companyId), eq(users.active, true)))
    .orderBy(asc(users.username));
}

export async function mayConnectAssistant(userId: string): Promise<boolean> {
  const [person] = await db
    .select({ enabled: isNamed })
    .from(users)
    .leftJoin(records, namedAs)
    .where(eq(users.id, userId));
  return person?.enabled === true;
}
