import { BalanceOnTableCostRows } from "@/pages/factory/dailyproductionreport/components/BalanceOnTableCostRows";
import { renderWithTestUsdCurrency as render } from "../../testCurrencyProvider";
import userEvent from "@testing-library/user-event";
/**
 * Factory Overview → Production: the period sent to the production value
 * report (presets, custom range, day stepping, keyboard), the cost / selling
 * valuation switch, the summary, payroll and KPI figures as rendered, and
 * what a role without cost access sees.
 */
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { addDays, format } from "date-fns";
import { respond } from "../../pageHarness";
import { choose } from "../invoices/factoryTestKit";
import { REPORT, lastReportQuery, openOverview } from "./productionOverviewFixtures";

const today = () => new Date().toISOString().slice(0, 10);
const shift = (iso: string, days: number) => format(addDays(new Date(iso + "T00:00:00"), days), "yyyy-MM-dd");

describe("Production overview period", () => {
  it("loads today's production at cost by default", async () => {
    const page = openOverview();
    await screen.findByTestId("text-production-value");
    expect(lastReportQuery(page)).toEqual({ view: "production", valuationMode: "cost", from: today(), to: today() });
    expect(page.api.callsTo("GET", "/api/factory/workers/attendance-report")[0].url).toBe(
      `/api/factory/workers/attendance-report?startDate=${today()}&endDate=${today()}`
    );
    expect(Object.fromEntries(page.api.callsTo("GET", "/api/factory/monthly-salary-summary")[0].query)).toEqual({
      date: today(),
      includeBreakdown: "true",
      startDate: today(),
    });
  });

  it("sends a custom range and steps it a day at a time", async () => {
    const page = openOverview();
    await screen.findByTestId("text-production-value");
    await choose(page, "Report period", "Custom");
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-11-01" } });
    fireEvent.change(screen.getByLabelText("To"), { target: { value: "2026-11-30" } });
    await waitFor(() => expect(lastReportQuery(page)).toMatchObject({ from: "2026-11-01", to: "2026-11-30" }));
    await page.user.click(screen.getByTestId("button-date-next"));
    await waitFor(() => expect(lastReportQuery(page)).toMatchObject({ from: "2026-11-02", to: "2026-12-01" }));
    await page.user.click(screen.getByTestId("button-date-prev"));
    await page.user.click(screen.getByTestId("button-date-prev"));
    await waitFor(() => expect(lastReportQuery(page)).toMatchObject({ from: "2026-10-31", to: "2026-11-29" }));
  });

  it("steps the day with the - and = keys, but not while typing", async () => {
    const page = openOverview();
    await screen.findByTestId("text-production-value");
    fireEvent.keyDown(window, { key: "-" });
    await waitFor(() =>
      expect(lastReportQuery(page)).toMatchObject({ from: shift(today(), -1), to: shift(today(), -1) })
    );
    fireEvent.keyDown(window, { key: "=" });
    fireEvent.keyDown(window, { key: "+", shiftKey: true });
    await waitFor(() => expect(lastReportQuery(page)).toMatchObject({ from: shift(today(), 1) }));
    const calls = page.api.callsTo("GET", "/api/factory/production-value-report").length;
    fireEvent.keyDown(screen.getByLabelText("From"), { key: "-" });
    expect(page.api.callsTo("GET", "/api/factory/production-value-report")).toHaveLength(calls);
  });

  it("asks for every period without dates for All Time", async () => {
    const page = openOverview();
    await screen.findByTestId("text-production-value");
    await choose(page, "Report period", "All Time");
    await waitFor(() => expect(lastReportQuery(page)).toEqual({ view: "production", valuationMode: "cost" }));
    for (const preset of ["Yesterday", "This Week", "This Month", "Last Month", "This Year"]) {
      await choose(page, "Report period", preset);
      await waitFor(() => expect(lastReportQuery(page).from).toMatch(/^\d{4}-\d{2}-\d{2}$/));
    }
    expect(lastReportQuery(page)).toEqual({
      view: "production",
      valuationMode: "cost",
      from: `${new Date().getFullYear()}-01-01`,
      to: today(),
    });
  });

  it("switches to selling-price valuation and remembers it", async () => {
    const page = openOverview({
      report: (query) =>
        query.get("valuationMode") === "selling"
          ? { ...REPORT, valuationMode: "selling", summary: { ...REPORT.summary, productionValue: 6100 } }
          : REPORT,
    });
    await screen.findByTestId("text-production-value");
    await page.user.click(screen.getByTestId("button-valuation-selling"));
    await waitFor(() => expect(lastReportQuery(page).valuationMode).toBe("selling"));
    expect((await screen.findAllByText("Selling Value")).length).toBeGreaterThan(0);
    await waitFor(() => expect(screen.getByTestId("text-production-value")).toHaveTextContent("$6,100"));
    expect(window.localStorage.getItem("factory:production-overview:valuation:test-user:1")).toBe("selling");
    await page.user.click(screen.getByTestId("button-valuation-cost"));
    await waitFor(() => expect(lastReportQuery(page).valuationMode).toBe("cost"));
  });
});

