import { describe, expect, it, vi } from "vitest";
import {
  blankTemplateDefinition,
  compileTemplateSnapshot,
  templateDefinitionSchema,
} from "../shared/reportBuilder/templateDefinition";
import { createTemplateSchema, saveTemplateDraftSchema } from "../shared/reportBuilder/templateCommands";
import {
  createTenantDatabaseScope,
  runWithDatabaseScopeRuntimeContext,
} from "../server/services/security/databaseScopeRuntimeContext";

vi.mock("../server/services/reportBuilder/source-engine/sourceEngine", () => ({
  assertIndependentReportTransaction: vi.fn(),
  listReportSourceDescriptors: () => [{ id: "account-balances", columns: [{ key: "closing" }] }],
}));

import { templateReadinessIssues } from "../server/services/reportBuilder/financial-amounts/templateValidation";
import {
  authorizeDefinition,
  templateContext,
  type TemplateGrant,
} from "../server/services/reportBuilder/templateAccess";

const definition = templateDefinitionSchema.parse({
  version: 1,
  origin: "blank",
  importReview: "not-required",
  worksheets: [
    {
      key: "summary",
      name: "Analysis",
      sections: [
        {
          key: "cash",
          kind: "table",
          anchor: { row: 2, column: 1 },
          bindingKey: "cash",
          columns: [{ field: "closing", header: "Closing" }],
        },
      ],
    },
  ],
  bindings: [
    {
      key: "cash",
      source: "account-balances",
      companyIds: [1, 2],
      companyRecords: [
        { companyId: 1, recordIds: [11] },
        { companyId: 2, recordIds: [22] },
      ],
      accountKind: "ledger",
      period: { mode: "month-to-date" },
    },
  ],
});

