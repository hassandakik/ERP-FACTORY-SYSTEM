/**
 * ledgerRoutesLegacy: LedgerZeroBalance endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 *
 * Wave 12: Owner only, one transaction, refused once the company has a closed
 * fiscal period (the opening-balance lock, services/accounting/openingBalanceLock.ts,
 * refuses the update itself; the route checks first to answer 409 before
 * touching anything), and audited inside the transaction with every account's
 * previous opening.
 */
import type { Express } from "express";

import { requireAuth, requireRole } from "../../auth";

import { closedPeriodErrorResponse } from "../../lib/closedPeriodError";
import { errorStatus, getErrorMessage } from "../../lib/httpHandlers";
import { validateRequest } from "../../lib/validateRequest";

import { sendNoCompanySelected } from "../../lib/noCompanySelected";
import { zeroBalancesInput, ZeroBalancesRefusal } from "../../services/ledger/zeroBalancesRules";
import { zeroLedgerBalances } from "../../services/ledger/zeroLedgerBalances";

export function registerLedgerZeroBalanceRoutes(app: Express) {
  // Zero opening balances for selected ledger accounts
  app.post(
    "/api/ledger-accounts/zero-balances",
    requireAuth,
    requireRole("Owner"),
    validateRequest(zeroBalancesInput),
    async (req, res) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) {
          return sendNoCompanySelected(res);
        }

        const { accountIds } = req.body ?? {};
        if (!accountIds || !Array.isArray(accountIds) || accountIds.length === 0) {
          return res.status(400).json({ message: "No accounts selected" });
        }
        const requestedIds = [...new Set(accountIds.map(Number).filter((id) => Number.isInteger(id) && id > 0))];
        if (requestedIds.length === 0) {
          return res.status(400).json({ message: "No valid accounts found" });
        }

        const count = await zeroLedgerBalances({
          companyId,
          requestedIds,
          sessionUserId: req.session.userId,
          sessionUsername: req.session.username,
        });

        res.json({ message: `Opening balances zeroed for ${count} account(s)`, count });
      } catch (error: unknown) {
        if (error instanceof ZeroBalancesRefusal) {
          return res.status(error.status).json({ message: error.message });
        }
        const closedPeriod = closedPeriodErrorResponse(error);
        if (closedPeriod) return res.status(closedPeriod.status).json(closedPeriod.body);
        res.status(errorStatus(error, 400)).json({ message: getErrorMessage(error) });
      }
    }
  );
}
