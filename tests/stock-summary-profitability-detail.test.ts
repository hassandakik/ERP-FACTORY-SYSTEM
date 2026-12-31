import { describe, expect, it } from "vitest";
import { MoneyDecimal } from "../server/lib/money";
import { buildReport, type CompanyOutcome } from "../server/services/reports/stock-summary-profitability/buildReport";
import { saleAmounts } from "../server/services/reports/stock-summary-profitability/profitabilityMath";
import {
  buildReportDetail,
  type DetailRequest,
} from "../server/services/reports/stock-summary-profitability/reportDetail";
import type { ReportLine, ReportPlace } from "../server/services/reports/stock-summary-profitability/reportRow";
import { oneGroupPerItem } from "../server/services/reports/stock-summary-profitability/reportTotals";
import { parseDetailRequest } from "../server/routes/stats/stock-summary-profitability/stockSummaryFilters";

const d = (value: string) => new MoneyDecimal(value);
const place = (locationId: number, over: Partial<ReportPlace> = {}): ReportPlace => ({
  ...{ locationId, locationName: `Shop ${locationId}`, itemId: 9, itemKind: "item", code: "A9", name: "Coat" },
  ...{ groupName: "AJ", uom: "BL", ...over },
});
const line = (
  key: string,
  direction: ReportLine["direction"],
  day: string,
  [quantity, value]: [string, string],
  over: Partial<ReportLine> = {}
): ReportLine => ({
  ...{ place: place(5), direction, category: key, day, sourceKey: `${key}:1`, voucherId: null, document: null },
  ...{ quantity: d(quantity), value: d(value), sales: null, ...over },
});
const sold = saleAmounts({ quantity: d("2"), amount: d("90"), cost: d("40") });
const outcome: CompanyOutcome = {
  company: { companyId: 1, name: "North", companyType: "erp", currency: "USD", today: "2026-12-31" },
  data: {
    source: "erp",
    opening: [{ place: place(5), amount: { quantity: d("3"), value: d("60") } }],
    lines: [
      line("purchase", "inwards", "2026-11-30", ["5", "100"]),
      line("sale", "outwards", "2026-12-01", ["2", "40"], { sales: sold, voucherId: 7 }),
      line("transfer-out", "internalOut", "2026-12-01", ["1", "20"]),
      line("transfer-in", "internalIn", "2026-12-01", ["1", "20"], { place: place(6) }),
      line("revaluation", "adjustments", "2026-12-31", ["0", "-5"]),
    ],
    checks: [],
    warnings: [],
  },
};
const request = (over: Partial<DetailRequest>): DetailRequest => ({
  ...{ filter: { groups: [], search: "" }, row: { kind: "total" }, section: "all", every: "month" },
  ...{ offset: 0, limit: 100, profitExcluded: new Set<number>(), ...over },
});
const open = (over: Partial<DetailRequest>) => buildReportDetail(request(over), [outcome], async () => new Map());
const report = buildReport(
  { startDate: "2026-11-01", endDate: "2026-12-31", generatedAt: "x", filter: { groups: [], search: "" } },
  [outcome]
);

describe("what is behind an amount", () => {
  it("adds up to the change in stock, without transfers inside the selection", async () => {
    const detail = await open({});
    expect(detail.totals).toEqual(report.totals);
    expect(detail.lines.map((entry) => [entry.category, entry.quantity, entry.value])).toEqual([
      ["purchase", "5", "100"],
      ["sale", "-2", "-40"],
      ["revaluation", "0", "-5"],
    ]);
  });

  it("lists the transfers of one location and matches its row", async () => {
    const detail = await open({ row: { kind: "location", companyId: 1, locationId: 5 }, section: "outwards" });
    expect(detail.totals).toEqual(report.locations.find((location) => location.locationId === 5)?.totals);
    expect(detail.lines.map((entry) => entry.value)).toEqual(["40", "20"]);
  });

  it("opens each period where the one before it closed", async () => {
    const { periods, totals } = await open({ row: { kind: "item", companyId: 1, key: "1:item:9" } });
    expect(periods.map((period) => [period.period, period.opening.value, period.closing.value])).toEqual([
      ["2026-11", "60", "160"],
      ["2026-12", "160", "115"],
    ]);
    expect(periods[1].closing).toEqual(totals.closing);
    expect(periods[1].sales.grossProfit).toBe("50");
    expect((await open({ every: "day" })).periods).toHaveLength(3);
    expect((await open({ every: "year" })).periods).toHaveLength(1);
  });

  it("gives the sales of the profit and only the page that was asked for", async () => {
    const profit = await open({ row: { kind: "group", key: "AJ" }, section: "profit" });
    expect(profit.lines).toMatchObject([{ netSales: "90", costOfGoodsSold: "40", grossProfit: "50" }]);
    const page = await open({ offset: 1, limit: 1 });
    expect([page.lineCount, page.lines.map((entry) => entry.category)]).toEqual([3, ["sale"]]);
  });

  it("leaves a supplier partner's sales out of every row but its own", async () => {
    const profitExcluded = new Set([1]);
    expect((await open({ section: "profit", profitExcluded })).lines).toEqual([]);
    const own = await open({ section: "profit", profitExcluded, row: { kind: "company", companyId: 1 } });
    expect(own.lines).toHaveLength(1);
  });
});

describe("one group per product", () => {
  it("puts bales saved without or with another category under the most used name", () => {
    const entries = ["", "", "", "BELTS", "BAGS", "bags "].map((groupName) => ({ place: place(5, { groupName }) }));
    const groups = new Set(oneGroupPerItem(entries).map((entry) => entry.place.groupName));
    expect([...groups]).toEqual(["BAGS"]);
    expect(oneGroupPerItem([{ place: place(5, { groupName: "" }) }])[0].place.groupName).toBe("");
  });
});

describe("the request for a detail", () => {
  it("reads the row names of the page, also a group with a colon in its name", () => {
    const rowOf = (row?: string) => parseDetailRequest({ row }).row;
    expect(rowOf()).toEqual({ kind: "total" });
    expect(rowOf("group:FACTORY:RAW-MATERIAL")).toEqual({ kind: "group", key: "FACTORY:RAW-MATERIAL" });
    expect(rowOf("group:")).toEqual({ kind: "group", key: "" });
    expect(rowOf("item:12:bale-A:9:0")).toEqual({ kind: "item", companyId: 12, key: "12:bale-A:9:0" });
    expect(rowOf("location:1:5")).toEqual({ kind: "location", companyId: 1, locationId: 5 });
  });

  it("refuses anything else", () => {
    for (const query of [
      { row: "company:x" },
      { row: "location:1" },
      { row: "voucher:1" },
      { section: "opening" },
      { every: "week" },
      { limit: "0" },
      { offset: "-1" },
    ]) {
      expect(() => parseDetailRequest(query)).toThrow("Check the dates and filters");
    }
  });
});
