import { describe, expect, it } from "vitest";
import {
  calculateProductionTargetBonusDay,
  summarizeProductionTargetBonusDays,
  type ProductionTargetBonusRate,
  type ProductionTargetBonusWorker,
} from "../shared/factoryProductionTargetBonusCore";
import {
  calculateWeeklyFlatBonus,
  type WeeklyFlatBonusInput,
  type WeeklyFlatDayEvidence,
  type WeeklyFlatDayWorker,
} from "../shared/productionTargetBonusWeeklyCalculation";
import {
  buildCategoryEvidence,
  validateCategoryTargetSplit,
  type CategoryEvidenceBale,
} from "../shared/productionTargetBonusCategoryAttribution";
import { calculateCategoryBonusDay } from "../shared/productionTargetBonusCategoryCalculation";
import {
  bonusCentsToMoney,
  bonusMoneyToCents,
  buildProductionTargetBonusReport,
  type ProductionTargetBonusHistoryRow,
} from "../shared/productionTargetBonusReporting";

const DATE = "2026-10-05";
const cats = (creditedBales: number, categoryKey = "shoes", categoryLabel = "Shoes") => ({
  categoryKey,
  categoryLabel,
  creditedBales,
});

describe("daily target bonus", () => {
  const worker = (
    workerId: number,
    change: Partial<ProductionTargetBonusWorker> = {}
  ): ProductionTargetBonusWorker => ({
    workerId,
    workerName: "Ali",
    employeeCode: null,
    category: null,
    status: "Present",
    targetBales: 10,
    producedBales: 13,
    ...change,
  });
  const rate = (id: number, change: Partial<ProductionTargetBonusRate> = {}): ProductionTargetBonusRate => ({
    id,
    scope: "company",
    workerId: null,
    effectiveFrom: "2026-10-01",
    enabled: true,
    ratePerExtraBale: "1.50",
    ...change,
  });
  const day = (workers: ProductionTargetBonusWorker[], workerIds: number[] = [], rates = [rate(1)]) =>
    calculateProductionTargetBonusDay({ date: DATE, finalized: true, workers, links: [{ id: 5, workerIds }] }, rates);
  it("uses the newest rate of a day and orders workers with one name by id", () => {
    const result = day([worker(2), worker(1)], [], [rate(1), rate(3, { ratePerExtraBale: "2" }), rate(2)]);
    expect(result.workers.map((w) => [w.workerId, w.rateVersionId, w.bonusUsd])).toEqual([
      [1, 3, "6.00"],
      [2, 3, "6.00"],
    ]);
  });
  it("proposes nothing at a rate of zero or without a target", () => {
    const result = day([worker(1), worker(2, { targetBales: null })], [], [rate(1, { ratePerExtraBale: "0" })]);
    expect(result.workers.map((w) => w.issues)).toEqual([["NO_RATE"], ["NO_TARGET", "NO_RATE"]]);
    expect(summarizeProductionTargetBonusDays([result])[1]).toMatchObject({ targetBales: 0, proposedBonusUsd: "0.00" });
  });
  it("marks a team that produced while everyone was absent and an odd split for review", () => {
    const absent = day([worker(1, { status: "Absent" }), worker(2, { status: "Absent" })], [1, 2]);
    expect(absent.warnings).toEqual(["ABSENT"]);
    expect(absent.payoutReady).toBe(false);
    const odd = day([worker(1, { producedBales: 23 }), worker(2, { producedBales: 23 })], [1, 2]);
    expect(odd.workers.map((w) => [w.creditedBales, w.bonusUsd])).toEqual([
      [12, "3.00"],
      [11, "1.50"],
    ]);
    expect(summarizeProductionTargetBonusDays([odd]).map((w) => w.reviewDays)).toEqual([1, 1]);
  });
});

