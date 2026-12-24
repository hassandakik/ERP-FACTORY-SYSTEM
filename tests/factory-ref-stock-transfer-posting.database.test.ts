/** Moving REF bales between factory locations and taking the move back, over HTTP on real stock. */
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { rowInserter } from "./helpers/insertRow";

const BASE = "/api/factory/ref-stock-transfers";

async function stockWorld(world: FactoryWorld) {
  const insert = rowInserter(world.one);
  const { companyId, locationId: yard, agent, q, tag } = world;
  const shop = await insert("locations", { company_id: companyId, code: `${tag}S`, name: "Shop" });
  const product = async (code: string, quantity: string, value: string) => {
    const productId = await insert("factory_bale_products", {
      company_id: companyId,
      code: `${tag}${code}`,
      name: `Mix ${code}`,
      article_code: `${tag}${code}`,
    });
    const itemId = await insert("stock_items", {
      company_id: companyId,
      code: `${tag}${code}`,
      name: `Mix ${code}`,
      uom: "BALE",
    });
    await insert("inventory", {
      company_id: companyId,
      location_id: yard,
      stock_item_id: itemId,
      quantity,
      total_value: value,
      average_rate: String(Number(value) / Number(quantity)),
    });
    return { productId, itemId };
  };
  const bale = (productId: number, ref: string, extra: Record<string, unknown> = {}) =>
    insert("factory_bales", {
      company_id: companyId,
      reference_number: `${tag}-${ref}`,
      bale_code: `${tag}-${ref}`,
      product_id: productId,
      product_name: "Mix",
      status: "IN_STOCK",
      erp_location_id: yard,
      weight_kg: "45",
      ...extra,
    });
  const refs = (...names: string[]) => names.map((name) => `${tag}-${name}`);
  const post = (path: string, body: Record<string, unknown>) =>
    agent.post(BASE + path).send({ expectedCompanyId: companyId, ...body });
  const stock = (itemId: number) =>
    q(
      "SELECT location_id, quantity::float8 AS quantity, total_value::float8 AS value FROM inventory WHERE stock_item_id=$1 ORDER BY location_id",
      [itemId]
    );
  return { ...world, yard, shop, product, bale, refs, post, stock };
}

