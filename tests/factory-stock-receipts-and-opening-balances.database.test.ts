/** Bringing raw stock and bales into a factory: spreadsheet rows, opening balances and the location list. */
import { describe, expect, it } from "vitest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { rowInserter } from "./helpers/insertRow";
import { MISSING_ID, expectReplies, factoryRate, ok } from "./helpers/routeReplies";

const IMPORT = "/api/factory/bales/import";
const OPENING = "/api/factory/raw-stock/opening-balance";
const row = (w: FactoryWorld, table: string, values: object) =>
  rowInserter(w.one)(table, { company_id: w.companyId, ...values });

describe("importing historical bales", () => {
  it("refuses bad rows and references that already exist, without storing any bale", () =>
    withFactoryWorld(async (w) => {
      const send = (
        bales: object[] | undefined,
        status: number,
        message: string | RegExp,
        erpLocationId = w.locationId
      ) => expectReplies(w, [["post", IMPORT, { erpLocationId, bales }, status, message]]);
      const good = { itemName: "Jeans", barcode: "J-1", weight: "25" };
      await send(undefined, 400, "No bales to import");
      await send([good], 400, "Location not found", MISSING_ID);
      await send([{ ...good, weight: null }], 400, "Problem row: Jeans");
      await send([{ barcode: "J-1", weight: 5 }], 400, "Problem row: J-1");
      await send([{ weight: 5 }], 400, "Problem row: unknown");
      await send([{ ...good, weight: "-3" }], 400, "Invalid weight for Jeans: -3");
      await send([good, { ...good, itemName: "Shirts" }], 400, /J-1/);

      await ok(w, "post", IMPORT, { erpLocationId: w.locationId, bales: [{ ...good, quantity: 12 }] });
      await send([{ ...good, quantity: 12 }], 400, /^Barcodes already exist in system: J-1-1, .* and 2 more$/);
      await send([{ ...good, barcode: "X", refNumber: " J-1-3 " }], 400, /^Barcodes already exist in system: J-1-3$/);
      expect(await w.q(`SELECT id FROM factory_bales WHERE company_id = $1`, [w.companyId])).toHaveLength(12);
    }));

  it("reuses products and stock items by name and code and keeps the pressing date", () =>
    withFactoryWorld(async (w) => {
      const product = await row(w, "factory_bale_products", { code: "JN", article_code: "JN", name: "Jeans" });
      const item = await row(w, "stock_items", { code: "JN", name: "Jeans", uom: "BALE" });
      const bales = [
        { itemName: " jeans ", barcode: "J-1", weight: "25.5", productionDate: "2025-03-02", refNumber: "REF-1" },
        { itemName: "JEANS", barcode: "J-2", weight: "20", productionDate: "not a date" },
        { itemName: "Coats", barcode: "C", weight: 10, quantity: "2" },
      ];
      const res = await ok(w, "post", IMPORT, { erpLocationId: w.locationId, bales });
      expect(res).toMatchObject({ imported: 4, totalWeight: 65.5 });
      const stored = await w.q(
        `SELECT reference_number AS ref, product_id AS product, article_code AS code, pressed_at::date::text AS pressed
           FROM factory_bales WHERE company_id = $1 ORDER BY id`,
        [w.companyId]
      );
      expect(stored.slice(0, 2)).toMatchObject([
        { ref: "REF-1", product, code: "JN", pressed: "2025-03-02" },
        { ref: "J-2", product, code: "JN" },
      ]);
      expect(stored.slice(2)).toMatchObject([
        { ref: "C-1", code: "HMD00001" },
        { ref: "C-2", code: "HMD00001" },
      ]);
      const [counted] = await w.q(`SELECT quantity::float AS qty FROM inventory WHERE stock_item_id = $1`, [item]);
      expect(counted.qty).toBe(2);
      // Each stock item received is journalled once, with the quantity its balance moved by.
      const moved = await w.q(
        `SELECT quantity_delta::float AS qty, location_id AS location FROM canonical_stock_movements
          WHERE company_id = $1 AND source_type = 'factory-bale-import' ORDER BY id`,
        [w.companyId]
      );
      expect(moved).toEqual([
        { qty: 2, location: w.locationId },
        { qty: 2, location: w.locationId },
      ]);
    }));
});

