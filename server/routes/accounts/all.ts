/**
 * accountRoutes: AccountList endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express, Request, Response } from "express";
import { getErrorDetails } from "@shared/errorUtils";
import { logger } from "../../lib/logger";
import { requireAuth } from "../../auth";
import { requireFactoryPageAccess } from "../../lib/factoryAccessControl";
import { getMonetaryFxValuation } from "../../services/accounting/monetaryFxValuationService";
import { applyCurrentAccountsFxOverlay } from "../../services/accounting/monetaryFxReportOverlay";
import { loadAccountListBalances } from "./loadAccountListBalances";
import { buildAccountListEntries } from "./buildAccountListEntries";

export async function serveAccountListForCompany(
  req: Request,
  res: Response,
  companyId: number,
  attempt = 0
): Promise<unknown> {
  try {
    const accountListBalancesResult = await loadAccountListBalances(req, companyId);
    const {
      analyticsProfile,
      bookBalanceRequested,
      banks,
      assets,
      employees,
      ledgers,
      suppliers,
      employeeOpeningSides,
      supplierOpeningSides,
      workerAdvanceTables,
      asOfDate,
      balStartDate,
      effectiveEndDate,
      customerByLedger,
      displayedCustomerFigures,
      engineFigures,
    } = accountListBalancesResult;
    const accountListEntriesResult = await buildAccountListEntries(
      {
        engineFigures,
        ledgers,
        customerByLedger,
        balStartDate,
        displayedCustomerFigures,
        workerAdvanceTables,
        banks,
        assets,
        employees,
        employeeOpeningSides,
        suppliers,
        supplierOpeningSides,
        effectiveEndDate,
      },
      companyId
    );
    const { accounts, supplierAccountsList } = accountListEntriesResult;

    // Phase 4: current USD presentation only. Never restate the accounting
    // opening, historical book movement, date-filtered closing, or memo.
    // A Factory-pinned secondary tenant is a separate authorized scope, so
    // this overlay runs only when it matches the active session company.
    let currentUsdAccounts = accounts;
    const liveFxOverlayEligible =
      !balStartDate && !effectiveEndDate && Number(req.session?.currentCompanyId) === companyId;
    if (!bookBalanceRequested && liveFxOverlayEligible) {
      try {
        const valuation = await getMonetaryFxValuation(companyId);
        currentUsdAccounts = applyCurrentAccountsFxOverlay(accounts, valuation);
      } catch (error) {
        // Preserve book balances when original currency evidence, company
        // permissions, or the rate resolver are not safe to revalue.
        logger.error("[accounts/list] Current monetary FX view unavailable; preserving book USD", { companyId, error });
      }
    }

    if (analyticsProfile) {
      return res.json({
        accounts: currentUsdAccounts
          .filter((account) => account.type === "ledger" || account.type === "bank" || account.type === "fixedAsset")
          .map((account) => ({
            id: account.id,
            accountId: account.accountId,
            type: account.type,
            code: account.code ?? "",
            name: account.name ?? "",
            accountType: "accountType" in account ? (account.accountType ?? null) : null,
            subType: "subType" in account ? (account.subType ?? null) : null,
            balance: account.balance ?? "0",
            balanceSide: account.balanceSide ?? null,
            parentId: account.parentId ?? null,
          })),
        asOfDate: effectiveEndDate ?? asOfDate,
        allPosted: !effectiveEndDate,
      });
    }

    // asOfDate stays a date for display; allPosted marks a balance of everything posted.
    res.json({
      accounts: [...currentUsdAccounts, ...supplierAccountsList],
      asOfDate: effectiveEndDate ?? asOfDate,
      allPosted: !effectiveEndDate,
    });
  } catch (error: unknown) {
    // Read-only list assembly is safe to retry once if a concurrent migration
    // or stock write deadlocks one of its database reads (SQLSTATE 40P01).
    // Never retry writes and never weaken tenant scope to sidestep this error.
    let cause: unknown = error;
    let pgCode: string | undefined;
    for (let i = 0; i < 5 && cause != null; i++) {
      const details = getErrorDetails(cause);
      if (typeof details.code === "string" && /^[0-9A-Z]{5}$/.test(details.code)) {
        pgCode = details.code;
        break;
      }
      cause = typeof cause === "object" && "cause" in cause ? cause.cause : null;
    }
    logger.error("[accounts/list] Failed to assemble account balances", { error, companyId, pgCode, attempt });
    if ((pgCode === "40P01" || pgCode === "40001") && attempt === 0 && !res.headersSent) {
      return serveAccountListForCompany(req, res, companyId, 1);
    }
    if (!res.headersSent) {
      res
        .status(500)
        .json({ message: "Accounts could not be loaded. Please try again.", code: "ACCOUNT_LIST_READ_FAILED" });
    }
  }
}

export function registerAccountListRoutes(app: Express) {
  // Factory Accounts must use the Factory-pinned company, which may differ
  // from the ERP selection in another tab. Authorization stays on Accounts.
  app.get("/api/factory/accounts/list", requireAuth, requireFactoryPageAccess("factory/accounts"), async (req, res) => {
    const companyId = req.session.factoryCompanyId || req.session.currentCompanyId;
    if (!companyId) return res.status(400).json({ message: "No company selected" });
    return serveAccountListForCompany(req, res, companyId);
  });

  // Factory Agent Ledger must use the Factory-pinned company, not the ERP
  // company selected by another tab. The existing ERP endpoint is unchanged.
  app.get("/api/factory/agents/accounts", requireAuth, requireFactoryPageAccess("factory/agents"), async (req, res) => {
    const companyId = req.session.factoryCompanyId || req.session.currentCompanyId;
    if (!companyId) return res.status(400).json({ message: "No company selected" });
    return serveAccountListForCompany(req, res, companyId);
  });

  app.get("/api/accounts/all", requireAuth, async (req, res) => {
    const companyId = req.session.currentCompanyId;
    if (!companyId) {
      return res.status(400).json({ message: "No company selected" });
    }

    return serveAccountListForCompany(req, res, companyId);
  });
}
