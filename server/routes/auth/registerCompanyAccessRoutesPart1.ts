// Extracted from ./companyAccessRoutes.ts to keep that module under the source-size cap.
import type { Express } from "express";
import { requireAuth } from "../../auth";
import { pool } from "../../db";
import { getErrorMessage } from "../../lib/httpHandlers";
import { LEGACY_COMPANY_REVISION } from "../../security/companyMutationScope";
import {
  CompanyAccessError,
  getAccessibleCompanyIds,
  sendCompanyAccessError,
} from "../../security/companyAccessBoundary";
import { storage } from "../../storage";
import { disableSessionResponseCaching } from "./prepareCompanyPayload";
import { registerCompanyAccessRoutesPart1Companies } from "./registerCompanyAccessRoutesPart1Companies";
import { registerCompanyAccessRoutesPart1ErpTest } from "./registerCompanyAccessRoutesPart1ErpTest";

export function registerCompanyAccessRoutesPart1(app: Express) {
  app.get("/api/companies", requireAuth, async (req, res) => {
    try {
      if (!req.user) return res.status(401).json({ message: "Unauthorized" });
      const accessible = await getAccessibleCompanyIds(req.user.id);
      const allCompanies = await storage.getAllCompanies();
      res.json(allCompanies.filter((company) => accessible.has(Number(company.id))));
    } catch (error: unknown) {
      if (error instanceof CompanyAccessError) return sendCompanyAccessError(res, error);
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });

  app.get("/api/user/companies", requireAuth, async (req, res) => {
    disableSessionResponseCaching(res);
    try {
      if (!req.user) return res.status(401).json({ message: "Unauthorized" });
      if (req.user.role === "Developer") {
        const allCompanies = await storage.getAllCompanies();
        return res.json(
          allCompanies
            .filter((company) => company.active)
            .map((company) => ({
              id: -1,
              userId: req.user!.id,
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
            }))
        );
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
           COALESCE(c.company_type, 'erp') AS "companyType"
         FROM user_company_roles ucr
         INNER JOIN companies c ON c.id = ucr.company_id
         WHERE ucr.user_id = $1 AND c.active = true
         ORDER BY c.name`,
        [req.user.id]
      );
      res.json(rows);
    } catch (error: unknown) {
      res.status(500).json({ message: getErrorMessage(error) });
    }
  });

  registerCompanyAccessRoutesPart1ErpTest(app);

  registerCompanyAccessRoutesPart1Companies(app);

  app.get("/api/auth/session-company", requireAuth, (req, res) => {
    disableSessionResponseCaching(res);
    res.json({
      companyId: req.session.currentCompanyId ?? null,
      companyRevision: req.session.companyRevision ?? LEGACY_COMPANY_REVISION,
    });
  });
}
