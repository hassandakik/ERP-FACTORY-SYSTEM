/** Factory net position accounts: ledger links, shared groups and order, insurance, payroll and hidden rows. */
import { describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import FactoryNetPositionDetails from "@/pages/factory/factorynetposition/FactoryNetPositionDetails";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";

const URL = "/api/factory/net-position";
const PAYROLL = `${URL}/payroll-breakdown`;
const LAYOUT = "/api/factory/account-display-layout";
const account = (id: number | undefined, name: string, value: number, extra: object = {}) => ({
  id,
  name,
  code: `C${id}`,
  value,
  category: "Cash",
  ...extra,
});
const ASSETS = [
  account(1, "Main Cash", 100),
  account(2, "Till", 50),
  account(3, "Agent", 200, { fxWalletCurrentUsd: 210 }),
  account(4, "Insurance - Truck", 30),
  account(undefined, "Insurance – Hall", 20),
  account(undefined, "FX gain", 5, { code: "FX_UNREALIZED_GAIN" }),
  account(undefined, "Stock in Hand", 500, { category: "" }),
];
const DEBTS = [
  account(undefined, "Payroll Payable", 70, { code: "EMPLOYEE_PAYROLL_PAYABLE", category: "Payroll" }),
  account(9, "Mill", 40, { category: "Suppliers" }),
  account(undefined, "FX loss", 3, { code: "FX_UNREALIZED_LOSS" }),
];
const report = (extra: object = {}) => ({
  companyId: 1,
  asOf: "2026-12-04",
  businessToday: "2026-12-04",
  historyCompleteness: "current",
  forUsTotal: 905,
  onUsTotal: 113,
  netPosition: 792,
  netPositionLabel: "In Profit",
  forUs: { total: 905, breakdown: [], accounts: ASSETS },
  onUs: { total: 113, breakdown: [], accounts: DEBTS },
  ...extra,
});
const employee = (id: number, name: string, balance: number) => ({ id, name, code: `E${id}`, balance });
const breakdown = (extra: object = {}) => ({
  companyId: 1,
  asOf: "2026-12-04",
  employees: [employee(1, "Rana", 30), employee(2, "Sami", 40)],
  ...extra,
});
const open = (options: RenderPageOptions = {}) =>
  renderPage(<FactoryNetPositionDetails />, {
    appMode: "factory",
    company: { companyType: "factory" },
    ...options,
    api: (api) => {
      api.get(URL, report()).get(PAYROLL, breakdown()).get(LAYOUT, { nodes: [] }).get("/api/user-preferences", {});
      options.api?.(api);
    },
  });
const custom = () => within(screen.getByTestId("card-custom-net-position"));
const subtotals = () =>
  custom()
    .getAllByText("Visible subtotal")
    .map((label) => label.nextSibling?.textContent);

describe("Factory net position accounts", () => {
  it("opens ledgers in a new tab and folds groups away", async () => {
    const opened = vi.spyOn(window, "open").mockReturnValue(null);
    const page = open();
    const assets = within(await screen.findByTestId("card-assets"));
    expect(assets.getByText("$ 210")).toHaveAttribute("title", expect.stringContaining("historical book value: $ 200"));
    await page.user.click(assets.getByRole("button", { name: "Main Cash" }));
    await page.user.click(assets.getByTestId("button-insurance-group-toggle"));
    expect(assets.getByTestId("row-insurance-1")).toHaveTextContent("Hall$ 20");
    await page.user.click(assets.getByRole("button", { name: "Truck" }));
    await page.user.click(custom().getByTestId("link-ledger-forus-2"));
    await page.user.click(custom().getByTestId("link-ledger-onus-9"));
    expect(opened.mock.calls.map(([url]) => url)).toEqual([1, 4, 2, 9].map((id) => `/factory/ledger-monthly/${id}`));
    await page.user.click(assets.getByTestId("button-category-cash"));
    expect(assets.queryByRole("button", { name: "Main Cash" })).toBeNull();
    await page.user.click(assets.getByText("What We Have"));
    expect(assets.queryByTestId("button-category-cash")).toBeNull();
  });

  it("opens the exchange history from every link to it", async () => {
    const page = open();
    await screen.findByTestId("card-assets");
    const links = [
      () => screen.getByRole("button", { name: "FX Gain & Loss" }),
      () => screen.getByTestId("button-factory-details-fx-history-FX_UNREALIZED_GAIN"),
      () => screen.getByTestId("button-factory-details-fx-history-FX_UNREALIZED_LOSS"),
      () => custom().getAllByRole("button", { name: "History" })[0],
      () => custom().getAllByRole("button", { name: "History" })[1],
    ];
    for (const link of links) {
      fireEvent.click(link());
      expect(await screen.findByRole("dialog")).toBeInTheDocument();
      fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    }
    expect(page.writes()).toEqual([]);
  });

  it("keeps the shared groups first, in their order, and lets an administrator rearrange them", async () => {
    const node = (key: string, order: number, parentKey: string | null = null, name: string | null = null) => ({
      key,
      type: key.startsWith("ledger") ? "ledger" : "group",
      name,
      parentKey,
      order,
    });
    const nodes = [
      node("g2", 1, null, "Second"),
      node("g1", 0, null, "First"),
      node("ledger:2", 0, "g1"),
      node("ledger:1", 1, "g1"),
      node("ledger:3", 0, "g2"),
    ];
    const page = open({ api: (api) => api.get(LAYOUT, { nodes }).put(LAYOUT, ({ body }) => body) });
    const assets = within(await screen.findByTestId("card-assets"));
    await assets.findByTestId("button-category-first");
    const order = () => assets.getAllByTestId(/^button-category-/).map((button) => button.dataset.testid);
    expect(order().slice(0, 2)).toEqual(["button-category-first", "button-category-second"]);
    expect(assets.getAllByTestId(/^row-account-/)[0]).toHaveTextContent("Till");
    await page.user.click(screen.getByTestId("button-arrange-factory-net-position"));
    expect(screen.getByText(/Saved for everyone/)).toBeInTheDocument();
    await page.user.click(assets.getByRole("button", { name: "Move Main Cash up" }));
    await waitFor(() => expect(page.sent("PUT", LAYOUT)).toHaveLength(1));
    expect(page.sent("PUT", LAYOUT)[0]).toMatchObject({
      nodes: expect.arrayContaining([
        expect.objectContaining({ key: "ledger:1", order: 0 }),
        expect.objectContaining({ key: "ledger:2", order: 1 }),
      ]),
    });
    await page.user.click(screen.getByRole("button", { name: "Finish arranging" }));
    expect(assets.queryByRole("button", { name: "Move Main Cash up" })).toBeNull();
  });

  it("splits payroll into employees, each of which can be hidden, and remembers the choice", async () => {
    const page = open();
    await screen.findByTestId("card-custom-net-position");
    await page.user.click(await custom().findByTestId("button-toggle-payroll:1"));
    expect(subtotals()).toEqual(["$ 905", "$ 83"]);
    await page.user.click(custom().getByTestId("button-toggle-onUs:Mill"));
    expect(subtotals()[1]).toBe("$ 43");
    expect(JSON.parse(localStorage.getItem("netpos_details_custom_view_hidden:1") ?? "")).toHaveLength(2);
    await page.user.click(custom().getByTestId("button-toggle-payroll:1"));
    expect(subtotals()[1]).toBe("$ 73");
    await page.user.click(screen.getByTestId("button-refresh"));
    await waitFor(() => expect(page.api.callsTo("GET", PAYROLL).length).toBeGreaterThan(1));
  });

  it.each([
    ["does not add up", breakdown({ employees: [employee(1, "Rana", 30)] })],
    ["belongs to another day", breakdown({ asOf: "2026-12-01" })],
    ["cannot be loaded", respond(500, {})],
  ])("keeps payroll as one account when the breakdown %s", async (_reason, answer) => {
    open({ api: (api) => api.get(PAYROLL, answer) });
    expect(
      await screen.findByText(/Employee breakdown unavailable or inconsistent/, {}, { timeout: 5000 })
    ).toBeInTheDocument();
    expect(custom().getByTestId("button-toggle-onUs:Payroll Payable")).toBeInTheDocument();
    expect(custom().queryByTestId("button-toggle-payroll:1")).toBeNull();
  });

  it("tells how independent stock is valued", async () => {
    const stock = {
      basis: "current",
      remainingKg: "10",
      availableKg: "4",
      physicalKg: "14",
      availableSellingUsd: "8.00",
      includedSellingUsd: "8.00",
      nonUsdAvailableCount: 2,
    };
    let refSacStock: object = stock;
    const page = open({ api: (api) => api.get(URL, () => report({ refSacStock })) });
    const card = await screen.findByRole("region", { name: "Independent stock valuation" });
    expect(card).toHaveTextContent("$8.00 is already included in Stock in Hand");
    expect(card).toHaveTextContent("Non-USD prices are excluded.");
    refSacStock = { ...stock, includedSellingUsd: "0.00", nonUsdAvailableCount: 0 };
    await page.user.click(screen.getByTestId("button-refresh"));
    await waitFor(() => expect(card).toHaveTextContent("No independent stock value is added"));
    refSacStock = { ...stock, basis: "historical-unavailable" };
    await page.user.click(screen.getByTestId("button-refresh"));
    expect(await screen.findByText(/No current stock values were substituted/)).toBeInTheDocument();
  });

  it("shows an empty side and a chosen date", async () => {
    const page = open({
      api: (api) =>
        api.get(URL, ({ query }) =>
          report({
            asOf: query.get("asOf") ?? "2026-12-04",
            historyCompleteness: query.get("asOf") ? "partial" : "current",
            onUs: { total: 0, breakdown: [], accounts: [] },
          })
        ),
    });
    expect(await screen.findByText("No data recorded")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("As of date"), { target: { value: "2026-11-30" } });
    expect(await screen.findByText(/as of Nov 30, 2026/)).toBeInTheDocument();
    expect(await screen.findByText(/Historical reconstruction is incomplete/)).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-date-today"));
    expect(await screen.findByText(/Current factory financial standing/)).toBeInTheDocument();
  });
});
