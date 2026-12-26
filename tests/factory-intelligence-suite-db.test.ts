/** Owner-intelligence features against the real database: figures, switches, permissions and zero impact on the books. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { INTELLIGENCE_FEATURE_KEYS, INTELLIGENCE_FEATURES } from "@shared/factoryIntelligence/features";
import type { DetailPage, OwnerDashboardReport, ReportRow } from "@shared/factoryIntelligence/report";
import { DEFAULT_PREFERENCES } from "@shared/factoryIntelligence/requests";
import { forgetReports } from "../server/services/factory-intelligence/reportCache";
import { createIntelligenceFixture, type IntelligenceFixture, query } from "./helpers/factoryIntelligenceFixture";

const MARCH = "from=2026-03-01&to=2026-03-31";
type Report = OwnerDashboardReport & { baseline: { rows: { item: string; price: number | null }[] } };
let fx: IntelligenceFixture;

beforeAll(async () => {
  fx = await createIntelligenceFixture();
}, 60_000);
afterAll(() => fx?.cleanup());

const everything = () =>
  fx.configure(INTELLIGENCE_FEATURE_KEYS, (config) => {
    config.planning.destinationCompanyIds = [fx.destinationId];
    config.targets.dailyKg = 1000;
    config.expenses.rules = [
      { accountId: fx.electricity, kind: "electricity", behaviour: "variable", variablePercent: 100 },
    ];
  });

async function read(feature: string, search = MARCH, who: Parameters<IntelligenceFixture["call"]>[0] = "owner") {
  forgetReports(fx.companyId);
  const { status, body } = await fx.call<Report>(who, "GET", `/${feature}/report?${search}`);
  expect(status, `${feature}?${search}: ${JSON.stringify(body).slice(0, 200)}`).toBe(200);
  return {
    body,
    kpi: (id: string) => body.kpis.find((entry) => entry.id === id)?.value,
    row: (table: string, match: (row: ReportRow) => boolean) =>
      body.tables.find((entry) => entry.id === table)?.rows.find(match),
  };
}

/** A digest of every table outside the new metadata, the audit trail and sessions. */
async function booksDigest() {
  const tables = await query<{ name: string }>(sql`SELECT table_name AS name FROM information_schema.tables
    WHERE table_schema = 'public' AND table_type = 'BASE TABLE' AND table_name NOT LIKE 'factory_intelligence_%'
      AND table_name NOT IN ('audit_log', 'audit_logs', 'session', 'user_sessions') ORDER BY 1`);
  const digest: Record<string, string> = {};
  for (const { name } of tables) {
    const [row] = await query<{ digest: string }>(
      sql`SELECT COUNT(*) || ':' || COALESCE(md5(string_agg(md5(t::text), '' ORDER BY md5(t::text))), '') AS digest FROM ${sql.identifier(name)} t`
    );
    digest[name] = row.digest;
  }
  return digest;
}

describe("switches", () => {
  it("starts with every feature OFF and refuses its page data, details and metadata", async () => {
    const { body } = await fx.call<{ switches: Record<string, boolean>; revision: number }>(
      "owner",
      "GET",
      "/settings"
    );
    expect(Object.values(body.switches)).toEqual(INTELLIGENCE_FEATURE_KEYS.map(() => false));
    for (const key of INTELLIGENCE_FEATURE_KEYS)
      for (const path of ["report", "details", "preferences"])
        expect(await fx.call("owner", "GET", `/${key}/${path}`)).toMatchObject({
          status: 403,
          body: { code: "FEATURE_DISABLED" },
        });
  });

  it("opens exactly the feature that is ON, one at a time", async () => {
    for (const on of INTELLIGENCE_FEATURE_KEYS) {
      expect((await fx.configure([on])).status).toBe(200);
      const answers = await Promise.all(
        INTELLIGENCE_FEATURE_KEYS.map(async (key) => [
          key,
          (await fx.call("owner", "GET", `/${key}/preferences`)).status,
        ])
      );
      expect(answers).toEqual(INTELLIGENCE_FEATURE_KEYS.map((key) => [key, key === on ? 200 : 403]));
    }
  });

  it("keeps other companies, revisions and history apart", async () => {
    await fx.configure(["stock-aging"]);
    const [other] = await query<{ count: string }>(
      sql`SELECT COUNT(*) AS count FROM factory_intelligence_settings WHERE company_id = ${fx.otherFactoryId}`
    );
    expect(Number(other.count)).toBe(0);
    const { body: current } = await fx.call<{ revision: number; switches: object; config: object }>(
      "owner",
      "GET",
      "/settings"
    );
    const { switches, config } = current;
    const stale = await fx.call("owner", "PUT", "/settings", {
      expectedRevision: current.revision - 1,
      action: "save",
      switches,
      config,
    });
    expect(stale.status).toBe(409);
    const { body: history } = await fx.call<{ changes: { field: string; to: string }[] }[]>(
      "owner",
      "GET",
      "/settings/history"
    );
    expect(history[0].changes).toContainEqual({ field: "Stock Aging", from: "OFF", to: "ON" });
  });

  it("shows a feature's figures on the owner dashboard only while that feature is ON", async () => {
    await fx.configure(["owner-dashboard"]);
    const alone = await read("owner-dashboard");
    expect(alone.kpi("kg")).toBe(1500);
    for (const id of ["profit", "aging", "dead", "differences"]) expect(alone.kpi(id)).toBeUndefined();
    await everything();
    const full = await read("owner-dashboard");
    for (const id of ["profit", "aging", "dead", "differences"]) expect(full.kpi(id)).toBeDefined();
    expect(full.kpi("labor")).toBeUndefined();
    expect(full.body.alerts.map((alert) => alert.id)).toEqual(
      expect.arrayContaining(["below_target", "missing_prices"])
    );
  });
});

