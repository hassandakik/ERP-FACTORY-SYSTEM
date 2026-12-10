/**
 * Mix Optimizer (Production Intel → Mix Optimizer): choose a target product,
 * a margin and the available materials, send them to the optimizer exactly as
 * entered, and read each suggested mix — sources, cost per bale, profit and
 * historical waste. Read-only users cannot run it; errors and an empty answer
 * are shown.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import FactoryMixOptimizer from "@/pages/factory/production-intel-hub/FactoryMixOptimizer";
import FactoryProductionIntelHub from "@/pages/factory/production-intel-hub/FactoryProductionIntelHub";
import { renderPage, respond, type RenderedPage, type RenderPageOptions } from "../../pageHarness";
import { FACTORY_AXE, choose } from "../invoices/factoryTestKit";

const OPTIMIZE = "/api/factory/mix/optimize";
// Outside the app shell's <main>, the hub's header and the tab page's header both count as banners.
const HUB_AXE = {
  disableRules: [...FACTORY_AXE.disableRules, "landmark-no-duplicate-banner", "landmark-unique"],
  reason: "hub and tab page headers render outside the app shell's main landmark",
};

const suggestions = [
  {
    sources: [
      { supplier: "Acme", kgRatio: 120.25 },
      { supplier: "Bolt", kgRatio: 80 },
    ],
    expectedCostPerBale: 45.5,
    expectedProfit: 1234.567,
    historicalWastePercent: 3.24,
  },
  {
    sources: [{ supplier: "Acme", kgRatio: 200 }],
    expectedCostPerBale: 50,
    expectedProfit: 900,
    historicalWastePercent: 5,
  },
];

function mount(options: Partial<RenderPageOptions> = {}): RenderedPage {
  const { api, ...rest } = options;
  return renderPage(<FactoryMixOptimizer />, {
    appMode: "factory",
    axe: FACTORY_AXE,
    ...rest,
    api: (fake) => {
      fake
        .get("/api/factory/bale-products", [
          { id: 5, name: "Cream Shirts" },
          { id: 6, name: "Jeans" },
        ])
        .get("/api/factory/suppliers", [
          { id: 1, name: "Acme" },
          { id: 2, name: "Bolt" },
        ])
        .post(OPTIMIZE, { suggestions });
      api?.(fake);
    },
  });
}

async function fill(page: RenderedPage) {
  await choose(page, await screen.findByRole("combobox", { name: "Target Product" }), "Cream Shirts");
  await page.user.clear(screen.getByLabelText("Desired Margin %"));
  await page.user.type(screen.getByLabelText("Desired Margin %"), "25");
  const first = screen.getByTestId("row-material-0");
  await choose(page, within(first).getByRole("combobox", { name: "Supplier" }), "Acme");
  await page.user.clear(within(first).getByLabelText("KG Available"));
  await page.user.type(within(first).getByLabelText("KG Available"), "500");
  await page.user.clear(within(first).getByLabelText("Cost per KG"));
  await page.user.type(within(first).getByLabelText("Cost per KG"), "1.5");

  await page.user.click(screen.getByRole("button", { name: "Add Material" }));
  const second = screen.getByTestId("row-material-1");
  await choose(page, within(second).getByRole("combobox", { name: "Supplier" }), "Bolt");
  await page.user.clear(within(second).getByLabelText("KG Available"));
  await page.user.type(within(second).getByLabelText("KG Available"), "300");
}

describe("Mix Optimizer", () => {
  it("sends the target, margin and materials exactly as entered and shows each suggestion", async () => {
    const page = mount();
    await fill(page);
    await page.user.click(screen.getByRole("button", { name: "Optimize" }));

    expect(await screen.findByText("Optimization Results")).toBeInTheDocument();
    expect(page.sent("POST", OPTIMIZE)).toEqual([
      {
        targetProduct: "5",
        desiredMargin: 25,
        materials: [
          { supplierId: "1", kgAvailable: 500, costPerKg: 1.5 },
          { supplierId: "2", kgAvailable: 300, costPerKg: 0 },
        ],
      },
    ]);
    const first = screen.getByTestId("card-suggestion-0");
    expect(within(first).getByText("Waste: 3.2%")).toBeInTheDocument();
    expect(screen.getByTestId("text-source-0-0").textContent).toBe("Acme120.3 KG");
    expect(screen.getByTestId("text-source-0-1").textContent).toBe("Bolt80.0 KG");
    expect(screen.getByTestId("text-cost-0").textContent).toBe("$45.50");
    expect(screen.getByTestId("text-profit-0").textContent).toBe("$1,234.57");
    expect(screen.getByTestId("text-profit-1").textContent).toBe("$900.00");
  });

  it("removes a material row but always keeps one", async () => {
    const page = mount();
    await screen.findByRole("combobox", { name: "Target Product" });
    expect(screen.getByRole("button", { name: "Remove" })).toBeDisabled();
    await page.user.click(screen.getByRole("button", { name: "Add Material" }));
    await page.user.type(within(screen.getByTestId("row-material-1")).getByLabelText("KG Available"), "7");
    await page.user.click(within(screen.getByTestId("row-material-0")).getByRole("button", { name: "Remove" }));
    expect(screen.queryByTestId("row-material-1")).not.toBeInTheDocument();
    expect(within(screen.getByTestId("row-material-0")).getByLabelText("KG Available")).toHaveValue("7");
  });

  it("cannot optimize before a target product is chosen", async () => {
    const page = mount();
    await screen.findByRole("combobox", { name: "Target Product" });
    expect(screen.getByRole("button", { name: "Optimize" })).toBeDisabled();
    expect(page.writes()).toEqual([]);
  });

  it("says when there is no history to suggest from", async () => {
    const page = mount({ api: (api) => api.post(OPTIMIZE, { suggestions: [] }) });
    await choose(page, await screen.findByRole("combobox", { name: "Target Product" }), "Jeans");
    await page.user.click(screen.getByRole("button", { name: "Optimize" }));
    expect(await screen.findByText("No historical data available")).toBeInTheDocument();
  });

  it("shows the server's error", async () => {
    const page = mount({ api: (api) => api.post(OPTIMIZE, respond(422, { message: "Not enough material" })) });
    await choose(page, await screen.findByRole("combobox", { name: "Target Product" }), "Jeans");
    await page.user.click(screen.getByRole("button", { name: "Optimize" }));
    expect(await screen.findByTestId("text-error")).toHaveTextContent("Not enough material");
  });

  it("keeps Optimize disabled for a read-only user, sending nothing", async () => {
    const page = mount({ role: "View Only" });
    await choose(page, await screen.findByRole("combobox", { name: "Target Product" }), "Jeans");
    expect(screen.getByRole("button", { name: "Optimize" })).toBeDisabled();
    expect(page.writes()).toEqual([]);
  });
});

describe("Production Intel hub", () => {
  it("opens the Mix Optimizer tab and hides sections the company hides", async () => {
    const page = renderPage(<FactoryProductionIntelHub />, {
      appMode: "factory",
      axe: HUB_AXE,
      factoryAccess: { companyId: 1, hasFactoryAccess: true, hiddenCostFields: ["hide_tab_production_intel_waste"] },
      api: (api) => api.get("/api/factory/bale-products", [{ id: 5, name: "Cream Shirts" }]),
    });
    const tabs = await screen.findByRole("tablist", { name: "Production intelligence sections" });
    expect(
      within(tabs)
        .getAllByRole("tab")
        .map((tab) => tab.textContent)
    ).toEqual(["Production Summary", "Mix Optimizer", "Container Tracking"]);
    await page.user.click(within(tabs).getByRole("tab", { name: "Mix Optimizer" }));
    expect(within(tabs).getByRole("tab", { name: "Mix Optimizer" })).toHaveAttribute("aria-selected", "true");
    expect(await screen.findByRole("heading", { name: "Mix Optimizer" })).toBeInTheDocument();
    expect(await screen.findByRole("combobox", { name: "Target Product" })).toBeInTheDocument();
  });

  it("shows the restricted state when every section is hidden", async () => {
    renderPage(<FactoryProductionIntelHub />, {
      appMode: "factory",
      axe: FACTORY_AXE,
      factoryAccess: {
        companyId: 1,
        hasFactoryAccess: true,
        hiddenCostFields: [
          "hide_tab_production_intel_summary",
          "hide_tab_production_intel_waste",
          "hide_tab_production_intel_mix",
          "hide_tab_production_intel_container_tracking",
        ],
      },
    });
    await waitFor(() => expect(screen.queryByRole("tablist")).not.toBeInTheDocument());
    expect(await screen.findByTestId("restricted-tabs-state")).toBeInTheDocument();
  });
});