describe("raw stock opening balances", () => {
  const body = { supplierName: "Old House", receivedKg: "100", costPerKg: "2" };
  const commissions = (w: FactoryWorld) =>
    w.q(
      `SELECT s.name, r.commission_amount::float AS amount, r.commission_amount_usd::float AS usd
         FROM factory_raw_stock r LEFT JOIN factory_suppliers s ON s.id = r.commission_supplier_id
        WHERE r.company_id = $1 ORDER BY r.id`,
      [w.companyId]
    );

  it("numbers each balance, values it in its currency and books one commission supplier", () =>
    withFactoryWorld(async (w) => {
      const year = new Date().getFullYear();
      await row(w, "factory_containers", { container_number: `OB-${year}-0007` });
      await row(w, "factory_containers", { container_number: `OB-${year}-old` });
      const first = await ok(w, "post", OPENING, {
        ...body,
        currencyCode: "EUR",
        fxRateToUsd: "1.5",
        commissionAmount: "40",
        commissionCurrencyCode: "EUR",
        commissionFxRateToUsd: "1.5",
        txDate: "2026-02-03",
      });
      expect(first.container).toMatchObject({ containerNumber: `OB-${year}-0008`, notes: "Opening balance import" });
      expect(Number(first.container.finalPayableAmountUsd)).toBe(300);
      const second = await ok(w, "post", OPENING, {
        supplierName: "any name",
        supplierId: first.container.supplierId,
        receivedKg: 50,
        costPerKg: 1,
        commissionAmount: "10",
        notes: "Second lot",
      });
      expect(second.container).toMatchObject({ containerNumber: `OB-${year}-0009`, notes: "Second lot" });
      expect(second.container.supplierId).toBe(first.container.supplierId);
      expect(await commissions(w)).toEqual([
        { name: "Old House Commission", amount: 40, usd: 60 },
        { name: "Old House Commission", amount: 10, usd: 10 },
      ]);
      const [daybook] = await w.q(
        `SELECT tx_date::text AS date, amount_currency::float AS amount FROM factory_daybook_entries
          WHERE company_id = $1 AND tx_type = 'OPENING_BALANCE_RAW' ORDER BY id`,
        [w.companyId]
      );
      expect(daybook).toEqual({ date: "2026-02-03", amount: 200 });
    }));

  it("refuses missing amounts and rates that were never given", () =>
    withFactoryWorld(async (w) => {
      await expectReplies(w, [
        ["post", OPENING, { ...body, supplierName: " " }, 400, "Supplier name is required"],
        ["post", OPENING, { ...body, receivedKg: null }, 400, "Received KG must be positive"],
        ["post", OPENING, { ...body, costPerKg: null }, 400, "Cost per KG must be non-negative"],
        ["post", OPENING, { ...body, currencyCode: "EUR" }, 400, /EUR/],
        ["post", OPENING, { ...body, commissionAmount: 5, commissionCurrencyCode: "GBP" }, 400, /^Commission: .*GBP/],
        ["post", OPENING, { ...body, supplierId: MISSING_ID }, 404, "Supplier not found"],
      ]);
      expect(await commissions(w)).toEqual([]);
    }));
});

