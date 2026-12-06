import type { Request } from "express";
import { and, eq, sql } from "drizzle-orm";
import { companies, locations } from "@shared/schema";
import { BEIRUT_PORT_LOCATION, BEIRUT_PORT_ONLY_MESSAGE, operationalLocationAllowed, resolveFactoryOperationalLocations } from "@shared/factoryOperationalLocation";
import { db } from "../../db";
import { getActiveCompanyPermissionContext } from "../security/activeCompanyPermissionContext";
import { isFactoryPrivilegedRole } from "../../lib/factoryAccessControl";

/** Read the current authenticated company role, not a client role or a cached
 * session role. The name lookup is constrained to the active factory company.
 * Admin/Owner/Developer retain existing location choices. */
export async function factoryOperationalLocationPolicy(req: Request) {
  const context = await getActiveCompanyPermissionContext(req);
  if (isFactoryPrivilegedRole(context.role)) return { restricted: false, allowedLocationId: null };
  const [company] = await db.select({ name: companies.name }).from(companies)
    .where(eq(companies.id, context.companyId)).limit(1);
  const portLocations = await db.select({ id: locations.id, name: locations.name,
    companyId: locations.companyId, active: locations.active, deletedAt: locations.deletedAt })
    .from(locations).where(and(eq(locations.companyId, context.companyId),
      sql`lower(regexp_replace(trim(${locations.name}), '\\s+', ' ', 'g')) = ${BEIRUT_PORT_LOCATION.toLowerCase()}`));
  return resolveFactoryOperationalLocations({ id: context.companyId, name: company?.name,
    role: context.role, assignedLocationId: context.assignedLocationId }, portLocations);
}

export async function factoryOperationalLocationRefusal(req: Request, locationId: unknown): Promise<string | null> {
  const policy = await factoryOperationalLocationPolicy(req);
  return operationalLocationAllowed(policy, locationId) ? null : BEIRUT_PORT_ONLY_MESSAGE;
}
