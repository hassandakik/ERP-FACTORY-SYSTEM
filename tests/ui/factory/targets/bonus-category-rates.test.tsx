/**
 * Production bonus category rates: each Production Targets category's USD
 * rate per extra bale as of a date, its version history, and saving a new rate
 * version from today (a positive rate when enabled). Read-only users only read.
 */
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProductionBonusCategoryRatesPanel } from "@/pages/factory/productiontargets/ProductionBonusCategoryRatesPanel";
import { renderPage, respond, type RenderedPage, type RenderPageOptions } from "../../pageHarness";
import { FACTORY_AXE, choose } from "../invoices/factoryTestKit";
import { pinClock } from "./productionTargetsPage";

const RATES = "/api/factory/production-target-bonuses/category-rates";
const KEY = "00000000-0000-4000-8000-000000000001";

const bags = {
  id: 1,
  categoryKey: "bags",
  categoryLabel: "Bags",
  effectiveFrom: "2026-11-01",
  enabled: true,
  ratePerExtraBale: "1.25",
};
const toys = {
  id: 2,
  categoryKey: "toys",
  categoryLabel: "Toys",
  effectiveFrom: "2026-10-01",
  enabled: false,
  ratePerExtraBale: "0",
};
const response = {
  currency: "USD",
  categories: [
    { categoryKey: "bags", categoryLabel: "Bags", effective: bags },
    { categoryKey: "shoes", categoryLabel: "Shoes", effective: null },
    { categoryKey: "toys", categoryLabel: "Toys", effective: toys },
  ],
  history: [bags, toys, { ...bags, id: 3, effectiveFrom: "2026-09-01", ratePerExtraBale: "1" }],
  historyTruncated: true,
  configuredForPayments: true,
};

beforeEach(() => {
  pinClock();
  vi.spyOn(crypto, "randomUUID").mockReturnValue(KEY);
});
afterEach(() => vi.useRealTimers());

function completeHistory(req: { query: URLSearchParams }, items: unknown[]) {
  return {
    companyId: Number(req.query.get("historyCompanyId")),
    snapshotToken: "bonus-history",
    offset: 0,
    total: items.length,
    items,
    nextOffset: null,
    metadata: null,
  };
}

function mount(options: Partial<RenderPageOptions> = {}): RenderedPage {
  const { api, ...rest } = options;
  return renderPage(<ProductionBonusCategoryRatesPanel initialDate="2026-11-18" />, {
    appMode: "factory",
    axe: FACTORY_AXE,
    ...rest,
    api: (fake) => {
      fake
        .get(RATES, (req) =>
          req.query.get("history") === "complete" ? completeHistory(req, response.history) : response
        )
        .post(RATES, { id: 9 });
      api?.(fake);
    },
  });
}

const cells = (label: string) =>
  within(screen.getByText(label, { selector: "td" }).closest("tr") as HTMLElement)
    .getAllByRole("cell")
    .map((cell) => cell.textContent);

