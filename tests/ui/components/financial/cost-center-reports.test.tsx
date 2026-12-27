/** Cost-center reports: filters, each table, source drill-down, consolidated view, exports and monthly budgets. */
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CostCenterReports } from "@/components/financial/CostCenterReports";
import { CostCenterReleaseReadiness } from "@/components/financial/CostCenterReleaseReadiness";
import type { Activity, Summary } from "@/components/financial/useCostCenterReportsStateHelpers";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";
import { pick, retype } from "../pickers";
import { BASE, centers, expenseAccounts } from "./costCenterFixtures";

const amounts = { expense: "300", inventoryCost: "20", budget: "250", variance: "50" };
const row = { companyId: 1, companyName: "Main", costCenterId: 1, code: "ADM", name: "Office", active: true };
const summary = (scope = "company"): Summary => ({
  currency: "USD",
  scope,
  companyIds: scope === "company" ? [1] : [1, 2],
  period: { from: "2026-06-01", to: "2026-06-30", budgetBasis: "monthly" },
  totals: { ...amounts, unallocated: "75.5", recognizedExpense: "375.5", unallocatedApplicable: true },
  centers: [{ ...row, ...amounts, utilization: "120", entries: 4 }],
  departments: [{ ...row, ...amounts, name: "Head office", utilization: null, members: 2 }],
  accounts: [{ companyId: 1, accountId: 40, accountName: "Fuel", expense: "300", inventoryCost: "0", entries: 4 }],
  months: [{ month: "2026-06", ...amounts, unallocated: "75.5" }],
});
const source = (id: number, over: Partial<Activity>): Activity => ({
  id,
  companyId: 1,
  costCenterId: 1,
  costCenterName: "Office",
  costCenterCode: "ADM",
  accountId: 40,
  accountName: "Fuel",
  voucherId: null,
  voucherNumber: null,
  voucherEntryId: null,
  factoryDaybookEntryId: null,
  sourceModule: "ERP",
  sourceDate: "2026-06-03T00:00:00.000Z",
  treatment: "EXPENSE",
  allocationOrigin: "MANUAL",
  currency: "CFA",
  amountNative: "6000",
  amountUsd: "10",
  ...over,
});

function renderReports(options: RenderPageOptions = {}) {
  return renderPage(<CostCenterReports baseUrl={BASE} centers={centers} />, {
    role: "Admin",
    ...options,
    api: (api) => {
      api.get(`${BASE}/reports/summary`, summary());
      api.get(`${BASE}/reports/consolidated`, summary("group"));
      api.get(`${BASE}/automation/accounts`, expenseAccounts);
      api.get(`${BASE}/budgets`, {
        budgets: [{ id: 5, costCenterId: 1, month: "2026-06", amountUsd: "250", notes: "Old" }],
      });
      options.api?.(api);
    },
  });
}
const lastQuery = (page: ReturnType<typeof renderPage>, path: string) =>
  Object.fromEntries(page.api.callsTo("GET", path).at(-1)?.query ?? []);

