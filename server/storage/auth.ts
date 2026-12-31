import { eq, and, sql, asc } from "drizzle-orm";
import { buildAuditChanges, writeAuditEvent } from "../services/audit";
import { provisionNewCompanyPrepaidExpense } from "../services/accounting/system-accounts/provisionNewCompanyPrepaidExpense";
import { db, type DatabaseOrTransaction } from "../db";
import * as schema from "@shared/schema";
import type { User, InsertUser, Company, InsertCompany, UserCompanyRole, InsertUserCompanyRole } from "@shared/schema";

// Users

export async function getUser(id: string): Promise<User | undefined> {
  const [user] = await db.select().from(schema.users).where(eq(schema.users.id, id));
  return user;
}

export async function getUserByUsername(username: string): Promise<User | undefined> {
  const [user] = await db
    .select()
    .from(schema.users)
    .where(sql`LOWER(${schema.users.username}) = LOWER(${username})`);
  return user;
}

export async function createUser(insertUser: InsertUser): Promise<User> {
  const [user] = await db.insert(schema.users).values(insertUser).returning();
  return user;
}

export async function getAllUsers(): Promise<User[]> {
  return await db.select().from(schema.users).orderBy(asc(schema.users.username));
}

export async function updateUser(id: string, updates: Partial<InsertUser>): Promise<User> {
  const [user] = await db.update(schema.users).set(updates).where(eq(schema.users.id, id)).returning();
  return user;
}

export async function deleteUser(id: string): Promise<void> {
  await db.delete(schema.userCompanyRoles).where(eq(schema.userCompanyRoles.userId, id));
  await db.delete(schema.users).where(eq(schema.users.id, id));
}

export async function getUserCompanyRole(
  userId: string,
  companyId: number
): Promise<schema.UserCompanyRole | undefined> {
  const [role] = await db
    .select()
    .from(schema.userCompanyRoles)
    .where(and(eq(schema.userCompanyRoles.userId, userId), eq(schema.userCompanyRoles.companyId, companyId)));
  return role;
}

// Companies

export async function getAllCompanies(): Promise<Company[]> {
  return await db.select().from(schema.companies).orderBy(asc(schema.companies.name));
}

export async function getCompanyById(id: number): Promise<Company | undefined> {
  const [company] = await db.select().from(schema.companies).where(eq(schema.companies.id, id));
  return company;
}

export async function createCompany(company: InsertCompany): Promise<Company> {
  // Existing rows retain ANNIVERSARY via the migration default. Companies
  // provisioned after this release start with calendar-month rental terms.
  const [created] = await db
    .insert(schema.companies)
    .values({
      ...company,
      rentalBillingDefault: company.rentalBillingDefault ?? "CALENDAR_MONTH",
    })
    .returning();
  await provisionNewCompanyPrepaidExpense(created.id);
  return created;
}

export async function updateCompany(id: number, updates: Partial<InsertCompany>): Promise<Company> {
  return db.transaction(async (tx) => {
    const [before] = await tx.select().from(schema.companies).where(eq(schema.companies.id, id)).for("update");
    if (!before) throw new Error("Company not found");
    const [updated] = await tx.update(schema.companies).set(updates).where(eq(schema.companies.id, id)).returning();
    const changes = buildAuditChanges(before, updated, [
      "name",
      "code",
      "partnerName",
      "partnerNameAr",
      "specialRules",
    ]);
    if (Object.keys(changes).length > 0)
      await writeAuditEvent(
        {
          companyId: id,
          action: "update",
          tableName: "companies",
          recordId: id,
          recordIdentifier: updated.name,
          changes,
        },
        tx
      );
    return updated;
  });
}

/**
 * Wave 12 (owner decision 4): the hand-maintained cascade that lived here
 * deleted fiscal closures first, hard-deleted every voucher, deleted audit_log
 * and ran without a transaction or an audit row. It is retired: this delegates
 * to the guarded, transactional, audited implementation in company-deletion.ts
 * (which server/storage.ts already preferred), so every caller of this module
 * gets the same refusal for a company with history.
 */
export async function deleteCompany(
  id: number,
  actor?: import("./company-deletion").CompanyDeletionActor
): Promise<void> {
  const { deleteCompany: deleteEmptyCompany } = await import("./company-deletion");
  await deleteEmptyCompany(id, actor);
}

// User-Company Roles

export async function getUserCompaniesWithRoles(userId: string): Promise<UserCompanyRole[]> {
  return await db.select().from(schema.userCompanyRoles).where(eq(schema.userCompanyRoles.userId, userId));
}

// Phase 21 (B): the role writers take an optional executor so the route audits in the same transaction.
export async function createUserCompanyRole(
  role: InsertUserCompanyRole,
  executor: DatabaseOrTransaction = db
): Promise<UserCompanyRole> {
  const [created] = await executor.insert(schema.userCompanyRoles).values(role).returning();
  return created;
}

export async function updateUserCompanyRole(
  id: number,
  updates: Partial<InsertUserCompanyRole>,
  executor: DatabaseOrTransaction = db
): Promise<UserCompanyRole> {
  const [updated] = await executor
    .update(schema.userCompanyRoles)
    .set(updates)
    .where(eq(schema.userCompanyRoles.id, id))
    .returning();
  return updated;
}

export async function deleteUserCompanyRole(id: number, executor: DatabaseOrTransaction = db): Promise<void> {
  await executor.delete(schema.userCompanyRoles).where(eq(schema.userCompanyRoles.id, id));
}

// System settings and the cached parent company live in ./system-settings so
// company-deletion can use them without importing this module.
export { getSystemSetting, setSystemSetting, getParentCompanyId, setParentCompanyId } from "./system-settings";

// Role feature permissions and ERP page access live in ./accounting/permissions,
// the copy server/storage.ts resolves to. Re-exported (not re-implemented) so
// direct importers of this module get the same functions as `storage.x`.
export {
  getRoleFeaturePermissions,
  getRoleFeaturePermission,
  upsertRoleFeaturePermission,
  bulkUpsertRoleFeaturePermissions,
  getErpUserPageAccess,
  setErpUserPageAccess,
  getErpUserHiddenCostFields,
  setErpUserHiddenCostFields,
} from "./accounting/permissions";
