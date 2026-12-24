/**
 * The steps of a shop stock count: a draft is started, counted, sent for
 * review, partly recounted and finalized once. A step taken out of turn is
 * refused, and a finalized or canceled count cannot be changed any more.
 */
import { describe, expect, it } from "vitest";

import { rowInserter } from "./helpers/insertRow";
import { expectReplies, MISSING_ID, ok, type Reply } from "./helpers/routeReplies";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const base = "/api/pos/retail/stock-counts";

async function shop(w: FactoryWorld) {
  const insert = rowInserter(w.one);
  const company_id = w.companyId;
  const product_id = await insert("retail_products", { company_id, code: "P", name: "Runner" });
  const variant = async (size: string, quantity: string) => {
    const id = await insert("retail_product_variants", { company_id, product_id, size, barcode: `B${size}` });
    await insert("retail_variant_inventory", {
      company_id,
      variant_id: id,
      location_id: w.locationId,
      quantity,
      average_cost: "2",
    });
    return id;
  };
  const [small, large] = [await variant("S", "5"), await variant("L", "3")];
  const create = async (body: object = {}) =>
    (await ok(w, "post", base, { locationId: w.locationId, ...body }, 201)) as {
      id: number;
      status: string;
      lines: { id: number; variantId: number }[];
    };
  const steps = (id: number, lineId: number) => {
    const url = `${base}/${id}`;
    const send = (step: string, status: number, message: string, body: object = {}): Reply => [
      "post",
      `${url}/${step}`,
      body,
      status,
      message,
    ];
    return { url, line: `${url}/lines/${lineId}`, send };
  };
  const events = (id: number) =>
    w.q("SELECT event_type, note FROM retail_stock_count_events WHERE session_id = $1 ORDER BY id", [id]);
  const onHand = () =>
    w.q(
      "SELECT size, quantity::float8 AS quantity FROM retail_variant_inventory i JOIN retail_product_variants v ON v.id = i.variant_id WHERE i.company_id = $1 ORDER BY size",
      [w.companyId]
    );
  return { insert, small, large, create, steps, events, onHand, product_id };
}

