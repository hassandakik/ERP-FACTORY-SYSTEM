// Extracted from ./userManagementRoutes.ts to keep that module under the source-size cap.
import { customFinancialFields, canSeeStockCost } from "@shared/customFinancialFields";
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { sendHttpError } from "../../lib/httpHandlers";
import type { Express, Response } from "express";
import { db } from "../../db";
import { storage } from "../../storage";
import { requireAuth, requireRole } from "../../auth";
import { parseErpHiddenCostFields, parseErpPageGrantKeys } from "@shared/erpPageGrantInput";
import {
  erpUserPageAccess,
  FEATURE_KEYS,
  ledgerAccounts,
  userCompanyRoles,
  users,
  voucherEntries,
} from "@shared/schema";
import { and, eq, like, sql } from "drizzle-orm";
import { validateRequest } from "../../lib/validateRequest";
import * as schema from "./userManagementWriteSchemas";
import { registerEmployeeMigrationAndPermissionRoutes } from "./registerEmployeeMigrationAndPermissionRoutes";
import { registerUserFeatureOverrideRoutes } from "./registerUserFeatureOverrideRoutes";
import { assignedType } from "../../services/security/customUserTypes";
import { loadVisibleErpPageKeys } from "../../services/security/personalAccessReads";
import { sendNoCompanySelected } from "../../lib/noCompanySelected";
import { checkPilotCompany } from "../../services/reportBuilder/report-grant/reportGrant";
import { isReportPilotRole } from "@shared/reportBuilder/pilotRoles";

/** GET /api/my-erp-pages' answer for the session company and role; GET /api/bootstrap reuses it. */
export async function loadMyErpPages(companyId: number, role: string, userId: string) {
  const hiddenErpCostFields = await storage.getErpUserHiddenCostFields(userId);
  if (hasRolePermission(role, "system.admin")) {
    return {
      pageKeys: [...FEATURE_KEYS],
      fullAccess: true,
      hiddenErpCostFields: [],
      ...(await reportBuilderMarker(companyId, role, userId)),
    };
  }
  const visiblePageKeys = await loadVisibleErpPageKeys(companyId, role, userId);
  const assignment = hasRolePermission(role, "company.normal_user") ? await assignedType(db, companyId, userId) : null;
  const customRoutePaths = assignment?.entry.customRoutePaths;
  const pageActionSignatures = assignment?.entry.pageActionSignatures;
  const financialFields = assignment && customFinancialFields(assignment.entry);
  return {
    pageKeys: visiblePageKeys,
    fullAccess: false,
    hiddenErpCostFields:
      financialFields && (!canSeeStockCost(financialFields) || !financialFields.includes("fld_sell_price"))
        ? [...new Set([...hiddenErpCostFields, "stock_rates"])]
        : hiddenErpCostFields,
    ...(financialFields ? { financialFields } : {}),
    ...strictReadMarker(assignment?.entry.strictDataReads),
    ...(customRoutePaths === undefined ? {} : { customRoutePaths }),
    ...(pageActionSignatures === undefined ? {} : { pageActionSignatures }),
  };
}

/** Present only when the user can open the Report Builder here (master switch,
 * per-user permission, unrestricted Admin/Developer role); drives its menu link. */
async function reportBuilderMarker(companyId: number, role: string, userId: string) {
  if (!isReportPilotRole(role)) return {};
  const available = await checkPilotCompany(userId, companyId).catch(() => false);
  return available ? { reportBuilderAvailable: true as const } : {};
}

function strictReadMarker(strict: true | undefined) {
  return strict ? { strictDataReads: true as const } : {};
}

