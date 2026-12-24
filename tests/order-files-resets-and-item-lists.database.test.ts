/** Reading a purchase order file, repairing impossible stock values, resetting a company's books, the stock item list and the country calendar. */
import { describe, expect, it } from "vitest";
import { rowInserter } from "./helpers/insertRow";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { workbookFile, type SheetCell } from "./helpers/workbookFile";

const erp = (w: FactoryWorld) => w.q(`UPDATE companies SET company_type = 'erp' WHERE id = $1`, [w.companyId]);
const stockItem = (w: FactoryWorld, code: string) =>
  w.one(`INSERT INTO stock_items (company_id, code, name, uom) VALUES ($1, $2, $3, 'PCS') RETURNING id`, [
    w.companyId,
    `${w.tag}${code}`,
    code,
  ]);
const container = async (w: FactoryWorld, number: string, status = "OTW") => {
  const supplier = await w.one(
    `INSERT INTO suppliers (company_id, code, legal_name, email) VALUES ($1, $2, 'Mill', 'a@b.c') RETURNING id`,
    [w.companyId, `${w.tag}${number}`]
  );
  return w.one(
    `INSERT INTO containers (company_id, container_number, supplier_id, import_date, status) VALUES ($1, $2, $3, '2026-05-02', $4) RETURNING id`,
    [w.companyId, number, supplier, status]
  );
};

describe("a purchase order spreadsheet", () => {
  const head = ["Container Number", "PO Number", "Supplier Code", "Item Barcode", "Quantity", "Rate"];

  it("is read container by container, and refused when its rows or its truck identity are wrong", () =>
    withFactoryWorld(async (w) => {
      await erp(w);
      await stockItem(w, "BOOT");
      const parse = async (rows: SheetCell[][]) =>
        w.agent.post("/api/po-import/parse").attach("file", await workbookFile(rows), "order.xlsx");
      expect((await w.agent.post("/api/po-import/parse").send({})).body.message).toBe("No file uploaded");
      expect((await parse([head])).body.message).toBe("Excel file is empty");
      expect((await parse([head, ["C1", "P1", "S", null, 1, 1]])).body.message).toBe("No valid item rows found");
      const wrong = await parse([head, ["C1", "P1", "S", "X", 0, 1], ["C1", "P1", "S", "X", 1, -1]]);
      expect(wrong.body.errors).toEqual([
        "Row 2: Quantity must be a non-zero number (negative quantities are allowed)",
        "Row 3: Rate must be non-negative",
      ]);
      const good = [head, ["C1", "P1", "S", `${w.tag}BOOT`, 10, 4], ["C2", "P2", "S", "NEW", 2, 3]];
      const read = await parse(good);
      expect(read.status, read.text).toBe(200);
      expect(read.body).toMatchObject({ fileName: "order.xlsx", rowCount: 2 });
      const seen = read.body.preview.map(
        (row: { containerNumber: string; items: { itemName: string; lineTotal: number }[] }) => [
          row.containerNumber,
          row.items[0].itemName,
          row.items[0].lineTotal,
        ]
      );
      expect(seen.map((row: unknown[]) => [row[0], row[2]])).toEqual([
        ["C1", 40],
        ["C2", 6],
      ]);
      expect(seen[0][1]).toBe("BOOT");

      const truck = (order: string, trip = "FD-7-8-9") => [trip, order, "S", `${w.tag}BOOT`, 10, 4];
      expect((await parse([head, truck("FDPO-7-8-1")])).body.code).toBe("FD_PO_IDENTITY_INVALID");
      expect((await parse([head, truck("FDPO-7-8-9", "FD-SEVEN")])).body.code).toBe("FD_PO_IDENTITY_INVALID");
      expect((await parse([head, truck("FDPO-7-8-9"), good[1]])).body.code).toBe("FD_PO_ONE_TRIP_PER_FILE");
      expect((await parse([head, truck("FDPO-7-8-9")])).status).toBe(200);
      const file = await workbookFile(good);
      const send = () => w.agent.post("/api/po-import/parse").attach("file", file, "again.xlsx");
      const { fileHash } = (await send()).body;
      await w.q(
        `INSERT INTO import_logs (container_id, file_hash, file_name, row_count, status) VALUES ($1, $2, 'order.xlsx', 2, 'success')`,
        [await container(w, "C1"), fileHash]
      );
      const again = await send();
      expect(again.status).toBe(400);
      expect(again.body.message).toBe("This file has already been imported");
    }));
});

