/** The voucher edit and delete routes, each on its own: whose vouchers they touch and what a refusal leaves behind. */
import type { Express } from "express";
import { describe, expect, it } from "vitest";

import { registerVoucherBulkDeleteRoutes } from "../server/routes/voucher-entries/bulk-delete";
import { registerVoucherDeleteRoutes } from "../server/routes/voucher-entries/delete";
import { registerCentralJournalLifecycleRoutes } from "../server/routes/vouchers/centralJournalLifecycleRoute";
import { registerCentralPaymentReceiptDeleteRoute } from "../server/routes/vouchers/centralPaymentReceiptDeleteRoute";
import { registerCentralPaymentReceiptLifecycleRoutes } from "../server/routes/vouchers/centralPaymentReceiptLifecycleRoute";
import { registerRecurringJournalRoutes } from "../server/routes/vouchers/recurringJournalRoutes";
import { registerStockTransferLifecycleRoutes } from "../server/routes/vouchers/stockTransferLifecycleRoutes";
import { registerVoucherJournalRoutes } from "../server/routes/vouchers/voucherJournalRoutes";
import { registerVoucherPaymentRoutes } from "../server/routes/vouchers/voucherPaymentRoutes";
import { registerVoucherReverseRoute } from "../server/routes/vouchers/voucherReverseRoute";
import { rowInserter } from "./helpers/insertRow";
import { routeAlone, whileFailing } from "./helpers/money99aRoute";
import { ledgerOf, linesOf, voucherOf, type Row } from "./helpers/money99aVoucher";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const erp = <T>(work: (w: FactoryWorld) => Promise<T>) => withFactoryWorld(work, { companyType: "erp" });

async function posted(w: FactoryWorld, over: Row = {}) {
  const suffix = `${w.tag}${(await w.q("SELECT id FROM ledger_accounts WHERE company_id = $1", [w.companyId])).length}`;
  const owner = "company_id" in over ? { company_id: over.company_id } : {};
  const cash = await ledgerOf(w, `C${suffix}${over.company_id ?? ""}`, "Cash", owner);
  const cost = await ledgerOf(w, `X${suffix}${over.company_id ?? ""}`, "Expense", owner);
  const id = await voucherOf(
    w,
    [
      [cost, "50.00", "0"],
      [cash, "0", "50.00"],
    ],
    over
  );
  return { id, cash, cost };
}
const alive = async (w: FactoryWorld, id: number) =>
  (await w.q("SELECT id FROM vouchers WHERE id = $1 AND deleted_at IS NULL", [id])).length === 1;

interface Case {
  name: string;
  register: (app: Express) => void;
  method: "delete" | "patch" | "post";
  path: (id: number) => string;
  voucherType: string;
  body: (cash: number, cost: number) => object;
}
const journalBody = (cash: number, cost: number) => ({
  voucherDate: "2026-06-15",
  entries: [
    { accountType: "ledger", accountId: cost, type: "DR", amount: "60.00" },
    { accountType: "ledger", accountId: cash, type: "CR", amount: "60.00" },
  ],
});
const paymentBody = (cash: number, cost: number) => ({
  voucherType: "Payment",
  voucherDate: "2026-06-15",
  paymentAccountType: "ledger",
  paymentAccountId: cash,
  entries: [{ accountType: "ledger", accountId: cost, amount: "60.00" }],
});
const none = () => ({});
const DELETE = { method: "delete" as const, path: (id: number) => `/api/vouchers/${id}`, body: none };
const CASES: Case[] = [
  { ...DELETE, name: "payment delete", register: registerCentralPaymentReceiptDeleteRoute, voucherType: "Payment" },
  { ...DELETE, name: "journal delete", register: registerCentralJournalLifecycleRoutes, voucherType: "Journal" },
  { ...DELETE, name: "any delete", register: registerVoucherDeleteRoutes, voucherType: "Journal" },
  {
    name: "payment edit",
    register: registerCentralPaymentReceiptLifecycleRoutes,
    method: "patch",
    path: (id) => `/api/vouchers/${id}/payment-receipt`,
    voucherType: "Payment",
    body: paymentBody,
  },
  {
    name: "journal edit",
    register: registerVoucherJournalRoutes,
    method: "patch",
    path: (id) => `/api/vouchers/${id}/journal`,
    voucherType: "Journal",
    body: journalBody,
  },
];

