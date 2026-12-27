/** Which loading a bale's label belongs to: a physical link decides, the queue never moves an assigned bale. */
import { describe, expect, it } from "vitest";

import { db } from "../server/db";
import {
  reversePriorityAllocationForDeletedBaleTx,
  runAutomaticPriorityPrintBatch,
} from "../server/services/factory/customer-orders/priority-auto-allocation/priorityAutoAllocation";
import { resolvePriorityAllocationBaleTx } from "../server/services/factory/customer-orders/priority-auto-allocation/resolvePriorityAllocationBaleTx";
import { createTrip, dispatchBase, loadingWithBales } from "./helpers/dispatchFlowFixture";
import { rowInserter } from "./helpers/insertRow";
import { whileChanging, whileFailing } from "./helpers/money99aRoute";
import { asStoredEvidence } from "./helpers/money99aVoucher";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

async function loaded(w: FactoryWorld, extraSettings: object = {}) {
  const insert = rowInserter(w.one);
  await w.q("DELETE FROM factory_settings WHERE company_id = $1", [w.companyId]);
  await insert("factory_settings", { company_id: w.companyId, extra_settings: JSON.stringify(extraSettings) });
  const customer = await insert("customers", { company_id: w.companyId, code: `${w.tag}C`, legal_name: "Buyer" });
  const order = (over: object = {}) =>
    insert("customer_orders", {
      company_id: w.companyId,
      customer_id: customer,
      order_date: "2026-06-01",
      status: "LOADING",
      ...over,
    });
  const orderId = await order();
  const product = await insert("factory_bale_products", { company_id: w.companyId, code: `${w.tag}P`, name: "Pant" });
  const reference = `${w.tag}B1`;
  const baleId = await insert("factory_bales", {
    company_id: w.companyId,
    bale_code: reference,
    reference_number: reference,
    article_code: "PANT",
    product_id: product,
    erp_location_id: w.locationId,
    status: "IN_STOCK",
    weight_kg: "40",
  });
  const link = (to = orderId) =>
    insert("customer_order_bales", {
      order_id: to,
      bale_id: baleId,
      bale_reference: reference,
      location_id: w.locationId,
      weight: "40",
      price_used: "0",
    });
  const resolve = () =>
    db.transaction((tx) =>
      resolvePriorityAllocationBaleTx(
        { companyId: w.companyId, baleId, username: w.username, userId: w.userId, source: "reprint" },
        tx
      )
    );
  const configure = (color: string, priority: number) =>
    insert("customer_order_priority_scan_configs", {
      company_id: w.companyId,
      order_id: orderId,
      color,
      color_key: color,
      priority,
      enabled: false,
    });
  return { insert, order, orderId, product, reference, baleId, link, resolve, configure };
}

describe("a bale already on a loading", () => {
  it("keeps that loading's own colour, or none when the loading has no priority", async () => {
    await withFactoryWorld(async (w) => {
      const { link, resolve, configure, orderId, baleId, reference } = await loaded(w, {
        automaticPriorityPrintingEnabled: true,
      });
      await link();
      expect(await resolve()).toEqual({ done: true, value: null });
      await configure("#2563eb", 8);
      const kept = { baleId, referenceNumber: reference, orderId, source: "manual", existing: true };
      expect(await resolve()).toEqual({ done: true, value: { ...kept, priority: 8, color: "#2563eb" } });
      await rowInserter(w.one)("factory_priority_scan_history", {
        company_id: w.companyId,
        order_id: orderId,
        bale_id: baleId,
        reference_number: reference,
        priority: 1,
        color: "#dc2626",
        business_date: "2026-06-02",
      });
      expect(await resolve()).toEqual({ done: true, value: { ...kept, priority: 1, color: "#dc2626" } });
    });
  });

  it("is never printed in an unreadable colour", async () => {
    await withFactoryWorld(async (w) => {
      const { link, resolve, configure, reference, orderId } = await loaded(w);
      await link();
      await asStoredEvidence(w, () => configure("blueish", 2));
      await expect(resolve()).rejects.toThrow(
        `Bale ${reference} is on priority loading ${orderId} but its configured color is invalid.`
      );
    });
  });
});

