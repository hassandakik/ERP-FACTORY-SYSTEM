/**
 * Factory reads that must cope with incomplete records: the stock query with
 * uncategorised products and unassigned bales, the deleted-items list with
 * unnamed records, and the pinned accounts of the financial snapshot.
 */
import { describe, expect, it } from "vitest";

import { rowInserter } from "./helpers/insertRow";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { expectReplies, ok } from "./helpers/routeReplies";

const REPORT = "/api/factory/stock-query-report";
const PINS = "/api/snapshot-pinned-accounts";

async function stock(w: FactoryWorld) {
  const insert = rowInserter(w.one);
  const company_id = w.companyId;
  const clothes = await insert("factory_categories", { company_id, name: "Clothes" });
  const coats = await insert("factory_bale_products", {
    company_id,
    name: "Coats",
    code: "C-1",
    article_code: "ART-C",
    category_id: clothes,
  });
  const rags = await insert("factory_bale_products", { company_id, name: "Rags", code: "R-1" });
  const loose = await insert("factory_bale_products", { company_id, name: "Loose", code: "" });
  const bale = (product_id: number | null, reference_number: string, extra: object = {}) =>
    insert("factory_bales", {
      company_id,
      product_id,
      reference_number,
      status: "IN_STOCK",
      weight_kg: "50",
      ...extra,
    });
  await bale(coats, "B1", { erp_location_id: w.locationId });
  await bale(coats, "B2", { erp_location_id: w.locationId });
  await bale(rags, "B3");
  await bale(null, "B4");
  const customer_id = await insert("customers", { company_id, code: "CU", legal_name: "Buyer" });
  const sell = async (order_date: string, extra: object, reference: string, price_used: string) => {
    const bale_id = await bale(coats, reference, { status: "SOLD" });
    const order_id = await insert("customer_orders", {
      company_id,
      customer_id,
      order_date,
      status: "FINALIZED",
      location_id: w.locationId,
      ...extra,
    });
    await insert("customer_order_bales", {
      order_id,
      bale_id,
      bale_reference: reference,
      location_id: w.locationId,
      price_used,
      weight: "50",
    });
    return order_id;
  };
  const plain = await sell("2026-03-01", {}, "S1", "80");
  const shipped = await sell("2026-04-01", { container_number: "MSKU1", invoice_number: "INV-9" }, "S2", "90");
  return { clothes, coats, rags, loose, plain, shipped, customer_id };
}

describe("factory stock query", () => {
  it("counts the free bales of every product and lists the finalized sales", async () => {
    await withFactoryWorld(async (w) => {
      const s = await stock(w);
      const all = await ok(w, "get", REPORT);
      expect(all.products).toEqual([
        expect.objectContaining({
          id: s.coats,
          code: "ART-C",
          bales: 2,
          kg: 100,
          soldBales: 2,
          soldKg: 100,
          salesValue: 170,
        }),
        expect.objectContaining({ id: s.loose, code: "", bales: 0, locations: [], categoryName: "Uncategorized" }),
        expect.objectContaining({
          id: s.rags,
          code: "R-1",
          categoryId: null,
          locations: [{ id: null, name: "Unassigned", bales: 1, kg: 50 }],
        }),
      ]);
      expect(all.sales).toEqual([
        expect.objectContaining({
          orderId: s.shipped,
          invoiceNumber: "INV-9",
          containerNumber: "MSKU1",
          pricePerBale: 90,
        }),
        expect.objectContaining({
          orderId: s.plain,
          invoiceNumber: `Order #${s.plain}`,
          containerNumber: null,
          total: 80,
        }),
      ]);
      expect(all.categories).toEqual([
        { id: s.clothes, name: "Clothes" },
        { id: 0, name: "Uncategorized" },
      ]);
      expect(all.containers).toEqual(["MSKU1"]);
    });
  });

  it("narrows the sales by date, container and customer and the products by category", async () => {
    await withFactoryWorld(async (w) => {
      const s = await stock(w);
      const orders = async (query: string) =>
        (await ok(w, "get", `${REPORT}?${query}`)).sales.map((sale: { orderId: number }) => sale.orderId);
      expect(await orders("from=2026-03-15")).toEqual([s.shipped]);
      expect(await orders("to=2026-03-15")).toEqual([s.plain]);
      expect(await orders("from=2026-03-01&to=2026-04-01")).toEqual([s.shipped, s.plain]);
      expect(await orders("container=MSKU1")).toEqual([s.shipped]);
      expect(await orders(`customerId=${s.customer_id + 1}`)).toEqual([]);
      const clothes = await ok(w, "get", `${REPORT}?categoryId=${s.clothes}&locationId=${w.locationId}`);
      expect(clothes.products.map((product: { id: number }) => product.id)).toEqual([s.coats]);
      const wrong = "Invalid Stock Query filters";
      await expectReplies(w, [
        ["get", `${REPORT}?from=yesterday`, null, 400, wrong],
        ["get", `${REPORT}?to=2026-13-45`, null, 400, wrong],
        ["get", `${REPORT}?from=2026-04-01&to=2026-03-01`, null, 400, wrong],
        ["get", `${REPORT}?locationId=x`, null, 400, wrong],
        ["get", `${REPORT}?categoryId=-1`, null, 400, wrong],
      ]);
    });
  });
});

