import type { Express, Request, Response } from "express";
import { eq } from "drizzle-orm";
import { companies } from "@shared/schema";
import { companyHasRule } from "../../services/company-rules/companyRuleRegistry";
import { requireAuth, requireNonPOS, requireRole } from "../../auth";
import { db } from "../../db";
import { sendHttpError } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { validateRequest } from "../../lib/validateRequest";
import { phase1PostInput, phase1PreviewInput, phase1SetupAccountsInput } from "./goldenCoastAccountingRoutesSchemas";
import {
  privilegedMutationRateLimit,
  privilegedReadRateLimit,
  privilegedRequestBudget,
} from "../../middleware/privilegedEndpointSecurity";
import {
  GoldenCoastPhase1InputError,
  buildGoldenCoastPhase1Preview,
} from "../../services/accounting/golden-coast-posting/goldenCoastPosting";
import { respondGoldenCoastPhase1Retired } from "../goldenCoastLegacyPostingRetirement";
import { loadPhase1Accounts } from "../../services/golden-coast-accounting/loadPhase1Accounts";

/*
 * Phase 1 setup-accounts and post are retired: goldenCoastLegacyPostingRetirement
 * answers them with 410 before these routes. The routes stay registered (with
 * their original guards) and answer the same 410, so a path the retirement
 * mount does not match exactly (for example a trailing slash) cannot reach the
 * old posting logic, which has been removed. Lookup and preview stay live.
 */
const phase1RequestBudget = privilegedRequestBudget({ maxBodyBytes: 64 * 1024, maxCollectionItems: 50 });

async function assertGoldenCoastAccountingCompany(companyId: number): Promise<void> {
  const [company] = await db
    .select({ id: companies.id, companyType: companies.companyType, baseCurrency: companies.baseCurrency })
    .from(companies)
    .where(eq(companies.id, companyId))
    .limit(1);

  if (!company) throw new GoldenCoastPhase1InputError("Selected company was not found");
  if (company.companyType !== "supplier_partner") {
    throw new GoldenCoastPhase1InputError("Golden Coast Phase 1 accounting requires a supplier_partner company");
  }
  if (!companyHasRule(companyId, "golden_coast")) {
    throw new GoldenCoastPhase1InputError("The Golden Coast module is switched off for this company");
  }
  if (String(company.baseCurrency ?? "USD").toUpperCase() !== "USD") {
    throw new GoldenCoastPhase1InputError("Golden Coast Phase 1 accounting currently requires USD as base currency");
  }
}

function selectedCompanyId(req: Request): number {
  const companyId = Number(req.session.currentCompanyId);
  if (!Number.isInteger(companyId) || companyId <= 0) {
    throw new GoldenCoastPhase1InputError("No company selected");
  }
  return companyId;
}

async function handlePhase1Preview(req: Request, res: Response): Promise<void> {
  try {
    const companyId = selectedCompanyId(req);
    await assertGoldenCoastAccountingCompany(companyId);
    res.json(buildGoldenCoastPhase1Preview(req.body?.event));
  } catch (error: unknown) {
    if (error instanceof GoldenCoastPhase1InputError) {
      res.status(400).json({ message: error.message, code: "GC_PHASE1_INPUT_INVALID" });
      return;
    }
    logger.error("Golden Coast Phase 1 preview failed", { error });
    sendHttpError(res, error);
  }
}

async function handlePhase1Accounts(req: Request, res: Response): Promise<void> {
  try {
    const companyId = selectedCompanyId(req);
    await assertGoldenCoastAccountingCompany(companyId);

    res.json(await loadPhase1Accounts(companyId));
  } catch (error: unknown) {
    if (error instanceof GoldenCoastPhase1InputError) {
      res.status(400).json({ message: error.message, code: "GC_PHASE1_INPUT_INVALID" });
      return;
    }
    logger.error("Golden Coast Phase 1 account lookup failed", { error });
    sendHttpError(res, error);
  }
}

export function registerGoldenCoastAccountingRoutes(app: Express): void {
  app.post(
    "/api/golden-coast/accounting/phase1/setup-accounts",
    privilegedMutationRateLimit,
    phase1RequestBudget,
    requireAuth,
    requireRole("Developer"),
    validateRequest(phase1SetupAccountsInput),
    (req, res) => respondGoldenCoastPhase1Retired(req, res)
  );
  app.get(
    "/api/golden-coast/accounting/phase1/accounts",
    privilegedReadRateLimit,
    requireAuth,
    requireNonPOS,
    (req, res) => void handlePhase1Accounts(req, res)
  );
  app.post(
    "/api/golden-coast/accounting/phase1/preview",
    privilegedReadRateLimit,
    phase1RequestBudget,
    requireAuth,
    requireNonPOS,
    validateRequest(phase1PreviewInput),
    (req, res) => void handlePhase1Preview(req, res)
  );
  app.post(
    "/api/golden-coast/accounting/phase1/post",
    privilegedMutationRateLimit,
    phase1RequestBudget,
    requireAuth,
    requireNonPOS,
    validateRequest(phase1PostInput),
    (req, res) => respondGoldenCoastPhase1Retired(req, res)
  );
}
