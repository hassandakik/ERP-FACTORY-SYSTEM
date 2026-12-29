import { describe, expect, it } from "vitest";
import request from "supertest";
import { rolledBackApp, withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

const path = "/api/auth/me/jnah-correction-memberships";
let loginCount = 0;
async function signInDev() {
  const agent = request.agent(await rolledBackApp());
  const logged = await agent
    .post("/api/auth/login")
    .set("X-Forwarded-For", `10.31.0.${++loginCount}`)
    .send({ username: "dev", password: "rolledback-pass-123" });
  expect(logged.status).toBe(200);
  return agent;
}
async function logInDev(w: FactoryWorld) {
  await w.q("UPDATE users SET username='dev' WHERE id=$1", [w.userId]);
  await w.setRole("Developer");
  return signInDev();
}
async function addCompany(w: FactoryWorld, suffix = "NEW") {
  return w.one("INSERT INTO companies (code,name,active) VALUES ($1::varchar,$1::text,true) RETURNING id", [
    `${w.tag}${suffix}`,
  ]);
}

describe("exact dev self-only actual membership read", () => {
  it("returns only actual own rows even in a globally selected unassigned company", async () => {
    await withFactoryWorld(async (w) => {
      const agent = await logInDev(w);
      const other = await addCompany(w);
      const original = await w.q(
        'SELECT id,user_id AS "userId",company_id AS "companyId",role,true AS "companyActive" FROM user_company_roles WHERE user_id=$1',
        [w.userId]
      );
      await w.agentFor("Developer");
      expect((await agent.post("/api/auth/set-company").send({ companyId: other })).status).toBe(200);
      expect((await agent.get(`/api/users/${w.userId}/company-roles`)).status).toBe(404);
      const response = await agent.get(path);
      expect(response.status).toBe(200);
      expect(response.body).toEqual(original);
      expect(response.headers["cache-control"]).toContain("no-store");
      expect((await agent.get(path).query({ userId: "other" })).status).toBe(400);
      expect((await agent.get(path).query({ companyId: other })).status).toBe(400);
      expect((await agent.get(path).send({ userId: "other" })).status).toBe(400);
    });
  });
  it("returns the inactive original assignment and never invents roles", async () => {
    await withFactoryWorld(async (w) => {
      const agent = await logInDev(w);
      const active = await addCompany(w);
      expect((await agent.post("/api/auth/set-company").send({ companyId: active })).status).toBe(200);
      await w.q("UPDATE companies SET active=false WHERE id=$1", [w.companyId]);
      const result = await agent.get(path);
      expect(result.status).toBe(200);
      expect(result.body).toEqual([
        expect.objectContaining({ companyId: w.companyId, role: "Developer", companyActive: false }),
      ]);
      await w.q("DELETE FROM user_company_roles WHERE user_id=$1", [w.userId]);
      const empty = await agent.get(path);
      expect(empty.status).toBe(200);
      expect(empty.body).toEqual([]);
    });
  });
  it("creates only requested temporary assignments using ordinary API and restores protected rows after re-login", async () => {
    await withFactoryWorld(async (w) => {
      const agent = await logInDev(w);
      const originalRes = await agent.get(path);
      expect(originalRes.status).toBe(200);
      const original = originalRes.body;
      const source = await addCompany(w, "SRC");
      const dest = await addCompany(w, "DST");
      const ids = [];
      for (const companyId of [source, dest]) {
        const grant = await agent
          .post("/api/user-company-roles")
          .send({ userId: w.userId, companyId, role: "Developer" });
        expect(grant.status).toBe(201);
        ids.push(grant.body.id);
      }
      const roles = await agent.get(path);
      expect(roles.body.map((r: { id: number }) => r.id)).toEqual([
        ...original.map((r: { id: number }) => r.id),
        ...ids,
      ]);
      expect((await agent.delete(`/api/user-company-roles/${ids[0]}`)).status).toBe(204);
      const again = await signInDev();
      expect((await again.get(path)).status).toBe(200);
      expect((await again.delete(`/api/user-company-roles/${ids[1]}`)).status).toBe(204);
      const final = await signInDev();
      expect((await final.get(path)).body).toEqual(original);
    });
  });
  it("denies signed-out, other Developers, and non-Developer accounts", async () => {
    await withFactoryWorld(async (w) => {
      expect((await request(await rolledBackApp()).get(path)).status).toBe(401);
      expect((await w.agent.get(path)).status).toBe(403);
      for (const role of ["Owner", "Normal User", "Developer"]) {
        const agent = await w.agentFor(role);
        expect((await agent.get(path)).status).toBe(403);
      }
      await w.q("UPDATE users SET username='dev' WHERE id=$1", [w.userId]);
      expect((await w.agent.get(path)).status).toBe(403);
    });
  });
  it("denies inactive or credential-revoked dev even with a cached session", async () => {
    await withFactoryWorld(async (w) => {
      const agent = await logInDev(w);
      expect((await agent.get(path)).status).toBe(200);
      await w.q("UPDATE users SET active=false WHERE id=$1", [w.userId]);
      expect((await agent.get(path)).status).toBe(403);
      await w.q("UPDATE users SET active=true WHERE id=$1", [w.userId]);
      await w.q("UPDATE user_credential_versions SET credential_version=credential_version+1 WHERE user_id=$1", [
        w.userId,
      ]);
      expect((await agent.get(path)).status).toBe(403);
    });
  });
});
