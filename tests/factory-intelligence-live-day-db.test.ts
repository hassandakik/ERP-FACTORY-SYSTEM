/** Owner-intelligence figures of a day in progress, and what the pages say before anything is configured. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DEFAULT_INTELLIGENCE_CONFIG as defaults } from "@shared/factoryIntelligence/config";
import { INTELLIGENCE_FEATURE_KEYS, normalizeSwitches } from "@shared/factoryIntelligence/features";
import type { IntelligenceReport, OwnerDashboardReport } from "@shared/factoryIntelligence/report";
import { dec } from "../server/services/factory-intelligence/decimal";
import { classifyExpense, type ExpenseSuggestion } from "../server/services/factory-intelligence/expenseSetup";
import { UNASSIGNED } from "../server/services/factory-intelligence/baleSql";
import { report as buildReport } from "../server/services/factory-intelligence/reportBuilder";
import { deadStockHeadline, productionHeadline } from "../server/services/factory-intelligence/headlines";
import {
  comparisonName,
  dayInProgress,
  partialDay,
  previousContext,
  type ReportContext,
} from "../server/services/factory-intelligence/reportContext";
import { forgetReports } from "../server/services/factory-intelligence/reportCache";
import type { FactoryTarget } from "../server/services/factory-intelligence/targetPlan";
import { createIntelligenceFixture, type IntelligenceFixture } from "./helpers/factoryIntelligenceFixture";

/** Wednesday 4 March 2026 at noon: 270 of 540 working minutes have passed. */
const NOON = 12 * 60;
const wednesday = (changes: Partial<ReportContext> = {}): ReportContext => ({
  companyId: 1,
  userId: "u",
  from: "2026-03-04",
  to: "2026-03-04",
  allTime: false,
  today: "2026-03-04",
  minuteNow: NOON,
  timezone: "Asia/Beirut",
  config: defaults,
  switches: normalizeSwitches({}),
  costs: true,
  selling: true,
  warnings: new Map(),
  memo: new Map(),
  reader: { role: "Owner", session: {} as ReportContext["reader"]["session"] },
  ...changes,
});

describe("a day in progress", () => {
  it("counts the part of the day that has passed, and all of a finished one", () => {
    expect(partialDay(wednesday())).toEqual({ day: "2026-03-04", share: 0.5 });
    expect(partialDay(wednesday({ wholeDay: true }))).toBeNull();
    expect(partialDay(wednesday({ today: "2026-03-09" }))).toBeNull();
    expect(dayInProgress(wednesday())).toBe(true);
    expect(dayInProgress(wednesday({ minuteNow: 22 * 60 }))).toBe(false);
  });

  it("is compared with the last working day up to the same minute", () => {
    const now = wednesday();
    const before = previousContext(now);
    expect(before).toMatchObject({ from: "2026-03-03", to: "2026-03-03", cutoffMinute: NOON });
    expect(partialDay(before)).toEqual({ day: "2026-03-03", share: 0.5 });
    expect(comparisonName(now, before)).toBe("Yesterday by 12:00");
    expect(comparisonName(wednesday({ minuteNow: 22 * 60 }), before)).toBe("Yesterday");
    const past = wednesday({ today: "2026-04-01" });
    expect(previousContext(past).cutoffMinute).toBeUndefined();
    expect(comparisonName(past, previousContext(past))).toBe("Tuesday 3 Mar");
  });

  it("opens with what was made, how far that is from the goal, and the comparison", () => {
    const target: FactoryTarget = {
      kg: { full: dec(10000), due: dec(5000) },
      byDay: new Map(),
      hours: {},
      source: "typical",
    };
    const period = { from: "2026-03-03", to: "2026-03-03" };
    expect(
      productionHeadline(wednesday(), { kg: dec(4000), bales: 80 }, target, { kg: dec(5000), period })
    ).toMatchObject({
      tone: "bad",
      label: "Produced today so far",
      value: 4000,
      text: "80 bales. 1,000 KG behind a typical Wednesday at this time. 20% less than yesterday by 12:00.",
      progress: { label: "A full typical Wednesday", value: 4000, goal: 10000 },
    });
  });

  it("does not call stock healthy while an item is at risk", () => {
    expect(deadStockHeadline({ items: 0, bales: 0, atRisk: 1 }, 90).text).toContain("1 item is at risk");
  });
});

describe("expense accounts", () => {
  it.each([
    ["FACTORY MAINTENANCE", "suggested", "other_direct"],
    ["DIESEL", "suggested", "generator"],
    ["ELECTRICAL EXPENSES", "suggested", "electricity"],
    ["INSURANCE", "suggested", "indirect"],
    ["Rent Expense – Factory Shops", "check", "indirect"],
    ["EXPATS EXPENSES", "check", "indirect"],
    ["Salaries Expense", "excluded", "indirect"],
    ["Factory Import Cost", "excluded", "indirect"],
    ["OWNER PERSONAL EXPENSES", "excluded", "indirect"],
    ["Foreign Exchange Revaluation", "excluded", "indirect"],
  ])("sorts %s as %s", (name, choice, kind) => {
    expect(classifyExpense(name)).toMatchObject({ choice, kind });
  });
});