describe("deleted items without names", () => {
  it("falls back to the record's number, and shows sales whose location is gone", async () => {
    await withFactoryWorld(async (w) => {
      const insert = rowInserter(w.one);
      const company_id = w.companyId;
      const deleted_at = "2026-05-01T00:00:00Z";
      const gone = { company_id, deleted_at };
      const supplier_id = await insert("factory_suppliers", { company_id, name: "Mill" });
      const customer_id = await insert("customers", { company_id, code: "CU", legal_name: "Buyer" });
      const product = await insert("factory_bale_products", { ...gone, name: "Nameless", code: "" });
      const container = await insert("factory_containers", { ...gone, supplier_id, container_number: "" });
      const adjustment = await insert("factory_raw_material_adjustments", {
        ...gone,
        type: "",
        kg: "0",
        date: "2026-04-01",
      });
      const batch = await insert("factory_mix_batches", gone);
      const bale = await insert("factory_bales", { ...gone, reference_number: "" });
      const proforma = await insert("customer_proformas", { ...gone, customer_id, name: "" });
      const order = await insert("customer_orders", { ...gone, customer_id, order_date: "2026-04-01" });
      const location_id = await insert("locations", { ...gone, name: "Old shop", code: "OLD" });
      const voucher = { company_id, voucher_date: "2026-04-02", total_amount: "12", location_id };
      await insert("vouchers", { ...voucher, voucher_number: "", voucher_type: "", deleted_at });
      const sale = await insert("vouchers", { ...voucher, voucher_number: "POS-1", voucher_type: "Sales" });
      const list = await ok(w, "get", "/api/deleted-items");
      expect(list.factoryBaleProducts).toEqual([expect.objectContaining({ id: product, name: "Nameless", code: "-" })]);
      expect(list.factoryContainers[0]).toMatchObject({ name: `Container #${container}`, code: "-" });
      expect(list.factoryRawMaterialAdjustments[0]).toMatchObject({ name: "Adj 0.000 kg", code: String(adjustment) });
      expect(list.factoryMixBatches[0]).toMatchObject({ name: `Mix batch #${batch}`, code: "-" });
      expect(list.factoryBales[0]).toMatchObject({ name: `Bale #${bale}`, code: "-" });
      expect(list.customerProformas[0]).toMatchObject({ name: `Proforma #${proforma}`, code: "-" });
      expect(list.customerOrders[0]).toMatchObject({ name: `Order #${order}`, code: "DRAFT", amount: 0 });
      expect(list.vouchers).toEqual([
        expect.objectContaining({ name: "Unknown Voucher", code: "-", amount: 12, locationName: null }),
      ]);
      expect(list.orphanedPosSales).toEqual([
        expect.objectContaining({ id: sale, name: "POS-1", locationName: "Old shop (Deleted)", amount: 12 }),
      ]);
      expect(list.totalCount).toBe(10);
    });
  });
});

describe("accounts pinned to a financial snapshot card", () => {
  it("pins a cash account to the cash and bank card, renames it and removes it", async () => {
    await withFactoryWorld(async (w) => {
      const pin = (accountName: string) => ({ accountId: "cash/7", accountType: "bank", accountName });
      expect(await ok(w, "get", `${PINS}/cashbank`)).toEqual([]);
      const first = await ok(w, "post", `${PINS}/cashbank`, pin("Safe"));
      expect(first).toMatchObject({
        companyId: w.companyId,
        cardKey: "cashbank",
        accountId: "cash/7",
        accountName: "Safe",
      });
      expect((await ok(w, "post", `${PINS}/cashbank`, pin("Main safe"))).id).toBe(first.id);
      await ok(w, "post", `${PINS}/supplier`, pin("Mill"));
      expect(await ok(w, "get", `${PINS}/cashbank`)).toEqual([
        expect.objectContaining({ id: first.id, accountName: "Main safe" }),
      ]);
      expect(await ok(w, "delete", `${PINS}/cashbank/cash%2F7`)).toEqual({ success: true });
      expect(await ok(w, "get", `${PINS}/cashbank`)).toEqual([]);
      expect(await ok(w, "get", `${PINS}/supplier`)).toHaveLength(1);
      await expectReplies(w, [
        ["get", `${PINS}/payroll`, null, 400, "Invalid cardKey"],
        ["post", `${PINS}/payroll`, pin("Safe"), 400, "Invalid cardKey"],
        ["delete", `${PINS}/payroll/1`, null, 400, "Invalid cardKey"],
        [
          "post",
          `${PINS}/cashbank`,
          { ...pin("Safe"), accountId: "" },
          400,
          "accountId, accountType, and accountName are required",
        ],
      ]);
    });
  });
});