describe("permissions", () => {
  const status = async (
    who: Parameters<IntelligenceFixture["call"]>[0],
    path: string,
    method = "GET",
    body?: unknown
  ) => (await fx.call(who, method, path, body)).status;

  it("gives the seven pages to granted employees only, and the owner dashboard to owners", async () => {
    await everything();
    for (const { key } of INTELLIGENCE_FEATURES) {
      const owner = key === "owner-dashboard";
      expect([key, await status("owner", `/${key}/report?${MARCH}`)]).toEqual([key, 200]);
      expect([key, await status("admin", `/${key}/report?${MARCH}`)]).toEqual([key, owner ? 403 : 200]);
      expect([key, await status("granted", `/${key}/report?${MARCH}`)]).toEqual([key, owner ? 403 : 200]);
      expect([key, await status("ungranted", `/${key}/report?${MARCH}`)]).toEqual([key, 403]);
      expect([key, await status("ungranted", `/${key}/details?${MARCH}`)]).toEqual([key, 403]);
      expect(await status("outsider", `/${key}/report?${MARCH}`)).not.toBe(200);
    }
  });

  it("keeps the settings and shared records with administrators", async () => {
    for (const who of ["granted", "ungranted", "outsider"] as const) {
      expect(await status(who, "/settings")).not.toBe(200);
      expect(await status(who, "/settings/options")).not.toBe(200);
    }
    expect(await status("admin", "/settings")).toBe(200);
    const count = {
      subject: "raw_material",
      observedOn: "2026-03-31",
      quantityKg: 1,
      bales: null,
      value: null,
      note: null,
    };
    expect(await status("granted", "/balance-control/observations", "POST", count)).toBe(403);
    expect(
      await status("granted", "/dead-stock/reviews", "PUT", { articleCode: "A1", confirmed: true, note: null })
    ).toBe(403);
  });

  it("does not let an Admin open the owner dashboard to Admins, but follows the owner's choice", async () => {
    const { body } = await fx.call<{ revision: number; switches: object; config: Record<string, object> }>(
      "admin",
      "GET",
      "/settings"
    );
    const config = { ...body.config, ownerDashboard: { allowAdmins: true } };
    const change = { expectedRevision: body.revision, action: "save", switches: body.switches, config };
    expect(await status("admin", "/settings", "PUT", change)).toBe(403);
    expect(await status("owner", "/settings", "PUT", change)).toBe(200);
    expect(await status("admin", `/owner-dashboard/report?${MARCH}`)).toBe(200);
  });

  it("hides money from a reader whose costs are hidden", async () => {
    await everything();
    for (const { key, needsCosts } of INTELLIGENCE_FEATURES)
      if (needsCosts) expect([key, await status("noCosts", `/${key}/report?${MARCH}`)]).toEqual([key, 403]);
    const money = new Set(["cost", "value", "price", "expected_value", "actual_value", "diff_value"]);
    for (const key of ["stock-aging", "dead-stock", "expected-actual", "balance-control"]) {
      const { body } = await read(key, MARCH, "noCosts");
      const columns = body.tables.flatMap((table) =>
        table.columns.filter((column) => column.kind === "money" || money.has(column.id))
      );
      expect([key, columns]).toEqual([key, []]);
      expect(body.kpis.filter((kpi) => kpi.kind === "money")).toEqual([]);
      const details = await fx.call<DetailPage>("noCosts", "GET", `/${key}/details?${MARCH}`);
      expect(details.body.columns.filter((column) => column.kind === "money")).toEqual([]);
    }
  });
});

