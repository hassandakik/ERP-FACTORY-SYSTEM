/**
 * The Expected vs Actual lines of machines, workers and mix batches: a
 * machine's own hourly target, a worker's daily target, analytical targets,
 * and the yield the recent batches lead one to expect.
 */
import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";

import { DEFAULT_INTELLIGENCE_CONFIG } from "@shared/factoryIntelligence/config";
import { destinationCompany } from "../server/services/factory-intelligence/planningData";
import {
  EMPTY_FACT,
  type ProductionDimension,
  type ProductionFact,
  type ProductionFacts,
} from "../server/services/factory-intelligence/productionFacts";
import type { ReportContext } from "../server/services/factory-intelligence/reportContext";
import { batchTable, type Line, machineLines, workerLines } from "../server/services/factory-intelligence/targetLines";
import type { StoredTarget } from "../server/services/factory-intelligence/targetPlan";
import { rowInserter } from "./helpers/insertRow";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";

/** Thursday 1 October 2026 at noon, half-way through a 7:00-17:00 day. */
function reportContext(companyId: number, over: Partial<ReportContext> = {}): ReportContext {
  const context: Partial<ReportContext> = {
    companyId,
    from: "2026-10-01",
    to: "2026-10-01",
    today: "2026-10-01",
    minuteNow: 720,
    config: DEFAULT_INTELLIGENCE_CONFIG,
    warnings: new Map(),
    ...over,
  };
  return context as ReportContext;
}

const fact = (key: string | number, kg: number, value: number | null = null): ProductionFact => ({
  ...EMPTY_FACT,
  key: String(key),
  label: `Made ${key}`,
  bales: 2,
  kg: new Decimal(kg),
  value: value === null ? null : new Decimal(value),
});
const facts = (over: Partial<Record<ProductionDimension, ProductionFact[]>>) => {
  const all: Partial<ProductionFacts> = { total: [], machine: [], worker: [], batch: [], ...over };
  return all as ProductionFacts;
};
const target = (dimension: string, key: number, over: Partial<StoredTarget>): StoredTarget => {
  const row: Partial<StoredTarget> = {
    dimension,
    dimensionKey: String(key),
    period: "day",
    targetKg: null,
    targetBales: null,
    effectiveFrom: "2026-01-01",
    effectiveTo: null,
    ...over,
  };
  return row as StoredTarget;
};
const shown = (line: Line) => ({
  label: line.label,
  kg: [line.kg.full, line.kg.due].map((amount) => amount?.toString() ?? null),
  bales: [line.bales.full, line.bales.due].map((amount) => amount?.toString() ?? null),
  made: line.made.bales,
  source: line.source,
});
const nothing = [null, null];

describe("machine lines", () => {
  it("expect the hourly bales for the working hours so far, or the machine's own analytical target", async () => {
    await withFactoryWorld(async (w) => {
      const machine = (machine_code: string, target_bales_per_hour: string | null) =>
        rowInserter(w.one)("factory_pressing_machines", {
          company_id: w.companyId,
          machine_code,
          name: `Press ${machine_code}`,
          target_bales_per_hour,
        });
      const [fast, planned, idle] = [await machine("1", "6"), await machine("2", null), await machine("3", null)];
      const made = facts({ machine: [fact(fast, 100, 50), fact("gone", 40)] });
      const lines = await machineLines(reportContext(w.companyId, { from: "2026-09-26" }), made, [
        target("machine", planned, { targetKg: "500", effectiveFrom: "2026-10-01" }),
      ]);
      // Saturday, Monday to Wednesday are complete; today is half done; Sunday is off.
      expect(lines.map(shown)).toEqual([
        { label: "Press 1", kg: nothing, bales: ["300", "270"], made: 2, source: "Machine target" },
        { label: "Press 2", kg: ["500", "250"], bales: nothing, made: 0, source: "Analytical target" },
        { label: "Press 3", kg: nothing, bales: nothing, made: 0, source: "None" },
        { label: "Made gone", kg: nothing, bales: nothing, made: 2, source: "None" },
      ]);
      expect(lines.map((line) => line.valuePerKg?.toString() ?? null)).toEqual(["0.5", null, null, null]);
      expect(idle).toBeGreaterThan(planned);
      const ahead = await machineLines(reportContext(w.companyId, { to: "2026-10-02" }), facts({}), []);
      expect(shown(ahead[0]).bales).toEqual(["120", "30"]);
    });
  });
});

