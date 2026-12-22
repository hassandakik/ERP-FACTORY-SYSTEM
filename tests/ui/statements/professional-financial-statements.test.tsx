/**
 * Professional Financial Statements: the provisional company statements with a
 * same-length comparison period. Checks the headline figures, each statement
 * tab against the package, the period request, errors and the CSV export rows.
 */
import { defined } from "@shared/defined";
import React from "react";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";
import ProfessionalFinancialStatements from "@/pages/professional-financial-statements/ProfessionalFinancialStatements";
import { exportErpReportCsv } from "@/erp-core";
import { PACKAGE } from "./financialStatementsFixtures";

vi.mock("@/erp-core", async (original) => ({
  ...(await original<typeof import("@/erp-core")>()),
  exportErpReportCsv: vi.fn(),
}));

const URL = "/api/accounting/statements/professional";
const open = (api: RenderPageOptions["api"] = (a) => a.get(URL, PACKAGE)) =>
  renderPage(<ProfessionalFinancialStatements />, { role: "Developer", api });
/** A headline tile: its label paragraph and the value under it. */
const figure = (label: string) => screen.getByText(label, { selector: "p" }).nextSibling;

describe("Professional Financial Statements", () => {
  it("shows the headline figures and the provisional status with all blockers counted", async () => {
    const page = open();
    expect(await screen.findByText("From 2026-01-01 through 2026-11-30 · USD")).toBeInTheDocument();
    expect(screen.getByText("Comparison: 2025-02-01 – 2025-12-31")).toBeInTheDocument();
    expect(screen.getByText(/PROVISIONAL — NOT CERTIFIED\. 1 current\/comparison/)).toBeInTheDocument();
    expect(figure("Period revenue")).toHaveTextContent("900.00");
    expect(figure("Gross profit")).toHaveTextContent("300.00");
    expect(figure("Net result")).toHaveTextContent("200.00");
    expect(figure("Assets")).toHaveTextContent("1,000.00");
    expect(figure("Liabilities")).toHaveTextContent("300.00");
    expect(figure("Equity including unclosed earnings")).toHaveTextContent("700.00");
    expect(page.api.callsTo("GET", URL)[0].query.get("compare")).toBe("true");
  });

  it("lays the income statement out beside the comparison period", async () => {
    open();
    const revenue = defined(
      (await screen.findByRole("heading", { name: "Revenue" })).parentElement,
      "..., { name: 'Revenue' })).parentElement"
    );
    expect(within(revenue).getByText("4001 · Sales").closest("tr")).toHaveTextContent("900.00450.00");
    expect(within(revenue).getByText("TOTAL REVENUE").closest("tr")).toHaveTextContent("900.00450.00");
    expect(screen.getByText("NET RESULT — PROVISIONAL").nextSibling).toHaveTextContent("200.00100.00");
  });

  it("shows the balance sheet, flagging assumed opening sides", async () => {
    const page = open();
    await page.user.click(await screen.findByRole("button", { name: "Balance sheet" }));
    expect(screen.getByText(/Kano Mills/).closest("tr")).toHaveTextContent(
      "Kano Mills (opening side assumed)300.00150.00"
    );
    expect(screen.getByText("Total equity including unclosed earnings").nextSibling).toHaveTextContent("700.00350.00");
  });

  it("shows changes in equity, the cash-flow workpaper and the control notes", async () => {
    const page = open();
    await page.user.click(await screen.findByRole("button", { name: "Changes in equity" }));
    expect(screen.getByText("TOTAL EQUITY AT END OF PERIOD").nextSibling).toHaveTextContent("700.00350.00");
    await page.user.click(screen.getByRole("button", { name: "Cash-flow workpaper" }));
    expect(screen.getByText("Opening cash and bank accounts").nextSibling).toHaveTextContent("200.00100.00");
    expect(screen.getByText("Operating cash movements").nextSibling).toHaveTextContent("150.0075.00");
    await page.user.click(screen.getByRole("button", { name: "Accounting disclosures" }));
    expect(screen.getByText("Opening balances not reviewed")).toBeInTheDocument();
    expect(screen.getByText("1 opening side assumed")).toBeInTheDocument();
    expect(screen.getByText("Basis of preparation")).toBeInTheDocument();
  });

  it("requests the chosen period and can drop the comparison", async () => {
    const page = open();
    await screen.findByText("From 2026-01-01 through 2026-11-30 · USD");
    // Set whole, like the native picker: a typed "-" steps the period.
    fireEvent.change(screen.getByLabelText("Period start"), { target: { value: "2026-07-01" } });
    fireEvent.change(screen.getByLabelText("As-of date"), { target: { value: "2026-09-30" } });
    await page.user.click(screen.getByLabelText(/Compare with the immediately preceding period/));
    await waitFor(() => {
      const query = defined(page.api.callsTo("GET", URL).at(-1), "page.api.callsTo('GET', URL).at(-1)").query;
      expect([query.get("fromDate"), query.get("asOfDate"), query.get("compare")]).toEqual([
        "2026-07-01",
        "2026-09-30",
        "false",
      ]);
    });
  });

  it("shows the server's refusal", async () => {
    open((a) => a.get(URL, respond(422, { message: "As-of date is before the company start" })));
    expect(await screen.findByRole("alert")).toHaveTextContent("As-of date is before the company start");
  });

  it("exports every section with current and comparison amounts", async () => {
    const page = open();
    await screen.findByText("From 2026-01-01 through 2026-11-30 · USD");
    await page.user.click(screen.getByRole("button", { name: /Export/ }));
    await page.user.click(await screen.findByRole("menuitem", { name: "Export CSV" }));
    const { rows } = defined(
      vi.mocked(exportErpReportCsv).mock.calls.at(-1),
      "...exportErpReportCsv).mock.calls.at(-1)"
    )[0];
    expect(rows[0]).toEqual(["PROVISIONAL FINANCIAL STATEMENTS — NOT CERTIFIED"]);
    expect(rows).toContainEqual(["Revenue", "4001 — Sales", "900.00", "450.00"]);
    expect(rows).toContainEqual(["Assets", "Diallo Trading", "600.00", "300.00"]);
    expect(rows).toContainEqual(["Profit and loss", "NET RESULT", "200.00", "100.00"]);
    expect(rows).toContainEqual(["Cash flow", "closingCashUsd", "400.00", "200.00"]);
  });
});
