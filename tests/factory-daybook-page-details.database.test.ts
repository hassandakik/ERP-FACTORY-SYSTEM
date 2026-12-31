/**
 * The Daybook reads the bale lists of the requested page only, and ranks only
 * stored entries for repeats. Every page must still show each row's own bales,
 * and a repeated invoice once.
 */
import { expect, it } from "vitest";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";

interface DaybookItem {
  id: number;
  txType: string;
  txDate: string;
  description: string;
  amountUsd: string;
  metaJson: string | null;
}

const allDates = { startDate: "", endDate: "", pagination: 1 };
const baleIds = (item: DaybookItem): number[] =>
  JSON.parse(item.metaJson ?? '{"bales":[]}').bales.map((bale: { id: number }) => bale.id);

it("shows each production row's own bales on every page and a repeated invoice once", () =>
  withFactoryWorld(async (w) => {
    const product = await w.one(
      `INSERT INTO factory_bale_products (company_id, code, article_code, name, production_price)
       VALUES ($1, $2, $2, 'Summer mix', 12.5) RETURNING id`,
      [w.companyId, `${w.tag}A`]
    );
    const bale = (n: number, date: string) =>
      w.one(
        `INSERT INTO factory_bales (company_id, product_id, reference_number, status, stock_entry_date, weight_kg)
         VALUES ($1, $2, $3, 'IN_STOCK', $4, 45) RETURNING id`,
        [w.companyId, product, `${w.tag}-${n}`, date]
      );
    const event = (ids: number[], author: string | null) =>
      w.q(
        `INSERT INTO factory_daybook_entries (company_id, tx_date, tx_type, description, created_by, meta_json)
         VALUES ($1, '2026-01-01', 'BALE_STOCK_ENTRY', 'Audit event', $2, $3)`,
        [w.companyId, author, JSON.stringify({ bales: ids.map((id) => ({ id })) })]
      );
    const [a, b, c, unlinked] = [
      await bale(1, "2026-03-03"),
      await bale(2, "2026-03-03"),
      await bale(3, "2026-03-02"),
      await bale(4, "2026-03-01"),
    ];
    await event([b, a], w.userId);
    await event([c], "someone-else");
    const customer = await w.one(
      "INSERT INTO customers (company_id, code, legal_name) VALUES ($1, $2, 'Buyer') RETURNING id",
      [w.companyId, `${w.tag}C`]
    );
    const order = await w.one(
      "INSERT INTO customer_orders (company_id, customer_id, order_date) VALUES ($1, $2, '2026-03-04') RETURNING id",
      [w.companyId, customer]
    );
    for (const text of ["Older invoice", "Current invoice"]) {
      await w.q(
        `INSERT INTO factory_daybook_entries
           (company_id, tx_date, tx_type, description, created_by, reference_id, meta_json, amount_usd)
         VALUES ($1, '2026-03-04', 'INVOICE', $2, $3, $4, '{"note":"kept"}', 5)`,
        [w.companyId, text, w.userId, order]
      );
    }

    const read = async (query: Record<string, unknown>) => {
      const { body } = await w.agent
        .get("/api/factory/daybook")
        .query({ ...allDates, ...query })
        .expect(200);
      return body as { total: number; items: DaybookItem[] };
    };

    const everything = await read({ limit: 50 });
    expect(everything.items.map((item) => [item.txType, item.txDate, baleIdsOrNote(item)])).toEqual([
      ["INVOICE", "2026-03-04", "kept"],
      ["BALE_STOCK_ENTRY", "2026-03-03", [a, b]],
      ["BALE_STOCK_ENTRY", "2026-03-02", [c]],
      ["BALE_STOCK_ENTRY", "2026-03-01", [unlinked]],
    ]);
    expect(everything.total).toBe(4);
    expect(everything.items[0].description).toBe("Current invoice");
    expect(everything.items[1]).toMatchObject({ description: "2 bales - Summer mix", amountUsd: "25.00" });
    expect(everything.items[1]).not.toHaveProperty("bale_ids");
    expect(JSON.parse(everything.items[1].metaJson ?? "").bales[0]).toMatchObject({
      id: a,
      ref: `${w.tag}-1`,
      productName: "Summer mix",
      productionPrice: "12.50",
    });

    for (const [index, expected] of everything.items.entries()) {
      const page = await read({ limit: 1, page: index + 1 });
      expect(page).toMatchObject({ total: 4, items: [expected] });
    }
    const found = await read({ search: "summer mix", sortOrder: "asc" });
    expect(found.items.map(baleIds)).toEqual([[unlinked], [c], [a, b]]);

    await w.q(
      `INSERT INTO factory_user_profiles (company_id, user_id, display_name, hidden_cost_fields)
       VALUES ($1, $2, 'Own entries only', ARRAY['daybook_own_only'])`,
      [w.companyId, w.userId]
    );
    const own = await read({ txType: "BALE_STOCK_ENTRY" });
    expect(own.total).toBe(1);
    expect(own.items.map(baleIds)).toEqual([[a, b]]);
  }));

function baleIdsOrNote(item: DaybookItem): number[] | string {
  return item.txType === "BALE_STOCK_ENTRY" ? baleIds(item) : JSON.parse(item.metaJson ?? "{}").note;
}
