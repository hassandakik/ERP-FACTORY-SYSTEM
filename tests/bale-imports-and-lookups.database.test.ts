/** Bale spreadsheets (check, templates, renames), scanning a bale, moving a bale to another product, and a product's page. */
import { describe, expect, it } from "vitest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { loadingWithBales } from "./helpers/dispatchFlowFixture";
import { workbookFile, type SheetCell } from "./helpers/workbookFile";

const MISSING = 2_147_481_900;
const product = (w: FactoryWorld, code: string, name: string, weight = "30", price = "0") =>
  w.one(
    `INSERT INTO factory_bale_products (company_id, code, article_code, name, weight_per_bale_kg, production_price)
     VALUES ($1, $2, $2, $3, $4, $5) RETURNING id`,
    [w.companyId, code, name, weight, price]
  );
const bale = (w: FactoryWorld, ref: string, fields: Record<string, unknown> = {}) => {
  const cols = Object.keys(fields);
  return w.one(
    `INSERT INTO factory_bales (company_id, bale_code, reference_number, weight_kg, total_cost${cols.map((c) => `, ${c}`).join("")})
     VALUES ($1, $2, $2, 25, 4${cols.map((_, i) => `, $${i + 3}`).join("")}) RETURNING id`,
    [w.companyId, ref, ...Object.values(fields)]
  );
};
const upload = async (w: FactoryWorld, url: string, rows: SheetCell[][]) =>
  w.agent.post(url).attach("file", await workbookFile(rows), "bales.xlsx");

describe("checking a bale import file", () => {
  it("sorts rows into importable ones and ones to fix, with the reason", () =>
    withFactoryWorld(async (w) => {
      const id = await product(w, "ART-A", "Mixed Rags", "30");
      const res = await upload(w, "/api/factory/bales/validate-import", [
        ["Item Barcode", " QUANTITY ", "Production Date"],
        [" art-a ", 2, new Date("2026-05-04T00:00:00Z")],
        ["ART-A", null, "2026-05-05"],
        ["", 1, "2026-05-05"],
        ["NOPE", 1, "2026-05-05"],
        ["ART-A", 0, "2026-05-05"],
        ["ART-A", 1, "someday"],
        ["ART-A", 1, null],
      ]);
      expect(res.status, res.text).toBe(200);
      expect(res.body).toMatchObject({ totalRows: 7, totalBales: 3, totalWeight: 90, totalProducts: 1 });
      expect(res.body.validRows).toEqual([
        expect.objectContaining({
          rowIndex: 2,
          articleCode: "ART-A",
          productId: id,
          quantity: 2,
          weight: 30,
          productionDate: "2026-05-04",
        }),
        expect.objectContaining({ rowIndex: 3, quantity: 1, productionDate: "2026-05-05" }),
      ]);
      expect(res.body.skippedRows.map((row: { reason: string }) => row.reason)).toEqual([
        "Empty article code",
        "Article code not found in products",
        "Invalid quantity (must be > 0)",
        "No valid production date",
        "No valid production date",
      ]);
      expect((await w.agent.post("/api/factory/bales/validate-import")).status).toBe(400);
    }));

  it("offers a template for each kind of import", () =>
    withFactoryWorld(async (w) => {
      for (const [type, first] of [
        ["suppliers", "name,openingBalance"],
        ["raw-stock", "containerNumber,supplierName"],
        ["bales", "baleCode,articleCode"],
        ["opening-raw-stock", "supplier,kg,costPerKg"],
      ]) {
        const res = await w.agent.get(`/api/factory/import/template/${type}`);
        expect(res.headers["content-type"]).toContain("text/csv");
        expect(res.headers["content-disposition"]).toContain(`factory_${type.replace(/-/g, "_")}_template.csv`);
        expect(res.text.startsWith(first)).toBe(true);
      }
      expect((await w.agent.get("/api/factory/import/template/other")).status).toBe(400);
    }));
});

