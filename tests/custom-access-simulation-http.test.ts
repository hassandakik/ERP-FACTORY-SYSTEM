// All accounts, permissions, records and audit rows exist only in the rolled-back fixture.
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import type { CustomUserType } from "@shared/customUserTypes";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { closeTestServer } from "./setup";

afterAll(() => closeTestServer());
const endpoint = "/api/settings/role-permissions";

async function member(world: FactoryWorld) {
  const agent = await world.agentFor("Normal User");
  const [person] = await world.q<{ id: number; user_id: string; username: string }>(
    "SELECT r.id,r.user_id,u.username FROM user_company_roles r JOIN users u ON r.user_id=u.id WHERE r.company_id=$1 AND r.role='Normal User' ORDER BY r.id DESC LIMIT 1",
    [world.companyId]
  );
  return { ...person, agent };
}
type Member = Awaited<ReturnType<typeof member>>;
let sequence = 0;
async function signIn(person: Member, companyId: number) {
  expect(
    (
      await person.agent
        .post("/api/auth/login")
        .set("X-Forwarded-For", "172.29.5." + ++sequence)
        .send({ username: person.username, password: "rolledback-pass-123" })
    ).status
  ).toBe(200);
  expect((await person.agent.post("/api/auth/set-company").send({ companyId })).status).toBe(200);
}
function simulate(world: FactoryWorld, userId: string, method: string, path: string) {
  return world.agent.get("/api/user-feature-overrides/" + userId).query({ view: "customSimulation", method, path });
}
function save(world: FactoryWorld, revision: number, entry: CustomUserType) {
  return world.agent.put(endpoint).send({ customType: { companyId: world.companyId, revision, entry, remove: false } });
}

