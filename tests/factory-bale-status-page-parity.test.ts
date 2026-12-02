/**
 * One physical bale must have the same current state in reference lookup,
 * product history (month, all months and year totals), and location inventory.
 *
 * A soft-deleted loading deliberately retains its scan rows for history while
 * releasing its bales. Those rows must never reserve or sell the bale again
 * when a read derives its current state. Each fixture and HTTP request runs in
 * one rolled-back transaction; no production data or financial posting is used.
 */
import { describe, expect, it } from "vitest";

import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

type CurrentState = {
  status: "IN_STOCK" | "LOADING" | "RESERVED_FOR_ORDER" | "SOLD";
  pending: number;
  out: number;
  available: number;
};

type BaleFixture = {
  id: number;
  productId: number;
  reference: string;
  articleCode: string;
};

const AVAILABLE: CurrentState = { status: "IN_STOCK", pending: 0, out: 0, available: 1 };
const LOADING: CurrentState = { status: "LOADING", pending: 1, out: 0, available: 0 };
const RESERVED: CurrentState = { status: "RESERVED_FOR_ORDER", pending: 1, out: 0, available: 0 };
const SOLD: CurrentState = { status: "SOLD", pending: 0, out: 1, available: 0 };

async function createBale(w: FactoryWorld): Promise<BaleFixture> {
  const articleCode = "HMD10022";
  const productId = await w.one(
    `INSERT INTO factory_bale_products
       (company_id, code, name, article_code, production_price, selling_price)
     VALUES ($1, $2, 'MEN MIX PANT CREME 25KG', $3, 10, 30) RETURNING id`,
    [w.companyId, `${w.tag}P`, articleCode]
  );
  const reference = `${w.tag}-REF210820`;
  const id = await w.one(
    `INSERT INTO factory_bales
       (company_id, bale_code, reference_number, product_id, article_code, product_name,
        quantity, weight_kg, total_cost, status, erp_location_id, created_at, stock_entry_date)
     VALUES ($1, $2, $3, $4, $5, 'MEN MIX PANT CREME 25KG',
             1, 25, 10, 'IN_STOCK', $6, '2026-06-15 12:00:00', '2026-06-15') RETURNING id`,
    [w.companyId, `${w.tag}B`, reference, productId, articleCode, w.locationId]
  );
  return { id, productId, reference, articleCode };
}

async function attachOrder(
  w: FactoryWorld,
  bale: BaleFixture,
  status: string,
  options: { deleted?: boolean; foreignCompany?: boolean } = {}
): Promise<number> {
  const companyId = options.foreignCompany
    ? await w.one(
        `INSERT INTO companies (code, name, company_type, base_currency)
         VALUES ($1::varchar, $1::text, 'factory', 'USD') RETURNING id`,
        [`${w.tag}X`]
      )
    : w.companyId;
  const customerId = await w.one(
    `INSERT INTO customers (company_id, code, legal_name)
     VALUES ($1, $2, 'Bale status customer') RETURNING id`,
    [companyId, `${w.tag}C${status}${options.deleted ? "D" : "A"}`]
  );
  const orderId = await w.one(
    `INSERT INTO customer_orders
       (company_id, customer_id, order_date, status, location_id, loading_started_at,
        grand_total, total_qty_bales, deleted_at)
     VALUES ($1, $2, '2026-06-15', $3, $4, '2026-06-15 09:00:00', 30, 1, $5) RETURNING id`,
    [companyId, customerId, status, w.locationId, options.deleted ? new Date("2026-06-16T12:00:00Z") : null]
  );
  await w.q(
    `INSERT INTO customer_order_bales
       (order_id, bale_id, bale_reference, article_code, bale_name, location_id, weight, price_used)
     VALUES ($1, $2, $3, $4, 'MEN MIX PANT CREME 25KG', $5, 25, 30)`,
    [orderId, bale.id, bale.reference, bale.articleCode, w.locationId]
  );
  return orderId;
}

async function assertLookup(
  w: FactoryWorld,
  bale: BaleFixture,
  expected: CurrentState,
  hasLabel: boolean
): Promise<void> {
  const response = await w.agent.get(`/api/lookup/reference/${encodeURIComponent(bale.reference)}`);
  expect(response.status, response.text).toBe(200);
  if (hasLabel) expect(response.body.labelPrint).not.toBeNull();
  else expect(response.body.labelPrint).toBeNull();
  expect.soft(response.body.baleInfo, `lookup ${hasLabel ? "with" : "without"} a printed label`).toMatchObject({
    id: bale.id,
    status: expected.status,
  });
  expect
    .soft(Boolean(response.body.baleInfo?.isInLoadingOrder), "lookup loading flag")
    .toBe(expected.status === "LOADING");
}

