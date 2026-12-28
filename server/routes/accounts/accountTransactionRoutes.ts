/**
 * Account-transaction routes.
 *
 * Per-account transaction listings (ledger, bank, fixed-asset, supplier,
 * employee, customer) with optional date filtering. Extracted from
 * accountRoutes.ts as a sub-registrar; behaviour is unchanged.
 */
import { runWithUserCompanies } from "../../services/security/addedCompanyScope";
import type { Express, Request, Response } from "express";
import { sendHttpError } from "../../lib/httpHandlers";
import { toMoney } from "../../lib/money";
import { consolidatedHadiRentLedgerPredicate } from "../../services/rental/hadiRentExpenseConsolidation";
import { eq, and, isNull } from "drizzle-orm";
import { db, pool } from "../../db";
import { storage } from "../../storage";
import { requireAuth } from "../../auth";
import { requireFactoryAgentStatementAccount } from "../../middleware/factoryAgentAccountScope";
import { authorizeCompanyIdParam } from "../helpers/supplierBalanceHelpers";
import { statementWindow } from "../helpers/statementWindow";
import { higherPriorityTargetsAbsent } from "../../services/accounting/balances/partyLineRules";
import { ledgerAccounts } from "@shared/schema";
import { statementResponse } from "./accountTransactionRoutesHelpers";
import { sendAgentStatementHistory, sendAgentStatementHistoryError } from "./sendAgentStatementHistory";
import {
  readAgentAssetTransactions,
  readAgentBankTransactions,
  readAgentEmployeeTransactions,
} from "./accountTransactionRoutesHandlers";
import {
  handleGetAccountsCustomerIdTransactions,
  readAgentLedgerTransactionsStep1,
} from "./accountTransactionRoutesCustomer";

// Get transactions for a specific ledger account with optional date filtering
const sendLedgerTransactions = async (req: Request, res: Response) => {
  try {
    const ledgerAccountId = parseInt(req.params.id);

    if (isNaN(ledgerAccountId)) {
      return res.status(400).json({ message: "Invalid ledger account ID" });
    }

    // One end-date rule with the balance engine (wave 17 A, statementWindow.ts):
    // no endDate lists everything posted; future-dated lines are flagged.
    const { rawStart, effectiveEndDate, asOfDate } = statementWindow(req);

    // 1. Load the ledger account to get its authoritative company scope.
    //    Using ledgerAccount.companyId (not req.session.currentCompanyId) so the
    //    correct company is used even when the caller is in factory mode.
    const [ledgerAccount] = await db
      .select()
      .from(ledgerAccounts)
      .where(and(eq(ledgerAccounts.id, ledgerAccountId), isNull(ledgerAccounts.deletedAt)));

    if (!ledgerAccount) {
      return res.status(404).json({ message: "Ledger account not found" });
    }
    const companyId: number = ledgerAccount.companyId;
    const authorizedCompanyId = await authorizeCompanyIdParam(req, companyId);
    if (authorizedCompanyId === null) {
      return res.status(403).json({ message: "No access to this account's company" });
    }

    // 2. A ledger account linked to a customer has no balance of its own: the
    //    balance engine rolls its lines into the customer it belongs to (the
    //    lowest customer id linking it), whatever the company type. Return the
    //    customer's ledger statement, with amounts not yet in the ledger in a
    //    separate `notInLedger` section (the factory composite used to mix
    //    finalized orders and the customer_balances cache into the rows).
    return await sendAgentStatementHistory(req, res, companyId, "ledger", ledgerAccountId, async () => {
      const step1 = await readAgentLedgerTransactionsStep1({
        ledgerAccountId,
        companyId,
        rawStart,
        effectiveEndDate,
        asOfDate,
      });
      if (step1.done) return step1.value;

      // 3. Main query: period transactions capped at today
      const transactions = await storage.getVoucherEntriesByLedger(
        ledgerAccountId,
        rawStart,
        effectiveEndDate,
        companyId
      );

      // 4. Brought-forward balance: sum of entries strictly before the period start.
      //    For All Time (no rawStart), preNetBalance = 0 — the stored opening balance suffices.
      let preNetBalance = 0;
      if (rawStart) {
        const bfParams = [ledgerAccountId, rawStart];
        let bfCompanyFilter = "";
        if (companyId) {
          bfParams.push(companyId);
          bfCompanyFilter = "AND v.company_id = $" + bfParams.length;
        }
        const bfResult = await pool.query(
          `SELECT COALESCE(SUM(ve.debit_amount::numeric - ve.credit_amount::numeric), 0) AS net
           FROM voucher_entries ve
           JOIN vouchers v ON ve.voucher_id = v.id
           WHERE ${consolidatedHadiRentLedgerPredicate("ve.ledger_account_id", "$1", companyId, ledgerAccountId)}
             AND v.optional = false
             AND v.deleted_at IS NULL
             AND COALESCE(v.effective_date::date, v.voucher_date::date) < $2::date
             ${bfCompanyFilter}`,
          bfParams
        );
        preNetBalance = toMoney(bfResult.rows[0]?.net).toNumber();
      }

      return statementResponse(transactions, {
        preNetBalance,
        asOfDate,
        startDate: rawStart ?? null,
        endDate: effectiveEndDate,
      });
    });
  } catch (error: unknown) {
    if (sendAgentStatementHistoryError(res, error)) return;
    sendHttpError(res, error);
  }
};
/** The account may belong to any of the user's companies; `sendLedgerTransactions` checks membership of its own one. */
export const readAgentLedgerTransactions = (req: Request, res: Response) =>
  runWithUserCompanies(req.session?.userId, () => sendLedgerTransactions(req, res));
