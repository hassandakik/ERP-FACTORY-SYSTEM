/**
 * The Factory's own people: employee records and bulk payroll, and the workers'
 * advances, repayments, reversals, deductions and bonuses, with the vouchers
 * and balances each leaves behind and what each refuses.
 */
import { describe, expect, it } from "vitest";

import { ledger } from "./helpers/dispatchFlowFixture";
import { rowInserter } from "./helpers/insertRow";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { expectReplies, MISSING_ID, ok } from "./helpers/routeReplies";

const base = "/api/factory";

const activeVouchers = async (w: FactoryWorld, like: string) =>
  (
    await w.q<{ n: string }>(
      `SELECT count(*) AS n FROM vouchers WHERE company_id = $1 AND deleted_at IS NULL AND voucher_number LIKE $2`,
      [w.companyId, like]
    )
  ).map((row) => Number(row.n))[0];

describe("factory employees", () => {
  it("get a code of their own, keep it unique and are edited field by field", () =>
    withFactoryWorld(async (w) => {
      const url = `${base}/employees`;
      const person = { firstName: " Mary ", lastName: "Phiri", joinDate: "2026-01-05" };
      const mary = await ok(w, "post", url, person, 201);
      expect(mary).toMatchObject({ code: "MARPHI", firstName: "Mary", phone: null, department: null, active: true });
      expect((await ok(w, "post", url, person, 201)).code).toBe("MARPHI1");
      const own = { ...person, code: "M9", phone: "099", department: "Press", monthlySalary: 300, active: false };
      expect(await ok(w, "post", url, own, 201)).toMatchObject({
        monthlySalary: "300.00",
        active: false,
        phone: "099",
      });
      await expectReplies(w, [
        ["post", url, own, 400, "Employee code already exists"],
        ["post", url, { firstName: "", lastName: "X", joinDate: "2026-01-05" }, 400],
        ["post", url, { firstName: "A", lastName: "X", joinDate: "" }, 400, "Join date is required"],
        ["patch", `${url}/${mary.id}`, {}, 400, "No fields to update"],
        ["patch", `${url}/x`, { active: true }, 400],
        ["patch", `${url}/${MISSING_ID}`, { active: true }, 404],
        ["get", `${url}/x`, null, 400],
        ["get", `${url}/x/statement`, null, 400],
        ["delete", `${url}/${MISSING_ID}`, null, 404],
      ]);
      const edit = {
        firstName: "Maria",
        lastName: "Zulu",
        department: "Sorting",
        phone: "077",
        monthlySalary: "450.5",
      };
      expect(await ok(w, "patch", `${url}/${mary.id}`, edit)).toMatchObject({ ...edit, monthlySalary: "450.50" });

      const pay = `${url}/bulk-payroll`;
      await expectReplies(w, [
        ["post", pay, { deposits: [], date: "2026-02-01" }, 400, "No deposits provided"],
        ["post", pay, { deposits: [{ employeeId: mary.id, amount: "5" }] }, 400, "Date is required"],
        [
          "post",
          pay,
          { deposits: [{ employeeId: mary.id, amount: "0" }], date: "2026-02-01" },
          400,
          "No valid deposit",
        ],
        [
          "post",
          pay,
          { deposits: [{ employeeId: MISSING_ID, amount: "5" }], date: "2026-02-01" },
          400,
          "No valid deposit",
        ],
      ]);
      const paid = await ok(w, "post", pay, {
        deposits: [
          { employeeId: mary.id, amount: "100.25" },
          { employeeId: MISSING_ID, amount: "7" },
        ],
        date: "2026-02-01",
      });
      expect(paid).toMatchObject({ totalSalary: 100.25, totalDeduction: 0, totalNet: 100.25 });
      const bonus = { employeeId: mary.id, bonusDate: "2026-02-02", amount: "20" };
      const given = await ok(w, "post", `${base}/employee-bonuses`, bonus, 201);
      expect((await ok(w, "get", `${url}/${mary.id}`)).currentBalance).toBe("120.25");
      await ok(w, "delete", `${base}/employee-bonuses/${given.id}`);
      expect((await ok(w, "get", `${url}/${mary.id}`)).currentBalance).toBe("100.25");
      await expectReplies(w, [
        ["post", `${base}/employee-bonuses`, { ...bonus, amount: "-1" }, 400, "Invalid amount"],
        ["post", `${base}/employee-bonuses`, { ...bonus, employeeId: MISSING_ID }, 404, "Employee not found"],
        ["delete", `${base}/employee-bonuses/${MISSING_ID}`, null, 404],
        ["delete", `${url}/${mary.id}`, null, 200],
      ]);
      const listed: { id: number }[] = await ok(w, "get", url);
      expect(listed.map((row) => row.id)).not.toContain(mary.id);
    }));
});

