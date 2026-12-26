import { sendNoCompanySelected } from "../../lib/noCompanySelected";
import {
  payrollPaymentRate,
  payrollPaymentLines,
  payrollPaymentMeta,
} from "../../services/payroll/payrollPaymentCurrency";
import { getExchangeRateForDate } from "../../storage/accounting/exchange-rates";
import { ZambiaVoucherRateError } from "../../services/accounting/zambia/zambiaVoucherRatePolicy";
/**
 * payrollRoutes: PayrollWorkerPayment endpoints.
 *
 * Registered by ./index.ts in the original order; Express resolves
 * first-match, so that order is behaviour.
 */
import type { Express } from "express";
import { getErrorMessage } from "../../lib/httpHandlers";
import { eq, and, inArray } from "drizzle-orm";
import { db, type DbTransaction } from "../../db";
import {
  erpRequestSourceId,
  pairLines,
  postErpVoucherTx,
  sessionPostingActor,
  type ErpVoucherLine,
} from "../../services/accounting/erp-voucher-posting/erpVoucherPosting";
import { requireAuth, requireNonPOS } from "../../auth";
import { validateRequest } from "../../lib/validateRequest";
import { bulkPayWorkersInput, payWorkerInput } from "./payrollWriteSchemas";
import { salaryExpenseAccountIdentity } from "./payrollGroupExpenseHeads";
import { applyPaymentCurrency } from "./workerPaymentCurrency";
import type Decimal from "decimal.js";
import { MoneyDecimal, moneyString, parseMoneyInput, sumMoney } from "../../lib/money";
import { bankAccounts, employeeGroupMembers, employeeGroups, employees, ledgerAccounts } from "@shared/schema";

/**
 * Finds or creates a salary expense account inside the posting transaction, so
 * a failed payment leaves no account behind and two concurrent payments cannot
 * create it twice (unique (company_id, code)).
 */
async function salaryExpenseAccountTx(
  tx: DbTransaction,
  companyId: number,
  code: string,
  name: string
): Promise<number> {
  await tx
    .insert(ledgerAccounts)
    .values({ companyId, code, name, accountType: "Expense", openingBalance: "0", active: true })
    .onConflictDoNothing();
  const [account] = await tx
    .select({ id: ledgerAccounts.id })
    .from(ledgerAccounts)
    .where(and(eq(ledgerAccounts.companyId, companyId), eq(ledgerAccounts.code, code)))
    .limit(1);
  return account.id;
}