describe("read-only saved employee access simulation", () => {
  it("matches reviewed API decisions for two members, shows individual restrictions and never reads target data", () =>
    withFactoryWorld(async (world) => {
      const first = await member(world);
      const second = await member(world);
      const entry: CustomUserType = {
        id: randomUUID(),
        name: "Stock access",
        members: [first.id, second.id],
        grants: ["mod_inventory", "mod_erp", "page_stock_items", "page_suppliers", "fld_supplier_balance"],
        businessActions: [{ resource: "erp.suppliers", action: "delete", days: 1 }],
        pageActionSignatures: ["DELETE /api/suppliers/:id"],
        strictDataReads: true,
        maskFinancialFields: true,
        customRoutePaths: ["/stock", "/stock?tab=items", "/parties", "/parties?tab=suppliers"],
        factoryPages: [],
      };
      await world.q("UPDATE user_company_roles SET assigned_location_id=$1, daybook_edit_days=7 WHERE id=$2", [
        world.locationId,
        first.id,
      ]);
      await world.q(
        "INSERT INTO factory_user_profiles(company_id,user_id,display_name,has_factory_access) VALUES($1,$2,'Test',false)",
        [world.companyId, first.user_id]
      );
      expect((await save(world, 0, entry)).status).toBe(200);
      const item = await world.one(
        "INSERT INTO stock_items(company_id,code,name,uom,opening_rate) VALUES($1,$2,'Secret record','PCS',123.45) RETURNING id",
        [world.companyId, world.tag + "S"]
      );
      const path = "/api/stock-items/" + item;
      const read = await simulate(world, first.user_id, "GET", path);
      expect(read.status, read.text).toBe(200);
      expect(read.headers["cache-control"]).toContain("no-store");
      expect(read.body).toMatchObject({
        companyId: world.companyId,
        userId: first.user_id,
        typeName: entry.name,
        decision: "conditional",
        reason: "read_policy_passed",
        assignedLocationId: world.locationId,
        daybookEditDays: 7,
        financialFields: ["fld_supplier_balance"],
        pages: {
          hasFactoryAccess: false,
          factoryFullAccess: false,
          factoryPageKeys: [],
          routePaths: entry.customRoutePaths,
        },
      });
      expect(read.text).not.toContain("Secret record");
      expect(read.text).not.toContain("123.45");
      const other = await simulate(world, second.user_id, "GET", path);
      expect(other.body).toMatchObject({
        decision: "conditional",
        assignedLocationId: null,
        daybookEditDays: 0,
        pages: { hasFactoryAccess: true },
      });
      for (const person of [first, second]) {
        await signIn(person, world.companyId);
        const actual = await person.agent.get(path);
        expect(actual.status, actual.text).toBe(200);
        expect(actual.body.openingRate).toBeUndefined();
        const alternate = "/api/stock-items?profile=offline-pages";
        expect((await simulate(world, person.user_id, "GET", alternate)).body.reason).toBe("custom_read_denied");
        expect((await person.agent.get(alternate)).status).toBe(403);
        expect((await simulate(world, person.user_id, "PATCH", path)).body.reason).toBe("custom_write_denied");
        expect((await person.agent.patch(path).send({ name: "Forbidden" })).status).toBe(403);
        expect(
          (await simulate(world, person.user_id, "GET", "/api/user-feature-overrides/" + first.user_id)).body.reason
        ).toBe("role_denied");
        expect(
          (
            await person.agent
              .get("/api/user-feature-overrides/" + first.user_id)
              .query({ view: "customSimulation", method: "GET", path })
          ).status
        ).toBe(403);
      }
      const oldSupplier = await world.one(
        "INSERT INTO suppliers(company_id,code,legal_name,email,created_at) VALUES($1,$2,'Old','test@example.invalid','2000-01-01') RETURNING id",
        [world.companyId, world.tag + "OLD"]
      );
      const deletePath = "/api/suppliers/" + oldSupplier;
      const before = await world.q("SELECT value FROM system_settings WHERE key=$1", [
        "custom-user-types:v1:" + world.companyId,
      ]);
      expect((await simulate(world, first.user_id, "DELETE", deletePath)).body).toMatchObject({
        decision: "conditional",
        deletionDays: 1,
      });
      expect((await first.agent.delete(deletePath)).body.code).toBe("CUSTOM_DELETE_WINDOW_DENIED");
      expect(
        await world.q("SELECT value FROM system_settings WHERE key=$1", ["custom-user-types:v1:" + world.companyId])
      ).toEqual(before);
      expect(await world.q("SELECT name FROM stock_items WHERE id=$1", [item])).toEqual([{ name: "Secret record" }]);
      expect((await save(world, 1, { ...entry, customRoutePaths: ["/stock"] })).status).toBe(200);
      for (const person of [first, second]) {
        expect((await simulate(world, person.user_id, "GET", path)).body.reason).toBe("custom_read_denied");
        await signIn(person, world.companyId);
        expect((await person.agent.get(path)).status).toBe(403);
      }
    }));

  it("rejects foreign members, company overrides, arbitrary URLs and unknown methods; does not simulate unsaved assignments", () =>
    withFactoryWorld(async (world) => {
      const person = await member(world);
      expect((await simulate(world, person.user_id, "GET", "/api/stock-items")).body.reason).toBe(
        "no_saved_custom_type"
      );
      const foreign = await world.one(
        "INSERT INTO companies(code,name,company_type,base_currency) VALUES($1::varchar,$1::text,'erp','USD') RETURNING id",
        [world.tag + "F"]
      );
      const [foreignUser] = await world.q<{ id: string }>(
        "INSERT INTO users(username,password) VALUES($1,'test') RETURNING id",
        [world.tag + "FOREIGN"]
      );
      await world.q("INSERT INTO user_company_roles(user_id,company_id,role) VALUES($1,$2,'Normal User')", [
        foreignUser.id,
        foreign,
      ]);
      expect((await simulate(world, foreignUser.id, "GET", "/api/stock-items")).status).toBe(404);
      const entry: CustomUserType = {
        id: randomUUID(),
        name: "Reader",
        members: [person.id],
        grants: ["mod_inventory", "page_stock_items"],
        businessActions: [],
        strictDataReads: true,
      };
      expect((await save(world, 0, entry)).status).toBe(200);
      const path = "/api/stock-items/light?companyId=" + foreign;
      expect((await simulate(world, person.user_id, "GET", path)).body.reason).toBe("company_mismatch");
      await signIn(person, world.companyId);
      expect((await person.agent.get(path)).status).toBe(403);
      expect((await simulate(world, person.user_id, "GET", "https://example.com/api/stock-items")).status).toBe(400);
      expect((await simulate(world, person.user_id, "TRACE", "/api/stock-items")).status).toBe(400);
      expect((await simulate(world, person.user_id, "GET", "/api/stock-items?companyId=1&companyId=2")).status).toBe(
        400
      );
      expect((await simulate(world, person.user_id, "GET", "/api/no-such-real-route")).body.reason).toBe(
        "undeclared_method_or_route"
      );
    }));
});
