// Extracted from ./accountTransactionRoutes.ts
import { runWithUserCompanies } from "../../services/security/addedCompanyScope";
import type { Request, Response } from "express";
import { sendHttpError } from "../../lib/httpHandlers";
import { toMoney } from "../../lib/money";
import { eq } from "drizzle-orm";
import { db, pool } from "../../db";
import { storage } from "../../storage";
import { authorizeCompanyIdParam } from "../helpers/supplierBalanceHelpers";
import { statementWindow } from "../helpers/statementWindow";
import { bankAccounts, employees, fixedAssets } from "@shared/schema";
import { statementResponse } from "./accountTransactionRoutesHelpers";
import { sendAgentStatementHistory, sendAgentStatementHistoryError } from "./sendAgentStatementHistory";

// Get transactions for a specific bank account with optional date filtering
const sendBankTransactions = async (req: Request, res: Response) => {
  try {
    const bankAccountId = parseInt(req.params.id);
    if (isNaN(bankAccountId)) {
      return res.status(400).json({ message: "Invalid bank account ID" });
    }

    // One end-date rule with the balance engine (wave 17 A, statementWindow.ts):
    // no endDate lists everything posted; future-dated lines are flagged.
    const { rawStart, effectiveEndDate, asOfDate } = statementWindow(req);

    // Load account to get authoritative company scope
    const [bankAccount] = await db.select().from(bankAccounts).where(eq(bankAccounts.id, bankAccountId));
    if (!bankAccount) return res.status(404).json({ message: "Bank account not found" });
    const companyId = bankAccount.companyId;

    // Authorize: confirm the logged-in user can access this company
    const authorizedCompanyId = await authorizeCompanyIdParam(req, companyId);
    if (authorizedCompanyId === null) {
      return res.status(403).json({ message: "No access to this account's company" });
    }

    return await sendAgentStatementHistory(req, res, companyId, "bank", bankAccountId, async () => {
      const transactions = await storage.getVoucherEntriesByBankAccount(
        bankAccountId,
        rawStart,
        effectiveEndDate,
        companyId
      );

      let preNetBalance = 0;
      if (rawStart) {
        const bfResult = await pool.query(
          `SELECT COALESCE(SUM(ve.debit_amount::numeric - ve.credit_amount::numeric), 0) AS net
           FROM voucher_entries ve
           JOIN vouchers v ON ve.voucher_id = v.id
           WHERE ve.bank_account_id = $1
             AND v.optional = false
             AND v.deleted_at IS NULL
             AND v.company_id = $2
             AND COALESCE(v.effective_date::date, v.voucher_date::date) < $3::date`,
          [bankAccountId, companyId, rawStart]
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
/** The account may belong to any of the user's companies; `sendBankTransactions` checks membership of its own one. */
export const readAgentBankTransactions = (req: Request, res: Response) =>
  runWithUserCompanies(req.session?.userId, () => sendBankTransactions(req, res));

// Get transactions for a specific fixed asset with optional date filtering
const sendAssetTransactions = async (req: Request, res: Response) => {
  try {
    const fixedAssetId = parseInt(req.params.id);
    if (isNaN(fixedAssetId)) {
      return res.status(400).json({ message: "Invalid fixed asset ID" });
    }

    // One end-date rule with the balance engine (wave 17 A, statementWindow.ts):
    // no endDate lists everything posted; future-dated lines are flagged.
    const { rawStart, effectiveEndDate, asOfDate } = statementWindow(req);

    // Load account to get authoritative company scope
    const [fixedAsset] = await db.select().from(fixedAssets).where(eq(fixedAssets.id, fixedAssetId));
    if (!fixedAsset) return res.status(404).json({ message: "Fixed asset not found" });
    const companyId = fixedAsset.companyId;

    // Authorize: confirm the logged-in user can access this company
    const authorizedCompanyId = await authorizeCompanyIdParam(req, companyId);
    if (authorizedCompanyId === null) {
      return res.status(403).json({ message: "No access to this account's company" });
    }

    return await sendAgentStatementHistory(req, res, companyId, "fixed-asset", fixedAssetId, async () => {
      const transactions = await storage.getVoucherEntriesByFixedAsset(
        fixedAssetId,
        rawStart,
        effectiveEndDate,
        companyId
      );

      let preNetBalance = 0;
      if (rawStart) {
        const bfResult = await pool.query(
          `SELECT COALESCE(SUM(ve.debit_amount::numeric - ve.credit_amount::numeric), 0) AS net
           FROM voucher_entries ve
           JOIN vouchers v ON ve.voucher_id = v.id
           WHERE ve.fixed_asset_id = $1
             AND v.optional = false
             AND v.deleted_at IS NULL
             AND v.company_id = $2
             AND COALESCE(v.effective_date::date, v.voucher_date::date) < $3::date`,
          [fixedAssetId, companyId, rawStart]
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
/** The account may belong to any of the user's companies; `sendAssetTransactions` checks membership of its own one. */
export const readAgentAssetTransactions = (req: Request, res: Response) =>
  runWithUserCompanies(req.session?.userId, () => sendAssetTransactions(req, res));

// Get transactions for a specific employee with optional date filtering
const sendEmployeeTransactions = async (req: Request, res: Response) => {
  try {
    const employeeId = parseInt(req.params.id);
    if (isNaN(employeeId)) {
      return res.status(400).json({ message: "Invalid employee ID" });
    }

    // One end-date rule with the balance engine (wave 17 A, statementWindow.ts):
    // no endDate lists everything posted; future-dated lines are flagged.
    const { rawStart, effectiveEndDate, asOfDate } = statementWindow(req);

    // Load employee to get authoritative company scope
    const [employee] = await db.select().from(employees).where(eq(employees.id, employeeId));
    if (!employee) return res.status(404).json({ message: "Employee not found" });
    const companyId = employee.companyId;

    // Authorize: confirm the logged-in user can access this company
    const authorizedCompanyId = await authorizeCompanyIdParam(req, companyId);
    if (authorizedCompanyId === null) {
      return res.status(403).json({ message: "No access to this account's company" });
    }

    return await sendAgentStatementHistory(req, res, companyId, "employee", employeeId, async () => {
      const transactions = await storage.getVoucherEntriesByEmployee(employeeId, companyId, rawStart, effectiveEndDate);

      let preNetBalance = 0;
      if (rawStart) {
        const bfResult = await pool.query(
          `SELECT COALESCE(SUM(ve.debit_amount::numeric - ve.credit_amount::numeric), 0) AS net
           FROM voucher_entries ve
           JOIN vouchers v ON ve.voucher_id = v.id
           WHERE ve.employee_id = $1
             AND v.optional = false
             AND v.deleted_at IS NULL
             AND v.company_id = $2
             AND COALESCE(v.effective_date::date, v.voucher_date::date) < $3::date`,
          [employeeId, companyId, rawStart]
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
/** The account may belong to any of the user's companies; `sendEmployeeTransactions` checks membership of its own one. */
export const readAgentEmployeeTransactions = (req: Request, res: Response) =>
  runWithUserCompanies(req.session?.userId, () => sendEmployeeTransactions(req, res));