export function registerPayrollWorkerPaymentRoutes(app: Express) {
  // Payroll - Worker Direct Payment
  app.post("/api/payroll/pay-worker", requireAuth, requireNonPOS, validateRequest(payWorkerInput), async (req, res) => {
    try {
      if (!req.session.currentCompanyId) {
        return sendNoCompanySelected(res);
      }

      const { employeeId, amount, bankAccountId, date, notes } = req.body;

      if (!employeeId || !amount || !bankAccountId || !date) {
        return res.status(400).json({
          message: "Employee, amount, bank account, and date are required",
        });
      }

      // At cents first (main #2113): an amount that rounds to 0.00 is refused rather than posted as zero.
      const parsedAmount = parseMoneyInput(amount)?.toDecimalPlaces(2) ?? null;
      if (!parsedAmount || parsedAmount.lte(0)) {
        return res.status(400).json({ message: "Amount must be a positive number" });
      }
      const paymentAmount = moneyString(parsedAmount);
      const companyId = req.session.currentCompanyId;
      const fxRate = await payrollPaymentRate(companyId, date, req.body.currency, req.body.exchangeRate);

      // Get employee/worker (of this company only)
      const [employee] = await db
        .select()
        .from(employees)
        .where(and(eq(employees.id, employeeId), eq(employees.companyId, companyId)));
      if (!employee) {
        return res.status(404).json({ message: "Worker not found" });
      }

      // The credited bank account must belong to this company.
      const [bank] = await db
        .select({ id: bankAccounts.id })
        .from(bankAccounts)
        .where(and(eq(bankAccounts.id, Number(bankAccountId)), eq(bankAccounts.companyId, companyId)));
      if (!bank) return res.status(404).json({ message: "Payment account not found" });

      // Dr Salary Expense / Cr bank, posted together or not at all.
      const requestSourceId = erpRequestSourceId(req);
      const voucher = await db.transaction(async (tx) => {
        const salaryExpenseAccountId = await salaryExpenseAccountTx(tx, companyId, "SALARY_EXPENSE", "Salary Expense");
        const { voucher: created } = await postErpVoucherTx(tx, {
          companyId,
          voucherType: "Payment",
          voucherDate: date,
          description: notes || `Salary payment for ${employee.firstName} ${employee.lastName}`,
          ...payrollPaymentMeta(fxRate),
          lines: payrollPaymentLines(
            pairLines(
              { ledgerAccountId: salaryExpenseAccountId },
              { bankAccountId: Number(bankAccountId) },
              paymentAmount,
              "Salary payment"
            ),
            fxRate,
            "native"
          ),
          source: { type: "worker-salary-payment", id: `${employee.id}:${requestSourceId}` },
          actor: sessionPostingActor(req, "Salary payment"),
        });
        return created;
      });

      res.json({
        voucher,
        employee,
      });
    } catch (error: unknown) {
      res.status(error instanceof ZambiaVoucherRateError ? 409 : 500).json({ message: getErrorMessage(error) });
    }
  });

  // Payroll - Bulk Worker Payment
  app.post(
    "/api/payroll/bulk-pay-workers",
    requireAuth,
    requireNonPOS,
    validateRequest(bulkPayWorkersInput),
    async (req, res) => {
      try {
        if (!req.session.currentCompanyId) {
          return sendNoCompanySelected(res);
        }
        const { payments, paymentAccountType, paymentAccountId, bankAccountId, date, notes } = req.body;
        // Support both old (bankAccountId) and new (paymentAccountType/paymentAccountId) parameters
        const resolveAccountType = () => paymentAccountType || "bank";
        const accountType = resolveAccountType();
        const resolveAccountId = () => paymentAccountId || bankAccountId;
        const accountId = resolveAccountId();
        const hasPaymentsProvided = () => !payments || !Array.isArray(payments) || payments.length === 0;
        if (hasPaymentsProvided()) {
          return res.status(400).json({ message: "No payments provided" });
        }
        const hasPaymentAccountAreRequired = () => !accountId || !date;
        if (hasPaymentAccountAreRequired()) {
          return res.status(400).json({ message: "Payment account and date are required" });
        }
        // Validate all payment amounts (exact cents, as the voucher stores them)
        const parsedPayments: { employeeId: number; amount: Decimal; useNativeSalary: boolean }[] = [];
        for (const payment of payments) {
          const parsed = parseMoneyInput(payment.amount);
          const hasAllPaymentAmountsMust = () => !parsed || parsed.lte(0);
          if (hasAllPaymentAmountsMust()) {
            return res.status(400).json({
              message: "All payment amounts must be positive numbers",
            });
          }
          parsedPayments.push({
            employeeId: Number(payment.employeeId),
            amount: new MoneyDecimal(moneyString(parsed)),
            useNativeSalary: payment.useNativeSalary === true,
          });
        }
        const companyId = req.session.currentCompanyId;
        const fxRate = await payrollPaymentRate(companyId, date, req.body.currency, req.body.exchangeRate);

        // Every worker paid must belong to this company.
        const employeeIds = [...new Set(parsedPayments.map((payment) => payment.employeeId))];
        const ownEmployees = await db
          .select({ id: employees.id, monthlySalaryZmw: employees.monthlySalaryZmw })
          .from(employees)
          .where(and(eq(employees.companyId, companyId), inArray(employees.id, employeeIds)));
        if (ownEmployees.length !== employeeIds.length) {
          return res.status(404).json({ message: "Worker not found" });
        }

        // Resolve contractual native salaries from the server master, not rounded UI USD.
        const usesNative = parsedPayments.some((p) => p.useNativeSalary);
        const salaryRate =
          fxRate ?? (usesNative ? (await getExchangeRateForDate(companyId, "USD", "ZMW", date))?.rate : null);
        validateSalaryRate(usesNative, salaryRate);
        const nativeInput = usesNativeInput(fxRate, usesNative);
        applyPaymentCurrency({ parsedPayments, ownEmployees, nativeInput, salaryRate, fxRate });

        // The credited cash or bank account must belong to this company.
        const creditAccountId = parseInt(accountId);
        if (accountType === "cash") {
          const [cash] = await db
            .select({ id: ledgerAccounts.id })
            .from(ledgerAccounts)
            .where(and(eq(ledgerAccounts.id, creditAccountId), eq(ledgerAccounts.companyId, companyId)));
          if (!cash) return res.status(404).json({ message: "Cash account not found" });
        } else {
          const [bank] = await db
            .select({ id: bankAccounts.id })
            .from(bankAccounts)
            .where(and(eq(bankAccounts.id, creditAccountId), eq(bankAccounts.companyId, companyId)));
          if (!bank) return res.status(404).json({ message: "Payment account not found" });
        }

        // Build group-membership lookup: employeeId → groupName
        const bulkPayGroupMemberships = await db
          .select({ employeeId: employeeGroupMembers.employeeId, groupName: employeeGroups.name })
          .from(employeeGroupMembers)
          .innerJoin(employeeGroups, eq(employeeGroupMembers.employeeGroupId, employeeGroups.id))
          .where(and(eq(employeeGroups.companyId, companyId), eq(employeeGroups.active, true)));
        const bulkPayEmpGroupMap = new Map<number, string>();
        collectPayGroups(bulkPayGroupMemberships, bulkPayEmpGroupMap);

        // One debit per employee group; the credit is their exact sum, so the
        // voucher balances to the cent (float sums rounded separately could not).
        const bulkPayByGroup = new Map<string, Decimal>();
        groupPayments(parsedPayments, bulkPayEmpGroupMap, bulkPayByGroup);
        const totalAmount = sumMoney([...bulkPayByGroup.values()]);

        const requestSourceId = erpRequestSourceId(req);
        const voucher = await db.transaction(async (tx) => {
          const lines: ErpVoucherLine[] = [];
          for (const [grp, grpTotal] of bulkPayByGroup) {
            const isDefault = grp === "__default__";
            const { code: expCode, name: expName } = salaryExpenseAccountIdentity(grp);
            const expAccountId = await salaryExpenseAccountTx(tx, companyId, expCode, expName);
            lines.push({
              ledgerAccountId: expAccountId,
              debit: grpTotal,
              narration: isDefault ? `Bulk salary payment - ${payments.length} workers` : `Salary expense - ${grp}`,
            });
          }
          // Credit entry for the bank/cash account
          lines.push({
            credit: totalAmount,
            narration: `Bulk salary payment - ${payments.length} workers`,
            ...(accountType === "cash" ? { ledgerAccountId: creditAccountId } : { bankAccountId: creditAccountId }),
          });
          const { voucher: created } = await postErpVoucherTx(tx, {
            companyId,
            voucherType: "Payment",
            voucherDate: date,
            description: notes || `Bulk salary payment for ${payments.length} workers`,
            ...payrollPaymentMeta(fxRate),
            lines: payrollPaymentLines(lines, fxRate, nativeInput ? "native" : "usd"),
            source: { type: "worker-salary-payment-bulk", id: requestSourceId },
            actor: sessionPostingActor(req, "Bulk salary payment"),
          });
          return created;
        });
        res.json({
          voucher,
          paymentsProcessed: payments.length,
          totalAmount: moneyString(totalAmount),
        });
      } catch (error: unknown) {
        const resolveInstanceofZambiaVoucherRate = () => (error instanceof ZambiaVoucherRateError ? 409 : 500);
        res.status(resolveInstanceofZambiaVoucherRate()).json({ message: getErrorMessage(error) });
      }
    }
  );
}

