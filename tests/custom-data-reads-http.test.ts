import ExcelJS from "exceljs";
import { toArrayBuffer } from "../server/lib/bufferCompatibility";
import { STOCK_TEMPLATE_EXPORT, STOCK_TEMPLATE_EXPORT_GRANTS } from "@shared/customPageActions";
// Every company, user and stock item is isolated in a rolled-back test fixture.
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { closeTestServer } from "./setup";
import type { CustomUserType } from "@shared/customUserTypes";

afterAll(() => closeTestServer());
const endpoint = "/api/settings/role-permissions";

async function member(world: FactoryWorld) {
  const agent = await world.agentFor("Normal User");
  const [person] = await world.q<{ id: number; user_id: string; username: string }>(
    "SELECT r.id, r.user_id, u.username FROM user_company_roles r JOIN users u ON r.user_id = u.id WHERE r.company_id=$1 AND r.role='Normal User' ORDER BY r.id DESC LIMIT 1",
    [world.companyId]
  );
  return { ...person, agent };
}
let sequence = 0;
async function signIn(person: Awaited<ReturnType<typeof member>>, companyId: number) {
  const login = await person.agent
    .post("/api/auth/login")
    .set("X-Forwarded-For", "172.26.2." + ++sequence)
    .send({ username: person.username, password: "rolledback-pass-123" });
  expect(login.status, login.text).toBe(200);
  const selected = await person.agent.post("/api/auth/set-company").send({ companyId });
  expect(selected.status, selected.text).toBe(200);
}
function save(world: FactoryWorld, revision: number, entry: CustomUserType) {
  return world.agent.put(endpoint).send({ customType: { companyId: world.companyId, revision, entry, remove: false } });
}

