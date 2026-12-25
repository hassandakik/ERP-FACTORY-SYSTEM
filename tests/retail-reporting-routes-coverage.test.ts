/**
 * Retail reporting routes (server/routes/retailReportingRoutes.ts) over HTTP
 * with the real database: the Retail-only company gate, header rule and facet
 * validation, toolbar date and location refusals, JSON / facet / CSV answers
 * for Stock by Variant and Sales by Variant, and the dashboard, audit and
 * readiness reports.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pool } from "../server/db";
import { cleanupTestData, closeTestServer, seedTestData, type TestContext } from "./setup";
import { otherCompanyLocation, signInAdmin, type Agent } from "./helpers/routeCoverageSession";

const PREFIX = "retrptcov";
const STOCK = "/api/retail/reporting/stock";
const SALES = "/api/retail/reporting/variant-sales";
const ZONE = "timeZone=UTC";
let ctx: TestContext;
let admin: Agent;
let foreignLocationId: number;

const headerFilters = (value: unknown) => "headerFilters=" + encodeURIComponent(JSON.stringify(value));

beforeAll(async () => {
  ctx = await seedTestData(PREFIX);
  admin = await signInAdmin(ctx, PREFIX);
  foreignLocationId = (await otherCompanyLocation(PREFIX)).locationId;
  await pool.query("UPDATE companies SET company_type='retail' WHERE id=$1", [ctx.companyId]);
}, 60000);

afterAll(async () => {
  await cleanupTestData(PREFIX);
  closeTestServer();
}, 60000);

describe("company gate", () => {
  it("refuses a company that is not a Retail / Variant Inventory company", async () => {
    await pool.query("UPDATE companies SET company_type='trading' WHERE id=$1", [ctx.companyId]);
    const response = await admin.get(`${STOCK}?${ZONE}`);
    expect(response.status).toBe(403);
    expect(response.body.message).toBe("Retail reporting is only available for Retail / Variant Inventory companies");
    await pool.query("UPDATE companies SET company_type='retail' WHERE id=$1", [ctx.companyId]);
  });
});

describe("Stock by Variant", () => {
  it("answers rows, a facet page and the CSV export", async () => {
    const rows = await admin.get(`${STOCK}?${ZONE}&status=bogus&brandId=x&search=a`);
    expect(rows.status).toBe(200);
    expect(Array.isArray(rows.body)).toBe(true);

    const facet = await admin.get(`${STOCK}?${ZONE}&headerField=color&headerSearch=&headerOffset=0`);
    expect(facet.status).toBe(200);
    expect(facet.body).toMatchObject({ values: expect.any(Array), nextOffset: null });

    const csv = await admin.get(`${STOCK}?${ZONE}&format=csv&color=Red&size=M`);
    expect(csv.status).toBe(200);
    expect(csv.headers["content-type"]).toContain("text/csv");
    expect(csv.headers["content-disposition"]).toMatch(
      /^attachment; filename="(retail-stock-\d{4}-\d{2}-\d{2}\.csv)"; filename\*=UTF-8''\1$/
    );
  });

  it("applies header rules before answering", async () => {
    const filtered = await admin.get(
      `${STOCK}?${ZONE}&${headerFilters({ filters: { color: { mode: "include", values: ["No such color"] } } })}`
    );
    expect([filtered.status, filtered.body]).toEqual([200, []]);
  });

  it("refuses invalid header rules, facet requests and time zones", async () => {
    for (const query of [
      `${ZONE}&headerFilters=not-json`,
      `${ZONE}&headerField=secret&headerSearch=&headerOffset=0`,
      `${ZONE}&headerField=color&headerSearch=&headerOffset=-1`,
      "timeZone=Not/AZone",
    ]) {
      const response = await admin.get(`${STOCK}?${query}`);
      expect([query, response.status, response.body.code]).toEqual([query, 400, "INVALID_COLUMN_FILTERS"]);
    }
  });

  it("refuses a location of another company", async () => {
    const response = await admin.get(`${STOCK}?${ZONE}&locationId=${foreignLocationId}`);
    // The route refuses it while validating the location (its current answer is a 500 with this message).
    expect([response.status, response.body.message]).toEqual([
      500,
      "Retail report location is not active or does not belong to the selected company",
    ]);
  });

  it("accepts an active location of the company", async () => {
    const response = await admin.get(`${STOCK}?${ZONE}&locationId=${ctx.locationId}`);
    expect(response.status).toBe(200);
  });
});

describe("Sales by Variant", () => {
  const period = "from=2026-01-01T00:00:00.000Z&to=2026-02-01T00:00:00.000Z";

  it("answers rows, a facet page and the CSV export", async () => {
    const rows = await admin.get(`${SALES}?${ZONE}&${period}`);
    expect(rows.status).toBe(200);
    expect(Array.isArray(rows.body)).toBe(true);

    const facet = await admin.get(`${SALES}?${ZONE}&${period}&headerField=brand&headerSearch=x&headerOffset=0`);
    expect(facet.status).toBe(200);
    expect(facet.body).toEqual({ values: [], nextOffset: null });

    const csv = await admin.get(`${SALES}?${ZONE}&${period}&format=csv`);
    expect(csv.status).toBe(200);
    expect(csv.headers["content-disposition"]).toContain("retail-variant-sales-");
  });

  it("refuses a period that does not start before it ends, and invalid header rules", async () => {
    const backwards = await admin.get(`${SALES}?${ZONE}&from=2026-02-01&to=2026-01-01`);
    expect([backwards.status, backwards.body.message]).toEqual([400, "Report start date must be before end date"]);
    const invalid = await admin.get(`${SALES}?${ZONE}&${period}&headerFilters=%7B%7D`);
    expect([invalid.status, invalid.body.code]).toEqual([400, "INVALID_COLUMN_FILTERS"]);
  });

  it("falls back to the default period for unreadable dates", async () => {
    const response = await admin.get(`${SALES}?${ZONE}&from=not-a-date&to=%20`);
    expect(response.status).toBe(200);
  });
});

describe("dashboard, audit and readiness", () => {
  it("answers the dashboard and refuses a backwards period", async () => {
    const dashboard = await admin.get("/api/retail/reporting/dashboard?limit=500&slowMovingDays=30");
    expect(dashboard.status).toBe(200);
    const backwards = await admin.get("/api/retail/reporting/dashboard?from=2026-02-01&to=2026-01-01");
    expect(backwards.status).toBe(400);
  });

  it("answers the audit and the readiness verdict", async () => {
    const audit = await admin.get("/api/retail/reporting/audit");
    expect(audit.status).toBe(200);
    const readiness = await admin.get("/api/retail/reporting/readiness");
    expect([200, 409]).toContain(readiness.status);
    expect(readiness.body).toMatchObject({ ready: expect.any(Boolean), checks: expect.any(Object) });
  });
});
