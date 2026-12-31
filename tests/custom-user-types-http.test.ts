// All accounts, companies, settings and audit rows exist only in the rolled-back fixture.
import type { CustomUserType } from "@shared/customUserTypes";
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { closeTestServer } from "./setup";
import { getCompanyBusinessDate } from "../server/lib/dateUtils";

afterAll(() => closeTestServer());

const endpoint = "/api/settings/role-permissions";
const inventory = "/api/stock-groups";

async function member(world: FactoryWorld) {
  const agent = await world.agentFor("Normal User");
  const [person] = await world.q<{ id: number; user_id: string; username: string }>(
    `SELECT r.id, r.user_id, u.username FROM user_company_roles r JOIN users u ON r.user_id = u.id
     WHERE r.company_id = $1 AND r.role = 'Normal User' ORDER BY r.id DESC LIMIT 1`,
    [world.companyId]
  );
  return { ...person, agent };
}

type Member = Awaited<ReturnType<typeof member>>;
let loginSequence = 0;

async function signIn(person: Member, companyId: number) {
  const login = await person.agent
    .post("/api/auth/login")
    .set("X-Forwarded-For", `172.25.1.${++loginSequence}`)
    .send({ username: person.username, password: "rolledback-pass-123" });
  expect(login.status, login.text).toBe(200);
  const selected = await person.agent.post("/api/auth/set-company").send({ companyId });
  expect(selected.status, selected.text).toBe(200);
}

function save(world: FactoryWorld, revision: number, entry: CustomUserType) {
  return world.agent.put(endpoint).send({ customType: { companyId: world.companyId, revision, entry, remove: false } });
}

