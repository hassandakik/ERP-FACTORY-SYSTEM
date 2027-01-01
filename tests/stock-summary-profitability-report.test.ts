import { describe, expect, it } from "vitest";
import type { StockReportCheck } from "@shared/stockSummaryProfitability";
import { MoneyDecimal } from "../server/lib/money";
import { buildReport, type CompanyOutcome } from "../server/services/reports/stock-summary-profitability/buildReport";
import {
  costOfSalesCheck,
  negativeStockCheck,
} from "../server/services/reports/stock-summary-profitability/readErpCompany";
import { compareVouchers } from "../server/services/reports/stock-summary-profitability/readErpLedgerEvidence";
import { information, overallStatus } from "../server/services/reports/stock-summary-profitability/reportChecks";
import { saleAmounts } from "../server/services/reports/stock-summary-profitability/profitabilityMath";
import type { ReportLine, ReportPlace } from "../server/services/reports/stock-summary-profitability/reportRow";

const d = (value: string) => new MoneyDecimal(value);
const place = (itemId: number, groupName: string): ReportPlace => ({
  locationId: 5,
  locationName: "Main",
  itemId,
  itemKind: "item",
  code: `I.${itemId}`,
  name: `Jacket ${itemId}`,
  groupName,
  uom: "BL",
});
const sale = (itemId: number, groupName: string, amount: string, cost: string): ReportLine => ({
  place: place(itemId, groupName),
  direction: "outwards",
  category: "sale",
  day: "2026-12-02",
  sourceKey: `sale:${itemId}`,
  voucherId: 1,
  document: null,
  quantity: d("1"),
  value: d(cost),
  sales: saleAmounts({ quantity: d("1"), amount: d(amount), cost: d(cost) }),
});
const check = (status: StockReportCheck["status"]): StockReportCheck => ({
  key: "stock-value",
  status,
  expected: "0",
  actual: "0",
  difference: "0",
  count: 0,
});
const company = (companyId: number, companyType: string, lines: ReportLine[], status = "verified" as const) =>
  ({
    company: { companyId, name: `Company ${companyId}`, companyType, currency: "USD", today: "2026-12-31" },
    data: {
      source: "erp",
      opening: [{ place: lines[0].place, amount: { quantity: d("3"), value: d("30") } }],
      lines,
      checks: [check(status)],
      warnings: [],
    },
  }) satisfies CompanyOutcome;
const request = (filter = { groups: [] as string[], search: "" }) => ({
  startDate: "2026-12-01",
  endDate: "2026-12-31",
  generatedAt: "2026-12-31T00:00:00.000Z",
  filter,
});

describe("ledger evidence", () => {
  const voucher = (document: string, ledger: string, lines: number) => ({ voucherId: 1, document, ledger, lines });

  it("shows a rounding difference and reports only what rounding cannot explain", () => {
    expect(compareVouchers("sales-ledger", [voucher("2656.52", "2656.50", 4)])).toMatchObject({
      status: "verified",
      difference: "0.02",
    });
    expect(compareVouchers("sales-ledger", [voucher("10.03", "10.00", 2), voucher("5", "5.03", 2)])).toMatchObject({
      status: "discrepancy",
      difference: "0",
      count: 2,
    });
  });

  it("finds a sale whose saved cost is not what left the stock", () => {
    const sale = (commercialCost: string) => ({
      ...{ source: "sale", lineId: 1, locationId: 5, stockItemId: 9, stockGroupId: 2, uom: "BL", day: "2026-12-01" },
      ...{ quantity: "-3", value: "-30.01", basis: "posted" as const, declaredValue: null, voucherId: 1 },
      ...{ documentValue: "50", commercialCost },
    });
    expect(costOfSalesCheck([sale("30.02")])).toMatchObject({ status: "verified", difference: "0.01" });
    expect(costOfSalesCheck([sale("33")])).toMatchObject({ status: "discrepancy", difference: "2.99", count: 1 });
  });
});

