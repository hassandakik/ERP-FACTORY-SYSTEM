/**
 * Paying people: ERP salary payments, deposits, bonuses and withdrawals in USD
 * and in kwacha, and the Factory's employees, worker advances, repayments and
 * deductions, with what each one posts and what it refuses.
 */
import { describe, expect, it } from "vitest";

import { ledger } from "./helpers/dispatchFlowFixture";
import { rowInserter } from "./helpers/insertRow";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { expectReplies, MISSING_ID, ok, type Reply } from "./helpers/routeReplies";

const date = "2026-05-10";

async function payrollWorld(w: FactoryWorld) {
  const insert = rowInserter(w.one);
  const cash = await ledger(w, "1001", "Cash");
  const bank = await insert("bank_accounts", {
    company_id: w.companyId,
    code: `${w.tag}B`,
    name: "Main bank",
    account_number: "1",
    bank_name: "Bank",
  });
  const employee = (code: string, salaryZmw: string | null = null) =>
    insert("employees", {
      company_id: w.companyId,
      code: `${w.tag}${code}`,
      first_name: code,
      last_name: "Banda",
      join_date: "2025-01-01",
      employee_type: "Worker",
      monthly_salary_zmw: salaryZmw,
    });
  const ann = await employee("Ann", "2500");
  const ben = await employee("Ben");
  const group = await insert("employee_groups", { company_id: w.companyId, name: "Sorters" });
  const second = await insert("employee_groups", { company_id: w.companyId, name: "Loaders" });
  for (const id of [group, second]) await insert("employee_group_members", { employee_group_id: id, employee_id: ann });
  const lines = (voucherId: number) =>
    w.q(
      `SELECT COALESCE(l.name, b.name, e.first_name) AS who, ve.debit_amount::float8 AS dr, ve.credit_amount::float8 AS cr
         FROM voucher_entries ve
         LEFT JOIN ledger_accounts l ON l.id = ve.ledger_account_id
         LEFT JOIN bank_accounts b ON b.id = ve.bank_account_id
         LEFT JOIN employees e ON e.id = ve.employee_id
        WHERE ve.voucher_id = $1 ORDER BY ve.debit_amount DESC, who`,
      [voucherId]
    );
  const balance = async (id: number) =>
    Number((await w.q<{ b: string }>(`SELECT current_balance AS b FROM employees WHERE id = $1`, [id]))[0].b);
  return { insert, cash, bank, ann, ben, lines, balance };
}

const post = (path: string, body: object, status: number, message?: string): Reply => [
  "post",
  `/api/payroll/${path}`,
  body,
  status,
  message,
];

