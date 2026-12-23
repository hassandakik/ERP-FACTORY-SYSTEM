/** Inserting and editing financial analyses and calculated results. */
import { describe, expect, it } from "vitest";
import { fireEvent, screen, within } from "@testing-library/react";
import { contractsTable, definitionWith, titleLabel } from "./reportFixtures";
import {
  click,
  expand,
  group,
  openEditor,
  openSection,
  options,
  savedSection,
  set,
  storedTemplate,
  type PilotPage,
} from "./reportBuilderWorld";

const goToRow = (row: string) => set(document.body, "Go to row", row);
const cash = {
  key: "cash",
  kind: "financial",
  anchor: { row: 9, column: 1 },
  financial: {
    groups: [{ key: "group1", label: "Cash", bindingKey: "source1" }],
    columns: ["label", "companyId", "rowType", "closing"].map((field) => ({ field, header: field })),
    grandTotal: true,
    elimination: { mode: "matched-full-account-pairs", bindingKey: "source2" },
  },
};

describe("financial analysis", () => {
  const PANEL = "Financial analysis mapping";
  const inserting = async (page: PilotPage) => {
    await expand(page, "Insert financial analysis or formula");
    return group(PANEL);
  };

  it("inserts a consolidated analysis with elimination at the selected cell", async () => {
    const template = storedTemplate(1, definitionWith([titleLabel]));
    const page = await openEditor(template);
    goToRow("4");
    const panel = await inserting(page);
    expect(options(panel, "Account group binding")).toEqual(["Select account balance binding", "source1"]);
    expect(within(panel).getByRole("button", { name: "Apply financial mapping" })).toBeDisabled();
    set(panel, "Account group binding", "source1");
    set(panel, "Analysis group label", " Cash ");
    set(panel, "Balance sign", "credit-positive");
    await click(page, "Add group", panel);
    expect(within(panel).getByText("Cash · source1 · credit-positive")).toBeVisible();
    set(panel, "Presentation", "combined");
    for (const name of ["opening", "currency", "Grand total", "Explicitly allow assumed opening sides"])
      await page.user.click(within(panel).getByRole("checkbox", { name }));
    set(panel, "Elimination binding", "source2");
    await click(page, "Apply financial mapping", panel);
    expect(await savedSection(page, template, "section1")).toEqual({
      key: "section1",
      kind: "financial",
      anchor: { row: 4, column: 1 },
      financial: {
        groups: [{ key: "group1", label: "Cash", bindingKey: "source1", sign: "credit-positive" }],
        presentation: "combined",
        columns: [
          { field: "label", header: "Account / group" },
          { field: "companyId", header: "Company ID" },
          { field: "rowType", header: "Row type" },
          { field: "sign", header: "Sign convention" },
          { field: "closing", header: "Closing balance" },
          { field: "opening", header: "Opening balance" },
        ],
        grandTotal: true,
        elimination: { mode: "matched-full-account-pairs", bindingKey: "source2" },
        allowAssumedOpeningSide: true,
      },
    });
  });

  it("edits an existing analysis and refuses one whose rows could not be told apart", async () => {
    const { template, page } = await openSection(cash, "A9 cash");
    const panel = screen.getAllByRole("group", { name: PANEL })[0];
    const rowType = within(panel).getByRole("checkbox", { name: "rowType" });
    await page.user.click(rowType);
    await click(page, "Apply financial mapping", panel);
    expect(within(panel).getByRole("alert")).toHaveTextContent(/Invalid groups, columns, sign convention/);
    await page.user.click(rowType);
    await page.user.click(within(panel).getByRole("checkbox", { name: "Grand total" }));
    await click(page, "Apply financial mapping", panel);
    const saved = await savedSection(page, template, "cash");
    expect(screen.getAllByRole("group", { name: "cash · financial" })).toHaveLength(1);
    // One panel edits this section, the other inserts a new one.
    expect(screen.getAllByRole("group", { name: PANEL })).toHaveLength(2);
    if (saved.kind !== "financial") throw new Error("Expected a financial section");
    expect(saved.financial.grandTotal).toBe(false);
    expect(saved.financial.elimination).toBeUndefined();
  });

  it("drops a group again", async () => {
    const page = await openEditor(storedTemplate(1, definitionWith([])));
    const panel = await inserting(page);
    set(panel, "Account group binding", "source1");
    set(panel, "Analysis group label", "Cash");
    await click(page, "Add group", panel);
    await click(page, "Remove", panel);
    expect(within(panel).queryByText(/Cash · source1/)).not.toBeInTheDocument();
  });
});

