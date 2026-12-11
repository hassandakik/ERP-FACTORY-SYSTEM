/**
 * Sales Report detail shown in Kwacha. USD-priced sales convert at the current
 * display rate; sales posted in Kwacha keep their original posted amounts and
 * convert their USD cost at the rate locked on the voucher.
 */
import React from "react";
import { screen } from "@testing-library/react";
import { renderPage } from "../pageHarness";
import SalesReportDetail from "@/pages/salesreportdetail/SalesReportDetail";
import { line } from "./salesReportFixtures";

const ROUTE = "/sales-report/detail?startDate=2026-11-28&endDate=2026-11-28";
const DOWNTOWN: [number, string] = [5, "Downtown Store"];
const KWACHA = { base: "USD", display: "ZMW", rate: 25, selected: "ZMW" };
const nativeJeans = (over: Record<string, unknown> = {}) =>
  line(2, 43, 102, "Slim Jeans", DOWNTOWN, 1, 70, 60, 80, {
    voucherCurrency: "ZMW",
    voucherExchangeRate: "27",
    nativeZmwUnitPrice: "1900",
    nativeZmwLineTotal: "1900",
    nativeZmwVerified: true,
    ...over,
  });

function open(sales: unknown[]) {
  window.history.replaceState(null, "", ROUTE);
  return renderPage(<SalesReportDetail />, {
    route: ROUTE,
    role: "Admin",
    currency: KWACHA,
    api: (api) => api.get("/api/sales-report", sales),
  });
}
const kpi = (label: string) => screen.getByText(label, { selector: "div" }).nextSibling;

describe("Sales Report detail in Kwacha", () => {
  it("converts USD sales at the display rate and keeps Kwacha sales at their posted amounts", async () => {
    open([line(1, 41, 101, "Linen Shirt", DOWNTOWN, 2, 50, 30, 45), nativeJeans()]);
    expect(await screen.findByTestId("row-item-101")).toBeInTheDocument();
    // Jeans were posted in Kwacha: their own K1,900, with USD costs at the locked rate of 27.
    expect(screen.getByTestId("row-item-102")).toHaveTextContent(
      "Slim Jeans1 loc1K1,620.00K1,900.00K280.00K2,160.00K260.00"
    );
    // Shirts were priced in USD: $50 and $30 cost at today's rate of 25.
    expect(screen.getByTestId("row-item-101")).toHaveTextContent(
      "Linen Shirt1 loc2K750.00K1,250.00K500.00K1,125.00K125.00K250.00"
    );
    expect(kpi("Total Sales")).toHaveTextContent("K4,400.00");
    expect(kpi("Cost Total")).toHaveTextContent("K3,120.00");
    expect(kpi("Cost Profit")).toHaveTextContent("K1,280.00");
    expect(screen.queryByText(/Their displayed values are estimates/)).toBeNull();
  });

  it("warns that unreconciled Kwacha sales are estimates", async () => {
    open([nativeJeans({ nativeZmwVerified: false })]);
    expect(
      await screen.findByText(
        "Some older Kwacha sales could not be reconciled to their original posted amounts. Their displayed values are estimates."
      )
    ).toHaveAttribute("role", "status");
    expect(kpi("Total Sales")).toHaveTextContent("K1,900.00");
  });
});