describe("REF stock transfers", () => {
  it("moves the bales with their value, answers a retry once and restores everything on reversal", async () => {
    await withFactoryWorld(async (world) => {
      const w = await stockWorld(world);
      const cream = await w.product("CREAM", "4", "100");
      const shoes = await w.product("SHOES", "1", "33.33");
      await w.bale(cream.productId, "A");
      await w.bale(cream.productId, "B");
      await w.bale(shoes.productId, "C");
      const body = {
        sourceLocationId: w.yard,
        destinationLocationId: w.shop,
        references: w.refs("a", "B", "C"),
        notes: "To the shop",
      };
      const options = await w.agent.get(BASE + "/options").query({ expectedCompanyId: w.companyId });
      expect(options.body.locations.map((row: { name: string }) => row.name)).toEqual(["Shop", "Yard"]);
      const preview = await w.post("/preview", body);
      expect(preview.body.map((row: { error?: string }) => row.error)).toEqual([undefined, undefined, undefined]);

      const requestId = randomUUID();
      const posted = await w.post("/confirm", { ...body, requestId });
      expect(posted.status, posted.text).toBe(200);
      expect(posted.body).toMatchObject({
        voucherNumber: `ST-${requestId}`,
        sourceLocationName: "Yard",
        destinationLocationName: "Shop",
        createdBy: w.username,
        notes: "To the shop",
        reversed: false,
      });
      expect(posted.body.items).toHaveLength(3);
      expect(await w.stock(cream.itemId)).toEqual([
        { location_id: w.yard, quantity: 2, value: 50 },
        { location_id: w.shop, quantity: 2, value: 50 },
      ]);
      expect((await w.stock(shoes.itemId)).at(-1)).toEqual({ location_id: w.shop, quantity: 1, value: 33.33 });
      const moved = () =>
        w.q("SELECT count(*)::int AS n FROM factory_bales WHERE company_id=$1 AND erp_location_id=$2", [
          w.companyId,
          w.shop,
        ]);
      expect(await moved()).toEqual([{ n: 3 }]);

      expect((await w.post("/confirm", { ...body, requestId })).body.voucherNumber).toBe(`ST-${requestId}`);
      const changed = await w.post("/confirm", { ...body, references: w.refs("A"), requestId });
      expect([changed.status, changed.body.message]).toEqual([409, "This request ID belongs to a different transfer."]);
      expect((await w.stock(cream.itemId))[0]).toMatchObject({ quantity: 2 });

      const undone = await w.post("/reverse", { voucherNumber: `ST-${requestId}` });
      expect(undone.status, undone.text).toBe(200);
      expect(undone.body).toMatchObject({ voucherNumber: `ST-R-${requestId}`, reversalOf: `ST-${requestId}` });
      expect((await w.stock(cream.itemId))[0]).toEqual({ location_id: w.yard, quantity: 4, value: 100 });
      expect((await w.stock(shoes.itemId))[0]).toEqual({ location_id: w.yard, quantity: 1, value: 33.33 });
      expect(await moved()).toEqual([{ n: 0 }]);
      expect((await w.post("/reverse", { voucherNumber: `ST-${requestId}` })).body.voucherNumber).toBe(
        `ST-R-${requestId}`
      );
      const list = await w.agent.get(BASE).query({ expectedCompanyId: w.companyId });
      expect(
        list.body.map((row: { voucherNumber: string; reversed: boolean }) => [row.voucherNumber, row.reversed])
      ).toEqual([
        [`ST-R-${requestId}`, false],
        [`ST-${requestId}`, true],
      ]);
    });
  });

  it("explains every REF that cannot move and moves nothing", async () => {
    await withFactoryWorld(async (world) => {
      const w = await stockWorld(world);
      const cream = await w.product("CREAM", "1", "25");
      await w.bale(cream.productId, "OK1");
      await w.bale(cream.productId, "OK2");
      await w.bale(cream.productId, "SOLD", { status: "SOLD" });
      await w.bale(cream.productId, "ELSEWHERE", { erp_location_id: w.shop });
      await w.bale(cream.productId, "MULTI", { quantity: 2 });
      const orphan = await w.one(
        "INSERT INTO factory_bale_products(company_id, code, name) VALUES($1,$2,'Orphan') RETURNING id",
        [w.companyId, `${w.tag}ORPHAN`]
      );
      await w.bale(orphan, "ORPHAN");
      const body = { sourceLocationId: w.yard, destinationLocationId: w.shop };
      const references = w.refs("OK1", "OK1", "NONE", "SOLD", "ELSEWHERE", "MULTI", "ORPHAN");
      const preview = await w.post("/preview", { ...body, references });
      expect(preview.body.map((row: { error?: string }) => row.error)).toEqual([
        undefined,
        "Duplicate REF code",
        "Factory bale REF not found (independent REF SACs are not supported)",
        "Unavailable: SOLD",
        "Wrong source location",
        "Not an individually tracked one-unit bale",
        "Missing or ambiguous linked inventory item",
      ]);
      const short = await w.post("/confirm", { ...body, references: w.refs("OK1", "OK2"), requestId: randomUUID() });
      expect([short.status, short.body.message]).toEqual([
        409,
        `${w.tag}-OK1: Insufficient linked source inventory for this product. No stock was moved.`,
      ]);
      expect(await w.stock(cream.itemId)).toEqual([{ location_id: w.yard, quantity: 1, value: 25 }]);
    });
  });

  it("refuses wrong companies, places, roles and reversals of anything touched since", async () => {
    await withFactoryWorld(async (world) => {
      const w = await stockWorld(world);
      const cream = await w.product("CREAM", "1", "25");
      const baleId = await w.bale(cream.productId, "A");
      const references = w.refs("A");
      const same = await w.post("/preview", {
        sourceLocationId: w.yard,
        destinationLocationId: w.yard,
        references,
      });
      expect([same.status, same.body.message]).toEqual([400, "Select two different locations."]);
      const foreign = await w.post("/preview", {
        sourceLocationId: w.yard,
        destinationLocationId: 999999999,
        references,
      });
      expect(foreign.body.message).toBe("Select active locations within this factory company.");
      const body = { sourceLocationId: w.yard, destinationLocationId: w.shop, references };
      expect((await w.post("/preview", { ...body, expectedCompanyId: w.companyId + 1 })).status).toBe(409);
      expect((await w.post("/reverse", { voucherNumber: "ST-1" })).status).toBe(400);
      expect((await w.post("/reverse", { voucherNumber: `ST-${randomUUID()}` })).status).toBe(404);
      const clerk = await w.agentFor("Factory User");
      expect((await clerk.post(BASE + "/preview").send({ ...body, expectedCompanyId: w.companyId })).status).toBe(403);

      const requestId = randomUUID();
      expect((await w.post("/confirm", { ...body, requestId })).status).toBe(200);
      await w.q("UPDATE factory_bales SET updated_at = now() + interval '1 minute' WHERE id=$1", [baleId]);
      const touched = await w.post("/reverse", { voucherNumber: `ST-${requestId}` });
      expect([touched.status, touched.body.message]).toEqual([
        409,
        "A transferred bale has changed since posting. Reverse only untouched stock.",
      ]);
      expect((await w.stock(cream.itemId)).at(-1)).toEqual({ location_id: w.shop, quantity: 1, value: 25 });
    });
  });
});
