/** Deleting ledger accounts, dashboard choices, item lists, price checks, deleted items, opening stock and seasonal display. */
import { describe, expect, it } from "vitest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { item, ledger, line, nextSeq, voucher } from "./helpers/voucherReadFixture";

const MISSING = 2_147_481_900;
const erp = (w: FactoryWorld) => w.q(`UPDATE companies SET company_type = 'erp' WHERE id = $1`, [w.companyId]);
const foreignCompany = (w: FactoryWorld) =>
  w.one(`INSERT INTO companies (code, name, company_type) VALUES ($1::varchar, $1::text, 'erp') RETURNING id`, [
    `${w.tag}O${nextSeq()}`,
  ]);

describe("deleting ledger accounts", () => {
  it("removes unused ones and says why the others stay", () =>
    withFactoryWorld(async (w) => {
      const [free, used, parent, opened, single] = [
        await ledger(w, "Free"),
        await ledger(w, "Used"),
        await ledger(w, "Parent"),
        await ledger(w, "Opened"),
        await ledger(w, "Single"),
      ];
      const child = await ledger(w, "Child");
      await w.q(`UPDATE ledger_accounts SET parent_id = $2 WHERE id = $1`, [child, parent]);
      await w.q(`UPDATE ledger_accounts SET opening_balance = 5 WHERE id = $1`, [opened]);
      const system = await w.one(
        `INSERT INTO ledger_accounts (company_id, code, name, account_type) VALUES ($1, 'TENANT-DEP', 'Tenant Deposits', 'Liability') RETURNING id`,
        [w.companyId]
      );
      await line(w, await voucher(w, "Journal"), { ledger_account_id: used }, "10", "0");
      const bulk = (accountIds: unknown[]) => w.agent.post("/api/ledger-accounts/bulk-delete").send({ accountIds });
      expect((await bulk([])).body.message).toBe("No accounts provided");
      const done = await bulk([free, used, parent, opened, system, MISSING]);
      expect(done.body, done.text).toMatchObject({ deleted: 1, skipped: 5 });
      expect(done.body.skippedDetails).toEqual([
        { id: used, reason: "Has voucher entries" },
        { id: parent, reason: "Is a parent account" },
        { id: opened, reason: "Has opening balance" },
        { id: system, reason: "System account" },
        { id: MISSING, reason: "Not found or wrong company" },
      ]);
      const drop = (id: number) => w.agent.delete(`/api/ledger-accounts/${id}`).send({});
      expect((await drop(parent)).status).toBe(400);
      expect((await drop(single)).status).toBeLessThan(300);
      const foreign = await w.one(
        `INSERT INTO ledger_accounts (company_id, code, name, account_type) VALUES ($1, 'X', 'X', 'Cash') RETURNING id`,
        [await foreignCompany(w)]
      );
      expect((await drop(foreign)).status).toBeGreaterThanOrEqual(403);
      const live = await w.q(`SELECT id FROM ledger_accounts WHERE id = ANY($1) AND deleted_at IS NULL`, [
        [free, single, used],
      ]);
      expect(live).toEqual([{ id: used }]);
    }));
});

