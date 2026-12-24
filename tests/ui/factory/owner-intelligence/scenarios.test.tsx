/** What-if pages: break-even, price simulator and production planning, and the scenarios saved from them. */
import { describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { SimulatorBaseline } from "@shared/factoryIntelligence/breakEven";
import type { PlanningScenario } from "@shared/factoryIntelligence/requests";
import { SCENARIO_SCHEMAS, type ScenarioFeature } from "@shared/factoryIntelligence/requests";
import { respond } from "../../pageHarness";
import type { FakeApi } from "../../fakeApi";
import {
  asked,
  cellsOf,
  choose,
  lastWrite,
  openFeature,
  press,
  reportOf,
  SUITE,
  type,
  type FeatureScreen,
} from "./intelligenceWorld";

interface Stored {
  id: number;
  name: string;
  payload: unknown;
}
const saved = (row: Stored) => ({ ...row, createdByName: "Amina", updatedAt: "2026-06-01T08:00:00Z" });
/** The scenario endpoints over `rows`, refusing what the server refuses. */
function serveScenarios(api: FakeApi, feature: ScenarioFeature, rows: Stored[]) {
  const path = `${SUITE}/${feature}/scenarios`;
  const taken = (name: unknown, id?: number) => rows.some((row) => row.name === name && row.id !== id);
  const duplicate = respond(409, { message: "A scenario with this name already exists.", code: "SCENARIO_NOT_SAVED" });
  api.get(path, () => rows.map(saved));
  api.post(path, ({ body }) => {
    const { name, payload } = body as { name: string; payload: unknown };
    if (!SCENARIO_SCHEMAS[feature].safeParse(payload).success) return respond(400, { message: "Invalid scenario" });
    if (taken(name)) return duplicate;
    rows.push({ id: 10 + rows.length, name, payload });
    return respond(201, saved(rows[rows.length - 1]));
  });
  api.put(`${path}/:id`, ({ params, body }) => {
    const row = rows.find((entry) => entry.id === Number(params.id));
    const change = body as Partial<Stored>;
    if (!row) return respond(404, { message: "The scenario no longer exists." });
    if (taken(change.name, row.id)) return duplicate;
    return saved(Object.assign(row, change));
  });
  api.delete(`${path}/:id`, ({ params }) => {
    rows.splice(0, rows.length, ...rows.filter((entry) => entry.id !== Number(params.id)));
    return { deleted: true };
  });
}

describe("break-even", () => {
  const point = { fixedCost: 1000, valuePerKg: 2, variablePerKg: 1.5, actualKg: 1000, kgPerBale: 50 };
  const report = reportOf("break-even", { point });
  const open = (rows: Stored[] = [], options = {}) =>
    openFeature("break-even", { report, api: (api) => serveScenarios(api, "break-even", rows), ...options });
  const name = async (page: FeatureScreen, text: string) => {
    const dialog = await screen.findByRole("dialog");
    type("Name", text, dialog);
    await press(page, "Save", dialog);
  };
  const pickScenario = (page: FeatureScreen, option: string) => choose(page, "Open a scenario", option);

  it("moves costs and value by a percentage next to the current break-even", async () => {
    const page = open();
    expect(cellsOf("Current", await screen.findByTestId("table-scenarios"))).toEqual([
      "Current",
      "$1,000.00",
      "$2.0000",
      "$1.5000",
      "$0.5000",
      "2,000.00",
      "40",
      "50.00%",
    ]);
    type("Fixed cost change %", "-50");
    type("Selling value change %", "50");
    type("Variable cost change %", "0");
    const table = screen.getByTestId("table-scenarios");
    expect(cellsOf("Simulated", table).slice(1, 7)).toEqual([
      "$500.00",
      "$3.0000",
      "$1.5000",
      "$1.5000",
      "333.33",
      "7",
    ]);
    type("Fixed cost change %", "");
    expect(cellsOf("Simulated", table)[1]).toBe("$1,000.00");
    await press(page, "Reset");
    expect(screen.getByLabelText("Selling value change %")).toHaveValue("0");
  });

  it("saves, reopens, renames, copies and deletes a scenario", async () => {
    const rows: Stored[] = [];
    const page = open(rows);
    await screen.findByTestId("table-scenarios");
    type("Fixed cost change %", "10");
    await press(page, "Save as new");
    await press(page, "Save", await screen.findByRole("dialog"));
    expect(page.sent("POST", `${SUITE}/break-even/scenarios`)).toEqual([]);
    await name(page, " Rent up ");
    expect(await lastWrite(page, "POST", "break-even/scenarios")).toEqual({
      name: "Rent up",
      payload: { fixedPercent: 10, valuePercent: 0, variablePercent: 0 },
    });
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Open a scenario" })).toHaveTextContent("Rent up"));
    type("Fixed cost change %", "12");
    await press(page, "Save changes");
    expect(await lastWrite(page, "PUT", "break-even/scenarios/10")).toEqual({
      payload: { fixedPercent: 12, valuePercent: 0, variablePercent: 0 },
    });
    await press(page, "Rename");
    await name(page, "New rent");
    expect(await lastWrite(page, "PUT", "break-even/scenarios/10", 2)).toEqual({ name: "New rent" });
    await waitFor(() =>
      expect(screen.getByRole("combobox", { name: "Open a scenario" })).toHaveTextContent("New rent")
    );
    await press(page, "Duplicate");
    expect(await screen.findByLabelText("Name")).toHaveValue("New rent copy");
    await press(page, "Save", screen.getByRole("dialog"));
    await waitFor(() => expect(rows.map((row) => row.name)).toEqual(["New rent", "New rent copy"]));
    expect(rows[1].payload).toEqual(rows[0].payload);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await press(page, "Delete");
    await press(page, "Cancel", await screen.findByRole("alertdialog"));
    expect(rows).toHaveLength(2);
    await press(page, "Delete");
    await press(page, "Delete", await screen.findByRole("alertdialog"));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Rename" })).not.toBeInTheDocument());
    expect(rows.map((row) => row.name)).toEqual(["New rent"]);
  });

  it("compares saved scenarios and loads one into the fields", async () => {
    const payload = { fixedPercent: 100, valuePercent: 0, variablePercent: 0 };
    const page = open([{ id: 5, name: "Double rent", payload }]);
    const table = await screen.findByTestId("table-scenarios");
    await choose(page, "Compare scenarios", "Double rent");
    await page.user.keyboard("{Escape}");
    expect(cellsOf("Double rent", table)[1]).toBe("$2,000.00");
    await choose(page, "Compare scenarios", "Double rent");
    await page.user.keyboard("{Escape}");
    expect(within(table).queryByText("Double rent")).not.toBeInTheDocument();
    await pickScenario(page, "Double rent");
    expect(screen.getByLabelText("Fixed cost change %")).toHaveValue("100");
    await press(page, "Reset");
    expect(screen.getByLabelText("Fixed cost change %")).toHaveValue("0");
    expect(screen.queryByRole("button", { name: "Rename" })).not.toBeInTheDocument();
  });

  it("keeps the name dialog open when the name is already used", async () => {
    const payload = { fixedPercent: 0, valuePercent: 0, variablePercent: 0 };
    const page = open([{ id: 5, name: "Double rent", payload }]);
    await screen.findByTestId("table-scenarios");
    await press(page, "Save as new");
    await name(page, "Double rent");
    expect(await screen.findByText("The scenario was not saved")).toBeInTheDocument();
    expect(screen.getByText("A scenario with this name already exists.")).toBeInTheDocument();
    expect(screen.getByLabelText("Name")).toHaveValue("Double rent");
    await press(page, "Cancel", screen.getByRole("dialog"));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("leaves unknown values empty", async () => {
    open([], { report: reportOf("break-even", { point: { ...point, valuePerKg: null } }) });
    expect(cellsOf("Current", await screen.findByTestId("table-scenarios")).slice(2, 6)).toEqual([
      "—",
      "$1.5000",
      "—",
      "—",
    ]);
  });
});

describe("price simulator", () => {
  const row = { item: "A1", label: "Shirt mix", category: "Shirts", grade: "A", destination: "Beira", bales: 10 };
  const baseline: SimulatorBaseline = {
    rows: [
      { ...row, kg: 500, price: 100 },
      { ...row, item: "B1", label: "B1", category: "Trousers", kg: 400, price: 50 },
      { ...row, item: "C1", label: "Hats", category: "Hats", bales: 2, kg: 100, price: null },
    ],
    materialCost: 300,
    laborCost: 100,
    expenseCost: 50,
    fixedCost: 120,
    variableOther: 30,
  };
  const open = (changes: Partial<SimulatorBaseline> = {}, rows: Stored[] = []) =>
    openFeature("price-simulator", {
      report: reportOf("price-simulator", { baseline: { ...baseline, ...changes }, destinations: ["Beira", "Durban"] }),
      api: (api) => serveScenarios(api, "price-simulator", rows),
    });
  const items = async () => {
    fireEvent.click(await screen.findByTestId("tab-items"));
    return screen.findByTestId("table-items");
  };
  const results = () => screen.findByTestId("table-results");

  it("changes one category's price and quantity, then the exchange rate, then costs", async () => {
    const page = open();
    expect(cellsOf("Shirt mix (A1)", await items()).slice(5)).toEqual([
      "$100.00",
      "$100.00",
      "$1,000.00",
      "$1,000.00",
      "$0.00",
    ]);
    await press(page, "Add a price change");
    await choose(page, "Applies to", "Category");
    await choose(page, "Category", "Shirts");
    type("Price %", "10");
    type(/^Price per bale/, "5");
    type("Quantity %", "-50");
    expect(cellsOf("Shirt mix (A1)", await items()).slice(6)).toEqual(["$115.00", "$1,000.00", "$575.00", "-$425.00"]);
    expect(cellsOf("B1", await items())[8]).toBe("$500.00");
    expect(cellsOf("Hats (C1)", await items()).slice(5)).toEqual(["—", "—", "—", "—", "—"]);
    type("Exchange rate %", "10");
    expect(screen.getByTestId("kpi-value")).toHaveTextContent("$1,182.50");
    await press(page, "Remove this change");
    type("Exchange rate %", "");
    type("Raw material cost %", "100");
    type("Labor cost %", "10");
    type("Other expenses %", "20");
    expect(screen.getByTestId("kpi-cost")).toHaveTextContent("$770.00");
    expect(screen.getByTestId("kpi-cost")).toHaveTextContent("Current: $450.00");
    type("Target margin %", "50");
    expect(screen.getByTestId("text-target-margin")).toHaveTextContent("$1,540.00: a price change of 2.67%");
    type("Target margin %", "");
    expect(screen.getByTestId("text-target-margin")).toHaveTextContent("This needs a known production cost");
  });

  it("does not invent a cost when raw material has none", async () => {
    open({ materialCost: null });
    await results();
    expect(screen.getByTestId("kpi-profit")).toHaveTextContent("Not enough data");
  });

  it("asks for the chosen price list, and only once its destination is chosen", async () => {
    const page = open();
    await results();
    await choose(page, "Price basis", "Selling price");
    await waitFor(() => expect(asked(page, "price-simulator/report").at(-1)).toMatchObject({ basis: "selling" }));
    await choose(page, "Price basis", "Destination price list");
    await choose(page, "Destination", "Durban");
    await waitFor(() =>
      expect(asked(page, "price-simulator/report").at(-1)).toMatchObject({
        basis: "destination",
        destination: "Durban",
      })
    );
    expect(asked(page, "price-simulator/report").filter((query) => query.basis === "destination")).toHaveLength(1);
    await page.user.click(screen.getByTestId("button-reset-filters"));
    await waitFor(() =>
      expect(screen.getByRole("combobox", { name: "Price basis" })).toHaveTextContent("As set in Factory Intelligence")
    );
  });

  it("opens a scenario saved before the exchange rate existed", async () => {
    const payload = {
      changes: [{ scope: "all", key: "", percent: 20, amount: 0, quantityPercent: 0 }],
      materialPercent: 0,
      laborPercent: 0,
      expensePercent: 0,
    };
    const page = open({}, [{ id: 5, name: "Old plan", payload }]);
    await results();
    await choose(page, "Compare scenarios", "Old plan");
    await page.user.keyboard("{Escape}");
    expect(cellsOf("Old plan", screen.getByTestId("table-results"))[1]).toBe("$1,800.00");
    await choose(page, "Open a scenario", "Old plan");
    expect(screen.getByLabelText("Exchange rate %")).toHaveValue("0");
    expect(screen.getByTestId("kpi-value")).toHaveTextContent("$1,800.00");
    await press(page, "Reset");
    expect(within(screen.getByTestId("table-results")).queryByText("Old plan")).not.toBeInTheDocument();
  });
});

describe("production planning", () => {
  const choices: PlanningScenario = {
    companyIds: [8],
    demandDays: 90,
    coverageDays: 45,
    safetyDays: 15,
    leadTimeDays: 30,
    capacityKgPerDay: null,
    overrides: {},
  };
  const plan = {
    id: "plan",
    title: "Plan by destination",
    columns: [
      { id: "label", label: "Item", kind: "text" as const },
      { id: "recommended", label: "Recommended", kind: "bales" as const },
    ],
    rows: [
      { key: "8:A1", label: "Shirt mix", recommended: 12 },
      { key: "8:B1", label: "Trouser mix", recommended: 4 },
    ],
  };
  const open = (
    destinations = [
      { id: 8, name: "Shop Beira" },
      { id: 9, name: "Shop Durban" },
    ]
  ) =>
    openFeature("production-planning", {
      report: ({ query }) =>
        reportOf("production-planning", {
          destinations,
          selected: [8],
          choices: SCENARIO_SCHEMAS["production-planning"].parse(
            JSON.parse(query.get("plan") ?? JSON.stringify(choices))
          ),
          tables: [plan],
        }),
      api: (api) =>
        serveScenarios(api, "production-planning", [
          { id: 5, name: "Short", payload: { ...choices, coverageDays: 20 } },
        ]),
    });
  const lastPlan = (page: FeatureScreen) =>
    JSON.parse(asked(page, "production-planning/report").at(-1)?.plan ?? "null") as unknown;

  it("tries choices and manual quantities, and calculates only when asked", async () => {
    const page = open();
    const manual = await screen.findByLabelText("Manual bales for Shirt mix");
    expect(screen.getByRole("button", { name: "Calculate the plan" })).toBeDisabled();
    await choose(page, "Destination companies", "Shop Durban");
    await page.user.keyboard("{Escape}");
    await choose(page, "Sales history", "Last 180 days");
    type(/^Stock to cover/, "60");
    type(/^Safety stock/, "");
    type(/^Lead time/, "7");
    type(/^Daily capacity/, "9000");
    fireEvent.change(manual, { target: { value: "20" } });
    type("Manual bales for Trouser mix", "5");
    type("Manual bales for Trouser mix", "");
    expect(screen.getByText("1 manual quantities")).toBeVisible();
    expect(asked(page, "production-planning/report")).toHaveLength(1);
    await press(page, "Calculate the plan");
    await waitFor(() =>
      expect(lastPlan(page)).toEqual({
        companyIds: [8, 9],
        demandDays: 180,
        coverageDays: 60,
        safetyDays: 0,
        leadTimeDays: 7,
        capacityKgPerDay: 9000,
        overrides: { "8:A1": 20 },
      })
    );
    await press(page, "Clear manual quantities");
    expect(screen.getByLabelText("Manual bales for Shirt mix")).toHaveValue("");
    await press(page, "Reset");
    await waitFor(() => expect(screen.getByLabelText(/^Stock to cover/)).toHaveValue("45"));
  });

  it("calculates a saved plan at once", async () => {
    const page = open();
    await screen.findByLabelText("Manual bales for Shirt mix");
    await choose(page, "Open a scenario", "Short");
    await waitFor(() => expect(lastPlan(page)).toMatchObject({ coverageDays: 20 }));
    await page.user.click(screen.getByTestId("button-reset-filters"));
    await waitFor(() => expect(screen.getByLabelText(/^Stock to cover/)).toHaveValue("45"));
  });

  it("explains that there is no company to plan for", async () => {
    open([]);
    expect(await screen.findByText("You have no access to another company to plan for.")).toBeVisible();
  });
});
