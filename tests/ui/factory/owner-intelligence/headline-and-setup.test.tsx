/** What a report opens with, its tables in tabs, and choosing the factory's expenses. */
import { describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { DEFAULT_INTELLIGENCE_CONFIG } from "@shared/factoryIntelligence/config";
import { normalizeSwitches } from "@shared/factoryIntelligence/features";
import type { IntelligenceReport } from "@shared/factoryIntelligence/report";
import { respond } from "../../pageHarness";
import { asked, itemsTable, kpi, lastWrite, openFeature, press, reportOf, SUITE } from "./intelligenceWorld";

const other = { ...itemsTable, id: "categories", title: "By category" };
const report = (changes: Partial<IntelligenceReport> = {}) =>
  reportOf("break-even", {
    headline: {
      tone: "warn",
      label: "Break-even",
      value: 1000,
      kind: "kg",
      text: "250 KG still to make.",
      progress: { label: "Break-even goal", value: 750, goal: 1000, kind: "kg" },
    },
    kpis: [kpi("a", "First", { primary: true }), kpi("b", "Second", { source: "estimated" })],
    tables: [itemsTable, other],
    point: { fixedCost: 1, valuePerKg: 2, variablePerKg: 1, actualKg: 1, kgPerBale: 45 },
    ...changes,
  });
const scenarios = `${SUITE}/break-even/scenarios`;

describe("the top of a report", () => {
  it("says the main figure first, with the way still to go", async () => {
    openFeature("break-even", { report: report(), api: (api) => api.get(scenarios, []) });
    const headline = await screen.findByTestId("report-headline");
    expect(headline).toHaveTextContent("1,000.00KG");
    expect(headline).toHaveTextContent("250 KG still to make.");
    expect(within(headline).getByRole("progressbar", { name: "Break-even goal" })).toHaveAttribute(
      "aria-valuenow",
      "75"
    );
    expect(screen.getByTestId("kpi-b")).toHaveTextContent("Estimated");
  });

  it("ranks names beside bars and says which breakdowns are not recorded", async () => {
    openFeature("owner-dashboard", {
      report: reportOf("owner-dashboard", {
        alerts: [],
        notRecorded: ["grade", "department"],
        charts: [
          {
            id: "category",
            title: "By category",
            type: "rank",
            kind: "kg",
            labelKey: "label",
            series: [{ key: "kg", label: "KG" }],
            rows: [
              { key: "s", label: "Shirts", kg: 300 },
              { key: "t", label: "Trousers", kg: 100 },
            ],
          },
        ],
      }),
    });
    const list = await screen.findByRole("list", { name: "By category" });
    expect(
      within(list)
        .getAllByRole("listitem")
        .map((item) => item.textContent)
    ).toEqual(["Shirts300.00", "Trousers100.00"]);
    expect(screen.getByTestId("not-recorded")).toHaveTextContent("grade, department");
  });
});

describe("tables in tabs", () => {
  it("shows one table at a time and opens the rest of a long one on request", async () => {
    const rows = Array.from({ length: 20 }, (_, index) => ({ ...itemsTable.rows[0], key: `K${index}` }));
    const page = openFeature("stock-aging", {
      report: reportOf("stock-aging", { tables: [{ ...itemsTable, rows }, other] }),
    });
    const table = await screen.findByTestId("table-items");
    expect(within(table).getByText("K9")).toBeInTheDocument();
    expect(within(table).queryByText("K10")).not.toBeInTheDocument();
    await press(page, "Show all 20");
    expect(within(screen.getByTestId("table-items")).getByText("K19")).toBeInTheDocument();
    await press(page, "Show fewer");
    expect(within(screen.getByTestId("table-items")).queryByText("K19")).not.toBeInTheDocument();
    await page.user.click(screen.getByTestId("tab-categories"));
    expect(await screen.findByTestId("table-categories")).toBeVisible();
    expect(screen.queryByTestId("table-items")).not.toBeInTheDocument();
  });
});

describe("choosing the factory's expenses", () => {
  const account = (accountId: number, name: string, choice: string, monthly: number) => ({
    accountId,
    name,
    choice,
    monthly,
    kind: "other_direct",
    behaviour: "fixed",
    reason: `About ${name}`,
  });
  const accounts = [
    account(1, "Maintenance", "suggested", 1000),
    account(2, "Shop rent", "check", 400),
    account(3, "Freight", "excluded", 9000),
  ];
  const settings = { switches: normalizeSwitches({}), config: DEFAULT_INTELLIGENCE_CONFIG, revision: 4 };
  const open = (options: Parameters<typeof openFeature>[1] = {}, expenses: unknown = accounts, saved = 200) =>
    openFeature("break-even", {
      report: report({ setup: "expenses" }),
      ...options,
      api: (api) => {
        api.get(scenarios, []);
        api.get(`${SUITE}/settings`, settings);
        api.get(`${SUITE}/settings/options`, () => (expenses ? { expenses } : respond(500, { message: "Down" })));
        api.put(`${SUITE}/settings`, () => respond(saved, saved === 200 ? settings : { message: "Changed meanwhile" }));
      },
    });

  it("saves the ticked accounts as their recent average and calculates again", async () => {
    const page = open();
    await press(page, "Choose expenses");
    const sheet = await screen.findByTestId("expense-setup");
    expect(await within(sheet).findByText("Chosen: $1,000.00 per month")).toBeVisible();
    expect(within(sheet).getAllByRole("checkbox")).toHaveLength(2);
    await page.user.click(within(sheet).getByRole("checkbox", { name: /Maintenance/ }));
    expect(within(sheet).getByTestId("button-save-expenses")).toBeDisabled();
    await page.user.click(within(sheet).getByRole("checkbox", { name: /Shop rent/ }));
    const before = asked(page, "break-even/report").length;
    await page.user.click(within(sheet).getByTestId("button-save-expenses"));
    expect(await lastWrite(page, "PUT", "settings")).toMatchObject({
      expectedRevision: 4,
      action: "save",
      config: {
        expenses: {
          allocation: "recent_average",
          rules: [{ accountId: 2, kind: "other_direct", behaviour: "fixed", variablePercent: 50 }],
        },
      },
    });
    await waitFor(() => expect(screen.queryByTestId("expense-setup")).not.toBeInTheDocument());
    await waitFor(() => expect(asked(page, "break-even/report").length).toBeGreaterThan(before));
  });

  it("keeps the choice open when it cannot be saved", async () => {
    const page = open({}, accounts, 409);
    await press(page, "Choose expenses");
    await page.user.click(await screen.findByTestId("button-save-expenses"));
    expect(await screen.findByText(/Changed meanwhile/)).toBeInTheDocument();
    expect(screen.getByTestId("expense-setup")).toBeVisible();
  });

  it("says when there is nothing to choose, or the accounts cannot be read", async () => {
    const page = open({}, []);
    await press(page, "Choose expenses");
    expect(await screen.findByText("No expense account has a posting in the last 90 days.")).toBeVisible();
    page.unmount();
    await press(open({}, null), "Choose expenses");
    expect(await screen.findByRole("button", { name: "Try again" })).toBeVisible();
  });

  it("tells an employee, without offering the settings", async () => {
    open({ role: "Employee" });
    expect(await screen.findByTestId("expense-setup-card")).toBeVisible();
    expect(screen.queryByTestId("button-setup-expenses")).not.toBeInTheDocument();
  });
});
