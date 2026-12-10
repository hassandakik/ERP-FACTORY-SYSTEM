/**
 * Credit and Debit Notes write their voucher lines through the posting
 * engine's entry writer (replaceVoucherEntriesTx, audit item 3.7).
 *
 * The inline snapshots were recorded by running these scenarios against the
 * old direct inserts; the converted create and edit must produce the same
 * voucher_entries rows: accounts, amounts in every currency column, rates and
 * narrations. Each scenario runs in one rolled-back transaction.
 */
import { describe, expect, it } from "vitest";

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { item, ledger } from "./helpers/voucherReadFixture";

async function seed(w: FactoryWorld) {
  const cash = await ledger(w, "Till", "Cash");
  const shirt = await item(w, "Shirt");
  await w.q(
    `INSERT INTO inventory (company_id, location_id, stock_item_id, quantity, total_value, average_rate)
     VALUES ($1, $2, $3, 100, 1000, 10)`,
    [w.companyId, w.locationId, shirt]
  );
  const line = (quantity: string, refundRate: string, inventoryCost: string) => ({
    stockItemId: shirt,
    locationId: w.locationId,
    quantity,
    refundRate,
    inventoryCost,
  });
  return { cash, line };
}

/** The note's lines, by account name, in a fixed order (row ids may differ). */
const lines = (w: FactoryWorld, voucherId: number) =>
  w.q(
    `SELECT COALESCE(la.name, 'bank:' || ve.bank_account_id::text) AS account,
            ve.debit_amount::text AS dr, ve.credit_amount::text AS cr,
            ve.transaction_currency AS cur,
            ve.transaction_debit_amount::text AS tdr, ve.transaction_credit_amount::text AS tcr,
            ve.base_debit_amount::text AS bdr, ve.base_credit_amount::text AS bcr,
            ve.historical_exchange_rate::text AS rate, ve.narration
       FROM voucher_entries ve
       LEFT JOIN ledger_accounts la ON la.id = ve.ledger_account_id
      WHERE ve.voucher_id = $1
      ORDER BY ve.narration, ve.debit_amount, ve.credit_amount`,
    [voucherId]
  );

async function create(w: FactoryWorld, noteType: string, cash: number, items: unknown[]) {
  const res = await w.agent.post("/api/credit-notes").send({
    noteType,
    voucherDate: "2026-06-10",
    cashAccountType: "ledger",
    cashAccountId: cash,
    description: "engine",
    items,
  });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return Number(res.body.voucherId ?? res.body.id ?? res.body.voucher?.id);
}

