import { eq } from "drizzle-orm";
import { users, userCompanyRoles } from "@shared/schema";
import { db } from "../../db";

/** The user who types their credentials to approve opening the printer settings. */
export async function findPrintSettingsApprover(username: string) {
  const [approver] = await db
    .select({ id: users.id, active: users.active, password: users.password })
    .from(users)
    .where(eq(users.username, username))
    .limit(1);
  return approver;
}

/** Every company role the approver holds. */
export function readApproverRoles(approverId: string) {
  return db
    .select({ companyId: userCompanyRoles.companyId, role: userCompanyRoles.role })
    .from(userCompanyRoles)
    .where(eq(userCompanyRoles.userId, approverId));
}