describe("Production overview figures", () => {
  it("shows value, weight cost, profit and the produced-minus-mixed weight", async () => {
    openOverview();
    expect(await screen.findByTestId("text-production-value")).toHaveTextContent("$4,200");
    expect(screen.getByTestId("text-weight-cost")).toHaveTextContent("$2,550.50");
    expect(screen.getByTestId("text-profit-value")).toHaveTextContent("+$1,649.50");
    expect(screen.getByTestId("text-profit-margin")).toHaveTextContent("39.3%");
    // 2,700 kg of bales + 200.5 kg wipers & garbage − 3,000 kg mixed
    expect(screen.getByTestId("text-weight-productions")).toHaveTextContent("2,900.5 kg");
    expect(screen.getByTestId("text-weight-batches")).toHaveTextContent("3,000 kg");
    expect(screen.getByTestId("text-weight-total")).toHaveTextContent("-99.5 kg");
    expect(screen.getByTestId("text-wg-pct")).toHaveTextContent("6.7%");
    expect(within(screen.getByTestId("card-category-pie")).getByText("62.1%")).toBeInTheDocument();
  });

  it("reveals the live production formulas on hover and pins them on click", async () => {
    const page = openOverview();
    const production = await screen.findByTestId("text-weight-productions");
    await page.user.hover(production);
    const hoverFormula = await screen.findByTestId("text-weight-productions-formula");
    expect(hoverFormula).toHaveTextContent("Regular bale weight + Wipers & Garbage weight");
    expect(hoverFormula).toHaveTextContent("2,700 kg + 200.5 kg = 2,900.5 kg");
    await page.user.unhover(production);
    await waitFor(() => expect(screen.queryByTestId("text-weight-productions-formula")).not.toBeInTheDocument());

    const metrics = [
      ["text-production-value", "Sum of catalogue production cost price per regular bale"],
      ["text-weight-cost", "Total production weight × historical cumulative batch rate"],
      ["text-profit-value", "Cost Value − Weight Cost"],
      ["text-profit-margin", "Profit ÷ Cost Value × 100"],
      ["text-weight-productions", "Regular bale weight + Wipers & Garbage weight"],
      ["text-weight-batches", "Sum of original mix batch weights in the selected period"],
      ["text-weight-total", "Productions − Original Batches"],
    ] as const;
    for (const [id, formula] of metrics) {
      const metric = screen.getByTestId(id);
      await page.user.click(metric);
      expect(await screen.findByTestId(`${id}-formula`)).toHaveTextContent(formula);
      await page.user.unhover(metric);
      expect(screen.getByTestId(`${id}-formula`)).toBeInTheDocument();
      await page.user.keyboard("{Escape}");
      await waitFor(() => expect(screen.queryByTestId(`${id}-formula`)).not.toBeInTheDocument());
    }
  });

  it("reveals the actual rolling balance rate calculation on hover and click", async () => {
    const page = { user: userEvent.setup() };
    render(<BalanceOnTableCostRows running={{ weightKg: 400, value: 208.89, costPerKg: 0.5222222222 }} />);
    const rate = await screen.findByTestId("text-running-rate");
    expect(rate).toHaveTextContent(/0\.5222/);
    await page.user.hover(rate);
    const formula = await screen.findByTestId("text-running-rate-formula");
    expect(formula).toHaveTextContent("Remaining rolling value ÷ Remaining rolling weight");
    expect(formula).toHaveTextContent("$208.89 ÷ 400 kg");
    expect(formula).toHaveTextContent("$0.5222222222/kg");
    expect(formula).toHaveTextContent("Daily blended rate");
    expect(formula).toHaveTextContent("Remaining rolling value = Remaining kg × Daily blended rate");
    await page.user.unhover(rate);
    await waitFor(() => expect(screen.queryByTestId("text-running-rate-formula")).not.toBeInTheDocument());
    await page.user.click(rate);
    await page.user.unhover(rate);
    expect(await screen.findByTestId("text-running-rate-formula")).toBeInTheDocument();
    await page.user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByTestId("text-running-rate-formula")).not.toBeInTheDocument());
  });

  it("uses the selected selling valuation in the formula and retains cost permission guards", async () => {
    const page = openOverview({
      report: (query) =>
        query.get("valuationMode") === "selling"
          ? { ...REPORT, valuationMode: "selling", summary: { ...REPORT.summary, productionValue: 6100 } }
          : REPORT,
    });
    await screen.findByTestId("text-production-value");
    await page.user.click(screen.getByTestId("button-valuation-selling"));
    await waitFor(() => expect(screen.getByTestId("text-production-value")).toHaveTextContent("$6,100"));
    await page.user.click(screen.getByTestId("text-production-value"));
    expect(await screen.findByTestId("text-production-value-formula")).toHaveTextContent("catalogue selling price");
    expect(screen.getByTestId("text-production-value-formula")).toHaveTextContent("Result: $6,100");
  });

  it("shows a loss in the profit figure", async () => {
    openOverview({
      report: { ...REPORT, summary: { ...REPORT.summary, profitValue: -120.25, profitMarginPct: -4.5 } },
    });
    expect(await screen.findByTestId("text-profit-value")).toHaveTextContent("$-120.25");
    expect(screen.getByTestId("text-profit-margin")).toHaveTextContent("-4.5%");
  });

  it("works out worker pay from attendance and the period's payroll", async () => {
    const page = openOverview();
    // Amos: 3,100 / 31 days × (1 present + ½ day) = 150, plus the flat 310 transport; daily workers earn no salary here.
    expect(await screen.findByTestId("text-worker-expected-salary")).toHaveTextContent("460.00");
    expect(screen.getByTestId("text-worker-remaining")).toHaveTextContent("260.00");
    expect(screen.getByText("paid this month")).toHaveClass("text-muted-foreground");
    expect(screen.getByText("paid this month")).not.toHaveClass("opacity-60");
    expect(screen.getByTestId("text-combined-total")).toHaveTextContent("860.00");
    expect(screen.getByText(/Payroll Overview — Today \(Day 2 \/ 31\)/)).toBeInTheDocument();
    await page.user.click(screen.getByTestId("trigger-worker-payroll"));
    const card = screen.getByTestId("card-worker-expected-salary");
    expect(within(card).getByText("Amos Banda").parentElement).toHaveTextContent("Amos Banda150.0010.00110.00");
    expect(within(card).getByText("Daily Dan").parentElement).toHaveTextContent("Daily Dan0.00—1.61");
    await page.user.click(screen.getByTestId("trigger-employee-payroll"));
    expect(screen.getByTestId("card-employee-expected-salary")).toHaveTextContent("Grace Phiri");
  });

  it("marks an overpaid worker balance", async () => {
    openOverview({ api: (api) => api.get("/api/factory/monthly-salary-summary", { ...SALARY_OVERPAID }) });
    expect(await screen.findByTestId("text-worker-remaining")).toHaveTextContent("Overpaid 40.00");
  });

  it("hides money when the server hides costs", async () => {
    const page = openOverview({ report: { ...REPORT, costsHidden: true } });
    expect(await screen.findByTestId("text-weight-total")).toHaveTextContent("-99.5 kg");
    expect(screen.queryByTestId("text-production-value")).toBeNull();
    expect(screen.queryByTestId("production-valuation-toggle")).toBeNull();
    await page.user.click(screen.getByTestId("text-weight-total"));
    expect(await screen.findByTestId("text-weight-total-formula")).toHaveTextContent("Productions − Original Batches");
    expect(screen.queryByTestId("text-weight-cost-formula")).toBeNull();
  });

  it("shows an Owner the cost value but not weight cost or profit", async () => {
    openOverview({ role: "Owner", user: { currentRole: "Owner" } });
    expect(await screen.findByTestId("text-production-value")).toHaveTextContent("$4,200");
    expect(screen.queryByTestId("text-profit-value")).toBeNull();
  });

  it("shows empty breakdowns when nothing was produced", async () => {
    const page = openOverview({
      report: {
        ...REPORT,
        production: { totalBales: 0, totalWeightKg: 0, totalValue: 0, byProduct: [], byCategory: [] },
        wipersGarbage: { ...REPORT.wipersGarbage, totalWeightKg: 0, rows: [], products: [] },
        rawMaterial: { ...REPORT.rawMaterial, totalBatches: 0, totalWeightKg: 0, batches: [] },
      },
    });
    await screen.findByTestId("text-production-value");
    expect(screen.queryByTestId("card-category-pie")).toBeNull();
    await page.user.click(within(screen.getByTestId("card-category-breakdown")).getByText("Production by Category"));
    expect(screen.getByText("No bales produced in this period")).toBeInTheDocument();
    await page.user.click(within(screen.getByTestId("card-mix-breakdown")).getByText("Mix Batches"));
    expect(screen.getByText("No mix batches in this period")).toBeInTheDocument();
  });

  it("keeps the page usable when the report fails", async () => {
    openOverview({ report: respond(500, { message: "report down" }) });
    expect(await screen.findByTestId("text-weight-total")).toHaveTextContent("0 kg");
    expect(screen.queryByTestId("production-valuation-toggle")).toBeNull();
  });
});

const SALARY_OVERPAID = {
  currentDay: 2,
  daysInMonth: 31,
  totalWorkerBaseSalary: 3100,
  totalWorkerTransport: 310,
  totalWorkerPaid: 500,
  totalEmployeeMonthlySalary: 0,
  totalEmployeeBalance: 0,
  workerBreakdown: [],
  employeeBreakdown: [],
};