describe("weekly flat bonus", () => {
  const person = (change: Partial<WeeklyFlatDayWorker> = {}): WeeklyFlatDayWorker => ({
    workerId: 1,
    workerName: "Ali",
    status: "Present",
    targetBales: 5,
    creditedBales: 6,
    categories: [cats(6)],
    ...change,
  });
  const evidence = (
    workers: WeeklyFlatDayWorker[],
    change: Partial<WeeklyFlatDayEvidence> = {}
  ): WeeklyFlatDayEvidence => {
    const total = workers.reduce((sum, w) => sum + w.creditedBales, 0);
    return {
      date: DATE,
      finalized: true,
      captured: true,
      verified: true,
      issues: [],
      sourceBales: total,
      creditedBales: total,
      workers,
      ...change,
    };
  };
  const week = (days: WeeklyFlatDayEvidence[], change: Partial<WeeklyFlatBonusInput> = {}) =>
    calculateWeeklyFlatBonus({
      weekStart: DATE,
      todayBeirut: "2026-10-20",
      method: "weekly_flat",
      methodVersionId: 2,
      flatBonusUsd: "20.00",
      days,
      unfinalizedDates: [],
      ...change,
    });
  it("pays each worker over target once, in name then id order", () => {
    const result = week([evidence([person({ workerId: 3 }), person({ workerId: 2 })])]);
    expect(result.workers.map((w) => [w.workerId, w.proposedBonusUsd])).toEqual([
      [2, "20.00"],
      [3, "20.00"],
    ]);
    expect(result.totalProposedBonusUsd).toBe("40.00");
  });
  it.each<[string, WeeklyFlatDayWorker[], Partial<WeeklyFlatDayEvidence>, string]>([
    ["a day that is still open", [person()], { finalized: false }, "UNFINALIZED_DAY"],
    ["a worker listed twice", [person(), person()], {}, "AMBIGUOUS_FROZEN_EVIDENCE"],
    ["an invalid worker number", [person(), person({ workerId: 0 })], {}, "AMBIGUOUS_FROZEN_EVIDENCE"],
    ["a day total that differs", [person()], { sourceBales: 7, creditedBales: 7 }, "AMBIGUOUS_FROZEN_EVIDENCE"],
    ["a negative credit", [person({ creditedBales: -1 })], {}, "INVALID_DAILY_CREDIT"],
    ["an unnamed category", [person({ categories: [cats(6, "shoes", " ")] })], {}, "INVALID_DAILY_CREDIT"],
    ["a category listed twice", [person({ categories: [cats(3), cats(3)] })], {}, "INVALID_DAILY_CREDIT"],
    ["categories short of the credit", [person({ categories: [cats(5)] })], {}, "INVALID_DAILY_CREDIT"],
    ["no target", [person({ targetBales: null })], {}, "NO_DAILY_TARGET"],
    ["a target of zero", [person({ targetBales: 0 })], {}, "INVALID_DAILY_TARGET"],
    ["absence all week", [person({ status: "Absent", creditedBales: 0, categories: [] })], {}, "NO_ACTIVE_DAYS"],
  ])("blocks payment for %s", (_name, workers, change, reason) => {
    const [result] = week([evidence(workers, change)]).workers;
    expect(result).toMatchObject({ blocked: true, proposedBonusUsd: "0.00" });
    expect(result.reasons).toContain(reason);
  });
  it("refuses days outside the week and reports a week without working days", () => {
    expect(() => week([evidence([], { date: "2026-10-12" })])).toThrow("Invalid weekly source date");
    expect(() => week([], { unfinalizedDates: ["2026-10-04"] })).toThrow("outside selected production week");
    expect(week([]).globalIssues).toEqual(["NO_PRODUCTION_DAYS"]);
  });
});

