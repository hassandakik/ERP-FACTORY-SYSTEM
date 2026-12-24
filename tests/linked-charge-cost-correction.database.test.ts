/** Correcting a landing charge of a linked container after its month was closed, and the stock effect of shortages. */
import type { PoolClient } from "pg";
import { afterEach, describe, expect, it, vi } from "vitest";
import { committedHistoricalTrade, signInOwner } from "./helpers/committedHistoricalTrade";
import { withRolledBackPool } from "./helpers/routedPoolClient";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";
import { rowInserter } from "./helpers/insertRow";

afterEach(() => vi.unstubAllEnvs());

async function receivedAndClosed(client: PoolClient) {
  const t = await committedHistoricalTrade(client, "periodic-supplier");
  const { w, seed, insert } = t;
  const transporter = await w.ledger(seed.erp, "TRANSPORTER", "Liability");
  await t.receive([
    { kind: "duties", description: "Duties", amount: "8.50", creditAccountId: transporter },
    { kind: "transport", description: "Transport", amount: "11.50", creditAccountId: transporter },
  ]);
  const [receipt] = await w.q<{ id: number; voucher: number }>(
    `SELECT r.id::int AS id, m.voucher_id AS voucher FROM intercompany_destination_receipts r
       JOIN intercompany_receipt_local_charge_vouchers m ON m.trade_id=r.trade_id AND m.kind='transport'
      WHERE r.trade_id=$1`,
    [t.tradeId]
  );
  const { agent } = await signInOwner(w, seed.erp);
  const close = async (through: string) => {
    const voucher = await insert("vouchers", {
      company_id: seed.erp,
      voucher_number: `${w.tag}CLOSE`,
      voucher_type: "Journal",
      voucher_date: "2000-01-01",
      total_amount: 0,
    });
    await insert("fiscal_period_closures", {
      company_id: seed.erp,
      period_start_date: "2000-01-01",
      period_end_date: through,
      closed_by_user_id: w.userId,
      closing_voucher_id: voucher,
      retained_earnings_account_id: await w.ledger(seed.erp, "RETAINED", "Equity"),
      total_income: 0,
      total_expense: 0,
      net_income: 0,
      status: "CLOSED",
    });
  };
  const screen = async () => {
    const res = await agent.get(`/api/offloads/-${receipt.id}`);
    expect(res.status, res.text).toBe(200);
    return res.body;
  };
  const correct = (over: Record<string, unknown>) =>
    agent.post(`/api/offloads/-${receipt.id}/toggle-optional`).send({
      managementCostCorrection: {
        voucherId: receipt.voucher,
        newAmount: "21.50",
        expectedRevision: 0,
        reason: "Transporter invoice corrected",
        allocations: [],
        ...over,
      },
    });
  return { t, w, seed, transporter, receipt, close, screen, correct };
}

describe("a landing charge of a linked container in a closed month", () => {
  it("is corrected with a dated journal and revalues the stock still on hand", async () => {
    await withRolledBackPool(async (client) => {
      const { w, seed, transporter, receipt, close, screen, correct } = await receivedAndClosed(client);
      expect((await screen()).managementCostCorrection).toBeNull();
      const early = await correct({});
      expect(early.status, early.text).toBe(409);
      expect(early.body.message).toContain("An active closed period and current open accounting date are required.");

      await close("2026-06-30");
      const options = (await screen()).managementCostCorrection;
      expect(options.charges).toMatchObject([
        { kind: "duties", amount: "8.50", revision: 0 },
        { id: receipt.voucher, kind: "transport", amount: "11.50", revision: 0 },
      ]);
      const [held] = options.stock;
      expect(held).toMatchObject({ locationId: seed.locationId });
      expect(Number(held.available)).toBe(Number(held.received));
      const value = async () => {
        const [row] = await w.q(
          "SELECT total_value::float8 AS value FROM inventory WHERE company_id=$1 AND stock_item_id=$2",
          [seed.erp, held.stockItemId]
        );
        return Number(row.value);
      };
      const before = await value();
      const unknown = await correct({ voucherId: 2147483000 });
      expect(unknown.body.message).toContain("Exact original linked charge payment mapping is unavailable.");

      const allocations = [
        { stockItemId: held.stockItemId, locationId: seed.locationId, quantity: String(Number(held.received)) },
      ];
      const done = await correct({ allocations });
      expect(done.status, done.text).toBe(200);
      expect(done.body).toMatchObject({
        changed: true,
        revision: 1,
        prefix: "TRANS",
        before: "11.50",
        after: "21.50",
        stockDelta: "10.00",
        soldDelta: "0.00",
        periodic: true,
      });
      expect(await value()).toBeCloseTo(before + 10, 6);
      expect(
        await w.q(
          `SELECT ledger_account_id AS account, debit_amount::float8 AS debit, credit_amount::float8 AS credit
             FROM voucher_entries WHERE voucher_id=$1 AND ledger_account_id=$2`,
          [done.body.voucherId, transporter]
        )
      ).toEqual([{ account: transporter, debit: 0, credit: 10 }]);
      expect((await screen()).managementCostCorrection.charges[1]).toMatchObject({ amount: "21.50", revision: 1 });
      const stale = await correct({ allocations });
      expect(stale.body.message).toContain("Refresh the source correction before posting.");
    });
  });

  it("is refused when the receipt's stock or charges no longer match what was posted", async () => {
    await withRolledBackPool(async (client) => {
      const { w, receipt, close, screen, correct } = await receivedAndClosed(client);
      await close("2026-06-30");
      await w.q("SET CONSTRAINTS ALL IMMEDIATE");
      await w.q("SET LOCAL session_replication_role = replica");
      await w.q("UPDATE vouchers SET optional=true WHERE id=$1", [receipt.voucher]);
      expect((await screen()).managementCostCorrection).toBeNull();
      expect((await correct({})).body.message).toContain(
        "Exact original linked charge payment mapping is unavailable."
      );
      await w.q("UPDATE vouchers SET optional=false WHERE id=$1", [receipt.voucher]);
      await w.q(
        "UPDATE intercompany_destination_receipt_items SET value_moved=value_moved+1, landed_value=landed_value+1 WHERE receipt_id=$1",
        [receipt.id]
      );
      expect((await correct({})).body.message).toContain(
        "Original linked receipt stock value does not match its confirmed cost."
      );
    });
  });
});

