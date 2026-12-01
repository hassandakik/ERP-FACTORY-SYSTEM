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