export function registerAccountTransactionRoutes(app: Express) {
  app.get("/api/accounts/ledger/:id/transactions", requireAuth, (req, res) => readAgentLedgerTransactions(req, res));
  app.get(
    "/api/factory/agents/ledger/:id/transactions",
    requireAuth,
    requireFactoryAgentStatementAccount,
    readAgentLedgerTransactions
  );

  // Get transactions for a specific bank account with optional date filtering
  app.get("/api/accounts/bank/:id/transactions", requireAuth, (req, res) => readAgentBankTransactions(req, res));
  app.get(
    "/api/factory/agents/bank/:id/transactions",
    requireAuth,
    requireFactoryAgentStatementAccount,
    readAgentBankTransactions
  );

  // Get transactions for a specific fixed asset with optional date filtering
  app.get("/api/accounts/fixed-asset/:id/transactions", requireAuth, (req, res) =>
    readAgentAssetTransactions(req, res)
  );
  app.get(
    "/api/factory/agents/fixed-asset/:id/transactions",
    requireAuth,
    requireFactoryAgentStatementAccount,
    readAgentAssetTransactions
  );

  // Get transactions for a specific supplier with optional date filtering
  app.get("/api/accounts/supplier/:id/transactions", requireAuth, async (req, res) => {
    try {
      const supplierId = parseInt(req.params.id);
      if (isNaN(supplierId)) {
        return res.status(400).json({ message: "Invalid supplier ID" });
      }

      // One end-date rule with the balance engine (wave 17 A, statementWindow.ts):
      // no endDate lists everything posted; future-dated lines are flagged.
      const { rawStart, effectiveEndDate, asOfDate } = statementWindow(req);

      const requestedCompanyId = req.query.companyId ? parseInt(req.query.companyId as string) : undefined;

      // Suppliers are shared across companies, so a caller-supplied companyId
      // must be authorized against the user's actual company access — never
      // trusted blindly (it would otherwise let one company's session peek at
      // another company's supplier ledger).
      const filterCompanyId = await authorizeCompanyIdParam(req, requestedCompanyId);
      if (requestedCompanyId && filterCompanyId === null) {
        return res.status(403).json({ message: "No access to this company" });
      }

      // The supplier's own lines, as the balance engine attributes them (wave 13).
      return await sendAgentStatementHistory(req, res, filterCompanyId, "supplier", supplierId, async () => {
        const transactions = await storage.getVoucherEntriesBySupplier(
          supplierId,
          filterCompanyId ?? undefined,
          rawStart,
          effectiveEndDate,
          { ownedOnly: true }
        );

        let preNetBalance = 0;
        if (rawStart) {
          // Brought-forward balance must be scoped to the same company as the
          // transactions above — otherwise it silently pulls in every other
          // company's history for this (globally shared) supplier record.
          const conditions = [
            `ve.supplier_id = $1`,
            // The supplier's own lines, as the balance engine attributes them (wave 13).
            higherPriorityTargetsAbsent("ve", "supplier_id"),
            `v.optional = false`,
            `v.deleted_at IS NULL`,
            `COALESCE(v.effective_date::date, v.voucher_date::date) < $2::date`,
          ];
          const params = [supplierId, rawStart];
          if (filterCompanyId) {
            conditions.push("v.company_id = $" + (params.length + 1));
            params.push(filterCompanyId);
          }
          const bfResult = await pool.query(
            `SELECT COALESCE(SUM(ve.debit_amount::numeric - ve.credit_amount::numeric), 0) AS net
           FROM voucher_entries ve
           JOIN vouchers v ON ve.voucher_id = v.id
           WHERE ${conditions.join(" AND ")}`,
            params
          );
          preNetBalance = toMoney(bfResult.rows[0]?.net).toNumber();
        }

        return statementResponse(transactions, {
          preNetBalance,
          asOfDate,
          startDate: rawStart ?? null,
          endDate: effectiveEndDate,
        });
      });
    } catch (error: unknown) {
      if (sendAgentStatementHistoryError(res, error)) return;
      sendHttpError(res, error);
    }
  });

  // Get transactions for a specific employee with optional date filtering
  app.get("/api/accounts/employee/:id/transactions", requireAuth, readAgentEmployeeTransactions);
  app.get(
    "/api/factory/agents/employee/:id/transactions",
    requireAuth,
    requireFactoryAgentStatementAccount,
    readAgentEmployeeTransactions
  );

  // Get transactions for a specific customer (maps customerBalances to voucher-entry format)
  app.get("/api/accounts/customer/:id/transactions", requireAuth, (req, res) =>
    handleGetAccountsCustomerIdTransactions(req, res)
  );
}