describe("Reading the report", () => {
  it("shows the totals for this month and refreshes them", async () => {
    const page = renderReports();
    expect(await screen.findByText("Recognized expense in scope")).toBeInTheDocument();
    expect(screen.getByText("75.50")).toBeInTheDocument();
    expect(lastQuery(page, `${BASE}/reports/summary`)).toEqual({
      fromDate: "2026-06-01",
      toDate: "2026-06-30",
      treatment: "ALL",
    });
    await page.user.click(screen.getByRole("button", { name: /Refresh/ }));
    await waitFor(() => expect(page.api.callsTo("GET", `${BASE}/reports/summary`)).toHaveLength(2));
  });

  it("asks the server for the chosen center, treatment, account and dates", async () => {
    const page = renderReports();
    await screen.findByText("Recognized expense in scope");
    await pick(page, "Cost Center", "ADM — Office");
    await pick(page, "Cost Treatment", "Recognized expense only");
    await pick(page, "All Accounts", "Fuel");
    await waitFor(() =>
      expect(lastQuery(page, `${BASE}/reports/summary`)).toMatchObject({
        costCenterId: "1",
        treatment: "EXPENSE",
        accountId: "40",
      })
    );
    expect(await screen.findByText(/budget comparison is omitted/)).toBeInTheDocument();
    expect(screen.getByText(/Unallocated source spending cannot be attributed/)).toBeInTheDocument();
    const calls = page.api.callsTo("GET", `${BASE}/reports/summary`).length;
    fireEvent.change(screen.getByLabelText("To"), { target: { value: "2026-05-01" } });
    expect(await screen.findByText("Select a valid date range.")).toBeInTheDocument();
    expect(page.api.callsTo("GET", `${BASE}/reports/summary`)).toHaveLength(calls);
  });

  it("switches between the tables", async () => {
    const page = renderReports();
    expect(await screen.findByText("ADM — Office", { selector: "td, td *" })).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Departments" }));
    expect(await screen.findByText(/Head office/)).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "By Expense Account" }));
    expect(await screen.findByText("Fuel", { selector: "td, td *" })).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Monthly" }));
    expect(await screen.findByText("2026-06")).toBeInTheDocument();
  });

  it("reports a failed load", async () => {
    renderReports({ api: (api) => api.get(`${BASE}/reports/summary`, respond(400, { message: "Range too long" })) });
    expect(await screen.findByRole("alert")).toHaveTextContent("Cannot load report: Range too long");
  });

  it("combines the authorized companies without per-company filters or budgets", async () => {
    const page = renderReports();
    await screen.findByText("Monthly Budget (USD)");
    await pick(page, "Company Scope", /Authorized Companies/);
    expect(await screen.findByText(/Consolidated from 2 companies/)).toBeInTheDocument();
    expect(screen.queryByText("Monthly Budget (USD)")).not.toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Cost Center" })).toBeDisabled();
  });
});

describe("Source drill-down", () => {
  const drill = `${BASE}/reports/activity`;
  it("opens the voucher behind an amount and pages through the sources", async () => {
    const full = Array.from({ length: 50 }, (_, i) => source(i + 1, { voucherId: 900 + i, voucherNumber: `PV-${i}` }));
    const page = renderReports({
      api: (api) =>
        api.get(drill, ({ query }) => ({ activity: query.get("offset") === "0" ? full : [source(77, {})] })),
    });
    await page.user.click(await screen.findByRole("button", { name: "Source Drill-down" }));
    await screen.findByRole("button", { name: "PV-3" });
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
    await page.user.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByText("Allocation #77")).toBeInTheDocument();
    expect(lastQuery(page, drill)).toMatchObject({ limit: "50", offset: "50" });
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
    await page.user.click(screen.getByRole("button", { name: "Previous" }));
    await page.user.click(await screen.findByRole("button", { name: "PV-3" }));
    expect(page.path()).toBe("/voucher-detail/903");
  });

  it("opens the Factory day book entry in Factory", async () => {
    const page = renderReports({
      appMode: "factory",
      api: (api) => api.get(drill, { activity: [source(1, { factoryDaybookEntryId: 31 })] }),
    });
    await page.user.click(await screen.findByRole("button", { name: "Source Drill-down" }));
    await page.user.click(await screen.findByRole("button", { name: "Daybook #31" }));
    expect(page.path()).toBe("/factory/daybook?entryId=31");
  });

  it("says why the sources did not load", async () => {
    const page = renderReports({ api: (api) => api.get(drill, respond(400, { message: "No access" })) });
    await page.user.click(await screen.findByRole("button", { name: "Source Drill-down" }));
    expect(await screen.findByText(/No access/)).toBeInTheDocument();
  });
});

it("exports the table on screen and reports a failed export", async () => {
  const page = renderReports({
    api: (api) => api.get(`${BASE}/reports/export`, respond(500, { message: "Export busy" })),
  });
  await page.user.click(await screen.findByRole("button", { name: "Monthly" }));
  await page.user.click(screen.getByRole("button", { name: /csv/i }));
  expect(await screen.findByText("Export failed")).toBeInTheDocument();
  expect(lastQuery(page, `${BASE}/reports/export`)).toMatchObject({ format: "csv", view: "months" });
});

