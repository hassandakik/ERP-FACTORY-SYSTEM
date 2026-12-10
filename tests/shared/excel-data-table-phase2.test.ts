import { describe, expect, it } from "vitest";
import { createColumnHeaderContract } from "@shared/columnHeaderFilters";
import { applyLoadedColumnHeaders, loadedColumnFacet } from "@shared/loadedColumnHeaders";
import { excelColumnSchema, excelHeaderValue, scopedHeaderEncoded, serverResultMatches, withHeaderCondition, withHeaderSelection } from "../../client/src/components/ui/data-table-excel-model";

describe("Phase 2 opt-in Excel column contracts", () => {
  const kinds = { qty: "number", name: "text" } as const;
  const fields = ["qty", "name"] as const;
  const rows = [{ qty: 0, name: "A" }, { qty: 3, name: "A" }, { qty: 3, name: "B" }, { qty: 7, name: "B" }];
  const values = { qty: (r: typeof rows[number]) => String(r.qty), name: (r: typeof rows[number]) => r.name };
  it("enables strict comparisons only for opted-in loaded contracts", () => {
    const encoded = JSON.stringify({ filters: {}, conditions: { qty: { operator: "gt", value: "3" } } });
    expect(createColumnHeaderContract(fields, kinds).parse(encoded)).toBeNull();
    const query = createColumnHeaderContract(fields, kinds, true).parse(encoded)!;
    expect(applyLoadedColumnHeaders(rows, query, values, kinds)).toEqual([rows[3]]);
    expect(applyLoadedColumnHeaders(rows, { filters: {}, conditions: { qty: { operator: "lt", value: "3" } } }, values, kinds)).toEqual([rows[0]]);
  });
  it("retains blank, zero and exact text identity", () => {
    expect([excelHeaderValue(""), excelHeaderValue(" "), excelHeaderValue(null), excelHeaderValue(0), excelHeaderValue("001")]).toEqual([null, null, null, "0", "001"]);
    expect(loadedColumnFacet(rows, { filters: { name: { mode: "include", values: ["A"] } } }, values, "qty", kinds)).toEqual(["0", "3"]);
  });
  it("never interprets other-scope results as the current page", () => {
    const state = { scope: "company-A", encoded: "rules" };
    expect(scopedHeaderEncoded("company-B", state)).toBe("");
    expect(serverResultMatches("company-B", "rules", state)).toBe(false);
    expect(serverResultMatches("company-A", "", state)).toBe(false);
    expect(serverResultMatches("company-A", "rules", state)).toBe(true);
  });
  it("replaces one field's rule without changing another field", () => {
    const previous = { filters: { name: { mode: "include" as const, values: ["A"] } } };
    const next = withHeaderCondition(previous, "qty", { operator: "gte", value: "3" });
    expect(next.filters.name).toEqual(previous.filters.name);
    expect(withHeaderSelection(next, "qty", { mode: "include", values: ["0"] }).conditions?.qty).toBeUndefined();
    expect(next.conditions?.qty?.operator).toBe("gte");
  });
  it("uses explicit visible column metadata and rejects unsafe row spans or missing accessors", () => {
    const columns = [{ id: "qty", header: "Qty", excelFilter: { label: "Qty", kind: "number" as const, value: values.qty } },
      false as const, { id: "actions", header: "", phone: "actions" as const }];
    const schema = excelColumnSchema(columns, "loaded");
    expect(schema.valid).toBe(true);
    expect(schema.fields).toEqual(["qty"]);
    expect(excelColumnSchema([{ id: "qty", header: "Qty", rowSpan: () => 2, excelFilter: { label: "Qty", kind: "number", value: values.qty } }], "loaded").valid).toBe(false);
    expect(excelColumnSchema([{ id: "qty", header: "Qty", excelFilter: { label: "Qty", kind: "number" } }], "loaded").valid).toBe(false);
  });
});
