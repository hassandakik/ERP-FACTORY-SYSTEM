import { CUSTOM_BASE } from "@shared/customUserTypes";
import { assignedType } from "../security/customUserTypes";
import { createHash } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import type { PoolClient } from "pg";
import { companies, users, userCompanyRoles } from "@shared/schema";
import { effectiveDecisionFor } from "@shared/effectivePermissions";
import { readEffectivePermissions } from "../security/effectivePermissionStore";
import { connectorTransaction } from "./connectorTransaction";

export interface IsolatedGrant {
  readonly employeeId: string;
  readonly companyId: number;
  readonly operations: readonly string[];
  readonly manageEnrollment?: boolean;
  readonly approve?: boolean;
  /** Also ask for the ERP pages ticked for this person, as the ERP menu does. */
  readonly savedPages?: boolean;
}

// An isolated grant is a ceiling. A live membership and the ERP action are
// independently required on every request, including approval and replay.
function validIdentity(grant: IsolatedGrant) {
  return !(
    typeof grant.employeeId !== "string" ||
    !grant.employeeId ||
    !Number.isSafeInteger(grant.companyId) ||
    grant.companyId <= 0 ||
    !Array.isArray(grant.operations) ||
    new Set(grant.operations).size !== grant.operations.length
  );
}
function enrollmentScopes(grants: readonly IsolatedGrant[]) {
  const staff = new Map<string, IsolatedGrant[]>();
  for (const grant of grants) {
    const existing = staff.get(grant.employeeId) ?? [];
    if (
      !validIdentity(grant) ||
      (grant.approve !== undefined && typeof grant.approve !== "boolean") ||
      (grant.manageEnrollment !== undefined && typeof grant.manageEnrollment !== "boolean") ||
      existing.some((g) => g.companyId === grant.companyId)
    )
      throw Error("Invalid HMD grant");
    existing.push(Object.freeze({ ...grant, operations: Object.freeze([...grant.operations]) }));
    staff.set(grant.employeeId, existing);
  }
  return staff;
}
/** Who may use the connector at most: a fixed list in tests, every ERP user of the live site. */
export interface GrantSource {
  /** What a credential was issued for. Changing it ends the credential. Null: nobody. */
  ceiling(employeeId: string): unknown;
  grant(employeeId: string, companyId: number): IsolatedGrant | undefined;
}
export function connectorIdentity(source: GrantSource, enabled: () => boolean) {
  async function readEmployee(client: PoolClient, employeeId: string) {
    const ceiling = source.ceiling(employeeId);
    if (!ceiling || enabled() !== true) return null;
    // A credential reset or user deactivation changes the PostgreSQL row version.
    // No password material or browser session identifier leaves the ERP.
    const [person] = await connectorTransaction(client)
      .select({ active: users.active, revision: sql<string>`xmin::text`, created: users.createdAt })
      .from(users)
      .where(eq(users.id, employeeId))
      .for("share");
    if (!person?.active) return null;
    const authEpoch = createHash("sha256")
      .update(JSON.stringify([employeeId, person, ceiling]))
      .digest("base64url");
    return { employeeId, active: true, authEpoch };
  }
  async function resolve(client: PoolClient, employeeId: string, companyId: number) {
    const grant = source.grant(employeeId, companyId);
    if (!grant || !(await readEmployee(client, employeeId))) return null;
    const tx = connectorTransaction(client);
    const rows = await tx
      .select({
        role: userCompanyRoles.role,
        viewOnly: userCompanyRoles.posViewOnly,
        locationId: userCompanyRoles.assignedLocationId,
        hidden: users.hiddenErpCostFields,
        companyType: companies.companyType,
      })
      .from(userCompanyRoles)
      .innerJoin(companies, eq(companies.id, userCompanyRoles.companyId))
      .innerJoin(users, eq(users.id, userCompanyRoles.userId))
      .where(
        and(
          eq(userCompanyRoles.userId, employeeId),
          eq(userCompanyRoles.companyId, companyId),
          eq(companies.active, true),
          eq(users.active, true)
        )
      )
      .limit(2)
      .for("share");
    if (rows.length !== 1) return null;
    const row = rows[0];
    const matrix = await readEffectivePermissions(companyId, employeeId, process.env, { client, executor: tx });
    if (!matrix.role || row.role !== matrix.role || matrix.userId !== employeeId || matrix.companyId !== companyId)
      return null;
    const can = (resource: string, action: string) => effectiveDecisionFor(matrix, resource, action)?.allowed === true;
    const customType =
      row.role === CUSTOM_BASE ? (await assignedType(tx, companyId, employeeId, true))?.entry : undefined;
    return { ...row, employeeId, companyId, grant, can, ...(customType ? { customType } : {}) };
  }
  function managesEnrollment(access: Awaited<ReturnType<typeof resolve>>) {
    return !(
      access?.grant.manageEnrollment !== true ||
      access.locationId !== null ||
      !["Admin", "Developer"].includes(access.role) ||
      access.viewOnly ||
      !access.can("system.users", "manage_users")
    );
  }
  return { readEmployee, resolve, managesEnrollment };
}
export function isolatedIdentity(grants: readonly IsolatedGrant[], enabled: () => boolean) {
  const staff = enrollmentScopes(grants);
  const { readEmployee, resolve, managesEnrollment } = connectorIdentity(
    {
      ceiling: (employeeId) => staff.get(employeeId),
      grant: (employeeId, companyId) => staff.get(employeeId)?.find((g) => g.companyId === companyId),
    },
    enabled
  );
  async function allowEnrollmentChange(client: PoolClient, admin: string, target: string, enable: boolean) {
    const targets = staff.get(target);
    if (admin === target || !targets?.length || !(await readEmployee(client, admin))) return false;
    // Enrollment is global. The administrator must govern every target scope.
    for (const { companyId } of targets) {
      const access = await resolve(client, admin, companyId);
      if (!managesEnrollment(access) || (enable && !(await resolve(client, target, companyId)))) return false;
    }
    return true;
  }
  return { readEmployee, resolve, allowEnrollmentChange };
}