describe("shared custom user types", () => {
  it("grants and revokes a real guarded endpoint and sidebar page for two members", () =>
    withFactoryWorld(async (world) => {
      const first = await member(world);
      const second = await member(world);
      const unrelated = await member(world);
      expect((await first.agent.get(inventory)).status).toBe(403);
      const entry = {
        id: randomUUID(),
        name: "Accountant",
        grants: ["mod_inventory", "page_analytics"],
        members: [first.id, second.id],
      };
      const result = await save(world, 0, entry);
      expect(result.status, result.text).toBe(200);
      for (const person of [first, second]) {
        await signIn(person, world.companyId);
        expect((await person.agent.get(inventory)).status).toBe(200);
        const pages = await person.agent.get("/api/my-erp-pages");
        expect(pages.body.pageKeys).toContain("analytics");
        expect(pages.body.pageKeys).not.toContain("settings");
      }
      expect((await unrelated.agent.get(inventory)).status).toBe(403);
      const override = await world.agent.put(`/api/user-feature-overrides/${first.user_id}`).send({ overrides: [] });
      expect(override.status, override.text).toBe(409);

      const revoked = await save(world, 1, { ...entry, grants: [] });
      expect(revoked.status, revoked.text).toBe(200);
      for (const person of [first, second]) {
        await signIn(person, world.companyId);
        expect((await person.agent.get(inventory)).status).toBe(403);
        expect((await person.agent.get("/api/my-erp-pages")).body.pageKeys).not.toContain("analytics");
      }
      const saved = await world.agent.get(endpoint).query({ view: "customTypes", companyId: world.companyId });
      expect(saved.body.types).toEqual([{ ...entry, grants: [] }]);
    }));

  it("shares Factory page restrictions and enforces stored deletion dates for both disposable members", () =>
    withFactoryWorld(async (world) => {
      const first = await member(world);
      const second = await member(world);
      const entry: CustomUserType = {
        id: randomUUID(),
        name: "Mix operators",
        members: [first.id, second.id],
        grants: ["mod_factory", "mod_erp"],
        factoryPages: ["factory/raw-materials"],
        businessActions: [{ resource: "factory.mix_batches", action: "delete", days: 1 }],
      };
      const result = await save(world, 0, entry);
      expect(result.status, result.text).toBe(200);
      const today = getCompanyBusinessDate(null);
      const seed = (date: string, suffix: string) =>
        world.one(
          "INSERT INTO factory_mix_batches (company_id, batch_code, batch_number, batch_date, total_weight_kg, used_kg, status) VALUES ($1, $2::varchar, $2::text, $3, 20, 0, 'OPEN') RETURNING id",
          [world.companyId, world.tag + suffix, date]
        );
      const oldId = await seed("2000-01-01", "OLD");
      for (const [index, person] of [first, second].entries()) {
        await signIn(person, world.companyId);
        const access = await person.agent.get("/api/factory/my-access");
        expect(access.status, access.text).toBe(200);
        expect(access.body.fullAccess).toBe(false);
        expect(access.body.pageKeys).toEqual(["factory/raw-materials"]);
        expect((await person.agent.get("/api/factory/mix-batches")).status).toBe(200);
        const old = await person.agent.delete("/api/factory/mix-batches/" + oldId);
        expect(old.status, old.text).toBe(403);
        expect(old.body.code, old.text).toBe("CUSTOM_DELETE_WINDOW_DENIED");
        const currentId = await seed(today, "NEW" + index);
        const current = await person.agent.delete("/api/factory/mix-batches/" + currentId);
        expect(current.status, current.text).toBe(200);
        const alternate = await person.agent.post("/api/factory/mix-batches/" + oldId + "/finalize").send({});
        expect(alternate.status, alternate.text).toBe(403);
        expect(alternate.body.code, alternate.text).toBe("CUSTOM_BUSINESS_ACTION_DENIED");
      }
      expect((await save(world, 1, { ...entry, factoryPages: [], businessActions: [] })).status).toBe(200);
      for (const person of [first, second]) {
        await signIn(person, world.companyId);
        const access = await person.agent.get("/api/factory/my-access");
        expect(access.body.fullAccess).toBe(false);
        expect(access.body.pageKeys).toEqual([]);
        expect((await person.agent.get("/api/factory/mix-batches")).status).toBe(403);
      }
    }));

  it("allows a verified create and date-limited draft order deletion but refuses finalized orders", () =>
    withFactoryWorld(async (world) => {
      const person = await member(world);
      const entry: CustomUserType = {
        id: randomUUID(),
        name: "Order operators",
        members: [person.id],
        grants: ["mod_factory", "mod_erp", "mod_accounting", "page_suppliers"],
        factoryPages: ["factory/invoicing"],
        businessActions: [
          { resource: "factory.customer_orders", action: "delete", days: 1 },
          { resource: "erp.suppliers", action: "create" },
        ],
      };
      expect((await save(world, 0, entry)).status).toBe(200);
      await signIn(person, world.companyId);
      const customer = await world.one(
        "INSERT INTO customers (company_id, code, legal_name) VALUES ($1, $2, 'Buyer') RETURNING id",
        [world.companyId, world.tag + "C"]
      );
      const today = getCompanyBusinessDate(null);
      const seed = (date: string, status: string) =>
        world.one(
          "INSERT INTO customer_orders (company_id, customer_id, order_date, status) VALUES ($1, $2, $3, $4) RETURNING id",
          [world.companyId, customer, date, status]
        );
      const old = await seed("2000-01-01", "DRAFT");
      const draft = await seed(today, "DRAFT");
      const finalized = await seed(today, "FINALIZED");
      const rejected = await person.agent.delete("/api/factory/customer-orders/" + old);
      expect(rejected.status, rejected.text).toBe(403);
      expect(rejected.body.code, rejected.text).toBe("CUSTOM_DELETE_WINDOW_DENIED");
      const protectedOrder = await person.agent.delete("/api/factory/customer-orders/" + finalized);
      expect(protectedOrder.status, protectedOrder.text).toBe(409);
      const deleted = await person.agent.delete("/api/factory/customer-orders/" + draft);
      expect(deleted.status, deleted.text).toBe(200);
      const created = await person.agent.post("/api/suppliers").send({ legalName: world.tag + " Supplier" });
      expect(created.status, created.text).toBeLessThan(300);
      const denied = await person.agent
        .post("/api/suppliers")
        .send({ legalName: world.tag + " With opening", openingBalance: 123 });
      expect(denied.status, denied.text).toBe(403);
      expect(denied.body.code, denied.text).toBe("BUSINESS_ACTION_DENIED");
    }));

  it("enforces party metadata edits, locked date limits, page revocation and company history", () =>
    withFactoryWorld(async (world) => {
      const first = await member(world);
      const second = await member(world);
      const entry: CustomUserType = {
        id: randomUUID(),
        name: "Party clerks",
        members: [first.id, second.id],
        grants: ["mod_erp", "mod_accounting", "page_customers", "page_suppliers"],
        pageActionSignatures: [
          "PUT /api/customers/:id",
          "DELETE /api/customers/:id",
          "PATCH /api/suppliers/:id",
          "DELETE /api/suppliers/:id",
        ],
        businessActions: [
          { resource: "erp.customers", action: "edit" },
          { resource: "erp.customers", action: "delete", days: 1 },
          { resource: "erp.suppliers", action: "edit" },
          { resource: "erp.suppliers", action: "delete", days: null },
        ],
      };
      expect(
        (
          await save(world, 0, {
            ...entry,
            businessActions: [{ resource: "erp.customers", action: "delete", days: 0 }],
          })
        ).status
      ).toBe(400);
      expect((await save(world, 0, entry)).status).toBe(200);
      const seed = (table: "customers" | "suppliers", suffix: string, date: string) =>
        world.one(
          table === "customers"
            ? "INSERT INTO customers (company_id, code, legal_name, created_at) VALUES ($1,$2,'Party',$3) RETURNING id"
            : "INSERT INTO suppliers (company_id, code, legal_name,email,created_at) VALUES ($1,$2,'Party','test@example.invalid',$3) RETURNING id",
          [world.companyId, world.tag + suffix, date]
        );
      const old = await seed("customers", "OLD", "2000-01-01");
      const fresh = await seed("customers", "NEW", new Date().toISOString());
      const supplier = await seed("suppliers", "SUP", "2000-01-01");
      await signIn(first, world.companyId);
      await signIn(second, world.companyId);
      const edit = await first.agent.put("/api/customers/" + fresh).send({ legalName: "Renamed" });
      expect(edit.status, edit.text).toBe(200);
      const forbidden = await second.agent.put("/api/customers/" + fresh).send({ active: false });
      expect(forbidden.status, forbidden.text).toBe(403);
      const money = await second.agent.patch("/api/suppliers/" + supplier).send({ openingBalance: "500" });
      expect(money.status, money.text).toBe(403);
      const supplierEdit = await second.agent
        .patch("/api/suppliers/" + supplier)
        .send({ legalName: "Supplier renamed" });
      expect(supplierEdit.status, supplierEdit.text).toBe(200);
      const expired = await first.agent.delete("/api/customers/" + old);
      expect(expired.status, expired.text).toBe(403);
      expect(expired.body.code).toBe("CUSTOM_DELETE_WINDOW_DENIED");
      expect(
        (await first.agent.delete("/api/customers/" + old).send({ createdAt: new Date().toISOString() })).status
      ).toBe(400);
      const removed = await second.agent.delete("/api/customers/" + fresh);
      expect(removed.status, removed.text).toBe(204);
      const removedSupplier = await first.agent.delete("/api/suppliers/" + supplier);
      expect(removedSupplier.status, removedSupplier.text).toBe(204);
      expect((await save(world, 1, { ...entry, grants: ["mod_erp", "mod_accounting"] })).status).toBe(200);
      await signIn(first, world.companyId);
      expect((await first.agent.put("/api/customers/" + old).send({ legalName: "Denied" })).status).toBe(403);
      const history = await world.agent.get(endpoint).query({ view: "customTypes", companyId: world.companyId });
      expect(history.status, history.text).toBe(200);
      expect(history.body.history.map((row: { action: string }) => row.action)).toEqual(["update", "create"]);
    }));

  it("rejects protected settings, stale revisions and memberships from another company", () =>
    withFactoryWorld(async (world) => {
      const person = await member(world);
      const otherCompany = await world.one(
        "INSERT INTO companies (code, name, company_type, base_currency) VALUES ($1::varchar, $1::text, 'factory', 'USD') RETURNING id",
        [world.tag + "X"]
      );
      const foreignMembership = await world.one(
        "INSERT INTO user_company_roles (user_id, company_id, role) VALUES ($1, $2, 'Normal User') RETURNING id",
        [person.user_id, otherCompany]
      );
      const entry = { id: randomUUID(), name: "Receiving", grants: ["mod_inventory"], members: [person.id] };
      expect((await save(world, 0, { ...entry, grants: ["page_settings"] })).status).toBe(409);
      expect((await save(world, 0, { ...entry, members: [foreignMembership] })).status).toBe(409);
      expect((await save(world, 0, entry)).status).toBe(200);
      expect((await save(world, 0, { ...entry, grants: [] })).status).toBe(409);
      expect((await world.agent.get(endpoint).query({ view: "customTypes", companyId: otherCompany })).status).toBe(
        403
      );
      await signIn(person, otherCompany);
      expect((await person.agent.get(inventory)).status).toBe(403);
      await signIn(person, world.companyId);
      expect((await person.agent.get(inventory)).status).toBe(200);
    }));
});
