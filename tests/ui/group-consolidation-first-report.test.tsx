/**
 * Intercompany & Consolidation opens on every accessible company. That report is
 * requested together with the company list, stays hidden until the list is there,
 * and names companies one by one as soon as the user changes the selection.
 */
import React from "react";
import { screen, waitFor } from "@testing-library/react";
import GroupConsolidationAccounting from "@/pages/group-consolidation/GroupConsolidationAccounting";
import { renderPage, respond } from "./pageHarness";

const COMPANIES = "/api/accounting/consolidation/companies";
const REPORT = "/api/accounting/consolidation/report";
const company = (id: number, name: string) => ({
  id,
  code: `C${id}`,
  name,
  companyType: "erp",
  baseCurrency: "USD",
  parentCompanyId: null,
});
const report = {
  companies: [],
  rows: [],
  pairs: [],
  eliminations: [],
  policy: { a: "Report body" },
  totals: {},
  certification: { blockers: [] },
};

function open(companies: object, reportReply: object = report) {
  let answerCompanies: () => void = () => undefined;
  const page = renderPage(<GroupConsolidationAccounting />, {
    role: "Developer",
    route: "/accounting/consolidation",
    api: (api) => {
      api.get(COMPANIES, () => new Promise((resolve) => (answerCompanies = () => resolve(companies))));
      api.get(REPORT, reportReply);
    },
  });
  const scopes = () => page.api.callsTo("GET", REPORT).map((call) => call.query.get("companyIds"));
  return { ...page, scopes, answerCompanies: () => answerCompanies() };
}

describe("Consolidation report", () => {
  it("is requested without waiting for the company list, and only once", async () => {
    const page = open({ companies: [company(2, "Lusaka"), company(1, "Ndola")], scope: "s" });
    await waitFor(() => expect(page.scopes()).toEqual(["all"]));
    expect(screen.queryByText("Report body")).toBeNull();
    expect(screen.queryByTestId("button-export-consolidation")).toBeNull();
    page.answerCompanies();
    expect(await screen.findByText("Report body")).toBeInTheDocument();
    expect(screen.getAllByRole("checkbox", { checked: true })).toHaveLength(2);
    expect(page.scopes()).toEqual(["all"]);
  });

  it("asks for the ticked companies once the selection changes, and reuses the first report for all", async () => {
    const page = open({ companies: [company(2, "Lusaka"), company(1, "Ndola")], scope: "s" });
    await waitFor(() => expect(page.scopes()).toEqual(["all"]));
    page.answerCompanies();
    await page.user.click(await screen.findByRole("checkbox", { name: /Lusaka/ }));
    await waitFor(() => expect(page.scopes()).toEqual(["all", "1"]));
    await page.user.click(screen.getByRole("button", { name: "Clear selection" }));
    expect(await screen.findByText("Select companies to view the report")).toBeInTheDocument();
    expect(page.scopes()).toEqual(["all", "1"]);
    await page.user.click(screen.getByRole("button", { name: "Select all accessible" }));
    expect(screen.getAllByRole("checkbox", { checked: true })).toHaveLength(2);
  });

  it("shows nothing of the report to a user whose companies are refused", async () => {
    const page = open(respond(403, { message: "Access denied" }), respond(403, { message: "Report denied" }));
    page.answerCompanies();
    expect(await screen.findByText("Could not load accessible companies")).toBeInTheDocument();
    expect(screen.queryByText("Could not load consolidation report")).toBeNull();
    expect(screen.queryByText("Report denied")).toBeNull();
  });
});