describe("opt-in reviewed company data access", () => {
  it("shares restricted reads, blocks cost reads and unverified routes, and revokes after save", () =>
    withFactoryWorld(async (world) => {
      const first = await member(world);
      const second = await member(world);
      const unrelated = await member(world);
      const entry: CustomUserType = {
        id: randomUUID(),
        name: "Read pilot",
        members: [first.id, second.id],
        grants: ["mod_erp", "mod_inventory", "page_stock_items"],
        strictDataReads: true,
        businessActions: [],
      };
      expect((await save(world, 0, entry)).status).toBe(200);
      const directory = await world.agent.get(endpoint).query({ view: "customTypes", companyId: world.companyId });
      expect(directory.status, directory.text).toBe(200);
      expect(directory.body.people).toContainEqual({ id: first.id, username: first.username, userId: first.user_id });
      const effective = await world.agent.get("/api/user-feature-overrides/" + first.user_id);
      expect(effective.status, effective.text).toBe(200);
      expect(effective.body.companyId).toBe(world.companyId);
      expect(effective.body.effectiveAllowed.page_stock_items).toBe(true);
      expect(effective.body.effectiveAllowed.fld_cost_price).toBe(false);

      const id = await world.one(
        "INSERT INTO stock_items(company_id,code,name,uom,opening_rate,opening_value,selling_price) VALUES ($1,$2,'Test stock','PCS',123.45,234.56,345.67) RETURNING id",
        [world.companyId, world.tag + "ST"]
      );
      const path = "/api/stock-items/" + id;
      for (const person of [first, second]) {
        await signIn(person, world.companyId);
        const read = await person.agent.get("/api/stock-items/light");
        expect(read.status, read.text).toBe(200);
        expect(read.body.find((row: { id: number }) => row.id === id)).toMatchObject({ id, name: "Test stock" });
        expect(read.text).not.toContain("123.45");
        expect((await person.agent.get(path)).body.code).toBe("CUSTOM_DATA_READ_DENIED");
        expect((await person.agent.get("/api/stock-items/cost-dubai")).status).toBe(403);
        expect((await person.agent.get("/api/my-erp-pages")).status).toBe(200);
      }
      const noPilot = await unrelated.agent.get(path);
      expect(noPilot.body.code).not.toBe("CUSTOM_DATA_READ_DENIED");
      const next = { ...entry, grants: [...entry.grants, "fld_cost_price", "fld_total_value", "fld_sell_price"] };
      expect((await save(world, 1, next)).status).toBe(200);
      for (const person of [first, second]) {
        await signIn(person, world.companyId);
        expect((await person.agent.get(path)).body.openingRate).toBe("123.45");
      }
      expect((await save(world, 2, entry)).status).toBe(200);
      await signIn(first, world.companyId);
      expect((await first.agent.get(path)).body.code).toBe("CUSTOM_DATA_READ_DENIED");
    }));

  it("permits only the selected metadata directory and the caller's own permission rows", () =>
    withFactoryWorld(async (world) => {
      const first = await member(world);
      const second = await member(world);
      const entry: CustomUserType = {
        id: randomUUID(),
        name: "Directory only",
        members: [first.id, second.id],
        grants: ["mod_erp", "mod_inventory", "page_stock_query"],
        strictDataReads: true,
        businessActions: [],
        customRoutePaths: ["/stock", "/stock?tab=query"],
      };
      expect((await save(world, 0, entry)).status).toBe(200);
      const id = await world.one(
        "INSERT INTO stock_items(company_id,code,name,uom,opening_rate,opening_value,selling_price) VALUES ($1,$2,'Allowed directory item','PCS',123.45,234.56,345.67) RETURNING id",
        [world.companyId, world.tag + "DIR"]
      );
      const foreign = await world.one(
        "INSERT INTO companies(code,name,company_type,base_currency) VALUES($1::varchar,$1::text,'erp','USD') RETURNING id",
        [world.tag + "OTHER"]
      );
      await world.q("INSERT INTO stock_items(company_id,code,name,uom) VALUES($1,$2,'Foreign directory item','PCS')", [
        foreign,
        world.tag + "OUT",
      ]);
      for (const person of [first, second]) {
        await signIn(person, world.companyId);
        const access = await person.agent.get("/api/my-erp-pages");
        expect(access.body.strictDataReads).toBe(true);
        const own = await person.agent.get("/api/my-permissions");
        expect(own.status, own.text).toBe(200);
        expect(own.body).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ featureKey: "page_stock_query", enabled: true }),
            expect.objectContaining({ featureKey: "fld_cost_price", enabled: false }),
          ])
        );
        const list = await person.agent.get("/api/stock-query/directory");
        expect(list.status, list.text).toBe(200);
        expect(list.body.data.find((row: { id: number }) => row.id === id)).toEqual({
          id,
          name: "Allowed directory item",
          code: world.tag + "DIR",
          active: true,
        });
        expect(list.text).not.toContain("Foreign directory item");
        expect(list.text).not.toContain("123.45");
        const facets = await person.agent.get("/api/stock-query/directory").query({ headerField: "name" });
        expect(facets.status, facets.text).toBe(200);
        expect(facets.body.values).toContain("Allowed directory item");
        expect(facets.body.values).not.toContain("Foreign directory item");
        expect((await person.agent.get("/api/stock-query")).status).toBe(403);
        expect((await person.agent.get("/api/stock-items/" + id + "/details")).status).toBe(403);
        expect((await person.agent.get("/api/settings/role-permissions")).status).toBe(403);
      }
      expect((await save(world, 1, { ...entry, customRoutePaths: ["/stock"] })).status).toBe(200);
      for (const person of [first, second]) {
        await signIn(person, world.companyId);
        expect((await person.agent.get("/api/stock-query/directory")).status).toBe(403);
      }
    }));

  it("disallows offline snapshots for strict types without changing legacy users", () =>
    withFactoryWorld(async (world) => {
      const strict = await member(world);
      const legacy = await member(world);
      const entry: CustomUserType = {
        id: randomUUID(),
        name: "Online only",
        members: [strict.id],
        grants: ["mod_erp", "mod_inventory", "page_stock_items"],
        strictDataReads: true,
        businessActions: [],
      };
      const flag = process.env.OFFLINE_BROWSER_PAGE_READS_ENABLED;
      process.env.OFFLINE_BROWSER_PAGE_READS_ENABLED = "1";
      try {
        expect((await save(world, 0, entry)).status).toBe(200);
        await signIn(strict, world.companyId);
        expect((await strict.agent.get("/api/auth/session-company")).body.offlineReadRestricted).toBe(true);
        const read = await strict.agent
          .get("/api/stock-items/light")
          .set("X-ERP-Offline-Read", "1")
          .set("X-ERP-Offline-Core-Read", "1");
        expect(read.status, read.text).toBe(200);
        expect(read.headers["x-erp-offline-read-scope"]).toBeUndefined();
        expect(read.headers["x-erp-offline-core-scope"]).toBeUndefined();
        expect(read.headers["cache-control"]).toContain("no-store");
        expect((await legacy.agent.get("/api/auth/session-company")).body.offlineReadRestricted).toBeUndefined();
        expect((await save(world, 1, { ...entry, members: [] })).status).toBe(200);
        await signIn(strict, world.companyId);
        expect((await strict.agent.get("/api/auth/session-company")).body.offlineReadRestricted).toBeUndefined();
      } finally {
        if (flag === undefined) delete process.env.OFFLINE_BROWSER_PAGE_READS_ENABLED;
        else process.env.OFFLINE_BROWSER_PAGE_READS_ENABLED = flag;
      }
    }));

  it("restricts selected route and tab data for two shared members without changing unrelated access", () =>
    withFactoryWorld(async (world) => {
      const first = await member(world);
      const second = await member(world);
      const unrelated = await member(world);
      const entry: CustomUserType = {
        id: randomUUID(),
        name: "Page pilot",
        members: [first.id, second.id],
        grants: ["mod_erp", "mod_inventory", "page_stock_items"],
        strictDataReads: true,
        businessActions: [],
        customRoutePaths: ["/stock", "/stock?tab=items"],
      };
      expect((await save(world, 0, { ...entry, strictDataReads: undefined })).status).toBe(400);
      expect((await save(world, 0, entry)).status).toBe(200);
      for (const person of [first, second]) {
        await signIn(person, world.companyId);
        const access = await person.agent.get("/api/my-erp-pages");
        expect(access.status, access.text).toBe(200);
        expect(access.body.customRoutePaths).toEqual(entry.customRoutePaths);
        expect((await person.agent.get("/api/stock-items/light")).status).toBe(200);
      }
      expect((await unrelated.agent.get("/api/my-erp-pages")).body.customRoutePaths).toBeUndefined();
      expect((await save(world, 1, { ...entry, customRoutePaths: ["/stock"] })).status).toBe(200);
      for (const person of [first, second]) {
        await signIn(person, world.companyId);
        expect((await person.agent.get("/api/stock-items/light")).body.code).toBe("CUSTOM_DATA_READ_DENIED");
        expect((await person.agent.get("/api/my-erp-pages")).body.customRoutePaths).toEqual(["/stock"]);
      }
    }));

  it("enforces exact selected actions and a scoped document export for shared members", () =>
    withFactoryWorld(async (world) => {
      const first = await member(world);
      const second = await member(world);
      const patch = "PATCH /api/stock-items/:id";
      const deletion = "DELETE /api/stock-items/:id";
      const entry: CustomUserType = {
        id: randomUUID(),
        name: "Action matrix",
        members: [first.id, second.id],
        grants: ["mod_erp", ...STOCK_TEMPLATE_EXPORT_GRANTS, "fld_cost_price", "fld_total_value"],
        strictDataReads: true,
        customRoutePaths: ["/stock", "/stock?tab=items"],
        businessActions: [
          { resource: "erp.stock_items", action: "edit" },
          { resource: "erp.stock_items", action: "delete", days: null },
        ],
        pageActionSignatures: [patch],
      };
      expect((await save(world, 0, { ...entry, pageActionSignatures: ["POST /api/vouchers"] })).status).toBe(400);
      expect((await save(world, 0, entry)).status).toBe(200);
      const foreignCompany = await world.one(
        "INSERT INTO companies(code,name,company_type,base_currency) VALUES($1::varchar,$1::text,'erp','USD') RETURNING id",
        [world.tag + "FOREIGN"]
      );
      const foreignGroup = await world.one(
        "INSERT INTO stock_groups(company_id,code,name) VALUES($1,$2,'FOREIGN-GROUP') RETURNING id",
        [foreignCompany, world.tag + "G"]
      );
      const foreignItem = await world.one(
        "INSERT INTO stock_items(company_id,code,name,uom) VALUES($1,$2,'FOREIGN-ITEM','PCS') RETURNING id",
        [foreignCompany, world.tag + "X"]
      );
      const id = await world.one(
        "INSERT INTO stock_items(company_id,code,name,uom,stock_group_id) VALUES($1,$2,'Own item','PCS',$3) RETURNING id",
        [world.companyId, world.tag + "A", foreignGroup]
      );
      const path = "/api/stock-items/" + id;
      const exportPath = STOCK_TEMPLATE_EXPORT.slice(4);
      for (const person of [first, second]) {
        await signIn(person, world.companyId);
        expect((await person.agent.get("/api/my-erp-pages")).body.pageActionSignatures).toEqual([patch]);
        expect((await person.agent.patch(path).send({ name: "Own updated" })).status).toBe(200);
        expect((await person.agent.delete(path)).body.code).toBe("CUSTOM_BUSINESS_ACTION_DENIED");
        expect((await person.agent.get(exportPath)).status).toBe(403);
      }
      expect((await save(world, 1, { ...entry, pageActionSignatures: [deletion, STOCK_TEMPLATE_EXPORT] })).status).toBe(
        200
      );
      for (const person of [first, second]) {
        await signIn(person, world.companyId);
        expect((await person.agent.patch(path).send({ name: "Forbidden update" })).status).toBe(403);
        const exported = await person.agent
          .get(exportPath)
          .buffer(true)
          .parse((stream, done) => {
            const chunks: Buffer[] = [];
            stream.on("data", (chunk: Buffer) => chunks.push(chunk));
            stream.on("end", () => done(null, Buffer.concat(chunks)));
          });
        expect(exported.status, exported.text).toBe(200);
        const wb = new ExcelJS.Workbook();
        await wb.xlsx.load(toArrayBuffer(exported.body as Buffer));
        const rows = wb.getWorksheet("Stock Items")?.getSheetValues();
        expect(JSON.stringify(rows)).toContain("Own updated");
        expect(JSON.stringify(rows)).not.toContain("FOREIGN-GROUP");
        expect(JSON.stringify(rows)).not.toContain("FOREIGN-ITEM");
      }
      const foreign = await first.agent.delete("/api/stock-items/" + foreignItem);
      expect(foreign.status).toBeGreaterThanOrEqual(400);
      expect((await first.agent.post("/api/stock-items/bulk-delete").send({ ids: [id] })).status).toBe(403);
      expect((await first.agent.delete(path)).status).toBe(200);
    }));

  it("allows masked stock deletion for shared users only within their selected age window and without opening balances", () =>
    withFactoryWorld(async (world) => {
      const first = await member(world);
      const second = await member(world);
      const entry: CustomUserType = {
        id: randomUUID(),
        name: "Masked stock deletion",
        members: [first.id, second.id],
        grants: ["mod_erp", "mod_inventory", "page_stock_items"],
        strictDataReads: true,
        maskFinancialFields: true,
        customRoutePaths: ["/stock", "/stock?tab=items"],
        businessActions: [{ resource: "erp.stock_items", action: "delete", days: 1 }],
        pageActionSignatures: ["DELETE /api/stock-items/:id"],
      };
      expect((await save(world, 0, entry)).status).toBe(200);
      const seed = (suffix: string, date: Date, openingQty = 0, openingValue = 0) =>
        world.one(
          "INSERT INTO stock_items(company_id,code,name,uom,created_at,opening_qty,opening_value,selling_price) VALUES ($1,$2,'Stock','PCS',$3,$4,$5,987.65) RETURNING id",
          [world.companyId, world.tag + suffix, date, openingQty, openingValue]
        );
      const old = await seed("MASKOLD", new Date("2000-01-01"));
      const valued = await seed("MASKVALUE", new Date(), 2, 246.9);
      for (const [index, person] of [first, second].entries()) {
        const current = await seed("MASKNOW" + index, new Date());
        await signIn(person, world.companyId);
        const path = "/api/stock-items/" + current;
        expect((await person.agent.get(path)).text).not.toContain("987.65");
        expect((await person.agent.patch(path).send({ name: "Denied" })).status).toBe(403);
        expect((await person.agent.delete("/api/stock-items/" + old)).body.code).toBe("CUSTOM_DELETE_WINDOW_DENIED");
        expect((await person.agent.delete("/api/stock-items/" + valued)).body.code).toBe("CUSTOM_DELETE_WINDOW_DENIED");
        const deleted = await person.agent.delete(path);
        expect(deleted.status, deleted.text).toBe(200);
        expect(deleted.text).not.toContain("987.65");
      }
      expect((await save(world, 1, { ...entry, customRoutePaths: ["/stock"] })).status).toBe(200);
      await signIn(first, world.companyId);
      expect((await first.agent.delete("/api/stock-items/" + valued)).body.code).toBe("CUSTOM_BUSINESS_ACTION_DENIED");
    }));

  it("enforces stock metadata-only edits and deletion windows using locked record creation dates", () =>
    withFactoryWorld(async (world) => {
      const person = await member(world);
      const entry: CustomUserType = {
        id: randomUUID(),
        name: "Stock clerk",
        members: [person.id],
        grants: ["mod_erp", "mod_inventory", "page_stock_items"],
        businessActions: [
          { resource: "erp.stock_items", action: "edit" },
          { resource: "erp.stock_items", action: "delete", days: 1 },
        ],
      };
      expect((await save(world, 0, entry)).status).toBe(200);
      await signIn(person, world.companyId);
      const seed = (suffix: string, date: Date) =>
        world.one(
          "INSERT INTO stock_items(company_id,code,name,uom,created_at) VALUES ($1,$2,'Stock','PCS',$3) RETURNING id",
          [world.companyId, world.tag + suffix, date]
        );
      const old = await seed("OLD", new Date("2000-01-01"));
      const current = await seed("NOW", new Date());
      const path = "/api/stock-items/" + current;
      const edit = await person.agent.patch(path).send({ name: "Renamed" });
      expect(edit.status, edit.text).toBe(200);
      expect((await person.agent.patch(path).send({ sellingPrice: "23" })).status).toBe(403);
      const denied = await person.agent.delete("/api/stock-items/" + old);
      expect(denied.status, denied.text).toBe(403);
      expect(denied.body.code).toBe("CUSTOM_DELETE_WINDOW_DENIED");
      const accepted = await person.agent.delete(path);
      expect(accepted.status, accepted.text).toBe(200);
      expect(
        (await world.q<{ deleted_at: Date | null }>("SELECT deleted_at FROM stock_items WHERE id=$1", [current]))[0]
          .deleted_at
      ).not.toBeNull();
    }));
});