async function assertPageParity(w: FactoryWorld, bale: BaleFixture, expected: CurrentState): Promise<void> {
  // The two lookup branches must agree for the same physical bale. A label is
  // deliberately inserted only after exercising the direct factory-bale path.
  await assertLookup(w, bale, expected, false);
  await w.q(
    `INSERT INTO bale_label_prints
       (company_id, reference_number, article_code, product_id, production_bale_id, approx_weight_kg)
     VALUES ($1, $2, $3, $4, $5, 25)`,
    [w.companyId, bale.reference, bale.articleCode, bale.productId, bale.id]
  );
  await assertLookup(w, bale, expected, true);

  const history = `/api/factory/bale-product-history/${bale.productId}/${w.locationId}`;
  for (const suffix of ["/all-bales?year=2026", "/2026/6"]) {
    const response = await w.agent.get(history + suffix);
    expect(response.status, response.text).toBe(200);
    expect(response.body.bales).toHaveLength(1);
    const row = response.body.bales[0];
    expect(row.id).toBe(bale.id);
    // Older payloads expose Loading as IN_STOCK + isInLoadingOrder. This is
    // the page's public display contract, so either representation is valid.
    const displayedStatus = row.status === "IN_STOCK" && row.isInLoadingOrder ? "LOADING" : row.status;
    expect.soft(displayedStatus, `history ${suffix} status`).toBe(expected.status);
    expect.soft(Boolean(row.isInLoadingOrder), `history ${suffix} loading flag`).toBe(expected.status === "LOADING");
  }

  const yearly = await w.agent.get(`${history}/2026`);
  expect(yearly.status, yearly.text).toBe(200);
  expect(yearly.body.monthlyData).toHaveLength(1);
  expect.soft(yearly.body.monthlyData[0], "June movement and availability totals").toMatchObject({
    month: 6,
    balesIn: 1,
    balesOut: expected.out,
    balesPending: expected.pending,
    balesNet: expected.available,
    totalWeightNet: expected.available * 25,
    totalSellingValue: expected.available * 30,
  });
  expect.soft(yearly.body.grandTotal, "current stock snapshot in history totals").toMatchObject({
    balesIn: 1,
    balesOut: expected.out,
    balesPending: expected.pending,
    balesNet: expected.available,
    totalWeightNet: expected.available * 25,
    totalSellingValue: expected.available * 30,
  });

  for (const suffix of ["", "/available"]) {
    const inventory = await w.agent.get(`/api/factory/location-inventory/${w.locationId}${suffix}`);
    expect(inventory.status, inventory.text).toBe(200);
    const row = inventory.body.find((item: { productId: number }) => item.productId === bale.productId);
    const availableCount = row ? row.baleCount - (row.loadingCount ?? 0) : 0;
    expect.soft(availableCount, `location inventory ${suffix || "base"} available count`).toBe(expected.available);
    if (expected.available) {
      expect.soft(row).toMatchObject({ baleCount: 1, totalWeight: 25 });
      if (suffix === "/available") expect.soft(row.availableQty).toBe(1);
      else expect.soft(row.referenceNumbers).toContain(bale.reference);
    }
  }
}

describe("factory bale status across current-stock pages", () => {
  it("keeps a bale returned by deleting its loading in stock despite the retained historical link", async () => {
    await withFactoryWorld(async (w) => {
      const bale = await createBale(w);
      const orderId = await attachOrder(w, bale, "LOADING");
      const deleted = await w.agent.delete(`/api/factory/customer-orders/${orderId}`);
      expect(deleted.status, deleted.text).toBe(200);
      const [retained] = await w.q<{ status: string; deleted: boolean; bale_status: string; links: number }>(
        `SELECT co.status, co.deleted_at IS NOT NULL AS deleted, fb.status AS bale_status,
                (SELECT COUNT(*)::int FROM customer_order_bales WHERE order_id = co.id AND bale_id = fb.id) AS links
         FROM customer_orders co CROSS JOIN factory_bales fb WHERE co.id = $1 AND fb.id = $2`,
        [orderId, bale.id]
      );
      expect(retained).toEqual({ status: "LOADING", deleted: true, bale_status: "IN_STOCK", links: 1 });

      await assertPageParity(w, bale, AVAILABLE);
    });
  });

  it.each([
    { name: "unallocated stock", orderStatus: null, expected: AVAILABLE },
    { name: "a live loading", orderStatus: "LOADING", expected: LOADING },
    { name: "a draft allocation", orderStatus: "DRAFT", expected: LOADING },
    { name: "pending verification", orderStatus: "PENDING_VERIFICATION", expected: RESERVED },
    { name: "a verified allocation", orderStatus: "VERIFIED", expected: RESERVED },
    { name: "a finalized sale with a stale stock status", orderStatus: "FINALIZED", expected: SOLD },
    { name: "a cancelled loading", orderStatus: "CANCELLED", expected: AVAILABLE },
    { name: "a deleted finalized order", orderStatus: "FINALIZED", deleted: true, expected: AVAILABLE },
    {
      name: "another company's retained loading link",
      orderStatus: "LOADING",
      foreignCompany: true,
      expected: AVAILABLE,
    },
  ])("reports one consistent current state for $name", async ({ orderStatus, expected, ...options }) => {
    await withFactoryWorld(async (w) => {
      const bale = await createBale(w);
      if (orderStatus) await attachOrder(w, bale, orderStatus, options);
      await assertPageParity(w, bale, expected);
    });
  });

  it("uses the new live loading after a historical finalized order was deleted", async () => {
    await withFactoryWorld(async (w) => {
      const bale = await createBale(w);
      await attachOrder(w, bale, "FINALIZED", { deleted: true });
      await attachOrder(w, bale, "LOADING");

      await assertPageParity(w, bale, LOADING);
    });
  });
});
