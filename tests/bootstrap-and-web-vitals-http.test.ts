/**
 * GET /api/bootstrap and POST /api/client-metrics/web-vitals over HTTP, in a
 * rolled-back world against PostgreSQL.
 *
 * The bootstrap answers, in one response, exactly what the shell's startup
 * endpoints answer one by one, for the session's active company only: switch
 * the company and the company parts follow; a company the user does not
 * belong to cannot be reached. Web vitals are validated, logged and rate
 * limited per user.
 */
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";

import { logger } from "../server/lib/logger";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { closeTestServer } from "./setup";

afterAll(() => closeTestServer());
afterEach(() => vi.restoreAllMocks());

async function body(w: FactoryWorld, url: string) {
  const res = await w.agent.get(url);
  expect(res.status, `${url}: ${res.text}`).toBe(200);
  return res.body as unknown;
}

describe("GET /api/bootstrap", () => {
  it("answers what each startup endpoint answers, for the active company", () =>
    withFactoryWorld(async (w) => {
      const res = await w.agent.get("/api/bootstrap");
      expect(res.status, res.text).toBe(200);
      expect(res.headers["cache-control"]).toContain("no-store");
      expect(Object.keys(res.body).sort()).toEqual([
        "christmasMode",
        "companies",
        "company",
        "companyId",
        "companyRevision",
        "companySettings",
        "erpPages",
        "languagePreference",
        "user",
        "userPreferences",
      ]);
      expect(res.body.companyId).toBe(w.companyId);
      // The session company the start-up synchronisation would otherwise read separately.
      expect({ companyId: res.body.companyId, companyRevision: res.body.companyRevision }).toEqual(
        await body(w, "/api/auth/session-company")
      );
      expect(res.body.user).toEqual(await body(w, "/api/auth/me"));
      expect(res.body.companies).toEqual(await body(w, "/api/user/companies"));
      expect(res.body.languagePreference).toEqual(await body(w, "/api/language-preference"));
      expect(res.body.userPreferences).toEqual(await body(w, "/api/user-preferences"));
      expect(res.body.christmasMode).toEqual(await body(w, "/api/seasonal/christmas-mode"));
      expect(res.body.company).toEqual(await body(w, `/api/companies/${w.companyId}`));
      expect(res.body.companySettings).toEqual(await body(w, "/api/company-settings"));
      expect(res.body.erpPages).toEqual(await body(w, "/api/my-erp-pages"));
      expect(res.body.user).not.toHaveProperty("password");
    }));

  it("follows the session's company and never serves another tenant's company", () =>
    withFactoryWorld(async (w) => {
      const second = await w.one(
        `INSERT INTO companies (code, name, company_type, base_currency) VALUES ($1::varchar, $1::text, 'erp', 'EUR') RETURNING id`,
        [`${w.tag}B`]
      );
      await w.q(`INSERT INTO user_company_roles (user_id, company_id, role) VALUES ($1, $2, 'Admin')`, [
        w.userId,
        second,
      ]);
      const foreign = await w.one(
        `INSERT INTO companies (code, name, company_type, base_currency) VALUES ($1::varchar, $1::text, 'erp', 'USD') RETURNING id`,
        [`${w.tag}X`]
      );

      expect((await w.agent.post("/api/auth/set-company").send({ companyId: second })).status).toBe(200);
      const switched = await w.agent.get("/api/bootstrap");
      expect(switched.status, switched.text).toBe(200);
      expect(switched.body.companyId).toBe(second);
      expect(switched.body.company).toMatchObject({ id: second, baseCurrency: "EUR" });
      expect(switched.body.companySettings).toMatchObject({ companyId: second });
      expect(switched.body.user.currentCompanyId).toBe(second);
      expect(switched.body.companies.map((row: { companyId: number }) => row.companyId)).not.toContain(foreign);

      // The foreign company cannot become the session company, so the bootstrap stays on `second`.
      expect((await w.agent.post("/api/auth/set-company").send({ companyId: foreign })).status).not.toBe(200);
      expect((await w.agent.get("/api/bootstrap")).body.companyId).toBe(second);
    }));

  it("refuses a signed-out caller", () =>
    withFactoryWorld(async (w) => {
      await w.agent.post("/api/auth/logout").send({});
      expect((await w.agent.get("/api/bootstrap")).status).toBe(401);
    }));
});

describe("POST /api/client-metrics/web-vitals", () => {
  const report = {
    route: "/vouchers/42?tab=lines",
    navigationType: "navigate",
    metrics: [
      { name: "LCP", value: 2140.6, rating: "good" },
      { name: "CLS", value: 0.031, rating: "good" },
      { name: "INP", value: 280, rating: "needs-improvement" },
      { name: "TTFB", value: 310.2, rating: "good" },
    ],
  };

  it("logs a valid report with the route template, and refuses malformed or anonymous ones", () =>
    withFactoryWorld(async (w) => {
      const info = vi.spyOn(logger, "info");
      const res = await w.agent.post("/api/client-metrics/web-vitals").send(report);
      expect(res.status, res.text).toBe(204);
      const logged = info.mock.calls.find(([message]) => message === "Web vitals")?.[1];
      expect(logged).toMatchObject({ page: "/vouchers/:id", LCP: 2141, CLS: 0.031, INP: 280, TTFB: 310 });

      const bad = await w.agent
        .post("/api/client-metrics/web-vitals")
        .send({ ...report, metrics: [{ name: "FID", value: 3 }] });
      expect(bad.status).toBe(400);

      await w.agent.post("/api/auth/logout").send({});
      expect((await w.agent.post("/api/client-metrics/web-vitals").send(report)).status).toBe(401);
    }));

  it("rate limits each user", () =>
    withFactoryWorld(async (w) => {
      const statuses: number[] = [];
      for (let attempt = 0; attempt < 14; attempt += 1) {
        statuses.push((await w.agent.post("/api/client-metrics/web-vitals").send(report)).status);
      }
      expect(statuses.slice(0, 12).every((status) => status === 204)).toBe(true);
      expect(statuses.slice(12)).toEqual([429, 429]);
    }));
});