describe("category bonus evidence", () => {
  const bale = (baleId: number, change: Partial<CategoryEvidenceBale> = {}): CategoryEvidenceBale => ({
    baleId,
    workerId: 1,
    category: "Shoes",
    finalizedAt: `2026-10-05T0${baleId}:00:00Z`,
    ...change,
  });
  const present = { workerId: 1, targetBales: 1, savedProducedBales: 2, status: "Present" as const };
  it("keeps the first and last time a category was finalized", () => {
    const result = buildCategoryEvidence([present], [], [bale(2), bale(1)], true);
    expect(result.workers[0].categories).toEqual([
      { ...cats(2), sourceBales: 2, firstFinalizedAt: "2026-10-05T01:00:00Z", lastFinalizedAt: "2026-10-05T02:00:00Z" },
    ]);
    const undated = buildCategoryEvidence([present], [], [bale(2, { finalizedAt: null }), bale(1)], true);
    expect(undated.workers[0].categories[0]).toMatchObject({ firstFinalizedAt: "2026-10-05T01:00:00Z" });
    expect(result.readyForTargetAllocation).toBe(true);
  });
  it("reports bales it cannot attribute", () => {
    const issues = (bales: CategoryEvidenceBale[]) => buildCategoryEvidence([present], [], bales, true).issues;
    expect(issues([bale(0)])).toContain("INVALID_BALE");
    expect(issues([bale(1, { workerId: null })])).toContain("UNKNOWN_WORKER");
    expect(issues([bale(1, { workerId: 8 })])).toContain("UNKNOWN_WORKER");
    const away = { ...present, status: "Absent" as const };
    const linked = buildCategoryEvidence([away], [{ id: 1, workerIds: [1] }], [bale(1)], true);
    expect(linked.issues).toEqual(expect.arrayContaining(["ABSENT_FINALIZER", "NO_PRESENT_LINK_MEMBER"]));
  });
  it("needs a target split that adds up", () => {
    const { categories } = buildCategoryEvidence([present], [], [bale(1), bale(2)], true).workers[0];
    const split = (daily: number, targetBales: number) =>
      validateCategoryTargetSplit(daily, categories, [{ categoryKey: "shoes", targetBales }]);
    expect(split(-1, 1)).toBe("Invalid saved daily target");
    expect(split(100001, 1)).toBe("Invalid saved daily target");
    expect(split(1.5, 1)).toBe("Category targets must sum to the saved daily target");
    expect(split(1.5, 1.5)).toBeNull();
  });
  const calculate = (
    ratePerExtraBale: string,
    dailyTargetBales: number | null = 1,
    creditedBales = 2,
    productionDate = DATE
  ) => {
    const evidence = buildCategoryEvidence([present], [], [bale(1), bale(2)], true);
    return calculateCategoryBonusDay(
      {
        productionDate,
        finalized: true,
        captured: true,
        readyForTargetAllocation: true,
        issues: [],
        workers: evidence.workers.map((w) => ({ ...w, dailyTargetBales, creditedBales })),
        allocations: [{ workerId: 1, ...cats(2), targetBales: 1 }],
      },
      [
        {
          id: 4,
          categoryKey: "shoes",
          categoryLabel: "Shoes",
          effectiveFrom: "2026-10-01",
          enabled: true,
          ratePerExtraBale,
        },
      ]
    );
  };
  it("pays only from a readable rate, a saved target and matching credit", () => {
    expect(calculate("2").workers[0]).toMatchObject({ proposedBonusUsd: "2.00", blocked: false, workerName: null });
    expect(calculate("bad").workers[0]).toMatchObject({
      proposedBonusUsd: "0.00",
      reasons: ["INVALID_CATEGORY_RATE"],
      lines: [{ issue: "INVALID_RATE", ratePerExtraBaleUsd: null }],
    });
    expect(calculate("0").workers[0].lines[0]).toMatchObject({ issue: "RATE_DISABLED", enabled: false });
    expect(calculate("2", null).workers[0]).toMatchObject({
      targetBales: null,
      reasons: ["NO_DAILY_TARGET", "ALLOCATION_MISMATCH"],
    });
    expect(calculate("2", 1, 3).workers[0].reasons).toEqual(["CREDIT_MISMATCH"]);
    expect(() => calculate("2", 1, 2, "2026-02-30")).toThrow("Invalid production date");
  });
});

describe("bonus report", () => {
  const row = (id: number, change: Partial<ProductionTargetBonusHistoryRow> = {}): ProductionTargetBonusHistoryRow => ({
    id,
    companyId: 1,
    workerId: 7,
    workerNameSnapshot: "Ali",
    workerCodeSnapshot: null,
    productionDate: DATE,
    currency: "USD",
    targetBales: 5,
    creditedBales: 6,
    excessBales: 1,
    bonusPerExtraBale: "2",
    amount: "2.00",
    status: "APPROVED",
    approvedAt: null,
    postedAt: null,
    paymentVoucherId: null,
    paymentVoucherNumber: null,
    paymentAccountNameSnapshot: null,
    productionSnapshotId: null,
    ...change,
  });
  const report = (rows: ProductionTargetBonusHistoryRow[]) => buildProductionTargetBonusReport(DATE, DATE, rows, "now");
  it("keeps workers with one name and separate currencies apart", () => {
    const { workers } = report([row(1), row(2, { workerId: 3 }), row(3, { currency: "EUR" })]);
    expect(workers.map((w) => [w.currency, w.workerId, w.approvedUnpaid])).toEqual([
      ["EUR", 7, "2.00"],
      ["USD", 3, "2.00"],
      ["USD", 7, "2.00"],
    ]);
  });
  it("refuses amounts and snapshots it cannot trust", () => {
    expect(() => report([row(1, { currency: "usd" })])).toThrow("Invalid bonus currency");
    expect(() => report([row(1, { excessBales: -1 })])).toThrow("Invalid bonus bale snapshot");
    expect(() => report([row(1, { targetBales: Number.NaN })])).toThrow("Invalid bonus bale snapshot");
    const posted = { status: "POSTED" as const, postedAt: DATE, paymentAccountNameSnapshot: "Cash" };
    expect(() => report([row(1, posted)])).toThrow("lacks verifiable payment voucher");
    expect(() => report([row(1, { ...posted, paymentVoucherId: 0 })])).toThrow("lacks verifiable payment voucher");
    expect(report([row(1, { ...posted, paymentVoucherId: 9 })]).currencies[0].paid).toBe("2.00");
    expect(() => bonusCentsToMoney(-1)).toThrow("Invalid bonus cents");
    expect(() => bonusCentsToMoney(0.5)).toThrow("Invalid bonus cents");
    expect(bonusMoneyToCents("9999999999999.99")).toBe(999999999999999);
  });
});