describe("renaming bales from a spreadsheet", () => {
  it("renames the bales of this company and their product, and records it", () =>
    withFactoryWorld(async (w) => {
      const url = "/api/factory/bales/bulk-update-names";
      const productId = await product(w, "ART-A", "Old");
      const linked = await bale(w, `${w.tag}-1`, { product_id: productId, product_name: "Old" });
      const loose = await bale(w, `${w.tag}-2`, { product_name: "Old" });
      const other = await w.one(`INSERT INTO companies (code, name) VALUES ($1::varchar, $1::text) RETURNING id`, [
        `${w.tag}O`,
      ]);
      const foreign = await w.one(
        `INSERT INTO factory_bales (company_id, reference_number, product_name) VALUES ($1, $2, 'Theirs') RETURNING id`,
        [other, `${w.tag}-F`]
      );
      const exported = await w.agent.get("/api/factory/bales/export-names.xlsx");
      expect(exported.headers["content-type"]).toContain("spreadsheetml");
      const res = await upload(w, url, [
        ["ID (do not edit)", "Product Name"],
        [linked, " New "],
        [loose, "Loose"],
        [foreign, "Stolen"],
        ["abc", "x"],
        [loose, ""],
      ]);
      expect(res.body, res.text).toEqual({ updated: 2, skipped: 3, errors: [`Bale ID ${foreign} not found`] });
      const names = await w.q<{ product_name: string }>(
        `SELECT product_name FROM factory_bales WHERE id = ANY($1) ORDER BY id`,
        [[linked, loose, foreign]]
      );
      expect(names.map((row) => row.product_name)).toEqual(["New", "Loose", "Theirs"]);
      expect(await w.q(`SELECT name FROM factory_bale_products WHERE id = $1`, [productId])).toEqual([{ name: "New" }]);
      const audit = await w.q(`SELECT username FROM audit_log WHERE company_id = $1 AND table_name = 'factory_bales'`, [
        w.companyId,
      ]);
      expect(audit).toEqual([{ username: w.username }]);
      expect((await w.agent.post(url)).body.message).toBe("No file uploaded");
      const wrongField = await w.agent.post(url).attach("sheet", Buffer.from("x"), "a.xlsx");
      expect([wrongField.status, wrongField.body.code]).toEqual([400, "UPLOAD_ERROR"]);
    }));
});

describe("scanning a bale", () => {
  it("finds it by code or by its printed label, inside the chosen pressing batch, leaving out scanned ones", () =>
    withFactoryWorld(async (w) => {
      const ref = `${w.tag}-S1`;
      const free = await bale(w, ref, { status: "IN_STOCK" });
      const pressing = await w.one(
        `INSERT INTO factory_pressing_batches (company_id, status) VALUES ($1, 'OPEN') RETURNING id`,
        [w.companyId]
      );
      const pending = await bale(w, `${w.tag}-S2`, { status: "PENDING_PRESSING", pressing_batch_id: pressing });
      await w.q(
        `INSERT INTO bale_label_prints (company_id, approx_weight_kg, article_code, reference_number, production_bale_id)
         VALUES ($1, 25, 'ART-A', 'LABEL-9', $2)`,
        [w.companyId, pending]
      );
      const find = async (code: string, query: object = {}) => {
        const res = await w.agent.get(`/api/factory/bales/lookup/${code}`).query(query);
        return [res.status, res.body?.id ?? res.body?.[0]?.id];
      };
      expect(await find(ref.toLowerCase())).toEqual([200, free]);
      expect(await find(`${w.tag}-S2`, { batchId: pressing })).toEqual([200, pending]);
      expect(await find("label-9", { batchId: pressing })).toEqual([200, pending]);
      expect(await find("label-9", { batchId: MISSING })).toEqual([404, undefined]);
      expect(await find(ref, { excludeIds: `x,${free}` })).toEqual([404, undefined]);
    }));
});

