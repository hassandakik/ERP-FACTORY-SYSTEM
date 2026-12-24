/** Loading a proforma from stock, scanning by priority, moving bales between locations by reference, and moving a container to another supplier. */
import { describe, expect, it } from "vitest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { workbookFile } from "./helpers/workbookFile";

const bale = (
  w: FactoryWorld,
  reference: string,
  article: string | null,
  location: number | null = w.locationId,
  weight = 40
) =>
  w.one(
    `INSERT INTO factory_bales (company_id, reference_number, bale_code, article_code, product_name, status, quantity, weight_kg, erp_location_id)
     VALUES ($1, $2::text, $2::text, $3::text, 'Sweater', 'IN_STOCK', 1, $4, $5) RETURNING id`,
    [w.companyId, `${w.tag}${reference}`, article, weight, location]
  );
const proforma = async (w: FactoryWorld, lines: [string, number, number, string, number][], active = true) => {
  const customer = await w.one(
    `INSERT INTO customers (company_id, legal_name, code) VALUES ($1, 'Rosa', $2) RETURNING id`,
    [w.companyId, `${w.tag}${lines.length}${active}`]
  );
  const id = await w.one(
    `INSERT INTO customer_proformas (company_id, customer_id, name, is_active) VALUES ($1, $2, 'Spring', $3) RETURNING id`,
    [w.companyId, customer, active]
  );
  for (const [article, quantity, price, mode, perKg] of lines)
    await w.q(
      `INSERT INTO customer_proforma_lines (proforma_id, article_code, product_name, quantity, price_per_bale, pricing_mode, price_per_kg)
       VALUES ($1, $2::text, $2::text, $3, $4, $5, $6)`,
      [id, article, quantity, price, mode, perKg]
    );
  return id;
};

describe("a loading made from a proforma", () => {
  it("reserves the matching bales in stock at the agreed price and says what is short", () =>
    withFactoryWorld(async (w) => {
      const load = (id: number, body: object = { locationId: w.locationId, orderDate: "2026-05-04" }) =>
        w.agent.post(`/api/factory/customer-proformas/${id}/create-loading`).send(body);
      const [a1, a2] = [await bale(w, "A1", "ART-A"), await bale(w, "A2", "ART-A", w.locationId, 50)];
      const b1 = await bale(w, "B1", "ART-B");
      const id = await proforma(w, [
        ["ART-A", 2, 0, "per_kg", 1.5],
        ["ART-B", 3, 70, "per_bale", 0],
        ["ART-C", 1, 9, "per_bale", 0],
      ]);
      expect((await load(id, {})).body.message).toBe("locationId is required");
      expect((await load(999999999)).status).toBe(404);
      expect((await load(await proforma(w, [], true))).body.message).toBe(
        "Proforma has no lines — add article codes first"
      );
      expect((await load(await proforma(w, [["ART-A", 1, 1, "per_bale", 0]], false))).body.message).toBe(
        "Proforma is inactive — cannot create a loading from it"
      );
      const made = await load(id);
      expect(made.status, made.text).toBe(200);
      expect(made.text).toContain("ART-B: 1 eligible bale(s) in stock (need 3)");
      expect(made.text).toContain("ART-C: 0 eligible bales in stock (need 1)");
      expect(
        await w.q(
          `SELECT cob.bale_id, cob.price_used::float AS price FROM customer_order_bales cob JOIN customer_orders co ON co.id = cob.order_id
           WHERE co.company_id = $1 ORDER BY cob.bale_id`,
          [w.companyId]
        )
      ).toEqual([
        { bale_id: a1, price: 60 },
        { bale_id: a2, price: 75 },
        { bale_id: b1, price: 70 },
      ]);
      expect(await w.q(`SELECT DISTINCT status FROM factory_bales WHERE company_id = $1`, [w.companyId])).toEqual([
        { status: "RESERVED_FOR_ORDER" },
      ]);
      const [order] = await w.q(
        `SELECT status, grand_total::float AS total FROM customer_orders WHERE company_id = $1`,
        [w.companyId]
      );
      expect(order).toEqual({ status: "LOADING", total: 205 });
    }));
});