describe("dashboard account choices", () => {
  it("keep their order, their selection and the live balance", () =>
    withFactoryWorld(async (w) => {
      await erp(w);
      const [cash, second] = [await ledger(w, "Till"), await ledger(w, "Safe")];
      await w.q(`UPDATE ledger_accounts SET opening_balance = 50, opening_balance_side = 'Cr' WHERE id = $1`, [cash]);
      await line(w, await voucher(w, "Receipt"), { ledger_account_id: cash }, "80", "0");
      const bank = await w.one(
        `INSERT INTO bank_accounts (company_id, code, name, bank_name, account_number) VALUES ($1, $2, 'Main', 'Bank', '1') RETURNING id`,
        [w.companyId, `${w.tag}B`]
      );
      const add = (accountType: string, accountId: number) =>
        w.agent.post("/api/dashboard-cash-accounts").send({ accountType, accountId, displayOrder: 1 });
      const first = await add("ledger", cash);
      expect(first.status, first.text).toBe(200);
      expect((await add("ledger", cash)).body.id).toBe(first.body.id);
      await add("bank", bank);
      const shown = JSON.stringify((await w.agent.get("/api/dashboard-cash-accounts")).body);
      expect(shown).toContain("30");
      expect(shown).toContain("Main");

      const url = "/api/dashboard-account-selections";
      expect((await w.agent.get(`${url}/other`)).status).toBe(400);
      expect((await w.agent.put(`${url}/other`).send({ accountIds: [] })).status).toBe(400);
      expect((await w.agent.get(`${url}/availableCash`)).body).toEqual({ accountIds: [], accounts: [] });
      expect((await w.agent.put(`${url}/availableCash`).send({ accountIds: [cash, MISSING] })).body).toEqual({
        success: true,
      });
      const chosen = (await w.agent.get(`${url}/availableCash`)).body;
      expect(chosen.accounts).toHaveLength(1);
      expect(chosen.accounts[0]).toMatchObject({ id: cash });
      expect(JSON.stringify(chosen.accounts[0])).toContain("30");
      await w.agent.put(`${url}/availableCash`).send({ accountIds: [second] });
      expect((await w.agent.get(`${url}/availableCash`)).body.accountIds).toEqual([second]);

      const pin = (accountId: number) =>
        w.one(
          `INSERT INTO dashboard_payable_accounts (company_id, account_id, display_order) VALUES ($1, $2, 0) RETURNING id`,
          [w.companyId, accountId]
        );
      const [a, b] = [await pin(cash), await pin(second)];
      const sorted = await w.agent.patch("/api/dashboard-payable-accounts/reorder").send({ orderedIds: [b, a] });
      expect(sorted.body, sorted.text).toEqual({ success: true });
      expect(
        (
          await w.q(`SELECT id FROM dashboard_payable_accounts WHERE company_id = $1 ORDER BY display_order`, [
            w.companyId,
          ])
        ).map((row) => row.id)
      ).toEqual([b, a]);
    }));
});

describe("the stock item list", () => {
  it("filters by group, grade, category and status, and lists a column's values", () =>
    withFactoryWorld(async (w) => {
      await erp(w);
      const [red, blue] = [await item(w, "Red"), await item(w, "Blue")];
      await w.q(`UPDATE stock_items SET active = (id = $1) WHERE id = ANY($2)`, [red, [red, blue]]);
      const list = async (query: object) => {
        const res = await w.agent
          .get("/api/stock-items")
          .query({ companyId: w.companyId, page: 1, limit: 50, ...query });
        expect(res.status, res.text).toBe(200);
        const rows: { id: number }[] = Array.isArray(res.body) ? res.body : (res.body.items ?? res.body.data);
        return rows.map((row) => row.id).sort();
      };
      expect(await list({ active: "true" })).toEqual([red]);
      expect(await list({ active: "false" })).toEqual([blue]);
      expect(await list({ gradeId: "none", categoryId: "none" })).toEqual([red, blue].sort());
      expect(await list({ gradeId: MISSING })).toEqual([]);
      expect(await list({ categoryId: MISSING })).toEqual([]);
      expect(await list({ stockGroupId: MISSING })).toEqual([]);
      const column = (query: object) =>
        w.agent.get("/api/stock-items").query({ companyId: w.companyId, page: 1, limit: 50, ...query });
      expect((await column({ headerFilters: "broken" })).status).toBe(400);
      expect((await column({ headerField: "price" })).body.message).toBe("Invalid stock item column");
      expect((await column({ headerField: "name", headerOffset: "-1" })).body.message).toBe(
        "Invalid column value search"
      );
      expect((await column({ headerField: "name", headerSearch: "Red" })).text).toContain("Red");
    }));
});