describe("worker advances", () => {
  async function advanceWorld(w: FactoryWorld) {
    const insert = rowInserter(w.one);
    const cash = await ledger(w, "1001", "Cash");
    const worker = await insert("factory_workers", { company_id: w.companyId, full_name: "Joe Tembo" });
    const other = await insert("factory_workers", { company_id: w.companyId, full_name: "Sam Mwale" });
    const give = (id: number, body: object) =>
      ok(w, "post", `${base}/workers/${id}/advances`, { advanceDate: "2026-03-01", ...body });
    return { cash, worker, other, give };
  }

  it("are paid out, repaid, reversed and listed by worker and state", () =>
    withFactoryWorld(async (w) => {
      const { cash, worker, other, give } = await advanceWorld(w);
      const advance = await give(worker, { amount: "100", cashAccountId: cash });
      const loan = await give(other, { amount: "40", repaymentType: "manual_repayment", notes: "Personal" });
      const list = async (query: string): Promise<{ id: number; workerName: string; remainingBalance: string }[]> => {
        const body = await ok(w, "get", `${base}/advances${query}`);
        return body.items ?? body.data ?? body;
      };
      expect((await list("")).map((row) => row.workerName).sort()).toEqual(["Joe Tembo", "Sam Mwale"]);
      expect((await list(`?workerId=${other}`)).map((row) => row.id)).toEqual([loan.id]);

      const repay = (id: number) => `${base}/advances/${id}/repayments`;
      await expectReplies(w, [
        ["post", repay(advance.id), { amount: "0" }, 400, "at least"],
        ["post", repay(advance.id), { amount: "5", companyId: MISSING_ID }, 403],
        ["post", repay(advance.id), { amount: "5", cashAccountId: "x" }, 400, "Invalid receiving account"],
        ["post", repay(advance.id), { amount: "5", repaymentDate: "2026-03-02" }, 400, "Select the receiving"],
        [
          "post",
          repay(advance.id),
          { amount: "5", cashAccountId: cash, repaymentDate: "2026-02-01" },
          400,
          "precedes the advance",
        ],
        [
          "post",
          repay(advance.id),
          { amount: "500", cashAccountId: cash, repaymentDate: "2026-03-02" },
          400,
          "exceeds the remaining",
        ],
        [
          "post",
          repay(advance.id),
          { amount: "5", cashAccountId: MISSING_ID, repaymentDate: "2026-03-02" },
          400,
          "Select an available receiving account",
        ],
        ["post", repay(MISSING_ID), { amount: "5", cashAccountId: cash }, 404],
        ["get", repay(MISSING_ID), null, 404],
        ["get", `${base}/advances?workerId=x`, null, 400, "Invalid workerId"],
        ["get", `${base}/advance-repayments?workerId=x`, null, 400, "Invalid workerId"],
        ["post", `${base}/workers/${MISSING_ID}/advances`, { amount: "5" }, 404],
        ["post", `${base}/workers/${worker}/advances`, { amount: "0" }, 400, "Amount must be positive"],
        ["post", `${base}/workers/${worker}/advances`, { amount: "5", cashAccountId: MISSING_ID }, 400, "Cash account"],
      ]);
      await ok(w, "post", repay(advance.id), { amount: "100", cashAccountId: cash, repaymentDate: "2026-03-05" });
      await ok(w, "post", repay(loan.id), { amount: "15", repaymentDate: "2026-03-05" });
      expect((await list("?status=paid")).map((row) => row.id)).toEqual([advance.id]);
      expect((await list("?status=outstanding")).map((row) => [row.id, row.remainingBalance])).toEqual([
        [loan.id, "25.00"],
      ]);
      const repaid = await ok(w, "get", `${base}/advance-repayments?workerId=${worker}`);
      expect((repaid.items ?? repaid.data ?? repaid).map((row: { amount: string }) => row.amount)).toEqual(["100.00"]);
      await expectReplies(w, [
        ["post", repay(advance.id), { amount: "1", cashAccountId: cash }, 400, "already fully paid"],
        ["post", `${base}/advances/${MISSING_ID}/reverse`, {}, 404],
        ["post", `${base}/advances/${advance.id}/reverse`, {}, 200],
      ]);
      expect(await ok(w, "get", repay(advance.id))).toEqual([]);
      expect((await list("?status=outstanding")).map((row) => row.id).sort()).toEqual([advance.id, loan.id].sort());
    }));

  it("recorded without a cash account can be posted to one later, once", () =>
    withFactoryWorld(async (w) => {
      const { cash, worker, other, give } = await advanceWorld(w);
      const second = await ledger(w, "1002", "Cash");
      const first = await give(worker, { amount: "30" });
      const third = await give(other, { amount: "12.5" });
      const post = `${base}/advances/post-accounting`;
      const move = `${base}/advances/bulk-update-cash-account`;
      await expectReplies(w, [
        ["post", post, { cashAccountId: MISSING_ID }, 400, "Cash account not found"],
        ["post", move, { advanceIds: [], cashAccountId: cash }, 400, "non-empty array"],
        ["post", move, { advanceIds: [first.id] }, 400, "cashAccountId is required"],
        ["post", move, { advanceIds: [first.id], cashAccountId: MISSING_ID }, 400, "Cash account not found"],
        ["post", move, { advanceIds: [MISSING_ID], cashAccountId: cash }, 200],
        ["post", move, { advanceIds: [first.id], cashAccountId: cash }, 200],
      ]);
      expect(await activeVouchers(w, "PAYMENT-ADV-%")).toBe(1);
      const posted = await ok(w, "post", post, { cashAccountId: cash });
      expect(posted.posted).toBe(1);
      await w.q(`UPDATE factory_worker_advances SET cash_account_id = NULL WHERE id = $1`, [first.id]);
      expect(await ok(w, "post", post, { cashAccountId: cash })).toMatchObject({ posted: 0 });
      expect(await ok(w, "post", post, { cashAccountId: cash })).toMatchObject({ posted: 0 });
      await ok(w, "post", move, { advanceIds: [first.id, third.id], cashAccountId: second });
      expect(await activeVouchers(w, "PAYMENT-ADV-%")).toBe(2);
      const [row] = await w.q<{ cr: string }>(
        `SELECT SUM(ve.credit_amount) AS cr FROM voucher_entries ve JOIN vouchers v ON v.id = ve.voucher_id
          WHERE v.company_id = $1 AND v.deleted_at IS NULL AND ve.ledger_account_id = $2`,
        [w.companyId, second]
      );
      expect(Number(row.cr)).toBe(42.5);
      const manager = await w.agentFor("Manager");
      const refusals: [string, object][] = [
        [post, { cashAccountId: cash }],
        [move, { advanceIds: [first.id], cashAccountId: cash }],
        [`${base}/advances/${first.id}/reverse`, {}],
      ];
      for (const [url, body] of refusals) expect((await manager.post(url).send(body)).status, url).toBe(403);
    }));
});

