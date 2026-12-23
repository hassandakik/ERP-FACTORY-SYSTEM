/** Factory Intelligence settings: switches, every assumption, saving, conflicts and the change history. */
import { describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { DEFAULT_INTELLIGENCE_CONFIG, intelligenceConfigSchema } from "@shared/factoryIntelligence/config";
import { normalizeSwitches } from "@shared/factoryIntelligence/features";
import IntelligenceSettings from "@/pages/factory/owner-intelligence/settings/IntelligenceSettings";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";
import { choose, lastWrite, press, SUITE, type } from "./intelligenceWorld";

type Config = typeof DEFAULT_INTELLIGENCE_CONFIG;
const PATH = `${SUITE}/settings`;
const state = (config: Partial<Config> = {}, on: Record<string, boolean> = {}) => ({
  switches: normalizeSwitches(on),
  config: { ...DEFAULT_INTELLIGENCE_CONFIG, ...config },
  revision: 3,
  updatedBy: null,
  updatedAt: null,
});
const choices = {
  accounts: [
    { value: "51", label: "Diesel (expense)" },
    { value: "52", label: "Power (expense)" },
  ],
  departments: [{ value: "Kitchen", label: "Kitchen" }],
  destinations: [{ value: "Beira", label: "Beira" }],
  companies: [{ id: 8, name: "Shop Beira" }],
};

function open(saved: object = state(), options: RenderPageOptions = {}) {
  return renderPage(<IntelligenceSettings />, {
    role: "Owner",
    appMode: "factory",
    company: { companyType: "factory" },
    confirmHost: true,
    ...options,
    api: (api) => {
      api.get(PATH, saved);
      api.get(`${PATH}/options`, choices);
      api.get(`${PATH}/history`, []);
      api.put(PATH, ({ body }) => ({ ...state(), ...(body as object), revision: 4 }));
      options.api?.(api);
    },
  });
}
type Page = ReturnType<typeof open>;
async function configure(page: Page, feature: string) {
  await page.user.click(await screen.findByTestId(`button-configure-${feature}`));
  return screen.findByTestId("intelligence-config");
}
async function finish(page: Page) {
  await page.user.click(screen.getByTestId("button-config-done"));
  await waitFor(() => expect(screen.queryByTestId("intelligence-config")).not.toBeInTheDocument());
}
/** Saves and returns the config that was sent, checked against the server's own schema. */
async function savedConfig(page: Page): Promise<Config> {
  await press(page, "Save changes");
  const body = (await lastWrite(page, "PUT", "settings")) as { config: unknown; expectedRevision: number };
  expect(body.expectedRevision).toBe(3);
  return intelligenceConfigSchema.parse(body.config);
}
async function pick(page: Page, label: string, option: string, scope: HTMLElement) {
  await page.user.click(within(scope).getByRole("combobox", { name: label }));
  await page.user.click(await screen.findByRole("option", { name: option }));
}

describe("assumptions per feature", () => {
  it("prices: basis, destination, price date and wipers", async () => {
    const page = open();
    const sheet = await configure(page, "price-simulator");
    await choose(page, "Price basis", "Destination price list", sheet);
    await choose(page, "Price date", "Price on the production day", sheet);
    await page.user.click(within(sheet).getByRole("switch", { name: "Count the value of wipers" }));
    await finish(page);
    expect(screen.getByText("Choose a destination for destination prices.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled();
    await pick(page, "Destination", "Beira", await configure(page, "price-simulator"));
    await finish(page);
    expect((await savedConfig(page)).pricing).toEqual({
      basis: "destination",
      destination: "Beira",
      timing: "historical",
      includeWiperValue: true,
    });
  });

  it("costs: raw material, expense accounts, spreading, assumptions and labor", async () => {
    const page = open();
    const sheet = await configure(page, "live-profit");
    await choose(page, "Cost per KG from", "The cost stored on each bale", sheet);
    await page.user.click(within(sheet).getByRole("switch", { name: "Add the cost of recorded waste" }));
    await pick(page, "Add an expense account", "Diesel (expense)", sheet);
    await pick(page, "Add an expense account", "Power (expense)", sheet);
    await page.user.click(within(sheet).getAllByRole("button", { name: "Remove this account" })[1]);
    await choose(page, "Counts as", "Generator and diesel", sheet);
    await choose(page, "Behaviour", "Mixed", sheet);
    type("Part that moves with KG %", "30", sheet);
    await choose(page, "Recorded expenses count", "Spread over the month's working days", sheet);
    type(/^Electricity per KG/, "0.05", sheet);
    type(/^Indirect expenses per month/, "2000", sheet);
    await choose(page, "Labor cost from", "A fixed rate per KG", sheet);
    type(/^Labor rate per KG/, "0.12", sheet);
    await choose(page, "In the break-even, labor is", "Variable", sheet);
    await pick(page, "Indirect departments", "Kitchen", sheet);
    await page.user.keyboard("{Escape}");
    await page.user.click(
      within(sheet).getByRole("switch", { name: "Count office employees as indirect labor", hidden: true })
    );
    await finish(page);
    const saved = await savedConfig(page);
    expect(saved.rawCost).toEqual({ basis: "bale_cost", includeWaste: false });
    expect(saved.expenses).toEqual({
      allocation: "monthly_spread",
      rules: [{ accountId: 51, kind: "generator", behaviour: "mixed", variablePercent: 30 }],
      assumptions: {
        ...DEFAULT_INTELLIGENCE_CONFIG.expenses.assumptions,
        electricityPerKg: 0.05,
        indirectPerMonth: 2000,
      },
    });
    expect(saved.labor).toEqual({
      source: "per_kg",
      perKg: 0.12,
      indirectDepartments: ["Kitchen"],
      includeOfficeEmployees: true,
      behaviour: "variable",
    });
  });

  it("names an expense account that no longer exists by its number", async () => {
    const rules = [{ accountId: 99, kind: "indirect" as const, behaviour: "fixed" as const, variablePercent: 50 }];
    const page = open(state({ expenses: { ...DEFAULT_INTELLIGENCE_CONFIG.expenses, rules } }));
    expect(within(await configure(page, "live-profit")).getByText("Account 99")).toBeVisible();
  });

  it("production schedule: hours, breaks, working days and holidays", async () => {
    const page = open();
    const sheet = await configure(page, "break-even");
    type("Starts at", "06:30", sheet);
    type("Starts at", "", sheet);
    type("Ends at", "06:00", sheet);
    type(/^Breaks/, "45", sheet);
    type("Working days per month", "25", sheet);
    await page.user.click(within(sheet).getByRole("checkbox", { name: "Saturday" }));
    await page.user.click(within(sheet).getByRole("checkbox", { name: "Sunday" }));
    type("Holiday date", "2026-07-04", sheet);
    await press(page, "Add holiday", sheet);
    type("Holiday date", "2026-07-01", sheet);
    await press(page, "Add holiday", sheet);
    type("Holiday date", "2026-07-01", sheet);
    expect(within(sheet).getByRole("button", { name: "Add holiday" })).toBeDisabled();
    await page.user.click(within(sheet).getAllByRole("button", { name: /^Remove / })[1]);
    await finish(page);
    expect(screen.getByText("The production day must end after it starts.")).toBeVisible();
    type("Ends at", "16:00", await configure(page, "break-even"));
    await finish(page);
    expect((await savedConfig(page)).schedule).toEqual({
      startMinute: 390,
      endMinute: 960,
      breakMinutes: 45,
      workdays: [0, 1, 2, 3, 4, 5],
      holidays: ["2026-07-01"],
      monthlyOperatingDays: 25,
    });
  });

  it("keeps the last working day", async () => {
    const page = open(state({ schedule: { ...DEFAULT_INTELLIGENCE_CONFIG.schedule, workdays: [1] } }));
    const monday = within(await configure(page, "break-even")).getByRole("checkbox", { name: "Monday" });
    await page.user.click(monday);
    expect(monday).toBeChecked();
  });

  it("targets, stock ages and dead stock rules", async () => {
    const page = open();
    let sheet = await configure(page, "expected-actual");
    type(/^Daily production target/, "5000", sheet);
    type(/^History for expected mix/, "", sheet);
    type("On target from %", "95", sheet);
    type("Near target from %", "80", sheet);
    await finish(page);
    sheet = await configure(page, "stock-aging");
    const ends = within(sheet).getByLabelText("Groups end after (days)");
    fireEvent.change(ends, { target: { value: "10, soon" } });
    fireEvent.blur(ends);
    expect(ends).toHaveValue("7, 15, 30, 60, 90, 180, 365");
    fireEvent.change(ends, { target: { value: "10, 40 80" } });
    await finish(page);
    sheet = await configure(page, "dead-stock");
    type(/^No demand for/, "120", sheet);
    type(/^No demand for/, "", sheet);
    type(/^Excess stock covers/, "7.5", sheet);
    await finish(page);
    const saved = await savedConfig(page);
    expect(saved.targets).toEqual({ dailyKg: 5000, onTargetPercent: 95, nearTargetPercent: 80, historyDays: 60 });
    expect(saved.aging).toEqual({ bucketEnds: [10, 40, 80] });
    expect(saved.deadStock).toEqual({
      ...DEFAULT_INTELLIGENCE_CONFIG.deadStock,
      noDemandDays: 120,
      coverageMonths: 7.5,
    });
  });

  it("planning defaults, tolerances and alert limits", async () => {
    const page = open();
    let sheet = await configure(page, "production-planning");
    await pick(page, "Destination companies", "Shop Beira", sheet);
    await page.user.keyboard("{Escape}");
    await choose(page, "Sales history", "Last 30 days", sheet);
    type(/^Stock to cover/, "60", sheet);
    type(/^Safety stock/, "10", sheet);
    type(/^Lead time/, "", sheet);
    type(/^Daily capacity/, "8000", sheet);
    await finish(page);
    sheet = await configure(page, "balance-control");
    type(/^Weight/, "2.5", sheet);
    type(/^Bales/, "1", sheet);
    type(/^Value/, "", sheet);
    await finish(page);
    sheet = await configure(page, "owner-dashboard");
    await page.user.click(within(sheet).getByRole("switch", { name: "Administrators may open this dashboard" }));
    type("Waste above %", "4", sheet);
    type(/^Raw material below/, "3000", sheet);
    type(/^Labor per KG above/, "0.2", sheet);
    await finish(page);
    const saved = await savedConfig(page);
    expect(saved.planning).toEqual({
      destinationCompanyIds: [8],
      demandDays: 30,
      coverageDays: 60,
      safetyDays: 10,
      leadTimeDays: 0,
      capacityKgPerDay: 8000,
    });
    expect(saved.reconciliation).toEqual({ kgTolerance: 2.5, balesTolerance: 1, valueTolerance: 0 });
    expect(saved.alerts).toEqual({ wastePercent: 4, lowRawKg: 3000, laborPerKg: 0.2 });
    expect(saved.ownerDashboard).toEqual({ allowAdmins: true });
  });

  it("does not let an administrator open the owner dashboard to administrators", async () => {
    const page = open(state(), { role: "Admin" });
    const sheet = await configure(page, "owner-dashboard");
    expect(within(sheet).getByRole("switch", { name: "Administrators may open this dashboard" })).toBeDisabled();
    expect(within(sheet).getByText("Only an owner can turn this on.")).toBeVisible();
  });
});

describe("switches and saving", () => {
  it("switches everything on, links to the saved features and discards on request", async () => {
    const page = open(state({}, { "stock-aging": true }));
    expect(await screen.findByRole("link", { name: "Stock Aging" })).toHaveAttribute(
      "href",
      "/factory/intelligence/stock-aging"
    );
    expect(screen.queryByRole("link", { name: "Live Factory Profit" })).not.toBeInTheDocument();
    await press(page, "Disable all");
    expect(screen.getByRole("switch", { name: "Stock Aging" })).not.toBeChecked();
    await press(page, "Discard");
    expect(screen.getByRole("switch", { name: "Stock Aging" })).toBeChecked();
    await press(page, "Enable all");
    await press(page, "Save changes");
    expect(await lastWrite(page, "PUT", "settings")).toMatchObject({
      action: "enable_all",
      switches: normalizeSwitches({
        "owner-dashboard": true,
        "live-profit": true,
        "break-even": true,
        "expected-actual": true,
        "price-simulator": true,
        "labor-cost": true,
        "stock-aging": true,
        "dead-stock": true,
        "production-planning": true,
        "balance-control": true,
      }),
    });
    expect(await screen.findByText("Factory Intelligence settings saved")).toBeVisible();
  });

  it("resets to defaults only after confirmation", async () => {
    const alerts = { wastePercent: 9, lowRawKg: null, laborPerKg: null };
    const page = open(state({ alerts }, { "stock-aging": true }));
    await screen.findByRole("switch", { name: "Stock Aging" });
    await press(page, "Reset to defaults");
    await press(page, "Cancel", await screen.findByRole("alertdialog"));
    expect(screen.getByRole("switch", { name: "Stock Aging" })).toBeChecked();
    await press(page, "Reset to defaults");
    await press(page, "Reset to defaults", await screen.findByRole("alertdialog"));
    await waitFor(() => expect(screen.getByRole("switch", { name: "Stock Aging" })).not.toBeChecked());
    expect(await savedConfig(page)).toEqual(DEFAULT_INTELLIGENCE_CONFIG);
    expect(page.sent("PUT", PATH)[0]).toMatchObject({ action: "reset", switches: normalizeSwitches({}) });
  });

  it("keeps the edits when someone else saved first", async () => {
    const message = "Someone else saved these settings. Reload and try again.";
    const page = open(state(), { api: (api) => api.put(PATH, respond(409, { message, code: "CONFLICT" })) });
    await page.user.click(await screen.findByRole("switch", { name: "Dead Stock Detection" }));
    await press(page, "Save changes");
    expect(await screen.findByText("The settings were not saved")).toBeVisible();
    expect(screen.getByText(message)).toBeVisible();
    expect(screen.getByRole("switch", { name: "Dead Stock Detection" })).toBeChecked();
  });

  it("offers to try again when the settings cannot be read", async () => {
    let up = false;
    const page = open(state(), {
      api: (api) => api.get(PATH, () => (up ? state() : respond(500, { message: "Database is busy" }))),
    });
    expect(await screen.findByText("The settings could not be loaded")).toBeVisible();
    up = true;
    await press(page, "Try again");
    expect(await screen.findByRole("switch", { name: "Dead Stock Detection" })).toBeVisible();
  });
});

describe("change history", () => {
  it("lists who changed what", async () => {
    const event = (id: number, action: string, changes: object[]) => ({
      id,
      action,
      changedByName: "Amina",
      changes,
      createdAt: "2026-06-01T08:00:00Z",
    });
    open(state(), {
      api: (api) =>
        api.get(`${PATH}/history`, [
          event(2, "save", [
            { field: "pricing.basis", from: "production", to: "selling" },
            { field: "targets.dailyKg", from: null, to: 5000 },
          ]),
          event(1, "disable_all", [{ field: "stock-aging", from: true, to: false }]),
        ]),
    });
    const history = await screen.findByTestId("intelligence-history");
    expect(await within(history).findByText("pricing.basis: production → selling")).toBeVisible();
    expect(within(history).getByText("targets.dailyKg: — → 5000")).toBeVisible();
    expect(within(history).getByText("stock-aging: true → false")).toBeVisible();
    expect(within(history).getByText("Disable all")).toBeVisible();
  });

  it("says when the history cannot be read", async () => {
    open(state(), { api: (api) => api.get(`${PATH}/history`, respond(500, { message: "no" })) });
    expect(await screen.findByText("The history could not be loaded")).toBeVisible();
  });
});