describe("impossible stock values", () => {
  it("are previewed with the reason and put right, leaving good rows alone", () =>
    withFactoryWorld(async (w) => {
      const row = async (code: string, quantity: string, rate: string, value: string) =>
        w.one(
          `INSERT INTO inventory (company_id, location_id, stock_item_id, quantity, average_rate, total_value) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
          [w.companyId, w.locationId, await stockItem(w, code), quantity, rate, value]
        );
      const good = await row("GOOD", "5", "2", "10");
      const preview = async () => (await w.agent.get("/api/admin/repair-inventory-values/preview")).body.rows;
      const repair = () => w.agent.post("/api/admin/repair-inventory-values").send({});
      expect(await preview()).toEqual([]);
      expect((await repair()).body).toMatchObject({ corrected: 0 });
      const empty = await row("EMPTY", "0", "3", "12");
      const minus = await row("MINUS", "4", "2", "-8");
      const rate = await row("RATE", "4", "-2", "8");
      const found: { id: number; reason: string; newRate: number; newValue: number }[] = await preview();
      const verdict = Object.fromEntries(found.map((item) => [item.id, [item.reason, item.newRate, item.newValue]]));
      expect(verdict).toEqual({
        [empty]: ["qty <= 0 but value > 0; qty <= 0 but rate != 0", 0, 0],
        [minus]: ["qty > 0 but total_value < 0", 0, 0],
        [rate]: ["negative average_rate", 0, 8],
      });
      const done = await repair();
      expect(done.status, done.text).toBe(200);
      expect(done.body.message).toBe("Repaired 3 corrupted inventory rows");
      expect(
        await w.q(
          `SELECT id, average_rate::float AS rate, total_value::float AS value FROM inventory WHERE company_id = $1 ORDER BY id`,
          [w.companyId]
        )
      ).toEqual([
        { id: good, rate: 2, value: 10 },
        { id: empty, rate: 0, value: 0 },
        { id: minus, rate: 0, value: 0 },
        { id: rate, rate: 0, value: 8 },
      ]);
      expect(await preview()).toEqual([]);
    }));
});

describe("resetting a company's books", () => {
  it("keeps vouchers of containers on the way and between companies, clears the openings, and can bring the rest back", () =>
    withFactoryWorld(async (w) => {
      await erp(w);
      await container(w, "WAY1");
      const account = (code: string, name: string, opening: string) =>
        w.one(
          `INSERT INTO ledger_accounts (company_id, code, name, account_type, opening_balance, opening_balance_side) VALUES ($1, $2, $3, 'Asset', $4, 'Dr') RETURNING id`,
          [w.companyId, `${w.tag}${code}`, name, opening]
        );
      const [cash, sister] = [await account("CASH", "Cash", "75"), await account("SIS", "Sister Credit", "20")];
      const voucher = async (number: string, type: string, description: string, ledger = cash) => {
        const id = await w.one(
          `INSERT INTO vouchers (company_id, voucher_number, voucher_type, voucher_date, total_amount, description) VALUES ($1, $2, $3, '2026-05-01', 5, $4) RETURNING id`,
          [w.companyId, `${w.tag}${number}`, type, description]
        );
        await w.q(
          `INSERT INTO voucher_entries (voucher_id, ledger_account_id, debit_amount, credit_amount) VALUES ($1, $2, 5, 0), ($1, $2, 0, 5)`,
          [id, ledger]
        );
        return id;
      };
      const plain = await voucher("1", "Payment", "Fuel");
      const landed = await voucher("2", "Purchase", "DONE9 Mill");
      const coming = await voucher("3", "Purchase", "WAY1 Mill");
      const linked = await voucher("4", "Journal", "Loan", sister);
      const item = await stockItem(w, "OPEN");
      await w.q(`UPDATE stock_items SET opening_qty = 3, opening_rate = 2, opening_value = 6 WHERE id = $1`, [item]);
      expect((await w.agent.post("/api/admin/company-data-reset").send({ accountIds: [] })).status).toBe(403);
      const owner = await w.agentFor("Owner");
      const reset = (body: object) => owner.post("/api/admin/company-data-reset").send(body);
      expect((await reset({})).body.message).toContain("accountIds array are required");
      const done = await reset({ accountIds: [cash], clearStockOpeningBalances: true });
      expect(done.status, done.text).toBe(200);
      const alive = async () =>
        (
          await w.q(`SELECT id FROM vouchers WHERE company_id = $1 AND deleted_at IS NULL ORDER BY id`, [w.companyId])
        ).map((row) => row.id);
      expect(await alive()).toEqual([coming, linked]);
      expect(
        await w.q(`SELECT id, opening_balance::float AS opening FROM ledger_accounts WHERE id = ANY($1) ORDER BY id`, [
          [cash, sister],
        ])
      ).toEqual([
        { id: cash, opening: 0 },
        { id: sister, opening: 20 },
      ]);
      expect(
        await w.q(`SELECT opening_qty::float AS q, opening_value::float AS v FROM stock_items WHERE id = $1`, [item])
      ).toEqual([{ q: 0, v: 0 }]);
      const undo = () => owner.post("/api/admin/undo-company-reset").send({});
      expect((await undo()).body).toMatchObject({ success: true, vouchersRestored: 2 });
      expect(await alive()).toEqual([plain, landed, coming, linked]);
      expect((await undo()).status).toBe(404);
    }));
});

describe("the stock item list", () => {
  it("filters by group, grade, category, state and column, and lists a column's values", () =>
    withFactoryWorld(async (w) => {
      await erp(w);
      const named = (table: string, name: string) => rowInserter(w.one)(table, { company_id: w.companyId, name });
      const group = await w.one(
        `INSERT INTO stock_groups (company_id, code, name) VALUES ($1, $2, 'Shoes') RETURNING id`,
        [w.companyId, `${w.tag}G`]
      );
      const [grade, category] = [await named("stock_grades", "First"), await named("stock_categories", "Winter")];
      const boot = await stockItem(w, "BOOT");
      await stockItem(w, "HAT");
      const old = await stockItem(w, "OLD");
      await w.q(`UPDATE stock_items SET stock_group_id = $1, grade_id = $2, category_id = $3 WHERE id = $4`, [
        group,
        grade,
        category,
        boot,
      ]);
      await w.q(`UPDATE stock_items SET active = false WHERE id = $1`, [old]);
      const list = (query: object) => w.agent.get("/api/stock-items").query({ page: 1, ...query });
      const names = async (query: object) =>
        (await list(query)).body.data.map((row: { name: string }) => row.name).sort();
      expect(await names({})).toEqual(["BOOT", "HAT", "OLD"]);
      expect(await names({ search: "hat" })).toEqual(["HAT"]);
      expect(await names({ stockGroupId: group })).toEqual(["BOOT"]);
      expect(await names({ gradeId: grade })).toEqual(["BOOT"]);
      expect(await names({ gradeId: "none" })).toEqual(["HAT", "OLD"]);
      expect(await names({ categoryId: category })).toEqual(["BOOT"]);
      expect(await names({ categoryId: "none", active: "true" })).toEqual(["HAT"]);
      expect(await names({ active: "false" })).toEqual(["OLD"]);
      const only = JSON.stringify({
        filters: { group: { mode: "include", values: ["Shoes"] } },
        sort: { field: "name", direction: "desc" },
      });
      expect(await names({ headerFilters: only })).toEqual(["BOOT"]);
      expect((await list({ headerFilters: "{" })).body.message).toBe("Invalid stock item column filters");
      expect((await list({ headerField: "price" })).body.message).toBe("Invalid stock item column");
      expect((await list({ headerField: "group", headerOffset: "-1" })).body.message).toBe(
        "Invalid column value search"
      );
      const values = await list({ headerField: "name", headerSearch: "O" });
      expect(values.status, values.text).toBe(200);
      expect(values.text).toContain("BOOT");
      expect(values.text).not.toContain("HAT");
    }));
});

describe("the country calendar", () => {
  it("shows each ERP company's arrivals, orders and sales day by day", () =>
    withFactoryWorld(async (w) => {
      await erp(w);
      const box = await container(w, "CAL1", "OFFLOADED");
      await w.q(
        `INSERT INTO container_offloads (container_id, location_id, offloaded_at, additional_cost_per_bale, total_bales) VALUES ($1, $2, '2026-05-02 10:00', 0, 5)`,
        [box, w.locationId]
      );
      const res = await w.agent
        .get("/api/stats/country-activity")
        .query({ startDate: "2026-05-01", endDate: "2026-05-03" });
      expect(res.status, res.text).toBe(200);
      expect(res.body).toMatchObject({ days: 3, startDate: "2026-05-01", endDate: "2026-05-03" });
      expect(res.body.dateSeries).toEqual(["2026-05-03", "2026-05-02", "2026-05-01"]);
      const mine = res.body.companies.find((row: { id: number }) => Number(row.id) === w.companyId);
      expect(mine).toMatchObject({ totalOffloads: 1 });
      expect(JSON.stringify(mine)).toContain('"locationName":"Yard"');
      const recent = await w.agent.get("/api/stats/country-activity").query({ days: 500 });
      expect(recent.body.days).toBe(90);
      expect(recent.body.dateSeries).toHaveLength(90);
    }));
});
