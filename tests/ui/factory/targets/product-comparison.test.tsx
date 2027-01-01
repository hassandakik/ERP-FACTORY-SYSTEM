/**
 * Product Comparison (Factory Others → Product Comparison): pick products,
 * compare a day, month, year or custom range against the previous or next one,
 * and read one chart card per product plus the selected / comparison totals,
 * the difference and the % change; export the same numbers to Excel.
 */
import { defined } from "@shared/defined";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { exportOperationalWorkbook } from "@/lib/operationalExcelExport";
import ProductComparisonCharts from "@/pages/factory/productcomparison/ProductComparisonCharts";
import type { ReportData } from "@/pages/factory/productioncomparison/types";
import { renderPage, respond, type RenderedPage, type RenderPageOptions } from "../../pageHarness";
import { FACTORY_AXE } from "../invoices/factoryTestKit";
import { REPORT_URL } from "./productionComparisonFixtures";

vi.mock("@/lib/operationalExcelExport", () => ({ exportOperationalWorkbook: vi.fn(async () => []) }));

const catalog = [
  { id: 1, code: "HMD1001", articleCode: "HMD1001", name: "Cream Shirts", categoryId: 10, active: true },
  { id: 2, code: "HMD1205", articleCode: "hmd1205", name: "Grade2 Jeans", categoryId: 11, active: true },
  { id: 3, code: "OLD1", articleCode: "OLD1", name: "Old product", categoryId: 10, active: false },
];
const categories = [
  { id: 11, name: "Jeans" },
  { id: 10, name: "Shirts" },
];

function report(rows: Array<[string, number, number]>): ReportData {
  return {
    production: {
      totalBales: 0,
      totalWeightKg: 0,
      byProduct: rows.map(([articleCode, qty, kg]) => ({
        articleCode,
        productName: articleCode,
        categoryName: "",
        qty,
        totalWeightKg: kg,
      })),
    },
  };
}

const reports: Record<string, ReportData> = {
  "2026-11-20": report([
    ["HMD1001", 12, 540.5],
    ["HMD1205", 4, 200],
  ]),
  "2026-11-19": report([["HMD1001", 8, 400]]),
  "2026-11-21": report([
    ["HMD1001", 12, 540.5],
    ["HMD1205", 4, 200],
  ]),
};

function mount(api?: RenderPageOptions["api"]): RenderedPage {
  return renderPage(<ProductComparisonCharts />, {
    appMode: "factory",
    axe: FACTORY_AXE,
    api: (fake) => {
      fake.get("/api/factory/bale-products", catalog).get("/api/factory/categories", categories);
      fake.get(REPORT_URL, ({ query }) => reports[query.get("from") ?? ""] ?? report([]));
      api?.(fake);
    },
  });
}

async function pickProducts(page: RenderedPage, ...names: string[]) {
  await page.user.click(screen.getByTestId("product-comparison-products"));
  for (const name of names) await page.user.click(await screen.findByRole("option", { name }));
  await page.user.keyboard("{Escape}");
}

async function compareDay(page: RenderedPage, day: string) {
  await page.user.click(screen.getByTestId("product-comparison-period-day"));
  fireEvent.change(screen.getByTestId("product-comparison-anchor-day"), { target: { value: day } });
}

/** What a total card shows after its title: the figure, then the period or % change under it. */
function stat(label: string): string {
  const cards = screen.getAllByTestId(/^product-comparison-stat-/);
  const card = defined(
    cards.find((element) => within(element).queryByText(label)),
    `total card ${label}`
  );
  return defined(card.textContent, "card.textContent").slice(label.length);
}

function card(id: number): HTMLElement {
  return screen.getByTestId(`product-comparison-chart-${id}`);
}

const queries = (page: RenderedPage) => page.api.callsTo("GET", REPORT_URL).map((call) => call.query.toString());