describe("template definition", () => {
  it("compiles relative worksheet periods at generation time", () => {
    const request = compileTemplateSnapshot(definition, "2026-11-24", "Asia/Beirut");
    expect(request?.datasets[0].request).toMatchObject({
      from: "2026-11-01",
      asOf: "2026-11-24",
      companyIds: [1, 2],
    });
    expect(compileTemplateSnapshot(definition, "2027-01-02", "UTC")?.datasets[0].request.from).toBe("2027-01-01");
    expect(compileTemplateSnapshot(blankTemplateDefinition(), "2026-11-24", "UTC")).toBeNull();
  });
  it("rejects duplicate worksheet names and missing binding keys", () => {
    expect(
      templateDefinitionSchema.safeParse({
        ...definition,
        worksheets: [definition.worksheets[0], { ...definition.worksheets[0], key: "another", name: "ANALYSIS" }],
      }).success
    ).toBe(false);
    expect(templateDefinitionSchema.safeParse({ ...definition, bindings: [] }).success).toBe(false);
  });
  it("rejects invalid names, source parameters and arbitrary SQL", () => {
    expect(
      templateDefinitionSchema.safeParse({
        ...definition,
        worksheets: [{ ...definition.worksheets[0], name: "Invalid/Name" }],
      }).success
    ).toBe(false);
    expect(
      templateDefinitionSchema.safeParse({
        ...definition,
        bindings: [{ ...definition.bindings[0], sql: "SELECT * FROM users" }],
      }).success
    ).toBe(false);
    expect(
      templateDefinitionSchema.safeParse({
        ...definition,
        bindings: [{ ...definition.bindings[0], period: { mode: "current" } }],
      }).success
    ).toBe(false);
  });
  it("checks readiness separately from draft validity", () => {
    expect(templateReadinessIssues(definition)).toEqual([]);
    expect(templateReadinessIssues(blankTemplateDefinition())).toContainEqual({ code: "NO_WORKSHEETS" });
    const draft = templateDefinitionSchema.parse({
      ...definition,
      origin: "imported",
      importReview: "pending",
      worksheets: [
        {
          key: "sheet",
          name: "Sheet",
          sections: [{ key: "unmapped", kind: "pending", anchor: { row: 1, column: 1 }, label: "Unmapped" }],
        },
      ],
      bindings: [],
    });
    expect(templateReadinessIssues(draft).map((issue) => issue.code)).toEqual([
      "IMPORT_REVIEW_REQUIRED",
      "IMPORTED_STYLE_MAPPING_REQUIRED",
      "UNMAPPED_SECTION",
    ]);
    const wrong = templateDefinitionSchema.parse({
      ...definition,
      worksheets: [
        {
          ...definition.worksheets[0],
          sections: [{ ...definition.worksheets[0].sections[0], columns: [{ field: "unknown", header: "Unknown" }] }],
        },
      ],
    });
    expect(templateReadinessIssues(wrong).map((issue) => issue.code)).toContain("UNKNOWN_SOURCE_FIELD");
  });
  it("reports readiness issues in sheet, section and binding order with their locations", () => {
    const table = definition.worksheets[0].sections[0];
    const mixed = templateDefinitionSchema.parse({
      ...definition,
      worksheets: [
        {
          key: "first",
          name: "First",
          sections: [
            { key: "wide", kind: "label", anchor: { row: 1, column: 512 }, text: "Too wide", span: 2 },
            { key: "todo", kind: "pending", anchor: { row: 1, column: 1 }, label: "Todo" },
            {
              ...table,
              anchor: { row: 3, column: 1 },
              columns: [
                { field: "closing", header: "Closing" },
                { field: "missing", header: "Missing" },
              ],
            },
          ],
        },
        { key: "second", name: "Second", sections: [] },
      ],
      bindings: [...definition.bindings, { ...definition.bindings[0], key: "spare" }],
    });
    expect(templateReadinessIssues(mixed)).toEqual([
      { code: "SECTION_OUTSIDE_WORKSHEET", sheetKey: "first", sectionKey: "wide" },
      { code: "UNMAPPED_SECTION", sheetKey: "first", sectionKey: "todo" },
      { code: "UNKNOWN_SOURCE_FIELD", sheetKey: "first", sectionKey: "cash", bindingKey: "cash" },
      { code: "EMPTY_WORKSHEET", sheetKey: "second" },
      { code: "UNUSED_BINDING", bindingKey: "spare" },
    ]);
  });
  it("validates commands and defaults without trusting actor or company from JSON", () => {
    expect(createTemplateSchema.parse({ name: "  Daily  " })).toMatchObject({ name: "Daily", retentionDays: 365 });
    expect(createTemplateSchema.safeParse({ name: "Daily", companyId: 5 }).success).toBe(false);
    expect(saveTemplateDraftSchema.safeParse({ definition }).success).toBe(false);
  });
});

describe("template authorization", () => {
  const grant: TemplateGrant = {
    actorId: "test",
    canManage: async () => true,
    canUseArtifact: async () => true,
    canBindSource: async () => true,
  };
  it("denies missing tenant scope and disallowed source companies", async () => {
    await expect(templateContext(grant, "create")).rejects.toMatchObject({ code: "FORBIDDEN" });
    await runWithDatabaseScopeRuntimeContext(createTenantDatabaseScope(1, [2]), async () => {
      const context = await templateContext(grant, "create");
      await expect(authorizeDefinition(context, definition)).rejects.toMatchObject({ code: "FORBIDDEN" });
    });
  });
  it("checks each authorized company and preserves the relative period rule", async () => {
    const canBindSource = vi.fn(async () => true);
    await runWithDatabaseScopeRuntimeContext(createTenantDatabaseScope(1, [2], "authorized-companies"), async () => {
      const context = await templateContext({ ...grant, canBindSource }, "create");
      await authorizeDefinition(context, definition);
      expect(canBindSource.mock.calls).toHaveLength(2);
      expect(canBindSource).toHaveBeenCalledWith(2, expect.objectContaining({ period: { mode: "month-to-date" } }));
    });
  });
});
