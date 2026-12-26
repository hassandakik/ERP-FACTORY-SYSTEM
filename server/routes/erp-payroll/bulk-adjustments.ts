import { sendNoCompanySelected } from "../../lib/noCompanySelected";
import {
  payrollPaymentRate,
  payrollPaymentLines,
  payrollPaymentMeta,
} from "../../services/payroll/payrollPaymentCurrency";
import { ZambiaVoucherRateError } from "../../services/accounting/zambia/zambiaVoucherRatePolicy";
import { attachUpdatedEmployeeBalances } from "./loadUpdatedEmployeeBalances";
import { bonusExpenseAccountIdentity } from "./payrollGroupExpenseHeads";
import { defined } from "@shared/defined";
/**
 * payrollRoutes: PayrollBulkAdjustment endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express } from "express";
import { getErrorMessage } from "../../lib/httpHandlers";
import { eq, and } from "drizzle-orm";
import { db } from "../../db";
import { storage } from "../../storage";
import { requireAuth, requireNonPOS } from "../../auth";
import { validateRequest } from "../../lib/validateRequest";
import { bulkBonusInput, bulkWithdrawInput } from "./payrollWriteSchemas";
import { postEmployeeVoucherTx } from "./postEmployeeBatch";
import {
  erpRequestSourceId,
  sessionPostingActor,
  type ErpVoucherLine,
} from "../../services/accounting/erp-voucher-posting/erpVoucherPosting";
import { bankAccounts, employeeGroupMembers, employeeGroups, type LedgerAccount } from "@shared/schema";
import { sumMoney, toMoney } from "../../lib/money";
import { postableAdjustments } from "./postableAdjustments";

type PostableAdjustment = Awaited<ReturnType<typeof postableAdjustments>>[number];
type PaymentRate = Awaited<ReturnType<typeof payrollPaymentRate>>;

/** Total withdrawn, in the payment currency when a rate applies, to cents. */
function withdrawalTotal(validWithdrawals: PostableAdjustment[], fxRate: PaymentRate): number {
  return sumMoney(validWithdrawals.map((w) => (fxRate ? w.amount.div(fxRate) : w.amount)))
    .toDecimalPlaces(2)
    .toNumber();
}

/** Per-employee withdrawal rows of the response, in the payment currency when a rate applies. */
function withdrawalResults(validWithdrawals: PostableAdjustment[], fxRate: PaymentRate) {
  return validWithdrawals.map((withdrawal) => ({
    employeeId: withdrawal.employee.id,
    name: `${withdrawal.employee.firstName} ${withdrawal.employee.lastName}`,
    amount: fxRate ? withdrawal.amount.div(fxRate).toDecimalPlaces(2).toNumber() : withdrawal.amount.toNumber(),
  }));
}

