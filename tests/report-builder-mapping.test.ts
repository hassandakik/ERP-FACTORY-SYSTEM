import { describe, expect, it } from "vitest";
import {
  checkedMembers,
  toggleMember,
  checkedBinding,
  makeAccountBinding,
  mappedColumns,
  parseFilterValue,
  checkedTable,
  type MappingCatalog,
} from "../client/src/components/report-builder/mappingModel";
import { templateDefinitionSchema } from "../shared/reportBuilder/templateDefinition";
import type { ReportAccountIdentity, ReportSourceColumn } from "../shared/reportBuilder/dataSources";
const members: ReportAccountIdentity[] = [
  { companyId: 1, accountKind: "ledger", accountId: 7 },
  { companyId: 2, accountKind: "bank", accountId: 7 },
];
const column: ReportSourceColumn = { key: "recordId", type: "integer", nullable: false };
const catalog: MappingCatalog = {
  companies: [
    { companyId: 1, name: "Synthetic A", appMode: "ERP" },
    { companyId: 2, name: "Synthetic B", appMode: "Factory" },
  ],
  sources: [
    { id: "account-balances", label: "Balance", basis: "posted-ledger-usd", notes: "", columns: [column] },
    { id: "account-statement", label: "Statement", basis: "posted-ledger-usd", notes: "", columns: [column] },
    { id: "erp-containers", label: "Containers", basis: "current-state", notes: "", columns: [column] },
    { id: "account-fx-closing", label: "FX", basis: "monetary-closing", notes: "", columns: [column] },
    { id: "manual-inputs", label: "Manual", basis: "report-manual-input", notes: "", columns: [column] },
  ],
};
describe("guided report mapping", () => {
  it("retains full account identity across companies and types", () => {
    const selected = checkedMembers(members, catalog);
    expect(selected).toEqual(members);
    expect(toggleMember(selected, members[0], catalog)).toEqual([members[1]]);
    expect(toggleMember([members[0]], members[1], catalog)).toEqual(members);
  });
  it("rejects duplicate accounts or unavailable companies", () => {
    expect(() => checkedMembers([...members, members[0]], catalog)).toThrow();
    expect(() => checkedMembers([{ ...members[0], companyId: 3 }], catalog)).toThrow();
  });
  it("constructs explicit multi-company balance selections", () => {
    expect(
      makeAccountBinding(
        { key: "cash", source: "account-balances", members, period: { mode: "month-to-date" } },
        catalog
      )
    ).toMatchObject({
      companyIds: [1, 2],
      accountSelections: members,
      maxRows: 2,
    });
  });
  it("requires one account for a statement and validates FX mode", () => {
    expect(() =>
      makeAccountBinding({ key: "x", source: "account-statement", members, period: { mode: "report-date" } }, catalog)
    ).toThrow();
    expect(
      makeAccountBinding(
        { key: "x", source: "account-statement", members: [members[0]], period: { mode: "report-date" } },
        catalog
      )
    ).toMatchObject({
      recordIds: [7],
      accountKind: "ledger",
    });
    expect(() =>
      makeAccountBinding(
        {
          key: "x",
          source: "account-fx-closing",
          members,
          period: { mode: "month-to-date" },
          fxClosing: { mode: "native", currency: "USD" },
        },
        catalog
      )
    ).toThrow();
  });
  it("denies unavailable source and historical current-state mappings", () => {
    expect(() =>
      checkedBinding({ key: "x", source: "stock-item-master", companyIds: [1], period: { mode: "current" } }, catalog)
    ).toThrow();
    expect(() =>
      checkedBinding({ key: "x", source: "erp-containers", companyIds: [1], period: { mode: "report-date" } }, catalog)
    ).toThrow();
  });
  it("requires a single owning company and unique typed manual keys", () => {
    const manualInputs = {
      templateId: "00000000-0000-4000-8000-000000000001",
      entries: [{ key: "budget", kind: "money", currency: "USD" }],
    };
    const input = {
      key: "manual",
      source: "manual-inputs",
      companyIds: [1],
      period: { mode: "report-date" },
      manualInputs,
    };
    expect(checkedBinding(input, catalog).manualInputs).toEqual(manualInputs);
    expect(() => checkedBinding({ ...input, companyIds: [1, 2] }, catalog)).toThrow();
    expect(() =>
      checkedBinding(
        { ...input, manualInputs: { ...manualInputs, entries: [...manualInputs.entries, ...manualInputs.entries] } },
        catalog
      )
    ).toThrow();
  });
  it("parses typed exact filters without conflating zero, empty and null", () => {
    expect(parseFilterValue(column, "0", false)).toBe(0);
    expect(() => parseFilterValue(column, "", false)).toThrow();
    expect(() => parseFilterValue(column, "0", true)).toThrow();
    expect(parseFilterValue({ ...column, type: "decimal", nullable: true }, "0.00", false)).toBe("0.00");
    expect(parseFilterValue({ ...column, type: "decimal", nullable: true }, "0", true)).toBeNull();
    expect(() => parseFilterValue({ ...column, type: "date" }, "2026-02-30", false)).toThrow();
  });
  it("resolves only catalog fields and rejects unmapped columns", () => {
    const d = templateDefinitionSchema.parse({
      version: 1,
      origin: "blank",
      importReview: "not-required",
      bindings: [{ key: "x", source: "erp-containers", companyIds: [1], period: { mode: "current" } }],
      worksheets: [
        {
          key: "sheet",
          name: "Sheet",
          sections: [
            {
              key: "table",
              kind: "table",
              bindingKey: "x",
              anchor: { row: 1, column: 1 },
              columns: [{ field: "recordId", header: "ID" }],
            },
          ],
        },
      ],
    });
    const s = d.worksheets[0].sections[0];
    if (s.kind !== "table") throw Error("Expected table");
    expect(mappedColumns(s, d, catalog)).toEqual([column]);
    expect(checkedTable(s, [column])).toEqual(s);
    expect(() => checkedTable({ ...s, columns: [{ field: "unknown", header: "Unknown" }] }, [column])).toThrow();
  });
});
