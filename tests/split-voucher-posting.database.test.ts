import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { SplitVoucherInput } from "../shared/splitVoucherSchedule";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { ledgerOf, linesOf } from "./helpers/money99aVoucher";

const PATH = "/api/split-voucher-plans";
const world = (run: (w: FactoryWorld) => Promise<void>) => withFactoryWorld(run, { companyType: "erp" });

async function setup(
  w: FactoryWorld,
  mode: SplitVoucherInput["mode"],
  endDate = "2024-03-31",
  suffix = ""
): Promise<SplitVoucherInput> {
  const cash = await ledgerOf(w, "CASH" + suffix, "Cash");
  const expense = await ledgerOf(w, "RENT" + suffix, "Indirect Expense");
  const prepaid = mode === "prepaid" ? await ledgerOf(w, "PREPAID" + suffix, "Asset") : null;
  return {
    companyId: w.companyId,
    requestId: randomUUID(),
    mode,
    voucherType: "Payment",
    paymentDate: mode === "prepaid" ? "2024-01-01" : null,
    startDate: "2024-01-01",
    endDate,
    total: "100.00",
    expenseAccountId: expense,
    prepaidAccountId: prepaid,
    cashAccountId: cash,
    cashAccountType: "ledger",
    description: "Rental expense",
  };
}

describe("split voucher posting", () => {
  it("posts prepaid cash once and recognizes the exact total monthly, including a replay", async () => {
    await world(async (w) => {
      const input = await setup(w, "prepaid");
      const created = await w.agent.post(PATH).send(input);
      expect(created.status, created.text).toBe(200);
      expect(await linesOf(w, created.body.upfrontVoucherId)).toEqual([
        [input.prepaidAccountId, "100.00", "0.00"],
        [input.cashAccountId, "0.00", "100.00"],
      ]);
      expect(created.body.periods.map((p: { amount: string }) => p.amount)).toEqual(["33.33", "33.33", "33.34"]);
      for (const p of created.body.periods) {
        expect(await linesOf(w, p.voucherId)).toEqual([
          [input.expenseAccountId, p.amount, "0.00"],
          [input.prepaidAccountId, "0.00", p.amount],
        ]);
      }
      const replay = await w.agent.post(PATH).send(input);
      expect(replay.body.id).toBe(created.body.id);
      expect((await w.q("SELECT id FROM vouchers WHERE company_id = $1", [w.companyId])).length).toBe(4);
    });
  });

  it("posts scheduled journals without an upfront payment, and leaves future journals pending", async () => {
    await world(async (w) => {
      const input = await setup(w, "scheduled");
      const created = await w.agent.post(PATH).send(input);
      expect(created.status, created.text).toBe(200);
      expect(created.body.upfrontVoucherId).toBeNull();
      for (const p of created.body.periods) {
        expect(await linesOf(w, p.voucherId)).toEqual([
          [input.expenseAccountId, p.amount, "0.00"],
          [input.cashAccountId, "0.00", p.amount],
        ]);
      }
      const future = await w.agent
        .post(PATH)
        .send({ ...input, requestId: randomUUID(), startDate: "2099-01-01", endDate: "2099-03-31" });
      expect(future.status, future.text).toBe(200);
      expect(future.body.nextRunDate).toBe("2099-01-31");
      expect(future.body.periods.every((p: { voucherId?: number }) => !p.voucherId)).toBe(true);
      const cancelled = await w.agent.post(PATH + "/cancel").send({ companyId: w.companyId, id: future.body.id });
      expect(cancelled.status, cancelled.text).toBe(200);
      expect(cancelled.body.cancelled).toBe(true);
      expect(cancelled.body.nextRunDate).toBeNull();
      expect((await w.q("SELECT id FROM vouchers WHERE company_id = $1", [w.companyId])).length).toBe(3);
    });
  });

  it("creates normal Payment vouchers for new integrated monthly payments and journals for journal mode", async () => {
    await world(async (w) => {
      const input = await setup(w, "scheduled");
      const result = await w.agent.post(PATH).send({ ...input, scheduledPaymentVoucher: true });
      expect(result.status, result.text).toBe(200);
      expect(result.body.upfrontVoucherId).toBeNull();
      for (const p of result.body.periods) {
        expect(await linesOf(w, p.voucherId)).toEqual([
          [input.expenseAccountId, p.amount, "0.00"],
          [input.cashAccountId, "0.00", p.amount],
        ]);
        expect(await w.q("SELECT voucher_type FROM vouchers WHERE id=$1", [p.voucherId])).toEqual([
          { voucher_type: "Payment" },
        ]);
      }
      const journal = await w.agent.post(PATH).send({ ...input, requestId: randomUUID(), voucherType: "Journal" });
      expect(journal.status, journal.text).toBe(200);
      for (const p of journal.body.periods)
        expect(await w.q("SELECT voucher_type FROM vouchers WHERE id=$1", [p.voucherId])).toEqual([
          { voucher_type: "Journal" },
        ]);
      const replay = await w.agent.post(PATH).send({ ...input, scheduledPaymentVoucher: true });
      expect(replay.body.id).toBe(result.body.id);
      expect((await w.q("SELECT id FROM vouchers WHERE company_id=$1", [w.companyId])).length).toBe(6);
    });
  });
  it.each(["erp", "factory", "properties", "supplier_partner", "retail"] as const)(
    "supports payment schedules in %s companies",
    async (companyType) => {
      await withFactoryWorld(
        async (w) => {
          for (const mode of ["prepaid", "scheduled"] as const) {
            const input = await setup(w, mode, "2024-03-31", mode);
            const result = await w.agent.post(PATH).send(input);
            expect(result.status, result.text).toBe(200);
            expect(result.body.periods.every((p: { voucherId?: number }) => p.voucherId)).toBe(true);
            expect(Boolean(result.body.upfrontVoucherId)).toBe(mode === "prepaid");
          }
        },
        { companyType }
      );
    }
  );

  it("creates the general prepaid asset when none was selected and never duplicates it", async () => {
    await world(async (w) => {
      const input = { ...(await setup(w, "prepaid")), prepaidAccountId: null };
      const created = await w.agent.post(PATH).send(input);
      expect(created.status, created.text).toBe(200);
      const account = await w.q(
        "SELECT id, name, account_type, sub_type FROM ledger_accounts WHERE company_id = $1 AND code = 'PREPAID_EXPENSES'",
        [w.companyId]
      );
      expect(account).toEqual([
        expect.objectContaining({
          name: "Prepaid Expenses (General)",
          account_type: "Asset",
          sub_type: "Current Asset",
        }),
      ]);
      const replay = await w.agent.post(PATH).send(input);
      expect(replay.status, replay.text).toBe(200);
      expect(replay.body.id).toBe(created.body.id);
      const workspace = await w.agent.get(PATH + "?companyId=" + w.companyId);
      expect(workspace.body.defaultPrepaidAccountId).toBe(created.body.input.prepaidAccountId);
    });
  });

  it("refuses a company switch and unauthorized role without posting", async () => {
    await world(async (w) => {
      const input = await setup(w, "prepaid");
      expect((await w.agent.post(PATH).send({ ...input, companyId: w.companyId + 1000 })).status).toBe(403);
      const manager = await w.agentFor("Manager");
      expect((await manager.post(PATH).send(input)).status).toBe(403);
      expect((await w.q("SELECT id FROM vouchers WHERE company_id = $1", [w.companyId])).length).toBe(0);
    });
  });
});
