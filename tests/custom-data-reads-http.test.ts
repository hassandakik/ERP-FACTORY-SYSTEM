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