describe("importing suppliers and raw stock from a spreadsheet", () => {
  it("updates what a row names, keeps the rest and reports each bad row", () =>
    withFactoryWorld(async (w) => {
      const id = await row(w, "factory_suppliers", {
        name: "Known",
        contact_person: "Ana",
        phone: "1",
        email: "a@b.c",
      });
      const url = "/api/factory/import/suppliers";
      const res = await ok(w, "post", url, {
        suppliers: [{ name: "KNOWN", contactPerson: "Ben", email: "new@b.c" }, { name: " " }, { name: "New one" }],
      });
      expect(res).toEqual({ imported: 1, updated: 1, errors: ["Row 2: Name is required"] });
      const read = () => w.q(`SELECT contact_person AS who, phone, email FROM factory_suppliers WHERE id = $1`, [id]);
      expect(await read()).toEqual([{ who: "Ben", phone: "1", email: "new@b.c" }]);
      await ok(w, "post", url, { suppliers: [{ name: "Known", phone: "22" }] });
      expect(await read()).toEqual([{ who: "Ben", phone: "22", email: "new@b.c" }]);
    }));

  it("creates containers once and leaves stock in a foreign currency unvalued", () =>
    withFactoryWorld(async (w) => {
      const supplierId = await row(w, "factory_suppliers", { name: "Known" });
      await factoryRate(w, "EUR", "1.2");
      await row(w, "factory_containers", { container_number: "EUR1", currency_code: "EUR" });
      const kg = { receivedKg: "100", costPerKg: "2" };
      const res = await ok(w, "post", "/api/factory/import/raw-stock", {
        items: [
          { receivedKg: 1, costPerKg: 1 },
          { containerNumber: "A", costPerKg: 1 },
          { containerNumber: "A", receivedKg: 1 },
          { containerNumber: "NEW1", supplierName: "known", arrivalDate: "2026-01-02", usedKg: "30", ...kg },
          { containerNumber: "EUR1", supplierName: "Known", ...kg },
        ],
      });
      expect(res.errors).toEqual([
        "Row 1: Container number is required",
        "Row 2: Received KG is required",
        "Row 3: Cost per KG is required",
      ]);
      const stock = await w.q(
        `SELECT c.container_number AS container, r.used_kg::float AS used, r.cost_per_kg_usd::float AS usd, c.supplier_id AS supplier
           FROM factory_raw_stock r JOIN factory_containers c ON c.id = r.container_id
          WHERE r.company_id = $1 ORDER BY r.id`,
        [w.companyId]
      );
      expect(stock).toEqual([
        { container: "NEW1", used: 30, usd: 2, supplier: supplierId },
        { container: "EUR1", used: 0, usd: null, supplier: supplierId },
      ]);
    }));
});

describe("bales held at a location", () => {
  it("groups by product, then article, then bale code, and counts lost bales only in the book view", () =>
    withFactoryWorld(async (w) => {
      const category = await row(w, "factory_categories", { name: "Tops" });
      const product = await row(w, "factory_bale_products", {
        code: "T",
        article_code: "TOP",
        name: "Shirts",
        category_id: category,
        selling_price: 30,
        production_price: 9,
      });
      let n = 0;
      const bale = (values: object) =>
        row(w, "factory_bales", {
          reference_number: `${w.tag}-${++n}`,
          erp_location_id: w.locationId,
          status: "IN_STOCK",
          weight_kg: 20,
          ...values,
        });
      await bale({ product_id: product });
      await bale({ article_code: "TOP", product_name: "Shirts" });
      await bale({ product_id: product, status: "LOST", weight_kg: 5 });
      await bale({ product_id: product, status: "LOST", weight_kg: 5 });
      await bale({ article_code: "GONE", category: "Old" });
      await bale({ bale_code: "CODE", product_name: "By code" });
      await bale({});
      await bale({ status: "LOST" });
      const url = `/api/factory/location-inventory/${w.locationId}`;
      type Group = { articleCode: string; category: string | null; baleCount: number };
      const by = (groups: Group[], code: string) => groups.find((group) => group.articleCode === code);

      const live: Group[] = await ok(w, "get", url);
      expect(live.map((group) => group.articleCode).sort()).toEqual(["", "CODE", "GONE", "TOP"]);
      expect(by(live, "TOP")).toMatchObject({ category: "Tops", baleCount: 2, totalWeight: 40, sellingPrice: "30.00" });
      expect(by(live, "GONE")).toMatchObject({ category: "Old", baleCount: 1, productId: 0 });
      const book: Group[] = await ok(w, "get", `${url}?view=book`);
      expect(by(book, "TOP")).toMatchObject({ baleCount: 4, lostCount: 2, lostWeight: 10, availableBaleCount: 2 });
      expect(by(book, "")).toMatchObject({ baleCount: 2, lostCount: 1, availableBaleCount: 1 });
      const available: Group[] = await ok(w, "get", `${url}/available`);
      expect(available.map((group) => group.articleCode).sort()).toEqual(["", "CODE", "GONE", "TOP"]);

      await expectReplies(w, [
        ["get", "/api/factory/location-inventory/abc", null, 400],
        ["get", "/api/factory/location-inventory/abc/available", null, 400],
      ]);
    }));
});