describe("negative stock", () => {
  it("leaves the figures incomplete and gives its value", () => {
    const rows = [
      { quantity: "-2", carryingValue: "-160.89" },
      { quantity: "4", carryingValue: "10" },
    ];
    expect(negativeStockCheck(rows)).toMatchObject({ status: "incomplete", count: 1, actual: "-160.89" });
    expect(negativeStockCheck(rows.slice(1)).status).toBe("verified");
  });

  it("never lets information change the status", () => {
    expect(overallStatus([information("late-entries", 3).status, "verified"])).toBe("verified");
  });
});

describe("stock summary report", () => {
  const own = company(8, "erp", [sale(1, "AJ", "15", "10"), sale(2, "GCC", "20", "12")]);
  const partner = company(10, "supplier_partner", [sale(1, "aj ", "100", "40")]);

  it("adds companies, joining groups of the same name and never items of the same number", () => {
    const report = buildReport(request(), [own, company(9, "erp", [sale(1, "aj ", "7", "8")])]);
    expect(report.totals.sales).toMatchObject({ netSales: "42", grossProfit: "12" });
    expect(report.groups.map((group) => [group.key, group.items.map((item) => item.key)])).toEqual([
      ["AJ", ["8:item:1", "9:item:1"]],
      ["GCC", ["8:item:2"]],
    ]);
    expect(report.totals.closing.value).toBe("30");
  });

  it("states what one company sold to another without taking it out of the total", () => {
    const invoice = (id: number, line: ReportLine): ReportLine => ({
      ...line,
      document: { kind: "factory-order", id, label: `INV-${id}` },
    });
    const factory = company(12, "factory", [
      invoice(1, sale(1, "AJ", "15", "10")),
      invoice(2, sale(2, "AJ", "9", "4")),
    ]);
    const outcome: CompanyOutcome = { ...factory, data: { ...factory.data, groupSales: new Map([[1, new Set([8])]]) } };
    const report = buildReport(request(), [outcome, own]);
    expect(report.tradeBetweenCompanies).toEqual({ netSales: "15", grossProfit: "5", documents: 1 });
    expect(report.totals.sales.netSales).toBe("59");
  });

  it("keeps a supplier's sales out of a combined profit but shows them for the partner alone", () => {
    const combined = buildReport(request(), [own, partner]);
    expect(combined.totals.sales.grossProfit).toBe("13");
    expect(combined.groups[0].totals.sales.grossProfit).toBe("5");
    expect(combined.profitExcludedCompanyIds).toEqual([10]);
    expect(combined.tradeBetweenCompanies).toBeNull();
    expect(combined.companies[1]).toMatchObject({
      profitBasis: "supplier-partner",
      totals: { sales: { grossProfit: "60" } },
    });
    const alone = buildReport(request(), [partner]);
    expect(alone.totals.sales.grossProfit).toBe("60");
    expect(alone.profitExcludedCompanyIds).toEqual([]);
  });

  it("filters what is shown and keeps the checks of the whole company", () => {
    const wrong = { ...own, data: { ...own.data, checks: [check("discrepancy")] } };
    const byGroup = buildReport(request({ groups: ["GCC"], search: "" }), [wrong]);
    expect(byGroup.totals.sales.grossProfit).toBe("8");
    expect(byGroup.status).toBe("discrepancy");
    const bySearch = buildReport(request({ groups: [], search: "jacket 1" }), [wrong]);
    expect(bySearch.groups.map((group) => group.key)).toEqual(["AJ"]);
  });

  it("marks the report incomplete when a company cannot be worked out, and refuses mixed currencies", () => {
    const missing: CompanyOutcome = {
      company: { companyId: 23, name: "Factory", companyType: "factory", currency: "USD", today: "2026-12-31" },
      data: null,
      source: "factory",
      unavailableReason: "history-not-recorded",
      availableFrom: "2026-11-04",
    };
    const report = buildReport(request(), [own, missing]);
    expect(report.status).toBe("incomplete");
    expect(report.companies[1]).toMatchObject({ available: false, unavailableReason: "history-not-recorded" });
    const euro = { ...own, company: { ...own.company, currency: "EUR" } };
    expect(() => buildReport(request(), [own, euro])).toThrow(
      expect.objectContaining({ statusCode: 400, code: "STOCK_REPORT_MIXED_CURRENCIES" })
    );
  });
});
