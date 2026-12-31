// Extracted from ./companyAccessRoutes.ts to keep that module under the source-size cap.
import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import type { Express, Request, Response } from "express";
import { requireAuth } from "../../auth";
import { db, pool } from "../../db";
import { assignedType } from "../../services/security/customUserTypes";
import { sendHttpError } from "../../lib/httpHandlers";
import { LEGACY_COMPANY_REVISION } from "../../security/companyMutationScope";
import {
  CompanyAccessError,
  getAccessibleCompanyIds,
  sendCompanyAccessError,
} from "../../security/companyAccessBoundary";
import { storage } from "../../storage";
import { disableSessionResponseCaching } from "./prepareCompanyPayload";
import { registerCompanyRecordRoutes } from "./registerCompanyRecordRoutes";
import { registerErpTestCompanyRoutes } from "./registerErpTestCompanyRoutes";
import { apiError } from "@shared/i18n/serverMessages";

export function registerCompanyCrudRoutes(app: Express) {
  app.get("/api/companies", requireAuth, async (req, res) => {
    try {
      if (!req.user) return res.status(401).json(apiError("AUTH_REQUIRED"));
      const accessible = await getAccessibleCompanyIds(req.user.id);
      const allCompanies = await storage.getAllCompanies();
      res.json(allCompanies.filter((company) => accessible.has(Number(company.id))));
    } catch (error: unknown) {
      if (error instanceof CompanyAccessError) return sendCompanyAccessError(res, error);
      sendHttpError(res, error);
    }
  });

  app.get("/api/user/companies", requireAuth, async (req, res) => {
    disableSessionResponseCaching(res);
    try {
      if (!req.user) return res.status(401).json(apiError("AUTH_REQUIRED"));
      res.json(await loadUserCompanyAssignments(req.user));
    } catch (error: unknown) {
      sendHttpError(res, error);
    }
  });

  registerErpTestCompanyRoutes(app);

  registerCompanyRecordRoutes(app);

  app.get("/api/auth/session-company", requireAuth, (req, res) => sendSessionCompany(req, res));
}

/** Check the canonical assignment, not a stale client or role cache. */
async function sendSessionCompany(req: Request, res: Response) {
  disableSessionResponseCaching(res);
  try {
    const companyId = req.session.currentCompanyId ?? null;
    const assigned = companyId && req.user ? await assignedType(db, companyId, req.user.id) : null;
    res.json({
      companyId,
      companyRevision: req.session.companyRevision ?? LEGACY_COMPANY_REVISION,
      ...(assigned?.entry.strictDataReads ? { offlineReadRestricted: true } : {}),
    });
  } catch {
    // An unverifiable assignment must never renew an offline identity.
    res.status(503).json({ message: "Unable to verify session company access." });
  }
}

/**
 * The companies the user may open, as GET /api/user/companies returns them
 * (GET /api/bootstrap answers the same list). A Developer sees every active
 * company; everyone else sees their active company assignments.
 */
export async function loadUserCompanyAssignments(user: { id: string; role?: string | null }) {
  if (hasRolePermission(user.role, "system.developer")) {
    const allCompanies = await storage.getAllCompanies();
    return allCompanies
      .filter((company) => company.active)
      .map((company) => ({
        id: -1,
        userId: user.id,
        companyId: company.id,
        role: "Developer",
        assignedLocationId: null,
        cashAccountId: null,
        posStation: null,
        canSellNegativeStock: true,
        daybookEditDays: 9999,
        canAccessCustomers: true,
        createdAt: new Date(),
        companyCode: company.code,
        companyName: company.name,
        companyActive: company.active,
        companyType: company.companyType || "erp",
        specialRules: company.specialRules,
        partnerName: company.partnerName,
        partnerNameAr: company.partnerNameAr,
      }));
  }

  const { rows } = await pool.query(
    `SELECT
           ucr.id,
           ucr.user_id                  AS "userId",
           ucr.company_id               AS "companyId",
           ucr.role,
           ucr.assigned_location_id     AS "assignedLocationId",
           ucr.cash_account_id          AS "cashAccountId",
           ucr.pos_station              AS "posStation",
           ucr.can_sell_negative_stock  AS "canSellNegativeStock",
           ucr.daybook_edit_days        AS "daybookEditDays",
           ucr.can_access_customers     AS "canAccessCustomers",
           ucr.can_delete_records       AS "canDeleteRecords",
           ucr.pos_view_only            AS "posViewOnly",
           ucr.created_at               AS "createdAt",
           c.code                       AS "companyCode",
           c.name                       AS "companyName",
           c.active                     AS "companyActive",
           COALESCE(c.company_type, 'erp') AS "companyType",
           c.special_rules              AS "specialRules",
           c.partner_name               AS "partnerName",
           c.partner_name_ar            AS "partnerNameAr"
         FROM user_company_roles ucr
         INNER JOIN companies c ON c.id = ucr.company_id
         WHERE ucr.user_id = $1 AND c.active = true
         ORDER BY c.name`,
    [user.id]
  );
  return rows;
}