describe("ERP payroll payments", () => {
  it("post each group's expense against the bank, cash or the employee's own balance", () =>
    withFactoryWorld(
      async (w) => {
        const { cash, bank, ann, ben, lines, balance } = await payrollWorld(w);
        const both = [
          { employeeId: ann, amount: "100" },
          { employeeId: ben, amount: "50.50" },
        ];
        const paid = await ok(w, "post", "/api/payroll/bulk-pay-workers", {
          payments: both,
          paymentAccountType: "cash",
          paymentAccountId: cash,
          date,
        });
        expect(paid).toMatchObject({ paymentsProcessed: 2, totalAmount: "150.50" });
        const salary = [
          { who: "Salary Expense - Sorters", dr: 100, cr: 0 },
          { who: "Salary Expense", dr: 50.5, cr: 0 },
        ];
        expect(await lines(paid.voucher.id)).toEqual([...salary, { who: `${w.tag}1001`, dr: 0, cr: 150.5 }]);
        const byBank = await ok(w, "post", "/api/payroll/bulk-pay-workers", {
          payments: both,
          bankAccountId: bank,
          date,
        });
        expect(await lines(byBank.voucher.id)).toEqual([...salary, { who: "Main bank", dr: 0, cr: 150.5 }]);

        const single = await ok(w, "post", "/api/payroll/pay-worker", {
          employeeId: ben,
          amount: "10",
          bankAccountId: bank,
          date,
          notes: "Extra shift",
        });
        expect(single.voucher.description).toBe("Extra shift");

        const deposit = await ok(w, "post", "/api/payroll/bulk-deposit-employees", { deposits: both, date });
        expect(await lines(deposit.voucher.id)).toEqual([
          ...salary,
          { who: "Ann", dr: 0, cr: 100 },
          { who: "Ben", dr: 0, cr: 50.5 },
        ]);
        const bonus = await ok(w, "post", "/api/payroll/bulk-bonus-employees", {
          bonuses: [...both, { employeeId: ben, amount: "0" }],
          date,
        });
        expect((await lines(bonus.voucher.id))[0]).toEqual({ who: "Bonus Expense - Sorters", dr: 100, cr: 0 });
        await ok(w, "post", "/api/payroll/bonus-employee", { employeeId: ann, amount: 5, date });
        await ok(w, "post", "/api/payroll/deposit-employee", { employeeId: ann, amount: 5, date });
        expect([await balance(ann), await balance(ben)]).toEqual([210, 101]);

        const withdrawal = { withdrawals: both, date, paymentAccountType: "cash", paymentAccountId: cash };
        const drawn = await ok(w, "post", "/api/payroll/bulk-withdraw-employees", withdrawal);
        expect(drawn.totalAmount).toBe(150.5);
        const once = { employeeId: ann, amount: "10", paymentAccountType: "cash", paymentAccountId: cash, date };
        const request = { ...once, clientRequestId: `${w.tag}-req-1` };
        const first = await ok(w, "post", "/api/payroll/withdraw-employee", request);
        const again = await ok(w, "post", "/api/payroll/withdraw-employee", request);
        expect(again.voucher.id).toBe(first.voucher.id);
        await ok(w, "post", "/api/payroll/withdraw-employee", {
          employeeId: ann,
          amount: 1,
          bankAccountId: bank,
          date,
        });
        expect([await balance(ann), await balance(ben)]).toEqual([99, 50.5]);
        const fromBank = await ok(w, "post", "/api/payroll/bulk-withdraw-employees", {
          withdrawals: [
            { employeeId: ann, amount: 2 },
            { employeeId: ben, amount: 3.5 },
          ],
          date,
          paymentAccountType: "bank",
          paymentAccountId: bank,
        });
        expect(
          await w.q(
            `SELECT bank_account_id AS bank, credit_amount::float AS credit FROM voucher_entries
              WHERE voucher_id = $1 AND credit_amount > 0`,
            [fromBank.voucher.id]
          )
        ).toEqual([{ bank, credit: 5.5 }]);
        expect([await balance(ann), await balance(ben)]).toEqual([97, 47]);
      },
      { companyType: "erp" }
    ));

  it("refuse missing details, zero amounts and accounts or people of another company", () =>
    withFactoryWorld(
      async (w) => {
        const { cash, bank, ann } = await payrollWorld(w);
        const rows = (amount: string, employeeId = ann) => [{ employeeId, amount }];
        const cashSide = { paymentAccountType: "cash", paymentAccountId: cash };
        const none = MISSING_ID;
        await expectReplies(w, [
          post("bulk-bonus-employees", { bonuses: [], date }, 400, "No bonuses provided"),
          post("bulk-bonus-employees", { bonuses: rows("5") }, 400, "Date is required"),
          post("bulk-bonus-employees", { bonuses: rows("0"), date }, 400, "No valid bonus amounts provided"),
          post("bulk-bonus-employees", { bonuses: rows("5", none), date }, 400, "No valid bonus amounts provided"),
          post("bulk-withdraw-employees", { withdrawals: [], date }, 400, "No withdrawals provided"),
          post("bulk-withdraw-employees", { withdrawals: rows("5"), date }, 400, "Date, account type, and account"),
          post("bulk-withdraw-employees", { ...cashSide, withdrawals: rows("0"), date }, 400, "No valid withdrawal"),
          post(
            "bulk-withdraw-employees",
            { withdrawals: rows("5"), date, paymentAccountType: "bank", paymentAccountId: none },
            404,
            "Payment account not found"
          ),
          post(
            "bulk-withdraw-employees",
            { withdrawals: rows("5"), date, paymentAccountType: "cash", paymentAccountId: none },
            404,
            "Payment account not found"
          ),
          post("bulk-deposit-employees", { deposits: [], date }, 400, "No deposits provided"),
          post("bulk-deposit-employees", { deposits: rows("5") }, 400, "Date is required"),
          post("bulk-deposit-employees", { deposits: rows("-1"), date }, 400, "must be positive numbers"),
          post("bulk-deposit-employees", { deposits: rows("5", none), date }, 400, "No deposits provided"),
          post("bulk-pay-workers", { payments: [], date }, 400, "No payments provided"),
          post("bulk-pay-workers", { payments: rows("5"), date }, 400, "Payment account and date are required"),
          post("bulk-pay-workers", { ...cashSide, payments: rows("x"), date }, 400, "must be positive numbers"),
          post("bulk-pay-workers", { ...cashSide, payments: rows("5", none), date }, 404, "Worker not found"),
          post(
            "bulk-pay-workers",
            { payments: rows("5"), bankAccountId: none, date },
            404,
            "Payment account not found"
          ),
          post(
            "bulk-pay-workers",
            { payments: rows("5"), paymentAccountType: "cash", paymentAccountId: none, date },
            404,
            "Cash account not found"
          ),
          post(
            "bulk-pay-workers",
            { ...cashSide, date, payments: [{ employeeId: ann, amount: "5", useNativeSalary: true }] },
            409,
            "rate unavailable"
          ),
          post("pay-worker", { employeeId: ann, amount: "0.001", bankAccountId: bank, date }, 400, "positive number"),
          post(
            "pay-worker",
            { employeeId: ann, amount: "5", bankAccountId: none, date },
            404,
            "Payment account not found"
          ),
          post("pay-worker", { employeeId: none, amount: "5", bankAccountId: bank, date }, 404, "Worker not found"),
          post("withdraw-employee", { employeeId: ann, amount: "0.001", ...cashSide, date }, 400, "positive number"),
          post(
            "withdraw-employee",
            { employeeId: ann, amount: "5", bankAccountId: none, date },
            404,
            "Payment account"
          ),
          post("deposit-employee", { employeeId: ann, amount: "abc", date }, 400, "positive number"),
          post("deposit-employee", { employeeId: none, amount: "5", date }, 404, "Employee not found"),
          post("bonus-employee", { employeeId: none, amount: "5", date }, 404, "Employee not found"),
          ...["bulk-pay-workers", "bulk-withdraw-employees", "pay-worker", "withdraw-employee"].map((path) =>
            post(
              path,
              {
                ...(path === "bulk-pay-workers" ? { payments: rows("5"), ...cashSide } : {}),
                ...(path === "bulk-withdraw-employees" ? { withdrawals: rows("5"), ...cashSide } : {}),
                ...(path === "pay-worker" ? { employeeId: ann, amount: "5", bankAccountId: bank } : {}),
                ...(path === "withdraw-employee" ? { employeeId: ann, amount: "5", ...cashSide } : {}),
                date,
                currency: "ZMW",
                exchangeRate: "25",
              },
              409,
              "USD base / ZMW display"
            )
          ),
        ]);
        expect(await w.q(`SELECT id FROM vouchers WHERE company_id = $1`, [w.companyId])).toEqual([]);
      },
      { companyType: "erp" }
    ));

  it("settle kwacha salaries at the approved rate of the payment date", () =>
    withFactoryWorld(
      async (w) => {
        const { insert, cash, bank, ann, ben, lines, balance } = await payrollWorld(w);
        await w.q(`UPDATE companies SET display_currency = 'ZMW' WHERE id = $1`, [w.companyId]);
        await insert("exchange_rates", {
          company_id: w.companyId,
          from_currency: "USD",
          to_currency: "ZMW",
          rate: "25",
          effective_date: "2026-05-01",
        });
        const fx = { currency: "ZMW", exchangeRate: "25", date };
        const native = await ok(w, "post", "/api/payroll/bulk-pay-workers", {
          ...fx,
          bankAccountId: bank,
          payments: [
            { employeeId: ann, amount: "1", useNativeSalary: true },
            { employeeId: ben, amount: "10" },
          ],
        });
        expect(await lines(native.voucher.id)).toEqual([
          { who: "Salary Expense - Sorters", dr: 100, cr: 0 },
          { who: "Salary Expense", dr: 10, cr: 0 },
          { who: "Main bank", dr: 0, cr: 110 },
        ]);
        const usd = await ok(w, "post", "/api/payroll/bulk-pay-workers", {
          date,
          bankAccountId: bank,
          payments: [{ employeeId: ann, amount: "1", useNativeSalary: true }],
        });
        expect(usd.totalAmount).toBe("100.00");
        await expectReplies(w, [
          post(
            "bulk-pay-workers",
            { ...fx, bankAccountId: bank, payments: [{ employeeId: ben, amount: "1", useNativeSalary: true }] },
            409,
            "Native salary changed"
          ),
        ]);
        const drawn = await ok(w, "post", "/api/payroll/bulk-withdraw-employees", {
          ...fx,
          withdrawals: [{ employeeId: ann, amount: "500" }],
          paymentAccountType: "bank",
          paymentAccountId: bank,
        });
        expect(drawn.totalAmount).toBe(20);
        await ok(w, "post", "/api/payroll/withdraw-employee", {
          ...fx,
          employeeId: ann,
          amount: "250",
          paymentAccountType: "cash",
          paymentAccountId: cash,
        });
        expect(await balance(ann)).toBe(-30);
      },
      { companyType: "erp" }
    ));
});
