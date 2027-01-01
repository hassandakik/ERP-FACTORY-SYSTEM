import { and, eq } from "drizzle-orm";
import type { PoolClient } from "pg";
import { companies, userCompanyRoles } from "@shared/schema";
import { assertTransactionCompanyScope, TransactionCompanyScopeError } from "../../security/transactionCompanyScope";
import { connectorTransaction } from "../connectorTransaction";
import { connectorIdentity } from "../isolatedIdentity";
import { liveOperations } from "./liveRegistry";

/** Row security needs the company before the first company row is read. False: outside this request's companies. */
async function pinCompany(client: PoolClient, companyId: number): Promise<boolean> {
  try {
    await assertTransactionCompanyScope(connectorTransaction(client), companyId);
    return true;
  } catch (error) {
    if (error instanceof TransactionCompanyScopeError) return false;
    throw error;
  }
}

/** Active companies the person has a role in today. */
async function memberCompanies(client: PoolClient, employeeId: string) {
  return connectorTransaction(client)
    .selectDistinct({ companyId: companies.id, name: companies.name })
    .from(userCompanyRoles)
    .innerJoin(companies, eq(companies.id, userCompanyRoles.companyId))
    .where(and(eq(userCompanyRoles.userId, employeeId), eq(companies.active, true)))
    .orderBy(companies.id);
}

/**
 * Who a live request belongs to and what that person may see right now.
 *
 * Being named by an administrator (the enrollment record) opens the door. Every
 * company role and page right is then read from the ERP on each request, so a
 * right taken away in the ERP is gone from the connector at once.
 */
export function liveIdentity() {
  const base = connectorIdentity(
    {
      // A new release with other pages asks each person for consent again.
      ceiling: () => ["live-read-only", ...liveOperations],
      grant: (employeeId, companyId) => ({
        employeeId,
        companyId,
        operations: liveOperations,
        manageEnrollment: true,
        approve: false,
        savedPages: true,
      }),
    },
    () => true
  );
  async function resolve(client: PoolClient, employeeId: string, companyId: number) {
    return (await pinCompany(client, companyId)) ? base.resolve(client, employeeId, companyId) : null;
  }
  async function governs(client: PoolClient, admin: string, companyId: number) {
    return base.managesEnrollment(await resolve(client, admin, companyId));
  }

  /** The companies the assistant can answer about. People held to one location, or with hidden costs, see none. */
  async function listCompanies(client: PoolClient, employeeId: string) {
    const visible = [];
    for (const company of await memberCompanies(client, employeeId)) {
      const access = await resolve(client, employeeId, company.companyId);
      if (access?.locationId === null && !access.hidden.length) visible.push(company);
    }
    return visible;
  }

  /**
   * Turning access on: another person, and an administrator of every company it
   * opens. Turning it off only ever closes something, so one shared company, or
   * one's own access, is enough.
   */
  async function allowEnrollmentChange(client: PoolClient, admin: string, target: string, enable: boolean) {
    if (!(await base.readEmployee(client, admin))) return false;
    if (admin === target) return !enable;
    const opened = await memberCompanies(client, target);
    if (!opened.length) return false;
    for (const { companyId } of opened) {
      const allowed = await governs(client, admin, companyId);
      if (allowed && !enable) return true;
      if (!allowed && enable) return false;
    }
    return enable;
  }
  return { readEmployee: base.readEmployee, resolve, listCompanies, allowEnrollmentChange };
}
