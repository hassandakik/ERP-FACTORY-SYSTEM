// Extracted from ./registerCompanyCrudRoutes.ts
import type { Express, Response } from "express";
import { z } from "zod";
import { requireAuth, requireRole } from "../../auth";
import { getErrorMessage, sendHttpError } from "../../lib/httpHandlers";
import { stringIdParams, validateRequest, type RequestSchemas } from "../../lib/validateRequest";
import {
  CompanyAccessError,
  getAccessibleCompanyIds,
  resolveAuthorizedCompanyId,
  sendCompanyAccessError,
} from "../../security/companyAccessBoundary";
import {
  createTenantDatabaseScope,
  runWithDatabaseScopeRuntimeContext,
} from "../../services/security/databaseScopeRuntimeContext";
import { storage } from "../../storage";
import { CompanyHasHistoryError } from "../../storage/company-deletion";
import { prepareCompanyPayload } from "./prepareCompanyPayload";
import { COMPANY_RULE_KEYS } from "@shared/companyRules";
import { HttpError } from "../../lib/httpError";
import { refreshCompanyRulesEverywhere } from "../../services/accounting/invalidateCompanyFxRateCaches";
import { changedCompanyRules } from "../../services/company-rules/changedCompanyRules";
import { apiError } from "@shared/i18n/serverMessages";

// Empty text clears the name, and the reports say "Partner" again.
const partnerNameInput = z
  .string()
  .trim()
  .max(40)
  .transform((name) => name || null)
  .nullable()
  .optional();

// The companies columns a caller may write. prepareCompanyPayload normalizes
// parentCompanyId (number, numeric string, "", "none" or null) and checks the
// currency pair; the database enforces code/name uniqueness.
const companyFields = {
  code: z.string(),
  name: z.string(),
  companyType: z.string().optional(),
  parentCompanyId: z.union([z.number(), z.string()]).nullable().optional(),
  active: z.boolean().optional(),
  baseCurrency: z.string().nullable().optional(),
  displayCurrency: z.string().nullable().optional(),
  transferWaGroupChatId: z.string().nullable().optional(),
  rentalBillingDefault: z.enum(["ANNIVERSARY", "CALENDAR_MONTH"]).optional(),
  partnerName: partnerNameInput,
  partnerNameAr: partnerNameInput,
};

const createCompanyInput = { body: z.strictObject(companyFields) } satisfies RequestSchemas;

const updateCompanyInput = {
  params: stringIdParams,
  body: z
    .strictObject({
      ...companyFields,
      specialRules: z.partialRecord(z.enum(COMPANY_RULE_KEYS), z.boolean()),
    })
    .partial(),
} satisfies RequestSchemas;

const deleteCompanyInput = {
  params: stringIdParams,
  body: z.union([
    z.undefined(),
    z.strictObject({
      forceDeleteWithHistory: z.boolean().optional(),
      confirmedCompanyCode: z.string().optional(),
    }),
  ]),
} satisfies RequestSchemas;

/** Saves the changed columns; a changed rule applies on every server at once. */
async function updateCompanyRecord(
  companyId: number,
  { specialRules, ...fields }: z.infer<typeof updateCompanyInput.body>,
  role: string | undefined
) {
  const payload = await prepareCompanyPayload(fields, companyId);
  if (specialRules) payload.specialRules = await changedCompanyRules(companyId, specialRules, role);
  const updated = await storage.updateCompany(companyId, payload as Parameters<typeof storage.updateCompany>[1]);
  if (specialRules) await refreshCompanyRulesEverywhere(companyId);
  return updated;
}

function refuseCompanyChange(res: Response, error: unknown) {
  if (error instanceof CompanyAccessError) return sendCompanyAccessError(res, error);
  if (error instanceof HttpError) return sendHttpError(res, error);
  return res.status(400).json({ message: getErrorMessage(error) });
}