describe("Production bonus category rates", () => {
  it("shows each category's rate as of the date, and its history", async () => {
    const page = mount();
    await screen.findByText("Bags", { selector: "td" });
    expect(page.api.callsTo("GET", RATES)[0].query.toString()).toBe("asOf=2026-11-18");
    expect(cells("Bags").slice(0, 4)).toEqual(["Bags", "$1.25", "2026-11-01", "Enabled"]);
    expect(cells("Shoes").slice(0, 4)).toEqual(["Shoes", "Not set", "—", "Unconfigured"]);
    expect(cells("Toys").slice(0, 4)).toEqual(["Toys", "$0", "2026-10-01", "Disabled"]);
    const history = screen.getByText("Rate change history");
    await page.user.click(history);
    expect(await screen.findByText("Rate change history (3)")).toBeInTheDocument();
    expect(screen.getByText("Bags · 2026-09-01")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Category bonus rates as of"), { target: { value: "2026-10-15" } });
    await waitFor(() =>
      expect(page.api.callsTo("GET", RATES).map((call) => call.query.get("asOf"))).toContain("2026-10-15")
    );
  });

  it("saves a new rate for a category from today", async () => {
    const page = mount();
    await page.user.click(await screen.findByRole("button", { name: "Edit rate for Bags" }));
    const dialog = await screen.findByRole("dialog", { name: "Category bonus rate" });
    const rate = within(dialog).getByLabelText("Category rate USD per extra bale");
    expect(rate).toHaveValue("1.25");
    await page.user.clear(rate);
    await page.user.type(rate, "1.75");
    await page.user.type(within(dialog).getByLabelText("Category rate note"), "New season");
    await page.user.click(within(dialog).getByRole("button", { name: "Save rate" }));

    await waitFor(() =>
      expect(page.sent("POST", RATES)).toEqual([
        {
          category: "Bags",
          effectiveFrom: "2026-11-18",
          enabled: true,
          ratePerExtraBale: "1.75",
          note: "New season",
          requestKey: KEY,
        },
      ])
    );
    expect(await screen.findByText("Category rate saved")).toBeInTheDocument();
  });

  it("needs a category and a positive rate while enabled, sending nothing otherwise", async () => {
    const page = mount();
    await page.user.click(await screen.findByRole("button", { name: "Add category rate" }));
    const dialog = await screen.findByRole("dialog", { name: "Category bonus rate" });
    const save = within(dialog).getByRole("button", { name: "Save rate" });
    await page.user.type(within(dialog).getByLabelText("Category rate USD per extra bale"), "0");
    expect(save).toBeDisabled();
    await choose(page, within(dialog).getByRole("combobox", { name: "Production Targets category" }), "Shoes");
    expect(save).toBeDisabled();
    // A disabled category may carry a zero rate.
    await page.user.click(within(dialog).getByRole("checkbox"));
    expect(save).toBeEnabled();
    await page.user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(page.writes()).toEqual([]);
  });

  it("reports a refused save", async () => {
    const page = mount({ api: (api) => api.post(RATES, respond(409, { message: "A newer version exists" })) });
    await page.user.click(await screen.findByRole("button", { name: "Edit rate for Bags" }));
    await page.user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Save rate" }));
    expect(await screen.findByText("A newer version exists")).toBeInTheDocument();
  });

  it("lets a read-only user read the rates but not change them", async () => {
    const page = mount({ role: "View Only" });
    await screen.findByText("Bags", { selector: "td" });
    expect(screen.queryByRole("button", { name: "Add category rate" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit rate for Bags" })).not.toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("shows the server's message when the rates fail", async () => {
    mount({ api: (api) => api.get(RATES, respond(500, { message: "Rates unavailable" })) });
    expect(await screen.findByText("Rates unavailable")).toBeInTheDocument();
  });

  it("searches the complete rate history and pages through it a hundred versions at a time", async () => {
    const versions = Array.from({ length: 150 }, (_, index) => ({
      ...bags,
      id: index + 1,
      effectiveFrom: `2025-${String((index % 12) + 1).padStart(2, "0")}-01`,
      note: index < 3 ? "Spring promotion" : undefined,
    }));
    const page = mount({
      api: (fake) =>
        fake.get(RATES, (req) => (req.query.get("history") === "complete" ? completeHistory(req, versions) : response)),
    });
    await screen.findByText("Bags", { selector: "td" });
    await page.user.click(screen.getByText("Rate change history"));
    expect(await screen.findByText("150 matches · Page 1 / 2")).toBeInTheDocument();
    const previous = screen.getByRole("button", { name: "Previous" });
    expect(previous).toBeDisabled();
    await page.user.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByText("150 matches · Page 2 / 2")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
    await page.user.click(previous);
    expect(screen.getByText("150 matches · Page 1 / 2")).toBeInTheDocument();

    await page.user.type(screen.getByLabelText("Search rate history"), "spring");
    expect(await screen.findByText("3 matches · Page 1 / 1")).toBeInTheDocument();
    expect(screen.getAllByText(/· Spring promotion$/)).toHaveLength(3);
    await page.user.clear(screen.getByLabelText("Search rate history"));
    await page.user.type(screen.getByLabelText("Search rate history"), "no such rate");
    expect(await screen.findByText("No matching rate versions.")).toBeInTheDocument();
  });

  it("reports a failed rate history load and retries it", async () => {
    let failHistory = true;
    const page = mount({
      api: (fake) =>
        fake.get(RATES, (req) => {
          if (req.query.get("history") !== "complete") return response;
          return failHistory
            ? respond(503, { message: "History unavailable" })
            : completeHistory(req, response.history);
        }),
    });
    await screen.findByText("Bags", { selector: "td" });
    await page.user.click(screen.getByText("Rate change history"));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("History unavailable");
    expect(screen.queryByLabelText("Search rate history")).not.toBeInTheDocument();
    failHistory = false;
    await page.user.click(within(alert).getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Rate change history (3)")).toBeInTheDocument();
    expect(screen.getByText("3 matches · Page 1 / 1")).toBeInTheDocument();
  });

  it("closes the rate editor with Escape without saving", async () => {
    const page = mount();
    await page.user.click(await screen.findByRole("button", { name: "Edit rate for Bags" }));
    await screen.findByRole("dialog", { name: "Category bonus rate" });
    await page.user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(page.writes()).toEqual([]);
  });
});