export function registerUserManagementRoutes(app: Express) {
  app.get("/api/admin/legacy-employee-accounts", requireAuth, requireRole("Admin"), async (req, res) => {
    try {
      const companyId = req.session.currentCompanyId;
      if (!companyId) {
        return sendNoCompanySelected(res);
      }

      // Find all EMP-* ledger accounts (both active and soft-deleted)
      const allAccounts = await db
        .select()
        .from(ledgerAccounts)
        .where(and(eq(ledgerAccounts.companyId, companyId), like(ledgerAccounts.code, "EMP-%")));

      // For each account, get usage count in voucher entries
      const accountsWithUsage = await Promise.all(
        allAccounts.map(async (account) => {
          const entries = await db
            .select({ count: sql<number>`count(*)` })
            .from(voucherEntries)
            .where(eq(voucherEntries.ledgerAccountId, account.id));

          const usageCount = entries[0]?.count || 0;

          // Extract employee code from EMP-{code}
          const employeeCode = account.code.replace("EMP-", "");

          // Try to find matching employee in the same company
          const employee = await storage.getEmployeeByCode(employeeCode);
          const employeeInSameCompany = employee && employee.companyId === companyId ? employee : null;

          return {
            id: account.id,
            code: account.code,
            name: account.name,
            accountType: account.accountType,
            isDeleted: !!account.deletedAt,
            deletedAt: account.deletedAt,
            usageCount,
            employeeCode,
            employeeId: employeeInSameCompany?.id || null,
            employeeName: employeeInSameCompany
              ? `${employeeInSameCompany.firstName} ${employeeInSameCompany.lastName}`
              : null,
            canMigrate: !!employeeInSameCompany && usageCount > 0,
            canDelete: usageCount === 0,
          };
        })
      );

      res.json({
        accounts: accountsWithUsage,
        totalCount: accountsWithUsage.length,
        activeCount: accountsWithUsage.filter((a) => !a.isDeleted).length,
        withEntriesCount: accountsWithUsage.filter((a) => a.usageCount > 0).length,
      });
    } catch (error: unknown) {
      sendHttpError(res, error);
    }
  });

  registerEmployeeMigrationAndPermissionRoutes(app);

  // ==========================================
  // Test Data Import API (for testing Net Profit)
  // ==========================================

  // Create a test data voucher (Journal entry marked as optional with TEST- prefix)

  app.get("/api/erp-user-page-access/:userId", requireAuth, requireRole("Admin"), async (req, res) => {
    try {
      const companyId = req.session.currentCompanyId;
      if (!companyId) return sendNoCompanySelected(res);
      // An ERP page assignment is valid only for a member of this company.
      // Do not expose historical orphan grants to another company's admin.
      const [membership] = await db
        .select({ id: userCompanyRoles.id })
        .from(userCompanyRoles)
        .where(and(eq(userCompanyRoles.companyId, companyId), eq(userCompanyRoles.userId, req.params.userId)))
        .limit(1);
      if (!membership) return res.status(404).json({ message: "User is not assigned to this company" });
      const pageKeys = await storage.getErpUserPageAccess(companyId, req.params.userId);
      res.json({ pageKeys });
    } catch (error: unknown) {
      sendHttpError(res, error);
    }
  });

  app.put(
    "/api/erp-user-page-access/:userId",
    requireAuth,
    requireRole("Admin"),
    validateRequest(schema.updateErpUserPageAccessInput),
    async (req, res) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) return sendNoCompanySelected(res);

        const pageKeys = parseErpPageGrantKeys(req.body?.pageKeys);
        if (pageKeys === null) {
          return res.status(400).json({ message: "pageKeys must be a unique list of recognized ERP features" });
        }

        // The membership lock, delete and replacement insert must be atomic:
        // a concurrent company-role removal or an insertion failure must never
        // leave a partially updated grant list.
        const assigned = await db.transaction(async (tx) => {
          const [membership] = await tx
            .select({ id: userCompanyRoles.id })
            .from(userCompanyRoles)
            .where(and(eq(userCompanyRoles.companyId, companyId), eq(userCompanyRoles.userId, req.params.userId)))
            .for("update")
            .limit(1);
          if (!membership) return false;

          await tx
            .delete(erpUserPageAccess)
            .where(and(eq(erpUserPageAccess.companyId, companyId), eq(erpUserPageAccess.userId, req.params.userId)));
          if (pageKeys.length > 0) {
            await tx
              .insert(erpUserPageAccess)
              .values(pageKeys.map((pageKey: string) => ({ companyId, userId: req.params.userId, pageKey })));
          }
          return true;
        });

        if (!assigned) return res.status(404).json({ message: "User is not assigned to this company" });
        res.json({ message: "Page access updated", pageKeys });
      } catch (error: unknown) {
        sendHttpError(res, error);
      }
    }
  );

  app.get("/api/erp-user-hidden-costs/:userId", requireAuth, requireRole("Admin"), async (req, res) => {
    try {
      const companyId = req.session.currentCompanyId;
      if (!companyId) return sendNoCompanySelected(res);
      const [membership] = await db
        .select({ id: userCompanyRoles.id })
        .from(userCompanyRoles)
        .where(and(eq(userCompanyRoles.companyId, companyId), eq(userCompanyRoles.userId, req.params.userId)))
        .limit(1);
      if (!membership) return res.status(404).json({ message: "User is not assigned to this company" });

      const fields = await storage.getErpUserHiddenCostFields(req.params.userId);
      res.json({ hiddenCostFields: fields });
    } catch (error: unknown) {
      sendHttpError(res, error);
    }
  });

  app.put(
    "/api/erp-user-hidden-costs/:userId",
    requireAuth,
    requireRole("Admin"),
    validateRequest(schema.updateErpUserHiddenCostsInput),
    async (req, res) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) return sendNoCompanySelected(res);
        const hiddenCostFields = parseErpHiddenCostFields(req.body?.hiddenCostFields);
        if (hiddenCostFields === null) {
          return res.status(400).json({ message: "hiddenCostFields must contain unique recognized ERP restrictions" });
        }

        const assigned = await db.transaction(async (tx) => {
          const [membership] = await tx
            .select({ id: userCompanyRoles.id })
            .from(userCompanyRoles)
            .where(and(eq(userCompanyRoles.companyId, companyId), eq(userCompanyRoles.userId, req.params.userId)))
            .for("update")
            .limit(1);
          if (!membership) return false;

          const [updated] = await tx
            .update(users)
            .set({ hiddenErpCostFields: hiddenCostFields })
            .where(eq(users.id, req.params.userId))
            .returning({ id: users.id });
          return Boolean(updated);
        });

        if (!assigned) return res.status(404).json({ message: "User is not assigned to this company" });
        res.json({ message: "ERP cost field restrictions updated", hiddenCostFields });
      } catch (error: unknown) {
        sendHttpError(res, error);
      }
    }
  );

  app.get("/api/my-erp-pages", requireAuth, async (req, res) => {
    try {
      const companyId = req.session.currentCompanyId;
      const role = req.session.currentRole;
      const userId = req.user?.id;
      if (!companyId || !role || !userId) return res.status(400).json({ message: "No company or role selected" });
      await sendMyErpPages(res, companyId, role, userId);
    } catch (error: unknown) {
      sendHttpError(res, error);
    }
  });

  registerUserFeatureOverrideRoutes(app);

  // ── File Folders ──────────────────────────────────────────────
}

async function sendMyErpPages(res: Response, companyId: number, role: string, userId: string) {
  const access = await loadMyErpPages(companyId, role, userId);
  if (
    "customRoutePaths" in access ||
    "pageActionSignatures" in access ||
    "financialFields" in access ||
    "strictDataReads" in access
  )
    res.set("Cache-Control", "no-store");
  res.json(access);
}
