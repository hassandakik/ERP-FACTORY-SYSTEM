import { describe, expect, it } from "vitest";
import { buildNetPositionEvidence } from "./netPositionEvidence";
import type { NetProfitData } from "../NetProfitDetailsTypes";

function report(overrides: Partial<NetProfitData> = {}): NetProfitData {
  const side = (total: number, values: number[]) => ({
    total,
    breakdown: [{ name: "Fixture", value: total }],
    accounts: values.map((value, index) => ({ name: "Fixture", code: String(index), category: "Fixture", value })),
  });
  return {
    totalIncome: 0,
    totalExpenses: 0,
    netProfit: 0,
    forUs: side(0.3, [0.1, 0.2]),
    onUs: side(0.1, [0.1]),
    equity: { total: 1, accounts: [], includedInNetPosition: false },
    income: side(0, []),
    expenses: side(0, []),
    netPosition: 0.2,
    netPositionLabel: "Fixture report",
    forUsTotal: 0.3,
    onUsTotal: 0.1,
    incomeTotal: 0,
    expensesTotal: 0,
    ...overrides,
  };
}

describe("net-position calculation evidence", () => {
  it("uses exact report amounts without adding excluded equity", () => {
    expect(buildNetPositionEvidence(report())).toMatchObject({
      equityContribution: 0,
      formulaDifference: 0,
      assetLineDifference: 0,
      liabilityLineDifference: 0,
    });
  });

  it("uses signed equity when the report explicitly includes it", () => {
    const evidence = buildNetPositionEvidence(
      report({ equity: { total: -1, accounts: [], includedInNetPosition: true }, netPosition: -0.8 })
    );
    expect(evidence).toMatchObject({ equityContribution: -1, formulaDifference: 0 });
  });

  it("does not invent a formula when the report has no equity inclusion metadata", () => {
    expect(buildNetPositionEvidence(report({ equity: { total: 1, accounts: [] } }))).toMatchObject({
      equityContribution: null,
      formulaDifference: null,
    });
  });

  it("reports differences without mutating report totals", () => {
    const data = report({ forUsTotal: 1, netPosition: 1 });
    expect(buildNetPositionEvidence(data)).toMatchObject({ assetLineDifference: 0.7, formulaDifference: 0.1 });
    expect(data.netPosition).toBe(1);
  });

  it("does not show a false zero or crash when report amounts are unavailable", () => {
    const data = report({ netPosition: NaN, forUsTotal: Infinity });
    expect(buildNetPositionEvidence(data)).toMatchObject({
      assets: null,
      reportedNetPosition: null,
      formulaDifference: null,
      assetLineDifference: null,
    });
  });
});

describe("Net Position period explanation", () => {
  const amounts = { totalSales: 30005, totalCost: 25869.22, costProfit: 4135.78 };
  const dated = () =>
    report({
      periodBalances: { opening: 0, closing: 40860.5 },
      expensesTotal: 3296,
      netPosition: 40860.5,
      forUs: {
        total: 42585.75,
        breakdown: [],
        accounts: [
          { name: "Stock In Hand / Stock on Floor", category: "Inventory", code: "COMPUTED", value: 102426 },
          { name: "Stock On The Way", category: "Stock OTW", code: "STOCK_OTW", value: -37949.25 },
        ],
      },
    });

  it("bridges a dated change with signed stock values and an explicitly unallocated remainder", () => {
    expect(buildNetPositionEvidence(dated(), amounts)).toMatchObject({
      movement: {
        costProfit: 4135.78,
        expenses: -3296,
        afterExpenses: 839.78,
        stockInHandChange: 102426,
        stockBeyondSales: 128295.22,
        stockOtwChange: -37949.25,
        remainingMovement: -50325.25,
        opening: 0,
        closing: 40860.5,
        change: 40860.5,
      },
    });
  });

  it("does not treat an as-of balance, failed sales fetch, or provisional currency as a verified bridge", () => {
    const snapshot = report();
    expect(buildNetPositionEvidence(snapshot, amounts).movement).toBeNull();
    expect(buildNetPositionEvidence(dated()).movement).toBeNull();
    const data = dated();
    expect(buildNetPositionEvidence(data, { ...amounts, totalCost: NaN }).movement).toBeNull();
    expect(
      buildNetPositionEvidence({ ...data, currency: { totalsProvisional: true } } as NetProfitData, amounts).movement
    ).toBeNull();
    expect(
      buildNetPositionEvidence({ ...data, periodBalances: { opening: 10, closing: 40860.5 } }, amounts).movement
    ).toBeNull();
  });
});