describe("moving a bale to another product", () => {
  const change = (w: FactoryWorld, ref: string, newProductId: number | null) =>
    w.agent.patch(`/api/lookup/reference/${encodeURIComponent(ref)}/change-product`).send({ newProductId });

  it("changes the bale and its label together, and refuses lost, ordered or ambiguous bales", () =>
    withFactoryWorld(async (w) => {
      const target = await product(w, "ART-B", "Shirts");
      const ref = `${w.tag}-M1`;
      const id = await bale(w, ref, { status: "IN_STOCK", article_code: "ART-A" });
      const label = await w.one(
        `INSERT INTO bale_label_prints (company_id, approx_weight_kg, article_code, reference_number, production_bale_id)
         VALUES ($1, 25, 'ART-A', $2, $3) RETURNING id`,
        [w.companyId, ref, id]
      );
      const refused = async (reference: string, productId: number | null, status: number, message: RegExp) => {
        const res = await change(w, reference, productId);
        expect(res.status).toBe(status);
        expect(res.body.message).toMatch(message);
      };
      await refused(ref, null, 400, /newProductId/);
      await refused("--", target, 400, /Reference number is required/);
      await refused("NO-SUCH", target, 404, /Bale not found/);
      await refused(ref, MISSING, 404, /Active target product not found/);
      const done = await change(w, ref.replace("-", ""), target);
      expect(done.status, done.text).toBe(200);
      expect(await w.q(`SELECT product_id, article_code, product_name FROM factory_bales WHERE id = $1`, [id])).toEqual(
        [{ product_id: target, article_code: "ART-B", product_name: "Shirts" }]
      );
      expect(await w.q(`SELECT product_id, article_code FROM bale_label_prints WHERE id = $1`, [label])).toEqual([
        { product_id: target, article_code: "ART-B" },
      ]);
      const lost = `${w.tag}-M2`;
      await bale(w, lost, { status: "LOST" });
      await refused(lost, target, 409, /Recover the lost bale/);
      const { bales } = await loadingWithBales(w, ["10.00"]);
      await refused(bales[0].reference, target, 409, /active or locked order/);
      const twin = `${w.tag}-M3`;
      await bale(w, twin, { status: "IN_STOCK" });
      await bale(w, twin.replace("-", "."), { status: "IN_STOCK" });
      expect((await change(w, twin, target)).status).toBe(409);
    }));
});

describe("a product's page", () => {
  it("adds up what was pressed, what is in stock where, what is loading and what was sold", () =>
    withFactoryWorld(async (w) => {
      const id = await product(w, "ART-A", "Mixed Rags");
      const loading = await loadingWithBales(w, ["10.00", "20.00"]);
      const sold = await loadingWithBales(w, ["30.00"], "FINALIZED");
      await w.q(`UPDATE customer_orders SET invoice_number = 'INV-1' WHERE id = $1`, [sold.orderId]);
      await bale(w, `${w.tag}-P1`, {
        status: "IN_STOCK",
        article_code: "ART-A",
        erp_location_id: w.locationId,
        pressed_at: "2026-05-01",
      });
      await bale(w, `${w.tag}-P2`, { status: "IN_STOCK", article_code: "ART-A", pressed_at: "2026-05-01" });
      await w.q(`UPDATE factory_bales SET product_id = $2 WHERE company_id = $1`, [w.companyId, id]);
      const get = (key: number | string) => w.agent.get(`/api/factory/bale-product-detail/${key}`);
      expect((await get("x")).status).toBe(400);
      expect((await get(MISSING)).status).toBe(404);
      const { body } = await get(id);
      expect(body.sales).toEqual([
        expect.objectContaining({
          orderId: sold.orderId,
          invoiceNumber: "INV-1",
          customerName: "Truck Customer",
          qty: 1,
          total: "30.00",
        }),
      ]);
      expect(body.loaded).toEqual([
        expect.objectContaining({
          orderId: loading.orderId,
          invoiceNumber: `Order #${loading.orderId}`,
          qty: 2,
          pricePerBale: "15.00",
          total: "30.00",
        }),
      ]);
      const may = body.pressed.find((row: { date: string }) => row.date === "2026-05-01");
      expect(may).toMatchObject({ qty: 2, totalWeight: 50, totalCost: 8 });
      expect(body.currentStock).toMatchObject({ totalQty: 2, totalWeight: 50 });
      expect(JSON.stringify(body)).toContain("Yard");
    }));
});