describe("the supplier price check", () => {
  it("resolves pasted codes and adds a missing item with its prices", () =>
    withFactoryWorld(async (w) => {
      await erp(w);
      const supplier = await w.one(
        `INSERT INTO suppliers (company_id, code, legal_name, email) VALUES ($1, $2, 'Dubai Co', '') RETURNING id`,
        [w.companyId, `${w.tag}DX`]
      );
      const group = await w.one(
        `INSERT INTO stock_groups (company_id, name, code) VALUES ($1, 'Shoes', $2) RETURNING id`,
        [w.companyId, `${w.tag}G`]
      );
      const add = (body: object) =>
        w.agent
          .post("/api/supplier-profit-check/add-stock-item")
          .send({ code: `${w.tag}N1`, name: "New shoe", supplierId: supplier, stockGroupId: group, ...body });
      expect((await add({ stockGroupId: -1 })).body.message).toBe("Invalid stockGroupId");
      expect((await add({ supplierId: MISSING })).body.message).toBe("Supplier not found");
      expect((await add({ stockGroupId: MISSING })).body.message).toBe("Stock group not found");
      const added = await add({ dubaiPrice: 2.5, avgSellPrice: 4 });
      expect(added.status, added.text).toBe(200);
      expect(added.body).toMatchObject({ code: `${w.tag}N1`, name: "New shoe", stockGroupId: group });
      expect((await add({})).status).toBeGreaterThanOrEqual(400);

      const lookup = (body: object) => w.agent.post("/api/supplier-profit-check/import-by-codes").send(body);
      expect((await lookup({ codes: [] })).body.message).toBe("codes array is required");
      expect((await lookup({ codes: Array(5001).fill("A") })).body.message).toBe("Too many item codes in one import");
      expect((await lookup({ codes: [" ", null] })).body.message).toBe("No valid codes provided");
      expect((await lookup({ codes: ["A"], supplierId: "x" })).body.message).toBe("Invalid supplierId");
      expect((await lookup({ codes: ["A"], supplierId: MISSING })).status).toBe(404);
      expect((await lookup({ codes: ["ZZ-9"] })).body).toEqual({ rows: [], notFound: ["ZZ-9"], matches: [] });
      const found = await lookup({ codes: ["ZZ-9", `${w.tag}n1`], supplierId: supplier, locationId: w.locationId });
      expect(found.status, found.text).toBe(200);
      expect(found.body.notFound).toEqual(["ZZ-9"]);
      expect(found.body.matches).toEqual([expect.objectContaining({ inputIndex: 1 })]);
      expect(found.body.rows).toHaveLength(1);
    }));
});