it("projects only granted financial columns in master reads, rejects offline profiles and produces a masked workbook", () =>
  withFactoryWorld(async (world) => {
    const first = await member(world);
    const second = await member(world);
    const entry: CustomUserType = {
      id: randomUUID(),
      name: "Masked masters",
      members: [first.id, second.id],
      grants: [
        "mod_erp",
        "mod_inventory",
        "mod_accounting",
        "page_stock_items",
        "page_customers",
        "page_suppliers",
        "exp_stock_report",
        "exp_excel",
      ],
      strictDataReads: true,
      maskFinancialFields: true,
      businessActions: [],
      pageActionSignatures: [STOCK_TEMPLATE_EXPORT],
    };
    expect((await save(world, 0, { ...entry, strictDataReads: undefined })).status).toBe(400);
    expect((await save(world, 0, entry)).status).toBe(200);
    const stock = await world.one(
      "INSERT INTO stock_items(company_id,code,name,uom,opening_qty,opening_rate,opening_value,selling_price) VALUES ($1,$2,'Masked Stock','PCS',2,123.45,246.90,345.67) RETURNING id",
      [world.companyId, world.tag + "S"]
    );
    const customer = await world.one(
      "INSERT INTO customers(company_id,code,legal_name,opening_balance,statement_note) VALUES($1,$2,'Masked Customer',567.89,'confidential ledger note') RETURNING id",
      [world.companyId, world.tag + "C"]
    );
    const supplier = await world.one(
      "INSERT INTO suppliers(company_id,code,legal_name,email,opening_balance) VALUES($1,$2,'Masked Supplier','test@example.invalid',678.90) RETURNING id",
      [world.companyId, world.tag + "P"]
    );
    const foreignCompany = await world.one(
      "INSERT INTO companies(code,name,company_type,base_currency) VALUES($1::varchar,$1::text,'erp','USD') RETURNING id",
      [world.tag + "MASKFOREIGN"]
    );
    const foreignSupplier = await world.one(
      "INSERT INTO suppliers(company_id,code,legal_name,email,opening_balance) VALUES($1,$2,'FOREIGN MASKED SUPPLIER','test@example.invalid',999.99) RETURNING id",
      [foreignCompany, world.tag + "F"]
    );
    await world.q("UPDATE companies SET parent_company_id=$1 WHERE id=$2", [foreignCompany, world.companyId]);
    const stockPath = "/api/stock-items/" + stock;
    for (const person of [first, second]) {
      await signIn(person, world.companyId);
      for (const url of [
        stockPath,
        "/api/stock-items",
        "/api/stock-items?page=1&pageSize=50",
        "/api/stock-items?limit=50",
      ]) {
        const result = await person.agent.get(url);
        expect(result.status, result.text).toBe(200);
        expect(result.text).toContain("Masked Stock");
        expect(result.text).not.toMatch(/openingRate|openingValue|sellingPrice|123\.45|246\.90|345\.67/);
        expect(result.headers["cache-control"]).toContain("no-store");
      }
      for (const url of [
        "/api/customers",
        "/api/customers/" + customer,
        "/api/suppliers",
        "/api/suppliers/" + supplier,
      ]) {
        const result = await person.agent.get(url);
        expect(result.status, result.text).toBe(200);
        expect(result.text).not.toMatch(/openingBalance|567\.89|678\.90|confidential ledger note/);
      }
      for (const url of [
        "/api/stock-items?profile=offline-pages",
        "/api/stock-items/cost-dubai",
        "/api/customers/stats",
        "/api/suppliers/stats",
        "/api/stock-items/last-sales-export",
      ]) {
        expect((await person.agent.get(url)).status, url).toBe(403);
      }
      const inherited = await person.agent.get("/api/suppliers?allowParentFallback=true");
      expect(inherited.status, inherited.text).toBe(200);
      expect(inherited.text).not.toContain("FOREIGN MASKED SUPPLIER");
      expect((await person.agent.get("/api/suppliers/" + foreignSupplier)).status).toBeGreaterThanOrEqual(400);
      expect((await person.agent.get("/api/my-erp-pages")).body.financialFields).toEqual([]);
    }
    const exported = await first.agent
      .get(STOCK_TEMPLATE_EXPORT.slice(4))
      .buffer(true)
      .parse((stream, done) => {
        const chunks: Buffer[] = [];
        stream.on("data", (chunk: Buffer) => chunks.push(chunk));
        stream.on("end", () => done(null, Buffer.concat(chunks)));
      });
    expect(exported.status, exported.text).toBe(200);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(toArrayBuffer(exported.body as Buffer));
    const rows = JSON.stringify(workbook.getWorksheet("Stock Items")?.getSheetValues());
    expect(rows).toContain("Masked Stock");
    expect(rows).not.toMatch(/Selling Price|345\.67|123\.45/);
    // Selling price independent; opening arithmetic requires both cost AND value.
    const next = { ...entry, grants: [...entry.grants, "fld_sell_price", "fld_cost_price"] };
    expect((await save(world, 1, next)).status).toBe(200);
    await signIn(first, world.companyId);
    const partial = await first.agent.get(stockPath);
    expect(partial.body.sellingPrice).toBe("345.67");
    expect(partial.body.openingRate).toBeUndefined();
    expect(partial.body.openingValue).toBeUndefined();
    expect(
      (await save(world, 2, { ...next, grants: [...next.grants, "fld_total_value", "fld_customer_balance"] })).status
    ).toBe(200);
    await signIn(second, world.companyId);
    expect((await second.agent.get(stockPath)).body).toMatchObject({
      openingRate: "123.45",
      openingValue: "246.90",
      sellingPrice: "345.67",
    });
    expect((await second.agent.get("/api/customers/" + customer)).body.openingBalance).toBe("567.89");
    expect((await second.agent.get("/api/suppliers/" + supplier)).body.openingBalance).toBeUndefined();
    expect((await save(world, 3, entry)).status).toBe(200);
    await signIn(second, world.companyId);
    expect((await second.agent.get(stockPath)).body.openingRate).toBeUndefined();
    expect((await second.agent.get("/api/customers/" + customer)).body.openingBalance).toBeUndefined();
  }));
