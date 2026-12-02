/**
 * Retail Wave 2: the migrated database carries the sale money ladder, the
 * selling, approval and stock-count tables, and the new screens' phrases are
 * translated into Arabic and French.
 *
 * The behaviour behind these columns is exercised elsewhere:
 * - pricing, discounts, original-price snapshots, approvals (fingerprint,
 *   reuse, bcrypt-only manager passwords), promotions, tax and customer
 *   history over HTTP: tests/retail-customers-pricing-tax.test.ts;
 * - stock counts through the movement ledger, including the uncounted-line
 *   and unconfirmed-variance refusals: tests/retail-stock-count.test.ts;
 * - the POS customer picker, discounts, approval dialog and receipt:
 *   tests/ui/pos/retail-pos-*.test.tsx, tests/ui/retail-pos-order-discount.test.tsx
 *   and tests/ui/retail-pos-single-settlement.test.tsx (one tender, no shift);
 * - manager credentials never queued offline: tests/ui/offline-queue-behavior.test.ts;
 * - route registration: config/route-manifest.json and the route manifest gate.
 */
import { describe, expect, it } from "vitest";
import { pool } from "../server/db";
import { translateRetailWave2Text } from "../client/src/i18n/retailWave2Translations";

const describeWithDatabase = process.env.DATABASE_URL ? describe : describe.skip;

describe("Retail Wave 2 translations", () => {
  it.each([
    "Physical stock count",
    "Selling settings",
    "Whole-sale discount",
    "Manager approval required",
    "Sales & customer history",
    "Net variance (units)",
  ])("translates %s into Arabic and French", (phrase) => {
    const ar = translateRetailWave2Text(phrase, "ar");
    const fr = translateRetailWave2Text(phrase, "fr");
    expect(ar).toMatch(/[؀-ۿ]/);
    expect(fr).toBeTruthy();
    expect(fr).not.toBe(phrase);
  });
});

describeWithDatabase("Retail Wave 2 — migrated schema", () => {
  it("has the Wave 2 tables in the migrated database", async () => {
    const tables = await pool.query<{ table_name: string }>(
      `SELECT table_name FROM information_schema.tables
       WHERE table_schema = 'public' AND table_name = ANY($1::text[]) ORDER BY table_name`,
      [
        [
          "retail_pos_settings",
          "retail_promotions",
          "retail_discount_approvals",
          "retail_stock_count_sessions",
          "retail_stock_count_lines",
          "retail_stock_count_events",
        ],
      ]
    );
    expect(tables.rows.map((row) => row.table_name)).toEqual([
      "retail_discount_approvals",
      "retail_pos_settings",
      "retail_promotions",
      "retail_stock_count_events",
      "retail_stock_count_lines",
      "retail_stock_count_sessions",
    ]);
  });

  it("keeps the sale money ladder, the original price and the approval and count state columns", async () => {
    const expected = [
      "retail_discount_approvals.consumed_sale_id",
      "retail_pos_sale_items.approved_by_user_id",
      "retail_pos_sale_items.gross_unit_price",
      "retail_pos_sale_items.line_discount_amount",
      "retail_pos_sale_items.line_discount_type",
      "retail_pos_sale_items.original_unit_price",
      "retail_pos_sale_items.price_override",
      "retail_pos_sale_items.promotion_id",
      "retail_pos_sales.approved_by_user_id",
      "retail_pos_sales.customer_id",
      "retail_pos_sales.customer_name",
      "retail_pos_sales.discount_total",
      "retail_pos_sales.list_subtotal",
      "retail_pos_sales.order_discount_amount",
      "retail_pos_sales.order_discount_type",
      "retail_pos_sales.subtotal",
      "retail_pos_sales.tax_amount",
      "retail_pos_sales.tax_enabled",
      "retail_pos_sales.tax_inclusive",
      "retail_stock_count_lines.expected_live_quantity",
      "retail_stock_count_lines.movement_delta",
      "retail_stock_count_lines.recount_required",
      "retail_stock_count_sessions.finalized_result",
    ];
    const columns = await pool.query<{ name: string }>(
      `SELECT table_name || '.' || column_name AS name FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name || '.' || column_name = ANY($1::text[])
        ORDER BY 1`,
      [expected]
    );
    expect(columns.rows.map((row) => row.name)).toEqual(expected);
  });
});
