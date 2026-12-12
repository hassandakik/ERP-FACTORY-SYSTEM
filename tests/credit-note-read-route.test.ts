/**
 * GET /api/credit-notes/:id (server/routes/credit-note/registerCreditNoteReadRoutes.ts)
 * through the real app, one rolled-back transaction per test.
 *
 * Pinned: a malformed id is 400, a missing or other-company voucher is 404 and
 * a voucher that is not a credit/debit note is 400. The refund account is the
 * first bank line, else the first Cash/Bank ledger line, else none. Each line's
 * inventory cost is the average rate at its own location, else the item's
 * average rate at its fullest location, else the latest container offload
 * rate, else 0. Those lookups take one query per source, not one per line.
 */
import { describe, expect, it } from "vitest";

import { recordWorldQueries } from "./helpers/recordWorldQueries";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { item, ledger, line, nextSeq, otherCompany, voucher } from "./helpers/voucherReadFixture";

const read = (w: FactoryWorld, id: number | string) => w.agent.get(`/api/credit-notes/${id}`);

async function noteItem(w: FactoryWorld, voucherId: number, stockItemId: number, locationId = w.locationId) {
  await w.q(
    `INSERT INTO credit_note_items (voucher_id, stock_item_id, location_id, quantity, rate, total_value)
     VALUES ($1, $2, $3, 2, 25, 50)`,
    [voucherId, stockItemId, locationId]
  );
}

async function stockAt(w: FactoryWorld, locationId: number, stockItemId: number, quantity: string, rate: string) {
  await w.q(
    `INSERT INTO inventory (company_id, location_id, stock_item_id, quantity, average_rate, total_value)
     VALUES ($1, $2, $3, $4, $5, $4::numeric * $5::numeric)`,
    [w.companyId, locationId, stockItemId, quantity, rate]
  );
}

async function offloadedAt(w: FactoryWorld, stockItemId: number, rates: string[]) {
  const supplier = await w.one(
    `INSERT INTO suppliers (company_id, code, legal_name, email) VALUES ($1, $2, 'Acme', '') RETURNING id`,
    [w.companyId, `${w.tag}S${nextSeq()}`]
  );
  const container = await w.one(
    `INSERT INTO containers (company_id, container_number, import_date, supplier_id)
     VALUES ($1, $2, '2026-01-01', $3) RETURNING id`,
    [w.companyId, `${w.tag}C${nextSeq()}`, supplier]
  );
  const offload = await w.one(
    `INSERT INTO container_offloads (container_id, location_id, additional_cost_per_bale, total_bales)
     VALUES ($1, $2, 0, 1) RETURNING id`,
    [container, w.locationId]
  );
  for (const rate of rates) {
    await w.q(
      `INSERT INTO container_offload_items (offload_id, stock_item_id, quantity, rate, total_value)
       VALUES ($1, $2, 10, $3, $3::numeric * 10)`,
      [offload, stockItemId, rate]
    );
  }
}

describe("GET /api/credit-notes/:id refusals", () => {
  it("refuses a malformed id, a missing or foreign voucher and a non-note voucher", () =>
    withFactoryWorld(async (w) => {
      expect((await read(w, "abc")).body).toEqual({ message: "Invalid credit note ID" });
      expect((await read(w, "abc")).status).toBe(400);
      const missing = await read(w, 2147483000);
      expect([missing.status, missing.body]).toEqual([404, { message: "Credit note not found" }]);
      const foreign = await voucher(w, "Credit Note", { companyId: await otherCompany(w) });
      expect((await read(w, foreign)).status).toBe(404);
      const journal = await read(w, await voucher(w, "Journal"));
      expect([journal.status, journal.body]).toEqual([400, { message: "Not a credit/debit note" }]);
    }));
});

describe("GET /api/credit-notes/:id?view=items", () => {
  it.each(["Credit Note", "Debit Note"])("returns ordered, cost-free %s lines for the current company", (type) =>
    withFactoryWorld(async (w) => {
      const id = await voucher(w, type);
      const stockItemId = await item(w, "Shirts");
      const viewItems = (noteId: number) => w.agent.get(`/api/credit-notes/${noteId}?view=items`);
      expect((await viewItems(id)).body.items).toEqual([]);
      await noteItem(w, id, stockItemId);
      await noteItem(w, id, await item(w, "Jeans"));
      await w.q("UPDATE credit_note_items SET quantity = 0.125 WHERE voucher_id = $1 AND stock_item_id = $2", [
        id,
        stockItemId,
      ]);
      const res = await viewItems(id);
      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        voucherId: id,
        voucherType: type,
        items: [
          {
            id: expect.any(Number),
            stockItemId,
            stockItemName: "Shirts",
            stockItemCode: expect.any(String),
            quantity: "0.125",
            uom: "PCS",
            locationName: "Yard",
          },
          {
            id: expect.any(Number),
            stockItemId: expect.any(Number),
            stockItemName: "Jeans",
            stockItemCode: expect.any(String),
            quantity: "2.000",
            uom: "PCS",
            locationName: "Yard",
          },
        ],
      });
      const foreign = await voucher(w, type, { companyId: await otherCompany(w) });
      expect((await viewItems(foreign)).status).toBe(404);
      expect((await viewItems(await voucher(w, "Journal"))).status).toBe(400);
    })
  );
});