describe("the priority scanner", () => {
  it("sends a bale to the first priority loading that still needs it, and says why another cannot go", () =>
    withFactoryWorld(async (w) => {
      const scan = (query: object) =>
        w.agent.get("/api/factory/customer-orders/loading-list/priority-scan-route").query(query);
      const loading = async (proformaId: number, priority: number, color: string) => {
        const id = await w.one(
          `INSERT INTO customer_orders (company_id, customer_id, proforma_id_used, location_id, order_date, status)
           SELECT company_id, customer_id, id, $2, '2026-05-04', 'LOADING' FROM customer_proformas WHERE id = $1 RETURNING id`,
          [proformaId, w.locationId]
        );
        await w.q(
          `INSERT INTO customer_order_priority_scan_configs (company_id, order_id, priority, color, color_key, enabled) VALUES ($1, $2, $3, $4::text, lower($4::text), true)`,
          [w.companyId, id, priority, color]
        );
        return id;
      };
      const wanted = await proforma(w, [["ART-A", 2, 10, "per_bale", 0]]);
      const order = await loading(wanted, 1, "#2563EB");
      const a1 = await bale(w, "A1", "ART-A");
      await bale(w, "X1", "ART-X");
      await bale(w, "N1", null);
      await bale(w, "L1", "ART-A", null);
      const held = await bale(w, "H1", "ART-A");
      await w.q(
        `INSERT INTO customer_order_bales (order_id, bale_id, bale_reference, weight, price_used, article_code, location_id) VALUES ($1, $2, $3, 40, 10, 'ART-A', $4)`,
        [order, held, `${w.tag}H1`, w.locationId]
      );
      expect((await scan({})).body.message).toBe("code is required");
      expect((await scan({ code: "nothing" })).body.message).toBe("Reference is not available in stock.");
      expect((await scan({ code: `${w.tag}L1` })).body.message).toBe(
        "Reference has no stock location and cannot be routed."
      );
      expect((await scan({ code: `${w.tag}N1` })).body.message).toContain("Reference has no article code");
      expect((await scan({ code: `${w.tag}H1` })).body.message).toContain(`is already in loading #${order} (LOADING).`);
      expect((await scan({ code: `${w.tag}X1` })).body.code).toBe("PRIORITY_SCAN_NOT_REQUIRED");
      const sent = await scan({ code: `${w.tag}a1`.toLowerCase() });
      expect(sent.status, sent.text).toBe(200);
      expect(sent.body).toMatchObject({
        baleId: a1,
        articleCode: "ART-A",
        locationId: w.locationId,
        target: { orderId: order, priority: 1, color: "#2563EB", proformaId: wanted, remainingQty: 1 },
      });
      expect(sent.body.candidates).toHaveLength(1);
      const today = await scan({ view: "today-history" });
      expect(today.body.scans).toEqual([]);
      const same = await scan({ view: "today-history", known: today.body.signature });
      expect(same.body).toMatchObject({ unchanged: true, signature: today.body.signature });
    }));
});

describe("moving bales between locations by reference", () => {
  it("previews what can move, moves the stock value with it once, and puts it back", () =>
    withFactoryWorld(async (w) => {
      const base = "/api/factory/ref-stock-transfers";
      const shop = await w.one(`INSERT INTO locations (company_id, name, code) VALUES ($1, 'Shop', $2) RETURNING id`, [
        w.companyId,
        `${w.tag}S`,
      ]);
      const item = await w.one(
        `INSERT INTO stock_items (company_id, code, name, uom) VALUES ($1, 'ART-A', 'Sweater', 'BALE') RETURNING id`,
        [w.companyId]
      );
      await w.q(
        `INSERT INTO inventory (company_id, location_id, stock_item_id, quantity, average_rate, total_value) VALUES ($1, $2, $3, 4, 25, 100)`,
        [w.companyId, w.locationId, item]
      );
      const moved = await bale(w, "M1", "ART-A");
      await bale(w, "M2", "ART-NONE");
      const scope = { expectedCompanyId: w.companyId };
      const options = await w.agent.get(`${base}/options`).query(scope);
      expect(options.status, options.text).toBe(200);
      expect(options.body.locations.map((row: { name: string }) => row.name)).toEqual(["Shop", "Yard"]);
      expect((await w.agent.get(base).query({ expectedCompanyId: w.companyId + 1 })).body.message).toBe(
        "Company changed. Reopen the stock transfer."
      );
      const clerk = await w.agentFor("Manager");
      expect((await clerk.get(base).query(scope)).status).toBe(403);
      const body = {
        ...scope,
        sourceLocationId: w.locationId,
        destinationLocationId: shop,
        references: [`${w.tag}M1`],
      };
      const preview = (more: object) => w.agent.post(`${base}/preview`).send({ ...body, ...more });
      expect((await preview({ destinationLocationId: w.locationId })).body.message).toBe(
        "Select two different locations."
      );
      const seen = await preview({ references: [`${w.tag}M1`, `${w.tag}M2`, "GHOST"] });
      expect(seen.body.map((row: { error?: string }) => row.error ?? null)).toEqual([
        null,
        "Missing or ambiguous linked inventory item",
        "Factory bale REF not found (independent REF SACs are not supported)",
      ]);
      const request = { ...body, requestId: "11111111-1111-4111-8111-111111111111", notes: "Window" };
      const send = (more: object = {}) => w.agent.post(`${base}/confirm`).send({ ...request, ...more });
      const posted = await send();
      expect(posted.status, posted.text).toBe(200);
      const stock = () =>
        w.q(
          `SELECT location_id AS at, quantity::float AS quantity, total_value::float AS value FROM inventory WHERE company_id = $1 ORDER BY at`,
          [w.companyId]
        );
      const after = [
        { at: w.locationId, quantity: 3, value: 75 },
        { at: shop, quantity: 1, value: 25 },
      ];
      expect(await stock()).toEqual(after);
      expect(await w.q(`SELECT erp_location_id AS at FROM factory_bales WHERE id = $1`, [moved])).toEqual([
        { at: shop },
      ]);
      expect((await send()).body.voucherNumber).toBe(posted.body.voucherNumber);
      expect((await send({ notes: "Other" })).status).toBe(409);
      expect(await stock()).toEqual(after);
      const listed = await w.agent.get(base).query(scope);
      expect(listed.text).toContain(posted.body.voucherNumber);
      const back = (voucherNumber: string) => w.agent.post(`${base}/reverse`).send({ ...scope, voucherNumber });
      expect((await back("ST-1")).body.message).toBe("Select an original REF transfer.");
      const undone = await back(posted.body.voucherNumber);
      expect(undone.status, undone.text).toBe(200);
      expect(await w.q(`SELECT erp_location_id AS at FROM factory_bales WHERE id = $1`, [moved])).toEqual([
        { at: w.locationId },
      ]);
      expect((await stock())[0]).toEqual({ at: w.locationId, quantity: 4, value: 100 });
    }));
});