export function registerPayrollBulkAdjustmentRoutes(app: Express) {
  // Payroll - Bulk Employee Bonus Deposit
  app.post(
    "/api/payroll/bulk-bonus-employees",
    requireAuth,
    requireNonPOS,
    validateRequest(bulkBonusInput),
    async (req, res) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) {
          return sendNoCompanySelected(res);
        }

        const { bonuses, date, notes } = req.body;
        const hasBonusesProvided = () => !bonuses || !Array.isArray(bonuses) || bonuses.length === 0;
        if (hasBonusesProvided()) {
          return res.status(400).json({ message: "No bonuses provided" });
        }

        if (!date) {
          return res.status(400).json({ message: "Date is required" });
        }

        // Filter out empty/zero amounts and employees outside this company
        const validBonuses = await postableAdjustments(bonuses, companyId);

        if (validBonuses.length === 0) {
          return res.status(400).json({ message: "No valid bonus amounts provided" });
        }

        // Build group-membership lookup: employeeId → groupName
        const bonusGroupMemberships = await db
          .select({ employeeId: employeeGroupMembers.employeeId, groupName: employeeGroups.name })
          .from(employeeGroupMembers)
          .innerJoin(employeeGroups, eq(employeeGroupMembers.employeeGroupId, employeeGroups.id))
          .where(and(eq(employeeGroups.companyId, companyId), eq(employeeGroups.active, true)));
        const bonusEmpGroupMap = new Map<number, string>();
        for (const row of bonusGroupMemberships) {
          if (!bonusEmpGroupMap.has(row.employeeId)) bonusEmpGroupMap.set(row.employeeId, row.groupName);
        }

        // Calculate total amount
        const totalAmount = sumMoney(validBonuses.map((b) => b.amount)).toNumber();

        // One voucher for all bonuses (number allocated by the central engine).
        const requestSourceId = erpRequestSourceId(req);

        // Group bonuses by worker group and create one debit entry per group
        const bonusByGroup = new Map<string, ReturnType<typeof toMoney>>();
        for (const b of validBonuses) {
          const grp = (bonusEmpGroupMap.get(b.employee.id) || "").trim() || "__default__";
          bonusByGroup.set(grp, (bonusByGroup.get(grp) ?? toMoney(0)).plus(b.amount));
        }
        const freshAccounts = await storage.getAllLedgerAccounts(companyId);
        const bonusGroupDebits: ErpVoucherLine[] = [];
        for (const [grp, grpTotal] of bonusByGroup) {
          const isDefault = grp === "__default__";
          const { code: bonusCode, name: bonusName } = bonusExpenseAccountIdentity(grp);
          let bonusAccount = freshAccounts.find((a) => a.code === bonusCode);
          if (!bonusAccount) {
            bonusAccount = await storage.createLedgerAccount({
              companyId,
              code: bonusCode,
              name: bonusName,
              accountType: "Indirect Expense",
              openingBalance: "0",
              active: true,
            });
          }
          const resolveNarration = () =>
            isDefault ? `Bulk bonus deposit - ${validBonuses.length} employees` : `Bonus expense - ${grp}`;
          bonusGroupDebits.push({
            ledgerAccountId: bonusAccount.id,
            debit: grpTotal,
            narration: resolveNarration(),
          });
        }
        // Voucher header and every entry commit together (balanced-voucher trigger).
        const { voucher, results } = await db.transaction(async (tx) => {
          // Credit each employee (employeeId on the line, no separate ledger account).
          const results = validBonuses.map((bonus) => ({
            employeeId: bonus.employee.id,
            name: `${bonus.employee.firstName} ${bonus.employee.lastName}`,
            amount: bonus.amount.toNumber(),
          }));
          const { voucher } = await postEmployeeVoucherTx(tx, {
            companyId,
            voucherType: "Journal",
            voucherDate: date,
            description: notes || `Bulk bonus deposit for ${validBonuses.length} employees`,
            lines: [
              ...bonusGroupDebits,
              ...validBonuses.map((bonus) => ({
                employeeId: bonus.employee.id,
                credit: bonus.amount,
                narration: `Bonus for ${bonus.employee.firstName} ${bonus.employee.lastName}`,
              })),
            ],
            source: { type: "employee-bonus-bulk", id: requestSourceId },
            actor: sessionPostingActor(req, "Bulk bonus deposit"),
          });
          return { voucher, results };
        });

        // Get updated balances for all employees
        const updatedBonusResults = await attachUpdatedEmployeeBalances(companyId, results);

        res.json({
          voucher,
          bonuses: updatedBonusResults,
          totalAmount,
        });
      } catch (error: unknown) {
        res.status(500).json({ message: getErrorMessage(error) });
      }
    }
  );

  // Payroll - Bulk Employee Withdrawal
  app.post(
    "/api/payroll/bulk-withdraw-employees",
    requireAuth,
    requireNonPOS,
    validateRequest(bulkWithdrawInput),
    async (req, res) => {
      try {
        const companyId = req.session.currentCompanyId;
        if (!companyId) {
          return sendNoCompanySelected(res);
        }

        const { withdrawals, date, notes, paymentAccountType, paymentAccountId } = req.body;
        const hasWithdrawalsProvided = () => !withdrawals || !Array.isArray(withdrawals) || withdrawals.length === 0;
        if (hasWithdrawalsProvided()) {
          return res.status(400).json({ message: "No withdrawals provided" });
        }
        const hasAccountAreRequired = () => !date || !paymentAccountType || !paymentAccountId;
        if (hasAccountAreRequired()) {
          return res.status(400).json({ message: "Date, account type, and account are required" });
        }

        const fxRate = await payrollPaymentRate(companyId, date, req.body.currency, req.body.exchangeRate);

        // Filter out empty/zero amounts and validate
        const validWithdrawals = await postableAdjustments(withdrawals, companyId);

        if (validWithdrawals.length === 0) {
          return res.status(400).json({ message: "No valid withdrawal amounts provided" });
        }

        // Calculate total amount
        const totalAmount = withdrawalTotal(validWithdrawals, fxRate);

        // Get payment account (bank or cash)
        let paymentAccount;
        if (paymentAccountType === "bank") {
          [paymentAccount] = await db
            .select()
            .from(bankAccounts)
            .where(and(eq(bankAccounts.id, parseInt(paymentAccountId)), eq(bankAccounts.companyId, companyId)));
        } else {
          const allAccounts = await storage.getAllLedgerAccounts(companyId);
          paymentAccount = allAccounts.find((a) => a.id === parseInt(paymentAccountId));
        }

        if (!paymentAccount) {
          return res.status(404).json({ message: "Payment account not found" });
        }

        // Create single voucher for all withdrawals
        // Resolve the payment ledger account before posting so a 404 never leaves
        // an empty voucher header behind.
        const paymentAccountId_num = parseInt(paymentAccountId);
        const allAccounts = await storage.getAllLedgerAccounts(companyId);
        let paymentLedgerAccount: LedgerAccount | undefined;
        const hasLedgerAccountBankFound = () => paymentAccountType === "bank" && !fxRate;
        if (hasLedgerAccountBankFound()) {
          // For bank accounts, find the corresponding ledger account
          // Ledger rows carry no bankAccountId column, so this predicate never matches and the
          // bank branch answers 404. Preserved as-is; wiring the bank-to-ledger link is a
          // behaviour change for a separate fix.
          paymentLedgerAccount = allAccounts.find(
            (a: LedgerAccount & { bankAccountId?: unknown }) => a.bankAccountId === paymentAccountId_num
          );
          if (!paymentLedgerAccount) {
            return res.status(404).json({ message: "Ledger account for bank account not found" });
          }
        } else if (paymentAccountType !== "bank") {
          // For cash accounts (ledger accounts), find directly
          paymentLedgerAccount = allAccounts.find((a) => a.id === paymentAccountId_num);
          if (!paymentLedgerAccount) {
            return res.status(404).json({ message: "Cash account not found" });
          }
        }

        const requestSourceId = erpRequestSourceId(req);
        const { voucher, results } = await db.transaction(async (tx) => {
          // Cr the payment account (cash going out), Dr each employee.
          const results = withdrawalResults(validWithdrawals, fxRate);
          const { voucher } = await postEmployeeVoucherTx(tx, {
            companyId,
            voucherType: "Journal",
            voucherDate: date,
            description: notes || `Bulk withdrawal for ${validWithdrawals.length} employees`,
            ...payrollPaymentMeta(fxRate),
            lines: payrollPaymentLines(
              [
                {
                  ...(fxRate && paymentAccountType === "bank"
                    ? { bankAccountId: paymentAccountId_num }
                    : { ledgerAccountId: defined(paymentLedgerAccount, "payment ledger account").id }),
                  credit: sumMoney(validWithdrawals.map((w) => w.amount)),
                  narration: `Bulk withdrawal - ${validWithdrawals.length} employees`,
                },
                ...validWithdrawals.map((withdrawal) => ({
                  employeeId: withdrawal.employee.id,
                  debit: withdrawal.amount,
                  narration: `Withdrawal for ${withdrawal.employee.firstName} ${withdrawal.employee.lastName}`,
                })),
              ],
              fxRate,
              "native"
            ),
            source: { type: "employee-withdrawal-bulk", id: requestSourceId },
            actor: sessionPostingActor(req, "Bulk withdrawal"),
          });
          return { voucher, results };
        });

        // Get updated balances for all employees
        const updatedWithdrawResults = await attachUpdatedEmployeeBalances(companyId, results);
        res.json({
          voucher,
          withdrawals: updatedWithdrawResults,
          totalAmount,
        });
      } catch (error: unknown) {
        const resolveInstanceofZambiaVoucherRate = () => (error instanceof ZambiaVoucherRateError ? 409 : 500);
        res.status(resolveInstanceofZambiaVoucherRate()).json({ message: getErrorMessage(error) });
      }
    }
  );
}