/** A worker of the production planner, with a daily target in bales. */
async function plannedWorker(w: FactoryWorld, full_name: string, target_bales: string | null) {
  const insert = rowInserter(w.one);
  const company_id = w.companyId;
  const worker_id = await insert("factory_workers", { company_id, full_name });
  if (target_bales !== null)
    await insert("factory_worker_production_target_defaults", {
      company_id,
      worker_id,
      target_bales,
      effective_from: "2026-01-01",
    });
  return worker_id;
}

describe("worker lines", () => {
  it("use the analytical target without a daily one, and say why a long period has no daily targets", async () => {
    await withFactoryWorld(async (w) => {
      const [ana, ben] = [await plannedWorker(w, "Ana", null), await plannedWorker(w, "Ben", null)];
      await plannedWorker(w, "Idle", null);
      const context = reportContext(w.companyId);
      const lines = await workerLines(context, facts({ worker: [fact(ana, 80, 40)] }), [
        target("worker", ben, { targetBales: "10" }),
      ]);
      expect(lines.map(shown)).toEqual([
        { label: "Ana", kg: nothing, bales: nothing, made: 2, source: "None" },
        { label: "Ben", kg: nothing, bales: ["10", "5"], made: 0, source: "Analytical target" },
      ]);
      expect(lines.map((line) => line.valuePerKg?.toString() ?? null)).toEqual(["0.5", null]);
      expect(context.warnings.size).toBe(0);
      const long = reportContext(w.companyId, { from: "2026-08-01" });
      await workerLines(long, facts({}), []);
      expect(long.warnings.get("worker_targets_period")).toMatchObject({ severity: "info" });
    });
  });
});

describe("mix batch lines", () => {
  it("expect the recent yield of the batch's weight, never more than all of it", async () => {
    await withFactoryWorld(async (w) => {
      const batch = (batch_code: string, batch_date: string, total_weight_kg: string) =>
        rowInserter(w.one)("factory_mix_batches", {
          company_id: w.companyId,
          batch_code,
          batch_number: batch_code,
          batch_date,
          total_weight_kg,
        });
      const now = await batch("NOW", "2026-10-01", "200");
      const own = await batch("OWN", "2026-10-01", "100");
      const made = facts({ batch: [fact(now, 10), fact(own, 10), fact(2_147_481_900, 1)] });
      const context = reportContext(w.companyId);
      const read = async (historyKg: number) =>
        (
          await batchTable(context, made, facts({ total: [fact("", historyKg)] }), [
            target("mix_batch", own, { targetKg: "90" }),
          ])
        ).map(shown);
      // Nothing was mixed before, so there is no yield to go by.
      expect((await read(400))[0]).toMatchObject({ label: "NOW", kg: nothing, source: "Estimated from recent yield" });
      await batch("OLD", "2026-09-25", "500");
      expect(await read(400)).toEqual([
        { label: "NOW", kg: ["160", "160"], bales: nothing, made: 2, source: "Estimated from recent yield" },
        { label: "OWN", kg: ["90", "45"], bales: nothing, made: 2, source: "Analytical target" },
      ]);
      expect((await read(900))[0].kg).toEqual(["200", "200"]);
    });
  });
});

describe("the destination company of an order", () => {
  it("is the one company with that name or code, else the one whose name holds the word", () => {
    const company = (id: number, name: string, code: string) => ({ id, name, code, companyType: "erp" });
    const companies = [
      company(1, "Congo Trading", "CD"),
      company(2, "Zambia - Lusaka", "ZM"),
      company(3, "Zambia Ndola", "ND"),
    ];
    const find = (name: string | null) => destinationCompany(name, companies);
    expect([find(" cd "), find("Zambia Ndola"), find("lusaka")]).toEqual([1, 3, 2]);
    expect([find("Zambia"), find("Beira"), find("  "), find(null)]).toEqual([null, null, null, null]);
  });
});