describe("figures", () => {
  beforeAll(everything);

  it("calculates profit as value minus the material inside the bales, in the figures and in every total", async () => {
    const { kpi, body } = await read("live-profit");
    // 20 shirts at 100 and 8 trousers at 80; the 2 hats have no price and are reported, not counted as zero.
    expect([kpi("bales"), kpi("kg"), kpi("value"), kpi("material"), kpi("profit")]).toEqual([
      30, 1500, 2640, 1500, 1140,
    ]);
    expect(kpi("profit_kg")).toBeCloseTo(1140 / 1500, 4);
    expect(body.warnings.map((warning) => warning.code)).toContain("missing_prices");
    for (const id of ["item", "category", "destination"])
      expect(body.tables.find((entry) => entry.id === id)?.total).toMatchObject({
        bales: 30,
        value: 2640,
        material: 1500,
        profit: 1140,
      });
    const breakdowns = body.tables.filter((table) => table.columns.some((column) => column.id === "profit"));
    expect(breakdowns.map((table) => table.id)).toEqual(expect.arrayContaining(["day", "grade", "batch", "supplier"]));
    for (const table of breakdowns) {
      expect(table.columns.map((column) => column.id)).not.toContain("cost");
      for (const line of table.rows)
        if (line.value !== null) expect(line.profit).toBeCloseTo(Number(line.value) - Number(line.material), 2);
    }
  });

  it("shows the same profit on the owner dashboard", async () => {
    const { kpi } = await read("owner-dashboard");
    expect(kpi("profit")).toBe(1140);
    expect(kpi("margin")).toBeCloseTo((1140 / 2640) * 100, 1);
  });

  it("counts each finalized container once, on the day it was finalized", async () => {
    const [order] = await query<{ id: number }>(
      sql`SELECT id FROM customer_orders WHERE company_id = ${fx.companyId} AND destination = 'Lubumbashi'`
    );
    const containers = async (search?: string) =>
      (await read("live-profit", search)).row("destination", (line) => line.label === "Lubumbashi")?.containers;
    expect(await containers()).toBe(0);
    try {
      await query(sql`UPDATE customer_orders SET container_number = ' mscu1 ' WHERE id = ${order.id}`);
      expect(await containers()).toBe(1);
      expect(await containers("from=2026-03-05&to=2026-03-05")).toBe(1);
      expect(await containers("from=2026-03-06&to=2026-03-31")).toBeUndefined();
      await query(sql`UPDATE customer_orders SET status = 'DRAFT' WHERE id = ${order.id}`);
      expect(await containers()).toBe(0);
    } finally {
      await query(sql`UPDATE customer_orders SET container_number = NULL, status = 'FINALIZED' WHERE id = ${order.id}`);
    }
  });

  it("shows a loss-free empty day without inventing values", async () => {
    const { kpi } = await read("live-profit", "from=2026-01-05&to=2026-01-05");
    expect([kpi("value"), kpi("material"), kpi("profit")]).toEqual([0, 0, 0]);
    expect(kpi("profit_kg")).toBeNull();
  });

  it("compares output with targets and honours a stored analytical target", async () => {
    const target = {
      dimension: "item",
      dimensionKey: "A1",
      period: "day",
      targetKg: 100,
      targetBales: null,
      effectiveFrom: "2026-03-01",
      effectiveTo: "2026-03-31",
    };
    const created = await fx.call<{ id: number }>("owner", "POST", "/expected-actual/targets", target);
    expect(created.status).toBe(201);
    const { row, kpi } = await read("expected-actual");
    expect(kpi("actual")).toBe(1500);
    expect(kpi("due")).toBe(26 * 1000);
    expect(row("item", (line) => line.key === "A1")).toMatchObject({
      expected_kg: 2600,
      actual_kg: 1000,
      diff_kg: -1600,
      status: "Below target",
    });
    expect((await fx.call("owner", "DELETE", `/expected-actual/targets/${created.body.id}`)).status).toBe(200);
    expect((await read("expected-actual")).row("item", (line) => line.key === "A1")).toMatchObject({
      expected_kg: null,
      status: "No target",
    });
  });

  it("ages stock from the original production date and rebuilds a past day", async () => {
    const march = await read("stock-aging");
    expect(march.kpi("bales")).toBe(26);
    expect(march.kpi("oldest")).toBe(29);
    // Before the sale of 5 March all 30 bales were in stock.
    expect((await read("stock-aging", "from=2026-03-04&to=2026-03-04")).kpi("bales")).toBe(30);
    const group = await fx.call<DetailPage>(
      "owner",
      "GET",
      `/stock-aging/details?${MARCH}&item=A1&bucket=${encodeURIComponent("16–30")}`
    );
    expect(group.body.total).toBe(16);
    const [bale] = group.body.rows;
    expect(bale.history_link).toBe(`/factory/barcode-lookup?ref=${encodeURIComponent(String(bale.reference))}`);
  });

  it("classifies dead stock with a reason and lets an owner confirm it", async () => {
    const { row } = await read("dead-stock", "all=1");
    expect(row("items", (line) => line.key === "A1")).toMatchObject({
      classification: "Potential Dead Stock",
      bales: 16,
    });
    await fx.call("owner", "PUT", "/dead-stock/reviews", { articleCode: "A1", confirmed: true, note: "Seen" });
    expect((await read("dead-stock", "all=1")).row("items", (line) => line.key === "A1")).toMatchObject({
      classification: "Confirmed by Owner",
    });
    await fx.call("owner", "PUT", "/dead-stock/reviews", { articleCode: "A1", confirmed: false, note: null });
  });

  it("plans from destination demand, applies free factory stock once and lists unmatched items", async () => {
    const { row, body } = await read("production-planning", "");
    const line = row("plan", (entry) => entry.item === "A1");
    expect(line).toMatchObject({ stock: 10, free: 16, allocated: 16, priority: "High" });
    expect(line?.recommended).toBe(Number(line?.target) - 10 - 16);
    expect(body.tables.find((table) => table.id === "issues")?.rows).toMatchObject([{ code: "ZZ9" }]);
    const plan = {
      companyIds: [fx.destinationId, fx.otherFactoryId],
      demandDays: 90,
      coverageDays: 45,
      safetyDays: 15,
      leadTimeDays: 30,
      capacityKgPerDay: 1000,
      overrides: { [`${fx.destinationId}|A1`]: 40 },
    };
    const changed = await read("production-planning", `plan=${encodeURIComponent(JSON.stringify(plan))}`);
    expect(changed.row("plan", (entry) => entry.item === "A1")).toMatchObject({
      recommended: 40,
      kg: 2000,
      suggested: line?.recommended,
    });
    expect(changed.kpi("days")).toBe(2);
    expect(changed.body.warnings.map((warning) => warning.code)).toContain("companies_restricted");
    // An employee without access to the destination sees none of its figures.
    const blind = await read("production-planning", "", "granted");
    expect(blind.body.tables.find((table) => table.id === "plan")?.rows).toEqual([]);
  });

  it("gives the simulator a baseline and never a way to change a price", async () => {
    const { body } = await read("price-simulator");
    expect(body.baseline.rows.find((entry) => entry.item === "C1")?.price).toBeNull();
    expect(body.baseline.rows.filter((entry) => entry.item === "A1").every((entry) => entry.price === 100)).toBe(true);
    for (const method of ["POST", "PUT", "PATCH"]) {
      const response = await fx.call("owner", method, "/price-simulator/apply", {}).catch(() => ({ status: 404 }));
      expect(response.status).toBe(404);
    }
  });

  it("is green only where a separate record agrees", async () => {
    const today = await read("balance-control", "all=1");
    const line = (report: typeof today, key: string) => report.row("summary", (entry) => entry.key === key);
    expect(line(today, "raw")).toMatchObject({ expected: 7000, actual: 7000, status: "🟢 Reconciled" });
    expect(line(today, "bales")).toMatchObject({ expected: 26, actual: 26, status: "🟢 Reconciled" });
    expect(line(today, "production")).toMatchObject({
      expected: 1480,
      actual: 1500,
      difference: 20,
      status: "⚪ Insufficient information",
    });
    expect(line(await read("balance-control"), "raw")).toMatchObject({
      actual: null,
      status: "⚪ Insufficient information",
    });

    // A past day has nothing stored to compare with, but still shows what should be there.
    expect(line(await read("balance-control"), "bales")).toMatchObject({ expected: 26, actual: null });

    const count = { observedOn: "2026-03-31", bales: null, value: null, note: "Weighed" };
    const raw = await fx.call<{ id: number }>("owner", "POST", "/balance-control/observations", {
      ...count,
      subject: "raw_material",
      quantityKg: 6900,
    });
    const table = await fx.call<{ id: number }>("owner", "POST", "/balance-control/observations", {
      ...count,
      subject: "table_balance",
      quantityKg: 1480,
    });
    const counted = await read("balance-control");
    expect(line(counted, "raw")).toMatchObject({ difference: -100, status: "🔴 Unexplained" });
    expect(line(counted, "production")).toMatchObject({ difference: 0, status: "🟢 Reconciled" });
    for (const { body } of [raw, table]) await fx.call("owner", "DELETE", `/balance-control/observations/${body.id}`);
  });

  it("finds real data problems and lists the exact records", async () => {
    const [bale] = fx.shirtsMade;
    await query(sql`UPDATE factory_bales SET deleted_at = now() WHERE id = ${bale}`);
    await query(sql`UPDATE factory_mix_batches SET total_weight_kg = 2100 WHERE id = ${fx.batches[0]}`);
    try {
      const { row } = await read("balance-control");
      expect(row("checks", (entry) => entry.key === "deleted_with_links")).toMatchObject({
        count: 1,
        severity: "Critical",
      });
      expect(row("checks", (entry) => entry.key === "mix_consumption")).toMatchObject({ count: 1 });
      const details = await fx.call<DetailPage>(
        "owner",
        "GET",
        `/balance-control/details?${MARCH}&check=mix_consumption`
      );
      expect(details.body.rows).toMatchObject([{ reference: "M1", kg: 100 }]);
    } finally {
      await query(sql`UPDATE factory_bales SET deleted_at = NULL WHERE id = ${bale}`);
      await query(sql`UPDATE factory_mix_batches SET total_weight_kg = 2000 WHERE id = ${fx.batches[0]}`);
    }
  });
});