describe("worker deductions and bonuses", () => {
  it("are listed whole or page by page and cannot be removed once applied", () =>
    withFactoryWorld(async (w) => {
      const insert = rowInserter(w.one);
      const worker = await insert("factory_workers", { company_id: w.companyId, full_name: "Joe Tembo" });
      const url = `${base}/workers/${worker}/deductions`;
      const day = "2026-03-01";
      const kept = await ok(w, "post", url, { amount: "12.50", deductionDate: day, reason: "Tools" });
      const removed = await ok(w, "post", url, { amount: "3", deductionDate: day });
      expect([kept.reason, removed.reason]).toEqual(["Tools", null]);
      await expectReplies(w, [
        ["post", url, { amount: "0", deductionDate: day }, 400, "positive number"],
        ["post", url, { amount: "5", deductionDate: "" }, 400],
        ["delete", `${url}/${MISSING_ID}`, null, 404, "Deduction not found"],
        ["get", `${base}/worker-deductions?companyId=${MISSING_ID}`, null, 403],
        ["get", `${base}/worker-deductions?history=complete`, null, 409, "Selected company changed"],
        ["get", `${base}/workers/x/deductions`, null, 400],
      ]);
      await w.q(`UPDATE factory_worker_deductions SET applied = true WHERE id = $1`, [kept.id]);
      await expectReplies(w, [
        ["delete", `${url}/${removed.id}`, null, 200],
        ["delete", `${url}/${kept.id}`, null, 400],
      ]);
      const names = (body: { items?: { workerName: string }[] }) => (body.items ?? []).map((row) => row.workerName);
      expect(
        names(await ok(w, "get", `${base}/worker-deductions?history=complete&historyCompanyId=${w.companyId}`))
      ).toEqual(["Joe Tembo"]);
      for (const query of ["", `?workerId=${worker}`, `?workerId=${worker}&status=paid`, "?status=pending"])
        expect(await ok(w, "get", `${base}/worker-bonuses${query}`)).toEqual([]);
    }));
});