describe("a shop stock count", () => {
  it("goes from draft to review and back for a recount, then changes the stock once", async () => {
    await withFactoryWorld(
      async (w) => {
        const s = await shop(w);
        const draft = await s.create({ startNow: false });
        expect(draft).toMatchObject({ status: "draft", lines: [] });
        const { url, send } = s.steps(draft.id, 0);
        await expectReplies(w, [
          send("scan", 409, "Cannot count on a draft stock count", { barcode: "BS" }),
          send("finalize", 409, "Start the stock count before finalizing it"),
          send("review", 409, "Cannot move a draft stock count to review"),
        ]);
        const { session } = await ok(w, "post", `${url}/start`);
        const lineOf = (variantId: number) =>
          session.lines.find((line: { variantId: number }) => line.variantId === variantId).id;
        await expectReplies(w, [
          send("start", 409, "This stock count has already started"),
          send("scan", 400, "Invalid request data", {}),
          send("scan", 400, "Variant does not belong to this company", { variantId: MISSING_ID }),
          send("recount", 400, "No lines are flagged for recount"),
          ["patch", `${url}/lines/${MISSING_ID}`, { countedQuantity: 1 }, 404, "Stock count line not found"],
          ["patch", `${url}/lines/${MISSING_ID}`, { notes: "x" }, 400, "Stock count line not found"],
        ]);
        await ok(w, "post", `${url}/scan`, { variantId: s.small, quantity: 4 });
        const large = `${url}/lines/${lineOf(s.large)}`;
        expect(await ok(w, "patch", large, { countedQuantity: 3, recountRequired: true })).toMatchObject({
          countedQuantity: 3,
          status: "counted",
          recountRequired: true,
        });
        // An empty change, a note and an erased note leave the recount flag alone.
        for (const body of [null, { notes: " Shelf 2 " }, { notes: null }])
          expect(await ok(w, "patch", large, body)).toEqual({ lineId: lineOf(s.large), recountRequired: true });
        expect((await ok(w, "post", `${url}/review`)).session.status).toBe("review");
        await expectReplies(w, [
          send("scan", 409, "This stock count is in review", { variantId: s.small }),
          send("finalize", 409, "1 line(s) differ from the snapshot. Confirm the variance to finalize."),
        ]);
        await ok(w, "post", `${url}/recount`);
        const [again] = (await ok(w, "get", url)).lines.filter((line: { id: number }) => line.id === lineOf(s.large));
        expect(again).toMatchObject({ countedQuantity: null, status: "uncounted", recountRequired: false });
        await ok(w, "post", `${url}/recount`, { lineIds: [lineOf(s.large)], notes: "Once more" });
        await expectReplies(w, [
          send("finalize", 409, "1 line(s) have not been counted. Count them, or finalize with allowUncounted"),
        ]);
        const closing = { allowUncounted: true, confirmVariance: true, notes: "Closed" };
        const done = await ok(w, "post", `${url}/finalize`, closing, 201);
        const figures = {
          movementCount: 1,
          varianceLineCount: 1,
          uncountedLineCount: 1,
          varianceQuantityTotal: -1,
          varianceValueTotal: 2,
        };
        expect(done).toMatchObject({ ...figures, replayed: false, session: { status: "finalized", notes: "Closed" } });
        expect(await ok(w, "post", `${url}/finalize`)).toMatchObject({ ...figures, replayed: true });
        expect(await s.onHand()).toEqual([
          { size: "L", quantity: 3 },
          { size: "S", quantity: 4 },
        ]);
        await expectReplies(w, [
          send("start", 409, "Finalized stock counts cannot be restarted"),
          send("recount", 409, "Cannot recount a finalized stock count"),
          ["patch", large, { notes: "late" }, 409, "Cannot edit a finalized stock count"],
        ]);
        expect(await s.events(draft.id)).toEqual(
          expect.arrayContaining([
            { event_type: "note", note: " Shelf 2 ".trim() },
            { event_type: "note", note: null },
            { event_type: "finalized", note: "Closed" },
          ])
        );
        const variance = await ok(w, "get", `${url}/variance`);
        expect(JSON.stringify(variance)).toContain('"difference":-1');
      },
      { companyType: "retail" }
    );
  });

  it("can be canceled, after which every step is refused", async () => {
    await withFactoryWorld(
      async (w) => {
        const s = await shop(w);
        const made = await s.create({ includeAllVariants: true });
        const { url, line, send } = s.steps(made.id, made.lines[0].id);
        await ok(w, "post", `${url}/cancel`, { reason: "Wrong shop" });
        await expectReplies(w, [
          send("start", 409, "Canceled stock counts cannot be restarted"),
          send("scan", 409, "Cannot count on a canceled stock count", { variantId: s.small }),
          send("recount", 409, "Cannot recount a canceled stock count"),
          send("finalize", 409, "Canceled stock counts cannot be finalized"),
          ["patch", line, { recountRequired: true }, 409, "Cannot edit a canceled stock count"],
        ]);
        expect(await s.onHand()).toEqual([
          { size: "L", quantity: 3 },
          { size: "S", quantity: 5 },
        ]);
      },
      { companyType: "retail" }
    );
  });

  it("writes stock for an item that was not expected, and lists the counts by date and column", async () => {
    await withFactoryWorld(
      async (w) => {
        const s = await shop(w);
        const made = await s.create();
        const { url } = s.steps(made.id, 0);
        const extra = await s.insert("retail_product_variants", {
          company_id: w.companyId,
          product_id: s.product_id,
          size: "XL",
          barcode: "BXL",
        });
        const scan = await ok(w, "post", `${url}/scan`, { variantId: extra, quantity: 2 });
        expect(scan).toMatchObject({ unexpected: true, status: "unexpected", countedQuantity: 2 });
        await ok(w, "post", `${url}/finalize`, { allowUncounted: true, confirmVariance: true }, 201);
        expect(await s.onHand()).toContainEqual({ size: "XL", quantity: 2 });

        const page = async (query: string) => ok(w, "get", `${base}/page?${query}`);
        expect((await page("from=2020-01-01&to=2099-01-01")).items).toHaveLength(1);
        expect((await page("from=2099-01-01")).items).toEqual([]);
        const sorted = (field: string, direction: string) =>
          page(`headerFilters=${encodeURIComponent(JSON.stringify({ filters: {}, sort: { field, direction } }))}`);
        await s.create({ startNow: false });
        const lines = async (field: string, direction: string) =>
          (await sorted(field, direction)).items.map((row: { status: string }) => row.status);
        expect(await lines("lines", "desc")).toEqual(["finalized", "draft"]);
        expect(await lines("lines", "asc")).toEqual(["draft", "finalized"]);
        expect(await lines("session", "asc")).toEqual(["finalized", "draft"]);
        expect(await page("headerField=session&headerSearch=&headerOffset=1")).toMatchObject({ nextOffset: null });
      },
      { companyType: "retail" }
    );
  });
});