describe("a factory container's supplier", () => {
  it("can be changed within the company, taking the new supplier's broker, and shows in the broker's balances", () =>
    withFactoryWorld(async (w) => {
      const supplier = (name: string, parent: number | null = null) =>
        w.one(
          `INSERT INTO factory_suppliers (company_id, name, parent_id, is_active) VALUES ($1, $2, $3, true) RETURNING id`,
          [w.companyId, name, parent]
        );
      const [first, broker] = [await supplier("First"), await supplier("Broker")];
      const child = await supplier("Child", broker);
      await supplier("Idle", broker);
      const id = await w.one(
        `INSERT INTO factory_containers (company_id, supplier_id, container_number, status, currency_code, total_kg, rate_per_kg, freight, commission_amount, arrival_date, freight_currency_code, commission_currency_code)
         VALUES ($1, $2, 'MOVE1', 'OFFLOADED', 'EUR', 100, 2, 30, 5, '2026-05-02', 'EUR', 'USD') RETURNING id`,
        [w.companyId, first]
      );
      const move = (targetSupplierId: unknown, container = id) =>
        w.agent.post(`/api/factory/containers/${container}/move-supplier`).send({ targetSupplierId });
      expect((await move("x")).body.message).toBe("targetSupplierId is required");
      expect((await move(child, 999999999)).body.message).toBe("Container not found");
      expect((await move(String(first))).body.message).toBe("Container is already assigned to that supplier");
      expect((await move(999999999)).body.message).toBe("Target supplier not found");
      const prefetch = (query: object, who: number = broker) =>
        w.agent.get(`/api/factory/suppliers/${who}/bulk-fx-prefetch`).query(query);
      expect((await prefetch({ currency: "EUR" })).body.suppliers).toEqual([]);
      const done = await move(child);
      expect(done.status, done.text).toBe(200);
      expect(done.body).toMatchObject({
        fromSupplierName: "First",
        toSupplierName: "Child",
        container: { supplierId: child, commissionSupplierId: broker },
      });
      expect((await prefetch({})).body.message).toBe("currency query param required");
      expect((await prefetch({ currency: "EUR" }, first)).body).toEqual({ suppliers: [] });
      const [line, ...others] = (await prefetch({ currency: "EUR" })).body.suppliers;
      expect(others).toEqual([]);
      expect(line).toMatchObject({ id: child, name: "Child", available: 230 });
      expect((await move(first)).body.container.commissionSupplierId).toBeNull();
    }));
});

describe("the factory sheets workbook", () => {
  it("replaces every sheet with the uploaded ones and rebuilds the status sheet", () =>
    withFactoryWorld(async (w) => {
      const upload = async (name: string) =>
        w.agent.post("/api/factory/sheets/import").attach(
          "file",
          await workbookFile([
            ["Name", "Kg"],
            ["Wool", 5],
            ["Silk", 7],
          ]),
          name
        );
      expect((await w.agent.post("/api/factory/sheets/import").send({})).body.message).toBe("No file uploaded");
      await w.q(`INSERT INTO factory_sheets (company_id, name) VALUES ($1, 'Old')`, [w.companyId]);
      const done = await upload("sheets.xlsx");
      expect(done.status, done.text).toBe(200);
      const names = done.body.map((sheet: { name: string }) => sheet.name);
      expect(names).not.toContain("Old");
      expect(names).toContain("STATUS");
      expect(JSON.stringify(done.body)).toContain("Silk");
      expect((await upload("again.xlsx")).body).toHaveLength(done.body.length);
    }));
});