describe("before anything is configured", () => {
  let fx: IntelligenceFixture;
  const read = async (feature: string, search: string, who: Parameters<IntelligenceFixture["call"]>[0] = "owner") => {
    forgetReports(fx.companyId);
    const { status, body } = await fx.call<IntelligenceReport>(who, "GET", `/${feature}/report?${search}`);
    expect(status).toBe(200);
    return body;
  };
  const figure = (report: IntelligenceReport, id: string) => report.kpis.find((kpi) => kpi.id === id);
  const MARCH = "from=2026-03-01&to=2026-03-31";
  beforeAll(async () => {
    fx = await createIntelligenceFixture();
    await fx.configure(INTELLIGENCE_FEATURE_KEYS);
  }, 60_000);
  afterAll(() => fx?.cleanup());

  it("never calls costs covered while factory expenses are missing", async () => {
    const report = await read("break-even", MARCH);
    expect(report.setup).toBe("expenses");
    expect(report.headline?.label).toBe("Break-even on labor only");
    expect(report.headline?.tone).toBeUndefined();
    expect(figure(report, "achievement")?.tone).toBeUndefined();
    expect(figure(report, "reach_time")?.value).toBe("Not known yet");
    expect((await read("live-profit", MARCH)).headline?.label).toBe("Estimated profit before factory expenses");
    const { body } = await fx.call<OwnerDashboardReport>("owner", "GET", `/owner-dashboard/report?${MARCH}`);
    expect(body.alerts.map((alert) => alert.id)).not.toContain("below_break_even");
  });

  it("lists the posted expense accounts and counts the chosen ones", async () => {
    const { body } = await fx.call<{ expenses: ExpenseSuggestion[] }>("owner", "GET", "/settings/options");
    // The only posting is of March 2026, so whether it is recent depends on the day this runs.
    for (const account of body.expenses) expect(account).toMatchObject({ kind: "electricity", choice: "suggested" });
    await fx.configure(INTELLIGENCE_FEATURE_KEYS, (config) => {
      config.expenses.allocation = "recent_average";
      config.expenses.rules = [
        { accountId: fx.electricity, kind: "electricity", behaviour: "variable", variablePercent: 100 },
      ];
    });
    const report = await read("live-profit", "from=2026-03-10&to=2026-03-10");
    expect(report.setup).toBeUndefined();
    const electricity = report.tables
      .find((table) => table.id === "costs")
      ?.rows.find((row) => row.line === "Electricity");
    // 200 posted on 3 March, over the working days of the 90 days to 10 March (1 day of them is asked for).
    expect(Number(electricity?.amount)).toBeGreaterThan(200 / 90);
    expect(Number(electricity?.amount)).toBeLessThan(200 / 60);
    await fx.configure(INTELLIGENCE_FEATURE_KEYS);
  });

  it("compares a day with a typical day when no target is set", async () => {
    const report = await read("expected-actual", "from=2026-03-05&to=2026-03-05");
    expect(report.warnings.map((warning) => warning.code)).toContain("typical_target");
    expect(Number(figure(report, "full")?.value)).toBeGreaterThan(0);
    expect(figure(report, "full")?.source).toBe("estimated");
    expect(report.charts.find((chart) => chart.id === "day")?.rows.length).toBeGreaterThan(1);
    expect(report.tables.map((table) => table.id)).not.toContain("week");
  });

  it("names the breakdowns nobody records instead of showing them", () => {
    const breakdown = (id: string, label: string) => ({
      id,
      title: id,
      columns: [{ id: "label", label, kind: "text" as const }],
      rows: [{ key: "1", label: id === "grade" ? "A" : UNASSIGNED }],
    });
    const shown = buildReport(wednesday(), "expected-actual", {
      kpis: [],
      charts: [],
      tables: [breakdown("machine", "Machine"), breakdown("grade", "Grade")],
    });
    expect(shown.notRecorded).toEqual(["machine"]);
    expect(shown.tables.map((table) => table.id)).toEqual(["grade"]);
  });

  it("lists every item once, with its category and the bales of each worker", async () => {
    const report = await read("expected-actual", MARCH);
    const items = report.tables.find((table) => table.id === "item");
    expect(items?.columns.slice(0, 3).map((column) => column.label)).toEqual(["Item", "Category", "Worker (bales)"]);
    const keys = items?.rows.map((row) => row.key) ?? [];
    expect(keys.length).toBeGreaterThan(0);
    expect(new Set(keys).size).toBe(keys.length);
    for (const row of items?.rows ?? []) {
      const counted = [...String(row.workers ?? "").matchAll(/\((\d+)\)/g)].reduce((sum, [, n]) => sum + Number(n), 0);
      expect(counted).toBe(Number(row.actual_bales));
    }
    expect(report.tables.map((table) => table.id)).not.toContain("worker");
  });

  it("plans for every company the reader can open, and for none they cannot", async () => {
    const plan = await read("production-planning", "");
    expect(plan.warnings.map((warning) => warning.code)).toContain("all_destinations");
    expect(plan.tables.find((table) => table.id === "plan")?.rows).toContainEqual(
      expect.objectContaining({ item: "A1", priority: "High" })
    );
    const blind = await read("production-planning", "", "granted");
    expect(blind.tables.find((table) => table.id === "plan")?.rows ?? []).toEqual([]);
  });
});