describe("deleted items", () => {
  it("are listed with readable names and removed for good with an audit entry", () =>
    withFactoryWorld(async (w) => {
      const c = w.companyId;
      const gone = (sql: string, params: unknown[] = []) => w.one(`${sql} RETURNING id`, [c, ...params]);
      const customer = await gone(`INSERT INTO factory_suppliers (company_id, name) VALUES ($1, 'unused')`);
      const buyer = await gone(`INSERT INTO customers (company_id, code, legal_name) VALUES ($1, $2, 'Buyer')`, [
        `${w.tag}C`,
      ]);
      const container = await gone(
        `INSERT INTO factory_containers (company_id, container_number, supplier_id, deleted_at) VALUES ($1, 'CONT-D', $2, now())`,
        [customer]
      );
      const rows: [string, string, number][] = [
        [
          "factoryCategory",
          "Old category",
          await gone(
            `INSERT INTO factory_categories (company_id, name, deleted_at) VALUES ($1, 'Old category', now())`
          ),
        ],
        [
          "factoryBaleProduct",
          "Old product",
          await gone(
            `INSERT INTO factory_bale_products (company_id, code, article_code, name, deleted_at) VALUES ($1, 'OP', 'OP', 'Old product', now())`
          ),
        ],
        ["factoryContainer", "CONT-D", container],
        [
          "factoryRawMaterialAdjustment",
          "Adj",
          await gone(
            `INSERT INTO factory_raw_material_adjustments (company_id, type, date, kg, deleted_at) VALUES ($1, 'Adj', '2026-05-01', 5, now())`
          ),
        ],
        [
          "factoryMixBatch",
          "MB-D",
          await gone(`INSERT INTO factory_mix_batches (company_id, batch_code, deleted_at) VALUES ($1, 'MB-D', now())`),
        ],
        [
          "factoryBale",
          "BC-D",
          await gone(
            `INSERT INTO factory_bales (company_id, reference_number, bale_code, deleted_at) VALUES ($1, 'RF-D', 'BC-D', now())`
          ),
        ],
        [
          "customerProforma",
          "PF-D",
          await gone(
            `INSERT INTO customer_proformas (company_id, customer_id, name, deleted_at) VALUES ($1, $2, 'PF-D', now())`,
            [buyer]
          ),
        ],
        [
          "customerOrder",
          "INV-D",
          await gone(
            `INSERT INTO customer_orders (company_id, customer_id, order_date, invoice_number, deleted_at) VALUES ($1, $2, '2026-05-01', 'INV-D', now())`,
            [buyer]
          ),
        ],
        [
          "bankAccount",
          "Old bank",
          await gone(
            `INSERT INTO bank_accounts (company_id, code, name, bank_name, account_number, deleted_at) VALUES ($1, $2, 'Old bank', 'Bank', '9', now())`,
            [`${w.tag}BD`]
          ),
        ],
      ];
      const listed = JSON.stringify((await w.agent.get("/api/deleted-items")).body);
      for (const [type, name] of rows) expect(listed, type).toContain(name);
      const drop = (type: string, id: number) => w.agent.delete(`/api/deleted-items/${type}/${id}/permanent`).send({});
      expect((await drop("spaceship", 1)).body.message).toBe("Invalid item type");
      const clerk = await w.agentFor("Manager");
      for (const [type, , id] of rows) {
        expect((await clerk.delete(`/api/deleted-items/${type}/${id}/permanent`).send({})).status, type).toBe(403);
        const res = await drop(type, id);
        expect(res.status, `${type}: ${res.text}`).toBe(200);
        expect((await drop(type, id)).status, type).toBe(404);
      }
      const audited = await w.q(
        `SELECT table_name, record_id FROM audit_log WHERE company_id = $1 AND action = 'delete' ORDER BY id`,
        [c]
      );
      expect(audited.map((row) => row.record_id)).toEqual(rows.map(([, , id]) => id));
    }));
});

describe("carrying closing stock into the opening stock", () => {
  it("rolls the stock back to the chosen day", () =>
    withFactoryWorld(async (w) => {
      await erp(w);
      const carry = (asOfDate?: string) => w.agent.post("/api/reports/carryforward-closing-stock").send({ asOfDate });
      expect((await carry("2026-05-01")).body.message).toBe("No inventory found for the selected date");
      const [sold, other] = [await item(w, "Sold"), await item(w, "Other")];
      await w.q(`UPDATE stock_items SET opening_qty = 9, opening_rate = 9 WHERE id = $1`, [other]);
      await w.q(
        `INSERT INTO inventory (company_id, location_id, stock_item_id, quantity, average_rate, total_value) VALUES ($1, $2, $3, 7, 4, 28)`,
        [w.companyId, w.locationId, sold]
      );
      const sale = await voucher(w, "Sales", { date: "2026-05-10", locationId: w.locationId });
      await w.q(
        `INSERT INTO sales_items (voucher_id, stock_item_id, quantity, selling_price, cost_price, total_sales, total_cost, profit) VALUES ($1, $2, 3, 10, 4, 30, 12, 18)`,
        [sale, sold]
      );
      const res = await carry("2026-05-01");
      expect(res.status, res.text).toBe(200);
      expect(res.body).toMatchObject({ success: true, itemsUpdated: 1 });
      const rows = await w.q(
        `SELECT opening_qty::float AS qty, opening_rate::float AS rate FROM stock_items WHERE id = ANY($1) ORDER BY id`,
        [[sold, other]]
      );
      expect(rows).toEqual([
        { qty: 10, rate: 4 },
        { qty: 0, rate: 0 },
      ]);
    }));
});