describe("finishing a pressing batch", () => {
  it("needs every pending bale scanned and enough mix, then values the bales and closes the batch", () =>
    withFactoryWorld(async (w) => {
      const mix = await w.one(
        `INSERT INTO mix_batches (company_id, batch_code, cost_per_kg, total_cost, total_weight_kg, used_kg) VALUES ($1, 'MX', 0.5, 50, 40, 0) RETURNING id`,
        [w.companyId]
      );
      const batch = await w.one(
        `INSERT INTO pressing_batches (company_id, status) VALUES ($1, 'PRINTED') RETURNING id`,
        [w.companyId]
      );
      const press = (code: string, weight: number) =>
        w.one(
          `INSERT INTO production_bales (company_id, bale_code, barcode_value, pressing_batch_id, weight_kg, status) VALUES ($1, $2, $2, $3, $4, 'PENDING') RETURNING id`,
          [w.companyId, `${w.tag}${code}`, batch, weight]
        );
      const ids = [await press("A", 15), await press("B", 15.5)];
      const body = { locationId: w.locationId, pressingBatchId: batch, mixBatchId: mix, scannedBaleIds: ids };
      const finish = (patch: object = {}) => w.agent.post("/api/production-bales/finalize").send({ ...body, ...patch });
      for (const [patch, status, message] of [
        [{ locationId: null }, 400, /Location is required/],
        [{ pressingBatchId: null }, 400, /Pressing batch ID is required/],
        [{ mixBatchId: null }, 400, /Mix batch is required/],
        [{ scannedBaleIds: [] }, 400, /No bale IDs/],
        [{ pressingBatchId: MISSING }, 404, /Pressing batch not found/],
        [{ mixBatchId: MISSING }, 404, /Mix batch not found/],
        [{ scannedBaleIds: [ids[0]] }, 400, /expected 2, scanned 1/],
        [{ scannedBaleIds: [ids[0], MISSING] }, 400, /do not belong/],
      ] as const) {
        const res = await finish(patch);
        expect(res.status).toBe(status);
        expect(res.body.message).toMatch(message);
      }
      await w.q(`UPDATE mix_batches SET used_kg = 10 WHERE id = $1`, [mix]);
      expect((await finish()).body.message).toContain("Available: 30.000 kg, Required: 30.500 kg");
      await w.q(`UPDATE mix_batches SET used_kg = 2 WHERE id = $1`, [mix]);
      expect((await finish()).body).toMatchObject({ updated: 2, pressingBatchId: batch });
      const costs = await w.q(
        `SELECT total_cost::numeric(10,2)::text AS cost, status FROM production_bales WHERE pressing_batch_id = $1 ORDER BY id`,
        [batch]
      );
      expect(costs.map((row) => row.cost)).toEqual(["7.50", "7.75"]);
      expect(await w.q(`SELECT used_kg::numeric(10,1)::text AS used FROM mix_batches WHERE id = $1`, [mix])).toEqual([
        { used: "32.5" },
      ]);
      expect((await finish()).body.message).toContain("already been finalized");

      const status = (id: number, value: string) =>
        w.agent.patch(`/api/production-bales/${id}/status`).send({ status: value });
      expect((await status(ids[0], "GONE")).body.message).toContain("Must be one of");
      expect((await status(ids[0], "RESERVED")).body.status).toBe("RESERVED");
      expect((await status(MISSING, "SOLD")).status).toBe(404);
    }));
});