describe("saved work", () => {
  beforeAll(everything);

  it("keeps each user's layout and refuses unknown fields", async () => {
    const layout = { ...DEFAULT_PREFERENCES, order: ["bales", "kg"], hidden: ["waste"], refreshSeconds: 60 };
    expect((await fx.call("owner", "PUT", "/owner-dashboard/preferences", layout)).status).toBe(200);
    expect((await fx.call("owner", "GET", "/owner-dashboard/preferences")).body).toEqual(layout);
    expect((await fx.call("granted", "GET", "/stock-aging/preferences")).body).toEqual(DEFAULT_PREFERENCES);
    expect((await fx.call("owner", "PUT", "/owner-dashboard/preferences", { ...layout, sql: "x" })).status).toBe(400);
  });

  it("saves, renames, refuses duplicates of and deletes scenarios, which survive the switch", async () => {
    const payload = { changes: [], materialPercent: 5, laborPercent: 0, expensePercent: 0 };
    const path = "/price-simulator/scenarios";
    const first = await fx.call<{ id: number }>("owner", "POST", path, { name: "Material up", payload });
    expect(first.status).toBe(201);
    expect((await fx.call("owner", "POST", path, { name: "material UP", payload })).status).toBe(409);
    expect(
      (await fx.call("owner", "POST", "/production-planning/scenarios", { name: "Wrong page", payload })).status
    ).toBe(400);
    expect((await fx.call("owner", "PUT", `${path}/${first.body.id}`, { name: "Material +5%" })).status).toBe(200);
    await fx.configure([]);
    expect((await fx.call("owner", "GET", path)).status).toBe(403);
    await everything();
    expect((await fx.call("owner", "GET", path)).body).toMatchObject([{ name: "Material +5%", payload }]);
    expect((await fx.call("owner", "DELETE", `${path}/${first.body.id}`)).status).toBe(200);
    expect((await fx.call("owner", "DELETE", `${path}/${first.body.id}`)).status).toBe(404);
  });
});

it("changes no business record: every other table is identical after using all eight features", async () => {
  await everything();
  const before = await booksDigest();
  for (const key of INTELLIGENCE_FEATURE_KEYS)
    for (const search of [MARCH, "all=1", ""]) {
      await read(key, search);
      await fx.call("owner", "GET", `/${key}/details?${search}`);
    }
  await fx.call("owner", "PUT", "/owner-dashboard/preferences", DEFAULT_PREFERENCES);
  await fx.call("owner", "PUT", "/dead-stock/reviews", { articleCode: "B1", confirmed: true, note: null });
  const observation = {
    subject: "finished_stock",
    observedOn: "2026-03-31",
    quantityKg: 1,
    bales: 1,
    value: 1,
    note: null,
  };
  await fx.call("owner", "POST", "/balance-control/observations", observation);
  await fx.configure([]);
  await everything();
  expect(await booksDigest()).toEqual(before);
}, 60_000);
