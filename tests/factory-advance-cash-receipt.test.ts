import { describe, expect, it } from "vitest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { ledger } from "./helpers/voucherReadFixture";

async function giveAdvance(w: FactoryWorld, repaymentType: string) {
  const workerId = await w.one(
    `INSERT INTO factory_workers (company_id, full_name, salary_type, base_salary)
     VALUES ($1, 'Receipt test worker', 'Monthly', 1000) RETURNING id`,
    [w.companyId]
  );
  const cashAccountId = await ledger(w, "USD Cash", "Cash");
  const grant = await w.agent.post(`/api/factory/workers/${workerId}/advances`).send({
    amount: "100.00",
    advanceDate: "2026-06-01",
    cashAccountId,
    repaymentType,
  });
  expect(grant.status, grant.text).toBe(200);
  return { workerId, cashAccountId, advanceId: grant.body.id as number };
}

describe("cash returned on an individual factory worker advance", () => {
  it("posts one dated cash receipt, shows it on the statement, and deducts only the rest from payroll", async () => {
    await withFactoryWorld(async (w) => {
      const { workerId, cashAccountId, advanceId } = await giveAdvance(w, "salary_deduction");
      const url = `/api/factory/advances/${advanceId}/repayments`;
      const receipt = { amount: "35.25", repaymentDate: "2026-06-03", cashAccountId, requireReceipt: true };
      const post = () => w.agent.post(url).set("X-Idempotency-Key", `${w.tag}-cash`).send(receipt);
      const first = await post();
      expect(first.status, first.text).toBe(200);
      expect(first.body.advance).toMatchObject({ remainingBalance: "64.75", fullyPaid: false });
      expect((await post()).status).toBe(200);

      const number = `RECEIPT-REPAY-${first.body.repayment.id}-1`;
      expect(first.body.voucherNumber).toBe(number);
      const lines = await w.q(
        `SELECT v.voucher_type, v.voucher_date::text, a.name, e.debit_amount, e.credit_amount, e.ledger_account_id
           FROM vouchers v JOIN voucher_entries e ON e.voucher_id = v.id
           JOIN ledger_accounts a ON a.id = e.ledger_account_id
          WHERE v.company_id = $1 AND v.voucher_number = $2 AND v.deleted_at IS NULL ORDER BY e.id`,
        [w.companyId, number]
      );
      expect(lines).toHaveLength(2);
      expect(lines[0]).toMatchObject({
        voucher_type: "Receipt",
        voucher_date: "2026-06-03",
        ledger_account_id: cashAccountId,
        debit_amount: "35.25",
      });
      expect(lines[1]).toMatchObject({ name: "Factory Worker Advances", credit_amount: "35.25" });
      const statement = await w.agent.get(`/api/factory/workers/${workerId}/statement`);
      expect(statement.body).toContainEqual(
        expect.objectContaining({ voucherNumber: number, creditAmount: "35.25", runningBalance: 64.75 })
      );

      const payroll = await w.agent
        .post("/api/factory/payroll/generate")
        .send({ startDate: "2026-06-01", endDate: "2026-06-30" });
      expect(payroll.status, payroll.text).toBe(200);
      expect(payroll.body[0]).toMatchObject({ advances: "64.75", netSalary: "935.25" });
      expect((await w.agent.post(url).send({ ...receipt, amount: "1" })).status).toBe(400);
      expect(
        await w.q("SELECT amount FROM factory_advance_repayments WHERE advance_id = $1 ORDER BY id", [advanceId])
      ).toEqual([{ amount: "35.25" }, { amount: "64.75" }]);
    });
  });

  it("requires a receiving account, refuses overpayment, and allows a loan to be repaid in full", async () => {
    await withFactoryWorld(async (w) => {
      const { advanceId, cashAccountId } = await giveAdvance(w, "manual_repayment");
      const url = `/api/factory/advances/${advanceId}/repayments`;
      const receipt = { amount: "100", repaymentDate: "2026-06-02", requireReceipt: true };
      expect((await w.agent.post(url).send(receipt)).status).toBe(400);
      expect((await w.agent.post(url).send({ ...receipt, cashAccountId, amount: "100.01" })).status).toBe(400);
      const paid = await w.agent.post(url).send({ ...receipt, cashAccountId });
      expect(paid.status, paid.text).toBe(200);
      expect(paid.body.advance).toMatchObject({ remainingBalance: "0.00", fullyPaid: true });
      expect(await w.q("SELECT amount FROM factory_advance_repayments WHERE advance_id = $1", [advanceId])).toEqual([
        { amount: "100.00" },
      ]);
    });
  });
});
