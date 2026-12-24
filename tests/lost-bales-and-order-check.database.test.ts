/**
 * Factory bales reported missing and found again, and the check of a loading
 * against its proforma, through the real routes.
 */
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";

import { rowInserter } from "./helpers/insertRow";
import { MISSING_ID, ok, expectReplies } from "./helpers/routeReplies";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const LOST = "/api/factory/ref-stock-transfers/lost";
const ACTION = "/api/factory/bales/lookup/stock-actions";

async function balesOf(w: FactoryWorld) {
  const insert = rowInserter(w.one);
  const bale = (reference: string, over: Record<string, unknown> = {}) =>
    insert("factory_bales", {
      company_id: w.companyId,
      reference_number: reference,
      article_code: "SHO",
      product_name: "Shoes",
      weight_kg: "50",
      status: "IN_STOCK",
      erp_location_id: w.locationId,
      quantity: 1,
      ...over,
    });
  const customerId = await insert("customers", { company_id: w.companyId, code: `${w.tag}C`, legal_name: "Buyer" });
  const order = (over: Record<string, unknown> = {}) =>
    insert("customer_orders", {
      company_id: w.companyId,
      customer_id: customerId,
      order_date: "2026-05-01",
      status: "LOADING",
      ...over,
    });
  const load = (orderId: number, baleId: number, over: Record<string, unknown> = {}) =>
    insert("customer_order_bales", {
      order_id: orderId,
      bale_id: baleId,
      article_code: "SHO",
      bale_name: "Shoes",
      bale_reference: `L${baleId}`,
      location_id: w.locationId,
      price_used: "20",
      weight: "50",
      ...over,
    });
  return { insert, bale, order, load, customerId };
}

