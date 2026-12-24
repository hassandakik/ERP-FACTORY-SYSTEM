/** What-if pages: price simulator and production planning, and the scenarios saved from them. */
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
    await results();
    expect(screen.getByTestId("kpi-break_even")).toBeInTheDocument();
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