export function registerCompanyRecordRoutes(app: Express) {
  app.post(
    "/api/companies",
    requireAuth,
    requireRole("Admin"),
    validateRequest(createCompanyInput),
    async (req, res) => {
      try {
        const payload = await prepareCompanyPayload(req.body, undefined, true);
        res.status(201).json(await storage.createCompany(payload as Parameters<typeof storage.createCompany>[0]));
      } catch (error: unknown) {
        res.status(400).json({ message: getErrorMessage(error) });
      }
    }
  );

  app.get("/api/companies/:id", requireAuth, async (req, res) => {
    try {
      const companyId = await resolveAuthorizedCompanyId(req, req.params.id);
      const company = await storage.getCompanyById(companyId);
      if (!company) return res.status(404).json({ message: "Company not found" });
      res.json(company);
    } catch (error: unknown) {
      if (error instanceof CompanyAccessError) return sendCompanyAccessError(res, error);
      res.status(400).json({ message: getErrorMessage(error) });
    }
  });

  app.patch(
    "/api/companies/:id",
    requireAuth,
    requireRole("Admin"),
    validateRequest(updateCompanyInput),
    async (req, res) => {
      try {
        const companyId = await resolveAuthorizedCompanyId(req, req.params.id);
        const updated = await updateCompanyRecord(companyId, req.body, req.session.currentRole);
        res.json(updated);
      } catch (error: unknown) {
        return refuseCompanyChange(res, error);
      }
    }
  );

  // Only inactive companies are eligible for deletion. Admins and Developers
  // may manage companies, but the storage layer still refuses protected history.
  app.delete(
    "/api/companies/:id",
    requireAuth,
    requireRole("Admin"),
    validateRequest(deleteCompanyInput),
    async (req, res) => {
      try {
        const companyId = await resolveAuthorizedCompanyId(req, req.params.id);
        const targetCompany = await storage.getCompanyById(companyId);
        if (!targetCompany) return res.status(404).json({ message: "Company not found" });
        if (targetCompany.active) {
          return res
            .status(409)
            .json({ message: "Deactivate this company before deleting it.", code: "COMPANY_MUST_BE_INACTIVE" });
        }
        if (Number(req.session.currentCompanyId) === companyId) {
          return res.status(409).json({
            message: "Switch to a different company before deleting the company that is currently active.",
            code: "ACTIVE_COMPANY_DELETE_FORBIDDEN",
          });
        }
        if (!req.user) return res.status(401).json(apiError("AUTH_REQUIRED"));
        // Company Management is intentionally cross-company for Admin/Developer.
        // The request's normal DB scope is still pinned to the active company, so
        // run this one operation under the already-authorized target scope. This is
        // required for forced RLS tables such as vouchers, customers and inventory.
        const forceDeleteWithHistory = req.body?.forceDeleteWithHistory === true;
        const confirmedCompanyCode =
          typeof req.body?.confirmedCompanyCode === "string" ? req.body.confirmedCompanyCode : undefined;
        if (forceDeleteWithHistory && confirmedCompanyCode !== targetCompany.code) {
          return res
            .status(400)
            .json({ message: "Enter the exact company code to permanently delete its accounting history." });
        }
        const accessibleCompanyIds = await getAccessibleCompanyIds(req.user.id);
        await runWithDatabaseScopeRuntimeContext(
          createTenantDatabaseScope(companyId, [...accessibleCompanyIds], "authorized-companies"),
          () =>
            storage.deleteCompany(companyId, {
              userId: req.user?.id,
              username: req.user?.username,
              forceDeleteWithHistory,
              confirmedCompanyCode,
            })
        );

        res.json({ message: "Company deleted successfully" });
      } catch (error: unknown) {
        if (error instanceof CompanyAccessError) return sendCompanyAccessError(res, error);
        if (error instanceof CompanyHasHistoryError) {
          return res.status(409).json({ message: error.message, code: error.code, blockers: error.blockers });
        }
        res.status(400).json({ message: getErrorMessage(error) });
      }
    }
  );
}