describe("the seasonal display", () => {
  it("is offered by a developer to named users, who turn it on for themselves", () =>
    withFactoryWorld(async (w) => {
      const base = "/api/seasonal/christmas-mode";
      const prefer = (enabled: boolean) => w.agent.put(`${base}/preference`).send({ enabled });
      const developer = await w.agentFor("Developer");
      const config = (body: object) => developer.put(`${base}/config`).send({ enabled: true, userIds: [], ...body });
      expect((await config({})).status).toBe(200);
      expect((await prefer(true)).status).toBe(403);
      expect((await config({ userIds: ["nobody-here"] })).body.message).toContain("missing or inactive");
      const visuals = {
        intensity: "subtle",
        effects: { snowfall: true, santa: false, garlands: true, countdown: false, gifts: false, ambient: true },
      };
      const offered = await config({ userIds: [w.userId], visuals });
      expect(offered.body, offered.text).toEqual({ enabled: true, userIds: [w.userId], visuals });
      expect((await prefer(true)).body).toMatchObject({ available: true, preferenceEnabled: true, enabled: true });
      expect((await w.agent.get(base)).body).toMatchObject({ available: true, enabled: true, visuals });
      expect((await developer.get(`${base}/config`)).body.userIds).toEqual([w.userId]);
      expect((await developer.put(base).send({ enabled: false })).body).toEqual({ enabled: false });
      expect((await prefer(false)).body).toMatchObject({ preferenceEnabled: false, enabled: false });
    }));
});

describe("finalizing a stock transfer kept as a draft", () => {
  it("moves the goods once and refuses other drafts it may not touch", () =>
    withFactoryWorld(async (w) => {
      await erp(w);
      const goods = await item(w, "Boots");
      const shop = await w.one(`INSERT INTO locations (company_id, code, name) VALUES ($1, $2, 'Shop') RETURNING id`, [
        w.companyId,
        `${w.tag}SH`,
      ]);
      await w.q(
        `INSERT INTO inventory (company_id, location_id, stock_item_id, quantity, average_rate, total_value) VALUES ($1, $2, $3, 10, 4, 40)`,
        [w.companyId, w.locationId, goods]
      );
      const draft = async (type: string) => {
        const id = await voucher(w, type, { locationId: w.locationId });
        await w.q(`UPDATE vouchers SET optional = true WHERE id = $1`, [id]);
        return id;
      };
      const finalize = (id: number | string) => w.agent.post(`/api/vouchers/${id}/finalize`).send({});
      expect((await finalize("x")).status).toBe(400);
      expect((await finalize(MISSING)).status).toBe(404);
      const transfer = await draft("Stock Transfer");
      const record = await w.one(
        `INSERT INTO stock_transfer_vouchers (voucher_id, source_location_id, destination_location_id) VALUES ($1, $2, $3) RETURNING id`,
        [transfer, w.locationId, shop]
      );
      await w.q(
        `INSERT INTO stock_transfer_items (transfer_id, stock_item_id, quantity, rate, total_amount) VALUES ($1, $2, 4, 4, 16)`,
        [record, goods]
      );
      const done = await finalize(transfer);
      expect(done.status, done.text).toBe(200);
      await finalize(transfer);
      const quantities = await w.q(
        `SELECT location_id, quantity::float AS quantity FROM inventory WHERE stock_item_id = $1 ORDER BY quantity DESC`,
        [goods]
      );
      expect(quantities).toEqual([
        { location_id: w.locationId, quantity: 6 },
        { location_id: shop, quantity: 4 },
      ]);
      const sale = await draft("Sales");
      await w.q(
        `INSERT INTO sales_items (voucher_id, stock_item_id, quantity, selling_price, cost_price, total_sales, total_cost, profit) VALUES ($1, $2, 1, 10, 4, 10, 4, 6)`,
        [sale, goods]
      );
      expect((await finalize(sale)).body.code).toBe("POS_SALE_ACTIVATION_REQUIRES_STOCK_TOGGLE");
    }));
});