describe("formulas", () => {
  const PANEL = "Insert calculated result";
  const total = (code: string) => [
    { operation: "sum", targetField: "rentalAmount", unit: { kind: "currency", code, currencyField: "currency" } },
  ];
  const sections = [
    { ...contractsTable, totals: total("USD") },
    { ...contractsTable, key: "euro", anchor: { row: 3, column: 6 }, totals: total("EUR") },
    cash,
  ];
  const CONTRACTS = "Summary / contracts / rentalAmount total";

  async function openFormulas() {
    const template = storedTemplate(1, definitionWith(sections));
    const page = await openEditor(template);
    await expand(page, "Insert financial analysis or formula");
    const choose = (label: string, name: string) => {
      const select = within(group(PANEL)).getByLabelText(label);
      const option = within(select).getByRole("option", { name });
      fireEvent.change(select, { target: { value: option.getAttribute("value") } });
    };
    return { template, page, choose };
  }

  it("divides two results of the same currency into a ratio", async () => {
    const { template, page, choose } = await openFormulas();
    goToRow("15");
    choose("First formula reference", CONTRACTS);
    set(group(PANEL), "Formula operation", "divide");
    expect(screen.getByRole("button", { name: /Insert formula/ })).toBeDisabled();
    choose("Second formula reference", "Summary / cash grand total / closing");
    await click(page, /Insert formula/);
    const at = { sheetKey: "sheet1" };
    expect(await savedSection(page, template, "section1")).toEqual({
      key: "section1",
      kind: "formula",
      anchor: { row: 15, column: 1 },
      formula: {
        unit: { kind: "scalar" },
        instructions: [
          { key: "a", op: "total", ...at, sectionKey: "contracts", field: "rentalAmount" },
          { key: "b", op: "financial", ...at, sectionKey: "cash", target: { kind: "grand" }, metric: "closing" },
          { key: "result", op: "divide", left: "a", right: "b", scale: 6 },
        ],
        result: "result",
      },
    });
  });

  it("will not add two currencies, and can build on an earlier formula", async () => {
    const { template, page, choose } = await openFormulas();
    goToRow("15");
    choose("First formula reference", CONTRACTS);
    set(group(PANEL), "Formula operation", "add");
    choose("Second formula reference", "Summary / euro / rentalAmount total");
    await click(page, /Insert formula/);
    expect(within(group(PANEL)).getByRole("alert")).toHaveTextContent("Select two compatible units");
    set(group(PANEL), "Formula operation", "reference");
    await click(page, /Insert formula/);
    goToRow("16");
    choose("First formula reference", "Summary / section1");
    set(group(PANEL), "Formula operation", "subtract");
    choose("Second formula reference", "Summary / Cash / closing");
    await click(page, /Insert formula/);
    const saved = await savedSection(page, template, "section2");
    if (saved.kind !== "formula") throw new Error("Expected a formula section");
    expect(saved.formula).toMatchObject({
      unit: { kind: "currency", code: "USD" },
      instructions: [
        { op: "formula", sectionKey: "section1" },
        { op: "financial", target: { kind: "group", groupKey: "group1" }, metric: "closing" },
        { op: "subtract", left: "a", right: "b" },
      ],
    });
  });
});