describe("GET /api/credit-notes/:id", () => {
  it("finds the Cash ledger refund line and falls back through each inventory cost source", () =>
    withFactoryWorld(async (w) => {
      const id = await voucher(w, "Credit Note", { date: "2026-06-10", total: "200" });
      const income = await ledger(w, "Returns", "Income");
      const till = await ledger(w, "Till", "Cash");
      const customer = await w.one(
        `INSERT INTO customers (company_id, code, legal_name) VALUES ($1, $2, 'Walk-in') RETURNING id`,
        [w.companyId, `${w.tag}CU${nextSeq()}`]
      );
      // A customer-only line and a non-cash ledger line come before the till.
      await line(w, id, { customer_id: customer }, "0", "200");
      await line(w, id, { ledger_account_id: income }, "200");
      await line(w, id, { ledger_account_id: till }, "0", "200");
      const other = await w.one(
        `INSERT INTO locations (company_id, code, name) VALUES ($1, $2, 'Annex') RETURNING id`,
        [w.companyId, `${w.tag}L${nextSeq()}`]
      );
      const [here, elsewhere, offloaded, unknown] = [
        await item(w, "Here"),
        await item(w, "Elsewhere"),
        await item(w, "Offloaded"),
        await item(w, "Unknown"),
      ];
      await stockAt(w, w.locationId, here, "5", "12.5");
      // No cost at the note's location: the item's fullest location is used.
      await stockAt(w, w.locationId, elsewhere, "1", "0");
      await stockAt(w, other, elsewhere, "9", "7.25");
      await offloadedAt(w, offloaded, ["3", "4.5"]);
      await offloadedAt(w, unknown, ["0"]);
      for (const stockItemId of [here, elsewhere, offloaded, unknown]) await noteItem(w, id, stockItemId);

      let res = await read(w, id);
      const issued = await recordWorldQueries(w.client, async () => {
        res = await read(w, id);
      });
      // One read per source however many lines the note has.
      const reads = (table: string) => issued.filter((sql) => new RegExp(`from "${table}"`, "i").test(sql)).length;
      expect([reads("inventory"), reads("container_offload_items"), reads("ledger_accounts")]).toEqual([1, 1, 1]);
      expect(res.status).toBe(200);
      expect(res.body.voucher).toMatchObject({ id, voucherType: "Credit Note", totalAmount: "200.00" });
      expect([res.body.cashAccountId, res.body.cashAccountType]).toEqual([till, "ledger"]);
      const costs = Object.fromEntries(
        res.body.items.map((i: { stockItemName: string; inventoryCost: string }) => [i.stockItemName, i.inventoryCost])
      );
      expect(costs).toEqual({ Here: "12.5000000", Elsewhere: "7.2500000", Offloaded: "4.50", Unknown: "0" });
      expect(res.body.items[0]).toMatchObject({
        stockItemId: here,
        locationId: w.locationId,
        quantity: "2.000",
        refundRate: "25.00",
        uom: "PCS",
      });
    }));

  it("prefers a bank line and reports no refund account when there is none", () =>
    withFactoryWorld(async (w) => {
      const bank = await w.one(
        `INSERT INTO bank_accounts (company_id, code, name, bank_name, account_number)
         VALUES ($1, $2, 'Main', 'Bank', '001') RETURNING id`,
        [w.companyId, `${w.tag}B${nextSeq()}`]
      );
      const debitNote = await voucher(w, "Debit Note");
      await line(w, debitNote, { ledger_account_id: await ledger(w, "Purchases", "Expense") }, "0", "100");
      await line(w, debitNote, { bank_account_id: bank }, "100");
      const res = await read(w, debitNote);
      expect([res.status, res.body.cashAccountId, res.body.cashAccountType, res.body.items]).toEqual([
        200,
        bank,
        "bank",
        [],
      ]);

      const noRefund = await voucher(w, "Credit Note");
      await line(w, noRefund, { ledger_account_id: await ledger(w, "Sales", "Income") }, "100");
      const none = await read(w, noRefund);
      expect([none.body.cashAccountId, none.body.cashAccountType]).toEqual([0, ""]);
    }));
});
