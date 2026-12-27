import { db } from "../../db";
import { assertCompanyKeepsAdministrator } from "../security/companyAdministratorGuard";
import { storage } from "../../storage";
import { logAudit } from "../../routes/helpers/_helpers";

interface RemoveUserCompanyRoleInput {
  oldRecord: {
    id: number;
    userId: string;
    companyId: number;
    role: string;
    assignedLocationId: number | null;
    cashAccountId: number | null;
    posStation: number | null;
    canSellNegativeStock: boolean;
    posViewOnly: boolean;
    daybookEditDays: number;
    canAccessCustomers: boolean;
    canDeleteRecords: boolean;
    createdAt: Date;
  };
  id: number;
  authenticatedUserId: string;
  requestUsername: string | undefined;
  sessionUsername: string | undefined;
  sessionCompanyId: number | undefined;
}

export function removeUserCompanyRole({
  oldRecord,
  id,
  authenticatedUserId,
  requestUsername,
  sessionUsername,
  sessionCompanyId,
}: RemoveUserCompanyRoleInput) {
  return db.transaction(async (tx) => {
    if (oldRecord) {
      await assertCompanyKeepsAdministrator(tx, {
        companyId: oldRecord.companyId,
        targetRowId: id,
        targetRole: oldRecord.role,
        nextRole: null,
      });
    }
    await storage.deleteUserCompanyRole(id, tx);
    if (oldRecord) {
      await logAudit(
        {
          userId: authenticatedUserId,
          username: requestUsername || sessionUsername || "unknown",
          companyId: sessionCompanyId,
          action: "delete",
          tableName: "user_company_roles",
          recordId: id,
          recordIdentifier: `userId:${oldRecord.userId} role:${oldRecord.role} company:${oldRecord.companyId}`,
          changes: null,
        },
        tx
      );
    }
  });
}