describe("Product Comparison", () => {
  it("asks for nothing until a product is chosen, and offers only active products", async () => {
    const page = mount();
    expect(await screen.findByText("Choose products to compare")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("product-comparison-products"));
    const options = await screen.findAllByRole("option");
    expect(options.map((option) => option.textContent)).toEqual(["Cream Shirts", "Grade2 Jeans"]);
    expect(queries(page)).toEqual([]);
    await page.user.keyboard("{Escape}");
  });

  it("compares a day with the day before: totals, difference, % change and one card per product", async () => {
    const page = mount();
    await screen.findByText("Choose products to compare");
    await compareDay(page, "2026-11-20");
    await pickProducts(page, "Cream Shirts", "Grade2 Jeans");

    await waitFor(() => expect(stat("Selected total")).toBe("1620/11/2026"));
    expect(queries(page)).toEqual(
      expect.arrayContaining([
        "from=2026-11-20&to=2026-11-20&valuationMode=selling",
        "from=2026-11-19&to=2026-11-19&valuationMode=selling",
      ])
    );
    expect(stat("Selected products")).toBe("2");
    expect(stat("Comparison total")).toBe("819/11/2026");
    expect(stat("Difference")).toBe("+8+100.0%");

    expect(within(card(1)).getByRole("heading").textContent).toBe("Cream Shirts");
    expect(
      defined(card(1).querySelector('[data-testid="product-comparison-chart-footer"]'), "...(1).chart-footer")
        .textContent
    ).toBe("Difference+4Change+50.0%");
    // Jeans made nothing the day before: no % change can be computed.
    expect(
      defined(card(2).querySelector('[data-testid="product-comparison-chart-footer"]'), "...(2).chart-footer")
        .textContent
    ).toBe("Difference+4ChangeN/A");

    await page.user.click(screen.getByTestId("product-comparison-metric-weight"));
    expect(stat("Selected total")).toBe("740.5 kg20/11/2026");
    expect(stat("Difference")).toBe("+340.5 kg+85.1%");
    expect(
      defined(card(1).querySelector('[data-testid="product-comparison-chart-footer"]'), "...(1).chart-footer")
        .textContent
    ).toBe("Difference+140.5 kgChange+35.1%");
    expect(page.writes()).toEqual([]);
  });

  it("compares with the next day, a month and a year", async () => {
    const page = mount();
    await screen.findByText("Choose products to compare");
    await compareDay(page, "2026-11-20");
    await pickProducts(page, "Cream Shirts");
    await page.user.click(screen.getByTestId("product-comparison-direction-next"));
    await waitFor(() => expect(queries(page)).toContain("from=2026-11-21&to=2026-11-21&valuationMode=selling"));
    await waitFor(() => expect(stat("Difference")).toBe("00.0%"));
    expect(stat("Comparison total")).toBe("1221/11/2026");

    await page.user.click(screen.getByTestId("product-comparison-direction-previous"));
    await page.user.click(screen.getByTestId("product-comparison-period-month"));
    fireEvent.change(screen.getByTestId("product-comparison-anchor-month"), { target: { value: "2026-02" } });
    await waitFor(() => expect(queries(page)).toContain("from=2026-01-01&to=2026-01-31&valuationMode=selling"));
    expect(queries(page)).toContain("from=2026-02-01&to=2026-02-28&valuationMode=selling");
    expect(
      defined(screen.getByText("Selected period").nextElementSibling, "...'Selected period').nextElementSibling")
        .textContent
    ).toBe("February 2026");
    expect(
      defined(screen.getByText("Comparison period").nextElementSibling, "...omparison period').nextElementSibling")
        .textContent
    ).toBe("January 2026");

    await page.user.click(screen.getByTestId("product-comparison-period-year"));
    fireEvent.change(screen.getByTestId("product-comparison-anchor-year"), { target: { value: "2024" } });
    await waitFor(() => expect(queries(page)).toContain("from=2023-01-01&to=2023-12-31&valuationMode=selling"));
    // Nothing was produced in either year.
    expect(await screen.findByText("No production in either period")).toBeInTheDocument();
    expect(stat("Selected total")).toBe("02024");
  });

  it("blocks a custom range whose From is after its To, sending nothing for it", async () => {
    const page = mount();
    await screen.findByText("Choose products to compare");
    await pickProducts(page, "Cream Shirts");
    await page.user.click(screen.getByTestId("product-comparison-period-custom"));
    const periodA = screen.getByText("Period A").parentElement as HTMLElement;
    fireEvent.change(within(periodA).getByLabelText("From"), { target: { value: "2026-11-25" } });
    fireEvent.change(within(periodA).getByLabelText("To"), { target: { value: "2026-11-20" } });
    expect(await screen.findByText("The From date must be on or before the To date.")).toBeInTheDocument();
    expect(queries(page)).not.toContain("from=2026-11-25&to=2026-11-20&valuationMode=selling");

    fireEvent.change(within(periodA).getByLabelText("To"), { target: { value: "2026-11-25" } });
    const periodB = screen.getByText("Period B").parentElement as HTMLElement;
    fireEvent.change(within(periodB).getByLabelText("To"), { target: { value: "2026-11-21" } });
    fireEvent.change(within(periodB).getByLabelText("From"), { target: { value: "2026-11-19" } });
    await waitFor(() => expect(queries(page)).toContain("from=2026-11-25&to=2026-11-25&valuationMode=selling"));
    expect(queries(page)).toContain("from=2026-11-19&to=2026-11-21&valuationMode=selling");
    expect(screen.queryByText("The From date must be on or before the To date.")).not.toBeInTheDocument();
  });

  it("narrows the product list by category and grade, and removes chosen products", async () => {
    const page = mount();
    await screen.findByText("Choose products to compare");
    await page.user.click(screen.getByTestId("product-comparison-categories"));
    await page.user.click(await screen.findByRole("option", { name: "Jeans" }));
    await page.user.keyboard("{Escape}");
    await page.user.click(screen.getByTestId("product-comparison-products"));
    expect((await screen.findAllByRole("option")).map((o) => o.textContent)).toEqual(["Grade2 Jeans"]);
    await page.user.keyboard("{Escape}");
    await page.user.click(screen.getByRole("button", { name: "Clear" }));

    await page.user.click(screen.getByTestId("product-comparison-grades"));
    expect((await screen.findAllByRole("option")).map((o) => o.textContent)).toEqual(["#2", "CREAM"]);
    await page.user.click(screen.getByRole("option", { name: "CREAM" }));
    await page.user.keyboard("{Escape}");
    await pickProducts(page, "Cream Shirts");
    await page.user.click(screen.getByRole("button", { name: "Clear Cream Shirts" }));
    expect(await screen.findByText("Choose products to compare")).toBeInTheDocument();
  });

  it("shows the server's message when the report fails", async () => {
    const page = mount((api) => api.get(REPORT_URL, respond(500, { message: "Report offline" })));
    await screen.findByText("Choose products to compare");
    await pickProducts(page, "Cream Shirts");
    expect(await screen.findByText("Failed to load production comparison data.")).toBeInTheDocument();
    expect(screen.getByText("Report offline")).toBeInTheDocument();
    expect(screen.queryByTestId("product-comparison-chart-1")).not.toBeInTheDocument();
  });

  it("exports each chosen product's selected, compared, difference and change to Excel", async () => {
    const page = mount();
    await screen.findByText("Choose products to compare");
    await compareDay(page, "2026-11-20");
    await pickProducts(page, "Cream Shirts", "Grade2 Jeans");
    await waitFor(() => expect(stat("Selected total")).toBe("1620/11/2026"));
    await page.user.click(screen.getByRole("button", { name: "Export" }));
    await page.user.click(await screen.findByRole("menuitem", { name: "Export Excel" }));
    await waitFor(() => expect(exportOperationalWorkbook).toHaveBeenCalledTimes(1));
    const [{ title, sheets }] = vi.mocked(exportOperationalWorkbook).mock.calls[0];
    expect(title).toBe("Product Comparison Bales");
    expect(sheets[0].columns.map((column) => column.header)).toEqual([
      "Products",
      "Selected: 20/11/2026",
      "Compared: 19/11/2026",
      "Difference",
      "Change %",
    ]);
    expect(sheets[0].rows.map((row) => Object.values(row))).toEqual([
      ["Cream Shirts", 12, 8, 4, 50],
      ["Grade2 Jeans", 4, 0, 4, null],
    ]);
    expect(Object.values(sheets[0].footer ?? {})).toEqual(["Selected total", 16, 8, 8, 100]);
  });
});