describe("each voucher edit and delete route on its own", () => {
  it.each(CASES)("$name refuses a missing voucher, another company's and a workflow-owned one", async (item) => {
    await erp(async (w) => {
      const own = await posted(w, { voucher_type: item.voucherType, voucher_number: "RENT-20260615-abc123" });
      const other = await rowInserter(w.one)("companies", { code: `${w.tag}O`, name: `${w.tag}O` });
      const foreign = await posted(w, { voucher_type: item.voucherType, company_id: other });
      const call = (id: number) =>
        routeAlone(w, item.register)[item.method](item.path(id)).send(item.body(own.cash, own.cost));
      const before = [await linesOf(w, own.id), await linesOf(w, foreign.id)];
      const statuses = [await call(foreign.id), await call(own.id), await call(2_147_483_000)];
      for (const res of statuses) {
        expect(res.status).toBeGreaterThanOrEqual(400);
        expect(res.status).toBeLessThan(599);
        expect(res.body.message).toMatch(/different company|not found|rent|Rent/);
      }
      expect([await alive(w, own.id), await alive(w, foreign.id)]).toEqual([true, true]);
      expect([await linesOf(w, own.id), await linesOf(w, foreign.id)]).toEqual(before);
    });
  });

  it("a failed delete, edit, reversal or bulk delete is reported and leaves the voucher as it was", async () => {
    await erp(async (w) => {
      const payment = await posted(w, { voucher_type: "Payment" });
      const journal = await posted(w);
      const failing = <T>(work: () => PromiseLike<T>) => whileFailing(w, /voucher_entries/, work);
      const alone = (register: (app: Express) => void) => routeAlone(w, register);
      const answers = [
        await failing(() => alone(registerCentralPaymentReceiptDeleteRoute).delete(`/api/vouchers/${payment.id}`)),
        await failing(() =>
          alone(registerCentralPaymentReceiptLifecycleRoutes)
            .patch(`/api/vouchers/${payment.id}/payment-receipt`)
            .send(paymentBody(payment.cash, payment.cost))
        ),
        await failing(() =>
          alone(registerVoucherPaymentRoutes)
            .patch(`/api/vouchers/${payment.id}/payment-receipt`)
            .send(paymentBody(payment.cash, payment.cost))
        ),
        await failing(() => alone(registerVoucherDeleteRoutes).delete(`/api/vouchers/${journal.id}`)),
        await failing(() =>
          alone(registerVoucherReverseRoute).post(`/api/vouchers/${journal.id}/reverse`).send({ reason: "Wrong" })
        ),
      ];
      expect(answers.map((res) => res.status)).toEqual([500, 500, 500, 500, 500]);
      const bulk = await failing(() =>
        alone(registerVoucherBulkDeleteRoutes)
          .post("/api/vouchers/bulk-delete")
          .send({ voucherIds: [journal.id] })
      );
      expect(bulk.body).toMatchObject({ errors: [expect.stringContaining(`Failed to delete voucher ${journal.id}`)] });
      expect(await linesOf(w, payment.id)).toEqual([
        [payment.cost, "50.00", "0.00"],
        [payment.cash, "0.00", "50.00"],
      ]);
      expect([await alive(w, payment.id), await alive(w, journal.id)]).toEqual([true, true]);
      expect(await w.q("SELECT id FROM vouchers WHERE reversal_of_voucher_id = $1", [journal.id])).toEqual([]);
    });
  });

  it("an incomplete payment edit is refused, and one sale receipt is left to the sale's own delete", async () => {
    await erp(async (w) => {
      const payment = await posted(w, { voucher_type: "Payment" });
      const res = await routeAlone(w, registerCentralPaymentReceiptLifecycleRoutes)
        .patch(`/api/vouchers/${payment.id}/payment-receipt`)
        .send({ ...paymentBody(payment.cash, payment.cost), entries: [] });
      expect([res.status, res.body.message]).toEqual([400, "Missing required fields"]);
      const daybook = await routeAlone(w, registerCentralPaymentReceiptDeleteRoute).delete(
        `/api/vouchers/${payment.id}?daybook=1`
      );
      expect([daybook.status, daybook.body.message]).toEqual([
        409,
        "Payment unavailable for Daybook removal. Refresh and review.",
      ]);
      expect(await alive(w, payment.id)).toBe(true);
    });
  });

  it("a stock transfer of another company cannot be reopened, revised or finalized", async () => {
    await erp(async (w) => {
      const other = await rowInserter(w.one)("companies", { code: `${w.tag}O`, name: `${w.tag}O` });
      const transfer = await voucherOf(w, [], { voucher_type: "Stock Transfer", company_id: other, optional: true });
      const alone = () => routeAlone(w, registerStockTransferLifecycleRoutes);
      const answers = [
        await alone().patch(`/api/vouchers/${transfer}`).send({ optional: false }),
        await alone().patch(`/api/vouchers/${transfer}/transfer`).send({}),
        await alone().post(`/api/vouchers/${transfer}/finalize`).send({}),
      ];
      expect(answers.map((res) => [res.status, res.body.message])).toEqual(
        answers.map(() => [403, "Voucher belongs to a different company"])
      );
      expect((await alone().patch("/api/vouchers/none").send({ optional: false })).status).toBe(400);
      const noLines = await alone()
        .put(`/api/stock-transfers/${transfer}`)
        .send({ destinationLocationId: 0, items: [] });
      expect([noLines.status, noLines.body.message]).toEqual([400, "Invalid request data"]);
      const failed = await whileFailing(w, /from "vouchers"/, () =>
        alone().patch(`/api/vouchers/${transfer}`).send({ optional: false })
      );
      expect(failed.status).toBe(400);
      expect(await w.q("SELECT optional FROM vouchers WHERE id = $1", [transfer])).toEqual([{ optional: true }]);
    });
  });
});