describe("bales reported missing", () => {
  it("says for each reference why it cannot be marked lost, and marks none of them", async () => {
    await withFactoryWorld(async (w) => {
      const { insert, bale, order, load } = await balesOf(w);
      const other = await insert("locations", {
        company_id: w.companyId,
        code: `${w.tag}O`,
        name: "Old store",
        active: false,
      });
      const second = await insert("locations", { company_id: w.companyId, code: `${w.tag}N`, name: "Second" });
      await bale("OK-1");
      await bale("SOLD-1", { status: "SOLD" });
      await bale("NOWHERE-1", { erp_location_id: null });
      await bale("OLD-1", { erp_location_id: other });
      await bale("AWAY-1", { erp_location_id: second });
      await bale("PAIR-1", { quantity: 2 });
      await load(await order(), await bale("LOADED-1"));
      const references = ["ok-1", "OK-1", "NONE", "SOLD-1", "NOWHERE-1", "OLD-1", "AWAY-1", "PAIR-1", "LOADED-1"];
      const body = { expectedCompanyId: w.companyId, sourceLocationId: w.locationId, references };
      const rows: { error?: string; locationName?: string | null }[] = await ok(w, "post", `${LOST}/preview`, body);
      expect(rows.map((row) => row.error ?? "ready")).toEqual([
        "ready",
        "Duplicate REF code",
        "Factory bale not found",
        "Unavailable: SOLD",
        "Last known location is not active",
        "Last known location is not active",
        "Wrong source location",
        "Not an individually tracked one-unit bale",
        "Bale is committed to a loading, dispatch or container plan",
      ]);
      await expectReplies(w, [
        ["post", `${LOST}/preview`, { ...body, sourceLocationId: other }, 400, "Select a valid factory location."],
        [
          "post",
          `${LOST}/confirm`,
          { ...body, references: ["OK-1", "NONE"], requestId: randomUUID() },
          409,
          "NONE: Factory bale not found. Nothing changed.",
        ],
      ]);
      expect(
        await w.q("SELECT id FROM factory_bales WHERE company_id = $1 AND status = 'LOST'", [w.companyId])
      ).toEqual([]);
    });
  });

  it("marks a bale lost once, restores it where it was, and moves it with a transfer voucher", async () => {
    await withFactoryWorld(async (w) => {
      const { insert, bale, order, load } = await balesOf(w);
      const second = await insert("locations", { company_id: w.companyId, code: `${w.tag}N`, name: "Second" });
      const closed = await insert("locations", {
        company_id: w.companyId,
        code: `${w.tag}X`,
        name: "Closed",
        active: false,
      });
      const baleId = await bale("MISS-1");
      const lost = { expectedCompanyId: w.companyId, references: ["miss-1"], requestId: randomUUID() };
      const receipt = await ok(w, "post", `${LOST}/confirm`, lost);
      expect(receipt).toMatchObject({
        voucherNumber: `LOST-${lost.requestId}`,
        notes: "Missing physical bale — retained in book inventory",
        items: [{ reference: "MISS-1", baleId, status: "LOST", locationId: w.locationId }],
      });
      // The same request again answers with the first receipt.
      expect(await ok(w, "post", `${LOST}/confirm`, lost)).toEqual(receipt);
      expect(await ok(w, "get", `${LOST}?expectedCompanyId=${w.companyId}`)).toMatchObject({
        rows: [{ baleId, reference: "MISS-1", status: "LOST" }],
        nextAfterId: null,
      });
      const action = (over: Record<string, unknown> = {}) => ({
        expectedCompanyId: w.companyId,
        baleId,
        reference: "MISS-1",
        expectedStatus: "LOST",
        sourceLocationId: w.locationId,
        destinationLocationId: w.locationId,
        requestId: randomUUID(),
        ...over,
      });
      const changed = "This bale changed or is unavailable. Look it up again.";
      await expectReplies(w, [
        ["post", `${LOST}/confirm`, { ...lost, notes: "Other" }, 409, /belongs to a different stock operation/],
        ["post", ACTION, action({ baleId: MISSING_ID }), 409, changed],
        ["post", ACTION, action({ expectedStatus: "IN_STOCK" }), 409, changed],
        ["post", ACTION, action({ reference: "MISS-2" }), 409, changed],
        [
          "post",
          ACTION,
          action({ destinationLocationId: closed }),
          400,
          "Both locations must be active in this factory.",
        ],
      ]);
      const restore = action({ notes: "Found behind the press" });
      const restored = await ok(w, "post", ACTION, restore);
      expect(restored).toEqual({ reference: "MISS-1", status: "IN_STOCK", locationId: w.locationId });
      expect(await ok(w, "post", ACTION, restore)).toEqual(restored);

      const still = action({ expectedStatus: "IN_STOCK" });
      const orderId = await order();
      await expectReplies(w, [["post", ACTION, still, 400, "Choose a different destination."]]);
      const loaded = await load(orderId, baleId);
      await expectReplies(w, [
        ["post", ACTION, { ...still, destinationLocationId: second }, 409, /Release the bale's/],
      ]);
      await w.q("DELETE FROM customer_order_bales WHERE id = $1", [loaded]);
      const reasons = await w.q(
        "SELECT action, reason FROM audit_log WHERE company_id = $1 AND table_name = 'factory_bales' ORDER BY id",
        [w.companyId]
      );
      expect(reasons).toContainEqual({ action: "restore", reason: "Found behind the press" });
    });
  });
});

describe("a loading checked against its proforma", () => {
  it("adds the container's own extra articles, names each article, and counts free stock", async () => {
    await withFactoryWorld(async (w) => {
      const { insert, bale, order, load, customerId } = await balesOf(w);
      await insert("factory_bale_products", {
        company_id: w.companyId,
        code: "SHO",
        article_code: "SHO",
        name: "Shoes grade A",
      });
      const proformaId = await insert("customer_proformas", {
        company_id: w.companyId,
        customer_id: customerId,
        name: "P1",
      });
      const line = (code: string, name: string, over: Record<string, unknown> = {}) =>
        insert("customer_proforma_lines", {
          proforma_id: proformaId,
          article_code: code,
          product_name: name,
          price_per_bale: "20",
          quantity: "4",
          ...over,
        });
      const shoes = await line("SHO", "Shoes");
      await line("KGS", "By weight", { pricing_mode: "per_kg", price_per_kg: "1.25" });
      const orderId = await order({ proforma_id_used: proformaId });
      const expected = (code: string, over: Record<string, unknown> = {}) =>
        insert("customer_order_expected_lines", {
          company_id: w.companyId,
          order_id: orderId,
          proforma_id: proformaId,
          article_code: code,
          expected_qty: 3,
          ...over,
        });
      await expected("SHO", { proforma_line_id: shoes });
      await expected("KGS");
      await expected("OLD", { product_name: null });
      for (const [code, price] of [
        ["SHO", "18.5"],
        ["NEW", "7"],
      ]) {
        await insert("customer_order_extra_expected_lines", {
          company_id: w.companyId,
          order_id: orderId,
          article_code: code,
          expected_qty: 2,
          price_per_bale: price,
          product_name: code,
        });
      }
      await load(orderId, await bale("C-1"));
      await bale("C-2");
      const summary = await ok(w, "get", `/api/factory/customer-orders/${orderId}/verification-summary`);
      const lines = Object.fromEntries(
        summary.proformaLines.map((row: { articleCode: string }) => [row.articleCode, row])
      );
      expect(lines.SHO).toMatchObject({
        productName: "Shoes grade A",
        expectedQty: 5,
        pricePerBale: "18.5000",
        stockQty: 1,
      });
      expect(lines.KGS).toMatchObject({ productName: "By weight", pricingMode: "per_kg", pricePerKg: 1.25 });
      expect(lines.OLD).toMatchObject({ productName: "OLD", expectedQty: 3, pricePerBale: "0", stockQty: 0 });
      expect(lines.NEW).toMatchObject({ expectedQty: 2, pricingMode: "per_bale" });
      expect(summary).toMatchObject({ totalLoadedBales: 1, totalLoadedWeight: 50, dataSource: "bale_rows" });
    });
  });
});