it("a free bale goes to the queue only when it is a priority product, the mode is on and it is in stock", async () => {
  await withFactoryWorld(async (w) => {
    const { resolve, product, baleId } = await loaded(w);
    const settings = (extra: object) =>
      w.q("UPDATE factory_settings SET extra_settings = $2 WHERE company_id = $1", [
        w.companyId,
        JSON.stringify(extra),
      ]);
    const held = { done: true, value: null };
    expect(await resolve()).toEqual(held);
    await settings({ automaticPriorityPrintingEnabled: true, nonBalePriorityProductIds: [product] });
    expect(await resolve()).toEqual(held);
    await settings({ automaticPriorityPrintingEnabled: true });
    expect(await resolve()).toMatchObject({ done: false, baleId });
    await w.q("UPDATE factory_bales SET status = 'SOLD' WHERE id = $1", [baleId]);
    expect(await resolve()).toEqual(held);
  });
});

describe("deleting a bale that is on a loading", () => {
  const reverse = (w: FactoryWorld, baleId: number) =>
    db.transaction((tx) =>
      reversePriorityAllocationForDeletedBaleTx(tx, {
        companyId: w.companyId,
        baleId,
        actor: w.username,
        reason: "Damaged",
      })
    );
  const links = (w: FactoryWorld, baleId: number) =>
    w.q("SELECT order_id FROM customer_order_bales WHERE bale_id = $1", [baleId]);

  it("is refused once the loading is finalized, also when that happens meanwhile", async () => {
    await withFactoryWorld(async (w) => {
      const { link, orderId, baleId } = await loaded(w);
      await link();
      const finalize: [string, unknown[]] = [
        "UPDATE customer_orders SET status = 'FINALIZED' WHERE id = $1",
        [orderId],
      ];
      await expect(
        whileChanging(w, /from "customer_orders".*for update/s, finalize, () => reverse(w, baleId))
      ).rejects.toThrow("Cannot delete a bale while its loading is verified, finalized or changing status.");
      await w.q(...finalize);
      await expect(reverse(w, baleId)).rejects.toThrow("Reverse the order financially first.");
      expect(await links(w, baleId)).toEqual([{ order_id: orderId }]);
    });
  });
});

it("a print batch needs 1 to 5000 bales with readable references and ids", async () => {
  await withFactoryWorld(async (w) => {
    const print = (items: Parameters<typeof runAutomaticPriorityPrintBatch>[1]) =>
      runAutomaticPriorityPrintBatch(w.companyId, items, w.username, w.userId);
    const size = "Print batch must contain 1 to 5000 physical bales";
    await expect(print([])).rejects.toThrow(size);
    await expect(print(Array.from({ length: 5001 }, (_, index) => ({ baleId: index + 1 })))).rejects.toThrow(size);
    await expect(print([{ baleId: 1.5 }])).rejects.toThrow("Invalid physical bale ID");
    await expect(print([JSON.parse('{"baleId":1,"referenceNumber":7}')])).rejects.toThrow("Invalid bale reference");
  });
});

describe("the bales of one truck", () => {
  const url = (order: number, trip: number) => `${dispatchBase(order)}/${trip}/allocations`;
  const reserved = (w: FactoryWorld, trip: number) =>
    w.q(
      `SELECT bale_id AS bale FROM factory_loading_dispatch_expected_bales
        WHERE dispatch_id = $1 AND removed_at IS NULL ORDER BY bale_id`,
      [trip]
    );

  it("are filled from the free bales of the article, and released when the plan shrinks", async () => {
    await withFactoryWorld(async (w) => {
      const { orderId, bales } = await loadingWithBales(w, ["10.00", "10.00", "10.00"]);
      const [first, second] = [await createTrip(w, orderId), await createTrip(w, orderId)];
      const put = (trip: number, expectedQty: number, over: object = {}) =>
        w.agent.put(url(orderId, trip)).send({ lines: [{ articleCode: "ART-A", expectedQty }], ...over });
      expect((await put(first, 1, { baleIds: [bales[0].baleId] })).status).toBe(200);
      const failed = await whileFailing(
        w,
        /factory_loading_dispatch_expected_bales\s+SET removed_at|INSERT INTO factory_loading_dispatch_expected/i,
        () => put(second, 2, { autoAssignBales: true })
      );
      expect([failed.status, failed.body.message]).toEqual([500, "Could not save truck allocation"]);
      expect(await reserved(w, second)).toEqual([]);
      expect((await put(second, 2, { autoAssignBales: true })).status).toBe(200);
      expect(await reserved(w, second)).toEqual([{ bale: bales[1].baleId }, { bale: bales[2].baleId }]);
      expect((await put(second, 1, { baleIds: [bales[2].baleId] })).status).toBe(200);
      expect(await reserved(w, second)).toEqual([{ bale: bales[2].baleId }]);
      expect(await reserved(w, first)).toEqual([{ bale: bales[0].baleId }]);
    });
  });
});