function validateSalaryRate(usesNative: boolean, salaryRate: string | null | undefined) {
  if (usesNative && (!salaryRate || !new MoneyDecimal(salaryRate).isFinite() || new MoneyDecimal(salaryRate).lte(0)))
    throw new ZambiaVoucherRateError("Approved salary exchange rate unavailable for payment date.");
}

function groupPayments(
  parsedPayments: { employeeId: number; amount: Decimal; useNativeSalary: boolean }[],
  bulkPayEmpGroupMap: Map<number, string>,
  bulkPayByGroup: Map<string, Decimal>
) {
  for (const p of parsedPayments) {
    const grp = (bulkPayEmpGroupMap.get(p.employeeId) || "").trim() || "__default__";
    bulkPayByGroup.set(grp, (bulkPayByGroup.get(grp) ?? new MoneyDecimal(0)).plus(p.amount));
  }
}

function usesNativeInput(fxRate: string | null, usesNative: boolean) {
  return !!fxRate && usesNative;
}

function collectPayGroups(
  bulkPayGroupMemberships: { employeeId: number; groupName: string }[],
  bulkPayEmpGroupMap: Map<number, string>
) {
  for (const row of bulkPayGroupMemberships) {
    if (!bulkPayEmpGroupMap.has(row.employeeId)) bulkPayEmpGroupMap.set(row.employeeId, row.groupName);
  }
}
