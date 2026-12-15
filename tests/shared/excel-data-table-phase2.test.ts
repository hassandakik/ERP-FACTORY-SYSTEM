import { describe, expect, it } from "vitest";
import { createColumnHeaderContract, updateHeaderSelectionValues } from "@shared/columnHeaderFilters";
import { applyLoadedColumnHeaders, loadedColumnFacet } from "@shared/loadedColumnHeaders";
import {
  excelColumnSchema,
  excelHeaderValue,
  scopedHeaderEncoded,
  serverResultMatches,
  withHeaderCondition,
  withHeaderSelection,
} from "../../client/src/components/ui/data-table-excel-model";
import { defined } from "@shared/defined";

describe("Phase 2 opt-in Excel column contracts", () => {
  const kinds = { qty: "number", name: "text" } as const;
  const fields = ["qty", "name"] as const;
  const rows = [
    { qty: 0, name: "A" },
    { qty: 3, name: "A" },
    { qty: 3, name: "B" },
    { qty: 7, name: "B" },
  ];
  const values = { qty: (r: (typeof rows)[number]) => String(r.qty), name: (r: (typeof rows)[number]) => r.name };
  it("enables strict comparisons only for opted-in loaded contracts", () => {
    const encoded = JSON.stringify({ filters: {}, conditions: { qty: { operator: "gt", value: "3" } } });
    expect(createColumnHeaderContract(fields, kinds).parse(encoded)).toBeNull();
    const query = defined(createColumnHeaderContract(fields, kinds, true).parse(encoded), "query");
    expect(applyLoadedColumnHeaders(rows, query, values, kinds)).toEqual([rows[3]]);
    expect(
      applyLoadedColumnHeaders(
        rows,
        { filters: {}, conditions: { qty: { operator: "lt", value: "3" } } },
        values,
        kinds
      )
    ).toEqual([rows[0]]);
  });
  it("retains blank, zero and exact text identity", () => {
    expect([
      excelHeaderValue(""),
      excelHeaderValue(" "),
      excelHeaderValue(null),
      excelHeaderValue(0),
      excelHeaderValue("001"),
    ]).toEqual([null, null, null, "0", "001"]);
    expect(
      loadedColumnFacet<(typeof rows)[number], "qty" | "name">(
        rows,
        { filters: { name: { mode: "include", values: ["A"] } } },
        values,
        "qty",
        kinds
      )
    ).toEqual(["0", "3"]);
  });
  it("never interprets other-scope results as the current page", () => {
    const state = { scope: "company-A", encoded: "rules", requestKey: "page-1" };
    expect(scopedHeaderEncoded("company-B", state)).toBe("");
    expect(serverResultMatches("company-B", "rules", "page-1", state)).toBe(false);
    expect(serverResultMatches("company-A", "", "page-1", state)).toBe(false);
    expect(serverResultMatches("company-A", "rules", "page-2", state)).toBe(false);
    expect(serverResultMatches("company-A", "rules", "page-1", state)).toBe(true);
  });
  it("replaces one field's rule without changing another field", () => {
    const previous = { filters: { name: { mode: "include" as const, values: ["A"] } } };
    const next = withHeaderCondition(previous, "qty", { operator: "gte", value: "3" });
    expect(next.filters.name).toEqual(previous.filters.name);
    expect(withHeaderSelection(next, "qty", { mode: "include", values: ["0"] }).conditions?.qty).toBeUndefined();
    expect(next.conditions?.qty?.operator).toBe("gte");
  });
  it("changes only loaded search matches without dropping outside choices", () => {
    expect(updateHeaderSelectionValues({ mode: "include", values: ["outside", "A"] }, ["A", "B"], true)).toEqual({
      mode: "include",
      values: ["outside", "A", "B"],
    });
    expect(updateHeaderSelectionValues({ mode: "exclude", values: ["outside", "A"] }, ["A", "B"], true)).toEqual({
      mode: "exclude",
      values: ["outside"],
    });
    expect(updateHeaderSelectionValues({ mode: "exclude", values: ["outside"] }, [null, "B"], false)).toEqual({
      mode: "exclude",
      values: ["outside", null, "B"],
    });
  });
  it("uses explicit visible column metadata and rejects unsafe row spans or missing accessors", () => {
    const columns = [
      { id: "qty", header: "Qty", excelFilter: { label: "Qty", kind: "number" as const, value: values.qty } },
      false as const,
      { id: "actions", header: "", phone: "actions" as const },
    ];
    const schema = excelColumnSchema(columns, "loaded");
    expect(schema.valid).toBe(true);
    expect(schema.fields).toEqual(["qty"]);
    expect(
      excelColumnSchema(
        [
          {
            id: "qty",
            header: "Qty",
            rowSpan: () => 2,
            excelFilter: { label: "Qty", kind: "number", value: values.qty },
          },
        ],
        "loaded"
      ).valid
    ).toBe(false);
    expect(
      excelColumnSchema([{ id: "qty", header: "Qty", excelFilter: { label: "Qty", kind: "number" } }], "loaded").valid
    ).toBe(false);
  });
});