describe("recurring journals", () => {
  it("repeat a posted journal of the company, by voucher or by number, and can be paused", async () => {
    await erp(async (w) => {
      const alone = () => routeAlone(w, registerRecurringJournalRoutes);
      const journal = await posted(w, { voucher_number: `${w.tag}JV` });
      const created = await alone().post(`/api/recurring-journals/from-voucher/${journal.id}`).send({});
      expect(created.status).toBe(200);
      expect(created.body.recurring).toMatchObject({ sourceVoucherId: journal.id, active: true });
      expect(created.body.history).toBeInstanceOf(Array);
      const byNumber = await alone()
        .post("/api/recurring-journals/from-voucher-number")
        .send({ voucherNumber: `${w.tag}JV` });
      expect(byNumber.body.recurring.id).toBe(created.body.recurring.id);
      const paused = await alone()
        .patch(`/api/recurring-journals/${created.body.recurring.id}`)
        .send({ active: false });
      expect(paused.body.recurring).toMatchObject({ id: created.body.recurring.id, active: false });
      const unknown = await alone().post("/api/recurring-journals/from-voucher-number").send({ voucherNumber: "NONE" });
      expect(unknown.status).toBe(404);
      expect((await alone().patch("/api/recurring-journals/2147483000").send({ active: true })).body.code).toBe(
        "RECURRING_NOT_FOUND"
      );
    });
  });
});