describe("credit note lines through the posting engine", () => {
  it("creates and edits a credit note with a refund variance", () =>
    withFactoryWorld(async (w) => {
      const { cash, line } = await seed(w);
      const id = await create(w, "Credit Note", cash, [line("2", "20", "10")]);
      expect(await lines(w, id)).toMatchInlineSnapshot(`
        [
          {
            "account": "Till 1",
            "bcr": "40.000000",
            "bdr": "0.000000",
            "cr": "40.00",
            "cur": "USD",
            "dr": "0.00",
            "narration": "Credit Note - cash refund",
            "rate": "1.0000000000",
            "tcr": "40.000000",
            "tdr": "0.000000",
          },
          {
            "account": "Inventory",
            "bcr": "0.000000",
            "bdr": "20.000000",
            "cr": "0.00",
            "cur": "USD",
            "dr": "20.00",
            "narration": "Inventory restored - Credit Note",
            "rate": "1.0000000000",
            "tcr": "0.000000",
            "tdr": "20.000000",
          },
          {
            "account": "Sales Returns & Allowances",
            "bcr": "0.000000",
            "bdr": "20.000000",
            "cr": "0.00",
            "cur": "USD",
            "dr": "20.00",
            "narration": "Variance between refund and inventory cost",
            "rate": "1.0000000000",
            "tcr": "0.000000",
            "tdr": "20.000000",
          },
        ]
      `);

      const edited = await w.agent.patch(`/api/credit-notes/${id}`).send({
        voucherDate: "2026-06-10",
        cashAccountType: "ledger",
        cashAccountId: cash,
        items: [line("3", "15", "10"), line("1", "9", "10")],
      });
      expect(edited.status, JSON.stringify(edited.body)).toBe(200);
      expect(await lines(w, id)).toMatchInlineSnapshot(`
        [
          {
            "account": "Till 1",
            "bcr": "54.000000",
            "bdr": "0.000000",
            "cr": "54.00",
            "cur": "USD",
            "dr": "0.00",
            "narration": "Credit Note - cash refund",
            "rate": "1.0000000000",
            "tcr": "54.000000",
            "tdr": "0.000000",
          },
          {
            "account": "Inventory",
            "bcr": "0.000000",
            "bdr": "10.000000",
            "cr": "0.00",
            "cur": "USD",
            "dr": "10.00",
            "narration": "Inventory restored - Credit Note",
            "rate": "1.0000000000",
            "tcr": "0.000000",
            "tdr": "10.000000",
          },
          {
            "account": "Inventory",
            "bcr": "0.000000",
            "bdr": "30.000000",
            "cr": "0.00",
            "cur": "USD",
            "dr": "30.00",
            "narration": "Inventory restored - Credit Note",
            "rate": "1.0000000000",
            "tcr": "0.000000",
            "tdr": "30.000000",
          },
          {
            "account": "Sales Returns & Allowances",
            "bcr": "0.000000",
            "bdr": "14.000000",
            "cr": "0.00",
            "cur": "USD",
            "dr": "14.00",
            "narration": "Variance between refund and inventory cost",
            "rate": "1.0000000000",
            "tcr": "0.000000",
            "tdr": "14.000000",
          },
        ]
      `);
    }));

  it("creates and edits a debit note whose stated cost differs from the stock's average", () =>
    withFactoryWorld(async (w) => {
      const { cash, line } = await seed(w);
      const id = await create(w, "Debit Note", cash, [line("2", "20", "12")]);
      expect(await lines(w, id)).toMatchInlineSnapshot(`
        [
          {
            "account": "Till 3",
            "bcr": "0.000000",
            "bdr": "40.000000",
            "cr": "0.00",
            "cur": "USD",
            "dr": "40.00",
            "narration": "Debit Note - cash receipt",
            "rate": "1.0000000000",
            "tcr": "0.000000",
            "tdr": "40.000000",
          },
          {
            "account": "Inventory",
            "bcr": "20.000000",
            "bdr": "0.000000",
            "cr": "20.00",
            "cur": "USD",
            "dr": "0.00",
            "narration": "Inventory reduced - Debit Note",
            "rate": "1.0000000000",
            "tcr": "20.000000",
            "tdr": "0.000000",
          },
          {
            "account": "Inventory Revaluation",
            "bcr": "4.000000",
            "bdr": "0.000000",
            "cr": "4.00",
            "cur": "USD",
            "dr": "0.00",
            "narration": "Stock value difference - Debit Note",
            "rate": "1.0000000000",
            "tcr": "4.000000",
            "tdr": "0.000000",
          },
          {
            "account": "Sales Returns & Allowances",
            "bcr": "16.000000",
            "bdr": "0.000000",
            "cr": "16.00",
            "cur": "USD",
            "dr": "0.00",
            "narration": "Variance between debit note amount and inventory cost",
            "rate": "1.0000000000",
            "tcr": "16.000000",
            "tdr": "0.000000",
          },
        ]
      `);

      const edited = await w.agent.patch(`/api/credit-notes/${id}`).send({
        voucherDate: "2026-06-10",
        cashAccountType: "ledger",
        cashAccountId: cash,
        items: [line("4", "11", "9.5")],
      });
      expect(edited.status, JSON.stringify(edited.body)).toBe(200);
      expect(await lines(w, id)).toMatchInlineSnapshot(`
        [
          {
            "account": "Till 3",
            "bcr": "0.000000",
            "bdr": "44.000000",
            "cr": "0.00",
            "cur": "USD",
            "dr": "44.00",
            "narration": "Debit Note - cash receipt",
            "rate": "1.0000000000",
            "tcr": "0.000000",
            "tdr": "44.000000",
          },
          {
            "account": "Inventory",
            "bcr": "40.000000",
            "bdr": "0.000000",
            "cr": "40.00",
            "cur": "USD",
            "dr": "0.00",
            "narration": "Inventory reduced - Debit Note",
            "rate": "1.0000000000",
            "tcr": "40.000000",
            "tdr": "0.000000",
          },
          {
            "account": "Inventory Revaluation",
            "bcr": "0.000000",
            "bdr": "2.000000",
            "cr": "0.00",
            "cur": "USD",
            "dr": "2.00",
            "narration": "Stock value difference - Debit Note",
            "rate": "1.0000000000",
            "tcr": "0.000000",
            "tdr": "2.000000",
          },
          {
            "account": "Sales Returns & Allowances",
            "bcr": "6.000000",
            "bdr": "0.000000",
            "cr": "6.00",
            "cur": "USD",
            "dr": "0.00",
            "narration": "Variance between debit note amount and inventory cost",
            "rate": "1.0000000000",
            "tcr": "6.000000",
            "tdr": "0.000000",
          },
        ]
      `);
    }));
});
