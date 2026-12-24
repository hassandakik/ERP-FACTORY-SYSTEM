/** Selling a received linked container whole, through the ERP's own container sale screen. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { committedHistoricalTrade, signInOwner } from "./helpers/committedHistoricalTrade";
import type { HistoricalOtwMode } from "./helpers/historicalOtwRehearsal/context";
import { withRolledBackPool } from "./helpers/routedPoolClient";

afterEach(() => vi.unstubAllEnvs());

async function sellable(client: Parameters<typeof committedHistoricalTrade>[0], mode: HistoricalOtwMode) {
  const t = await committedHistoricalTrade(client, mode);
  const { w, insert, seed } = t;
  const account = (code: string, type: string) =>
    insert("ledger_accounts", { company_id: seed.erp, code, name: code, account_type: type });
  const accounts = {
    revenue: await account("SALES_REV", "Income"),
    commission: await account("COMMISSION_REVENUE", "Income"),
    cogs: await account("COGS", "Expense"),
    receivable: await account("AR-BUYER", "Asset"),
  };
  const customerId = await insert("customers", {
    company_id: seed.erp,
    code: `${w.tag}B`,
    legal_name: "Container buyer",
    ledger_account_id: accounts.receivable,
  });
  const receipt = await t.receive();
  const { agent, switchTo } = await signInOwner(w, seed.erp);
  const body = {
    containerId: t.containerId,
    customerId,
    saleDate: "2026-06-25",
    containerCost: "100.00",
    commission: "15.50",
    totalAmount: "115.50",
    currency: "USD",
    linkedTrade: { tradeId: t.tradeId, expectedVersion: await t.version(), receiptId: receipt.receiptId },
  };
  const sell = (over: Record<string, unknown> = {}) => agent.post("/api/container-sales").send({ ...body, ...over });
  const refusal = async (over: Record<string, unknown>) => {
    const res = await sell(over);
    return `${res.status} ${res.body.message}`;
  };
  const lines = (voucherId: number) =>
    w.q(
      `SELECT ledger_account_id AS account, debit_amount::float8 AS debit, credit_amount::float8 AS credit
         FROM voucher_entries WHERE voucher_id=$1 ORDER BY id`,
      [voucherId]
    );
  return { ...t, accounts, body, sell, refusal, lines, switchTo };
}

describe("linked container sale", () => {
  it.each(["direct-git", "periodic-supplier"] as const)(
    "invoices the buyer and empties the stock (%s)",
    async (mode) => {
      await withRolledBackPool(async (client) => {
        const s = await sellable(client, mode);
        const sold = await s.sell({ notes: "Whole container" });
        expect(sold.status, sold.text).toBe(201);
        expect(sold.body).toMatchObject({
          companyId: s.seed.erp,
          containerCost: "100.00",
          commission: "15.50",
          totalAmount: "115.50",
          paymentStatus: "PENDING",
          notes: "Whole container",
        });
        expect(await s.lines(sold.body.voucherId)).toEqual([
          { account: s.accounts.receivable, debit: 115.5, credit: 0 },
          { account: s.accounts.revenue, debit: 0, credit: 100 },
          { account: s.accounts.commission, debit: 0, credit: 15.5 },
        ]);
        const cogs = await s.w.q<{ id: number }>("SELECT id FROM vouchers WHERE company_id=$1 AND voucher_number=$2", [
          s.seed.erp,
          `COGS-${sold.body.voucherId}`,
        ]);
        expect(cogs).toHaveLength(mode === "direct-git" ? 1 : 0);
        if (cogs.length)
          expect(await s.lines(cogs[0].id)).toEqual([
            { account: s.accounts.cogs, debit: 100, credit: 0 },
            { account: s.seed.inventoryAccountId, debit: 0, credit: 100 },
          ]);
        const stock = await s.w.q(
          "SELECT quantity::float8 AS quantity FROM inventory WHERE company_id=$1 AND location_id=$2",
          [s.seed.erp, s.seed.locationId]
        );
        expect(stock).toEqual([{ quantity: 0 }]);
        const again = await s.sell({ notes: "Whole container" });
        expect(again.status).toBe(201);
        expect(again.body.id).toBe(sold.body.id);
        expect(await s.refusal({ notes: "Another sale" })).toBe(
          "409 Linked container sale already exists with different or incomplete evidence"
        );
      });
    }
  );

  it("refuses stale receipts, changed amounts, wrong dates and the wrong company", async () => {
    await withRolledBackPool(async (client) => {
      const s = await sellable(client, "direct-git");
      const linked = s.body.linkedTrade;
      expect(await s.refusal({ linkedTrade: { ...linked, expectedVersion: linked.expectedVersion + 1 } })).toBe(
        "409 Linked sale requires an unchanged current historical receipt"
      );
      expect(await s.refusal({ totalAmount: "116.00" })).toBe(
        "409 Receipt landed cost or commission changed; refresh the sale amount"
      );
      expect(await s.refusal({ saleDate: "2026-06-19" })).toBe(
        "409 Sale date must be on or after receipt and not in the future"
      );
      expect(await s.refusal({ paidAmount: "5.00" })).toBe("400 Linked sale must create a new unpaid USD invoice");
      expect(await s.refusal({ commission: "1.234" })).toMatch(/^(400|422) /);
      await s.switchTo(s.seed.properties);
      expect(await s.refusal({})).toBe("403 Sell linked goods from the receiving ERP company only");
      const sales = await s.w.q("SELECT id FROM container_sales WHERE container_id=$1", [s.containerId]);
      expect(sales).toEqual([]);
    });
  });
});
