/** Mapping a table section: its fields, exact filters and totals. */
import { describe, expect, it } from "vitest";
import { within } from "@testing-library/react";
import { contractsTable } from "./reportFixtures";
import { click, group, openSection, options, rowOf, savedSection, set } from "./reportBuilderWorld";

const openTable = (changes = {}) => openSection({ ...contractsTable, ...changes }, "A3 contracts");
const panel = () => group("Table field mapping");

describe("table mapping", () => {
  it("adds, orders, renames and removes columns from the source's own fields", async () => {
    const { template, page } = await openTable();
    expect(options(panel(), "Available field")).toContain("endDate · date");
    expect(options(panel(), "Available field")).not.toContain("status · text");
    set(panel(), "Available field", "endDate");
    await click(page, "Add column", panel());
    set(panel(), "Header for endDate", "Ends");
    await click(page, "Up", rowOf(panel(), "endDate"));
    await click(page, "Down", rowOf(panel(), "status"));
    await click(page, "Up", rowOf(panel(), "status"));
    await click(page, "Remove", rowOf(panel(), "currency"));
    set(panel(), "Footer label", "Sum");
    set(panel(), "Empty label", "Nothing rented");
    await page.user.click(within(panel()).getByRole("checkbox", { name: "Allow empty table" }));
    await click(page, "Apply table mapping", panel());
    expect(await savedSection(page, template, "contracts")).toMatchObject({
      columns: [
        { field: "status", header: "Status" },
        { field: "endDate", header: "Ends" },
        { field: "rentalAmount", header: "Rent" },
      ],
      footerLabel: "Sum",
      emptyLabel: "Nothing rented",
      allowEmpty: false,
    });
  });

  it("types exact filters by their field and refuses values that do not fit", async () => {
    const { template, page } = await openTable();
    const filter = async (field: string, value: string) => {
      set(panel(), "Filter field", field);
      set(panel(), "Filter value", value);
      await click(page, "Set filter", panel());
    };
    const alert = () => within(panel()).getByRole("alert");
    await filter("unitId", "1.5");
    expect(alert()).toHaveTextContent("Enter an integer");
    await filter("isInternal", "yes");
    expect(alert()).toHaveTextContent("Enter true or false");
    await filter("rentalAmount", "lots");
    expect(alert()).toHaveTextContent("Filter value does not match field type");
    await filter("startDate", "2026-02-30");
    expect(alert()).toHaveTextContent("Invalid calendar date");
    await filter("unitId", "12");
    expect(within(panel()).queryByRole("alert")).not.toBeInTheDocument();
    await filter("isInternal", "false");
    await filter("startDate", "2026-02-28");
    set(panel(), "Filter field", "endDate");
    await page.user.click(within(panel()).getByRole("checkbox", { name: /Match null/ }));
    await click(page, "Set filter", panel());
    await click(page, "Remove", rowOf(panel(), 'startDate = "2026-02-28"'));
    await click(page, "Apply table mapping", panel());
    expect(await savedSection(page, template, "contracts")).toMatchObject({
      filters: [
        { field: "unitId", equals: 12 },
        { field: "isInternal", equals: false },
        { field: "endDate", equals: null },
      ],
    });
  });

  it("totals a numeric column with its unit and refuses a total without a currency field", async () => {
    const { template, page } = await openTable();
    expect(options(panel(), "Total target")).toEqual(["Choose numeric output column", "Rent"]);
    set(panel(), "Total target", "rentalAmount");
    set(panel(), "Currency code", "eur");
    await click(page, "Set total", panel());
    await click(page, "Apply table mapping", panel());
    expect(within(panel()).getByRole("alert")).toHaveTextContent("Invalid field, filter or total mapping");
    await click(page, "Remove", rowOf(panel(), "rentalAmount · sum · EUR"));
    set(panel(), "Currency field", "currency");
    await click(page, "Set total", panel());
    await click(page, "Apply table mapping", panel());
    expect(await savedSection(page, template, "contracts")).toMatchObject({
      totals: [
        {
          operation: "sum",
          targetField: "rentalAmount",
          unit: { kind: "currency", code: "EUR", currencyField: "currency" },
        },
      ],
    });
  });

  it("supports quantity sums and record counts", async () => {
    const { page } = await openTable();
    set(panel(), "Total target", "rentalAmount");
    set(panel(), "Total unit kind", "quantity");
    set(panel(), "Quantity unit", "keys");
    await click(page, "Set total", panel());
    expect(within(panel()).getByText("rentalAmount · sum · keys")).toBeVisible();
    set(panel(), "Total operation", "count");
    await click(page, "Set total", panel());
    expect(within(panel()).getByText("rentalAmount · count")).toBeVisible();
    await click(page, "Remove", rowOf(panel(), "rentalAmount"));
    await click(page, "Set total", panel());
    expect(within(panel()).getByRole("alert")).toHaveTextContent("Choose a numeric column other than the first.");
  });

  it("asks for at least one column", async () => {
    const { page } = await openTable({ columns: [{ field: "status", header: "Status" }] });
    await click(page, "Remove", rowOf(panel(), "status"));
    await click(page, "Apply table mapping", panel());
    expect(within(panel()).getByRole("alert")).toHaveTextContent("Select unique columns");
  });

  it("cannot be mapped when its source is no longer offered", async () => {
    const { page } = await openSection(contractsTable, "A3 contracts", { sources: [] });
    expect(within(panel()).getByRole("alert")).toHaveTextContent("Source descriptor unavailable");
    expect(within(panel()).getByRole("button", { name: "Apply table mapping" })).toBeDisabled();
    expect(options(panel(), "Available field")).toEqual(["Select field"]);
    expect(page.sent("POST", "/api/report-builder/templates/save")).toEqual([]);
  });
});