describe("Monthly budget", () => {
  const save = () => screen.getByRole("button", { name: "Save Monthly Budget" });

  it("starts from the saved budget and saves the change exactly", async () => {
    const page = renderReports({ api: (api) => api.put(`${BASE}/budgets/:id/:month`, { ok: true }) });
    await screen.findByText("Monthly Budget (USD)");
    expect(save()).toBeDisabled();
    await pick(page, "Cost Center", "ADM — Office", 1);
    expect(await screen.findByText(/Saved budget for this month: USD 250.00/)).toBeInTheDocument();
    const amount = screen.getByLabelText("Budget USD");
    await waitFor(() => expect(amount).toHaveValue("250"));
    await retype(page, amount, "12,5");
    expect(save()).toBeDisabled();
    await retype(page, amount, "310.25");
    await retype(page, screen.getByPlaceholderText("Budget notes (optional)"), " More fuel ");
    await retype(page, screen.getByLabelText("Reason"), "ab");
    expect(save()).toBeDisabled();
    await retype(page, screen.getByLabelText("Reason"), "Owner request");
    await page.user.click(save());
    expect(await screen.findByText("Budget saved")).toBeInTheDocument();
    expect(page.writes()).toEqual([
      {
        method: "PUT",
        path: `${BASE}/budgets/1/2026-06`,
        body: { amountUsd: "310.25", notes: "More fuel", reason: "Owner request" },
      },
    ]);
  });

  it("starts empty for another month and shows a refusal", async () => {
    const page = renderReports({
      api: (api) => {
        api.get(`${BASE}/budgets`, { budgets: [] });
        api.put(`${BASE}/budgets/:id/:month`, respond(400, { message: "Month is closed" }));
      },
    });
    await screen.findByText("Monthly Budget (USD)");
    await pick(page, "Cost Center", "TRN — Transport", 1);
    fireEvent.change(screen.getByLabelText("Budget Month"), { target: { value: "2026-01" } });
    await waitFor(() => expect(lastQuery(page, `${BASE}/budgets`)).toMatchObject({ fromDate: "2026-01-01" }));
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 20)));
    await retype(page, screen.getByLabelText("Budget USD"), "5");
    await page.user.click(save());
    expect(await screen.findByText("Month is closed")).toBeInTheDocument();
    expect(page.sent("PUT", `${BASE}/budgets/2/2026-01`)).toEqual([
      { amountUsd: "5", notes: null, reason: "Monthly cost center budget" },
    ]);
  });

  it("is not offered to other roles", async () => {
    renderReports({ role: "Accountant" });
    await screen.findByText("Recognized expense in scope");
    expect(screen.queryByText("Monthly Budget (USD)")).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "Company Scope" })).not.toBeInTheDocument();
  });
});

describe("Database readiness", () => {
  const readiness = (ready: boolean) => ({
    structuralReady: ready,
    tables: [
      { name: "cost_centers", exists: true, rlsEnabled: true, forceRls: true },
      { name: "cost_center_rules", exists: ready, rlsEnabled: true, forceRls: true },
    ],
    missingTriggers: ready ? [] : ["trg_guard"],
    missingFunctions: ready ? [] : ["fn_guard"],
    warning: "Read only check",
  });
  const show = (reply: object, role: RenderPageOptions["role"] = "Admin") =>
    renderPage(<CostCenterReleaseReadiness baseUrl={BASE} />, {
      role,
      api: (api) => api.get(`${BASE}/release-readiness`, reply),
    });

  it("lists what is missing", async () => {
    const page = show(readiness(false));
    const card = within(await screen.findByTestId("cost-center-release-readiness"));
    expect(await card.findByText("Migration prerequisites missing")).toBeInTheDocument();
    expect(card.getByText("Tables/RLS: cost_center_rules")).toBeInTheDocument();
    expect(card.getByText("Triggers: trg_guard")).toBeInTheDocument();
    expect(card.getByText("Functions: fn_guard")).toBeInTheDocument();
    await page.user.click(card.getByRole("button", { name: /Recheck/ }));
    await waitFor(() => expect(page.api.callsTo("GET", `${BASE}/release-readiness`)).toHaveLength(2));
  });

  it("stays out of the way when nothing is missing, and never guesses after a failure", async () => {
    const page = show(readiness(true));
    await waitFor(() => expect(page.api.callsTo("GET", `${BASE}/release-readiness`)).toHaveLength(1));
    expect(screen.queryByTestId("cost-center-release-readiness")).not.toBeInTheDocument();
    page.unmount();
    show(respond(400, { message: "x" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("do not assume the migrations are applied");
  });

  it("is hidden from other roles", () => {
    const page = show(readiness(true), "Accountant");
    expect(screen.queryByTestId("cost-center-release-readiness")).not.toBeInTheDocument();
    expect(page.api.callsTo("GET", `${BASE}/release-readiness`)).toHaveLength(0);
  });
});