describe("stock effect of selling or receiving below zero", () => {
  const report = "/api/stats/net-profit";

  it("shows the value a sale took from stock that was not there", async () => {
    await withFactoryWorld(
      async ({ companyId, locationId, one, agent }) => {
        const insert = rowInserter(one);
        const sold = async (code: string, now: { quantity: number; value: number }) => {
          const item = await insert("stock_items", { company_id: companyId, code, name: `${code} name`, uom: "PCS" });
          await insert("inventory", {
            company_id: companyId,
            location_id: locationId,
            stock_item_id: item,
            quantity: now.quantity,
            total_value: now.value,
            average_rate: 10,
          });
          const voucher = await insert("vouchers", {
            company_id: companyId,
            voucher_number: `S-${code}`,
            voucher_type: "Sales",
            voucher_date: "2026-05-10",
            location_id: locationId,
            total_amount: 100,
          });
          await insert("sales_items", {
            voucher_id: voucher,
            stock_item_id: item,
            quantity: 5,
            cost_price: 10,
            selling_price: 20,
            total_cost: 50,
            total_sales: 100,
            profit: 50,
            value_moved: 50,
          });
          return item;
        };
        const short = await sold("SHORT", { quantity: -2, value: -20 });
        await sold("PLENTY", { quantity: 4, value: 40 });
        const read = (day: string) =>
          agent.get(report).query({ inventoryReconciliation: 1, expectedCompany: companyId, day });
        const res = await read("2026-05-10");
        expect(res.status, res.text).toBe(200);
        expect(res.body).toMatchObject({ status: "available", netEffectUsd: "20.00" });
        expect(res.body.rows).toMatchObject([
          { id: `sale:${locationId}:${short}`, kind: "sale", code: "SHORT", reference: "S-SHORT", effectUsd: "20.00" },
        ]);
        expect((await read("2026-05-11")).body).toMatchObject({ status: "available", rows: [], netEffectUsd: null });
        expect((await read("2026-02-31")).status).toBe(400);
        expect((await agent.get(report).query({ inventoryReconciliation: 1, expectedCompany: 0 })).status).toBe(409);
      },
      { companyType: "erp" }
    );
  });

  it("does not apply to a factory", async () => {
    await withFactoryWorld(async ({ companyId, agent }) => {
      const res = await agent
        .get(report)
        .query({ inventoryReconciliation: 1, expectedCompany: companyId, day: "2026-05-10" });
      expect(res.body).toMatchObject({ status: "not-applicable", rows: [], netEffectUsd: null });
    });
  });

  it("shows what a container receipt settled of an earlier shortage", async () => {
    await withRolledBackPool(async (client) => {
      const t = await committedHistoricalTrade(client, "periodic-supplier");
      const { w, seed, insert } = t;
      const [line] = await w.q<{ item: number }>(
        `SELECT li.stock_item_id AS item FROM po_line_items li JOIN intercompany_trades t ON t.destination_po_id=li.po_id
          WHERE t.id=$1`,
        [t.tradeId]
      );
      await insert("inventory", {
        company_id: seed.erp,
        location_id: seed.locationId,
        stock_item_id: line.item,
        quantity: -1,
        total_value: -5,
        average_rate: 5,
      });
      await t.receive(undefined, { allowStockVariance: true });
      const { agent } = await signInOwner(w, seed.erp);
      const res = await agent
        .get(report)
        .query({ inventoryReconciliation: 1, expectedCompany: seed.erp, day: "2026-06-20" });
      expect(res.status, res.text).toBe(200);
      const [stock] = await w.q<{ value: number }>(
        "SELECT total_value::float8 AS value FROM inventory WHERE company_id=$1 AND stock_item_id=$2",
        [seed.erp, line.item]
      );
      expect(res.body.rows).toMatchObject([{ kind: "receipt", effectUsd: (stock.value - 100).toFixed(2) }]);
    });
  });
});
