// All accounts, companies, settings and audit rows exist only in the rolled-back fixture.
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { closeTestServer } from "./setup";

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

function save(
  world: FactoryWorld,
  revision: number,
  entry: { id: string; name: string; members: number[]; grants: string[] }
) {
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
      const override = await world.agent
        .put(`/api/user-feature-overrides/${first.user_id}`)
        .send({ overrides: [] });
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
      expect((await world.agent.get(endpoint).query({ view: "customTypes", companyId: otherCompany })).status).toBe(409);
      await signIn(person, otherCompany);
      expect((await person.agent.get(inventory)).status).toBe(403);
      await signIn(person, world.companyId);
      expect((await person.agent.get(inventory)).status).toBe(200);
    }));
});
