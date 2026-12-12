/**
 * The report builder's cross-field worksheet checks name each inconsistency a
 * template can carry: repeated or cyclic sections, formatting that points at
 * nothing, financial and statement sections bound to the wrong sources, an
 * operational or duty table without its logistics cohort and visible basis,
 * and totals that target a missing, repeated or label column.
 */
import { describe, expect, it } from "vitest";
import { validateWorksheet } from "../shared/reportBuilder/templateDefinitionChecks";
import type { TemplateDefinition, TemplateWorksheet } from "../shared/reportBuilder/templateDefinition";

type Loose = Record<string, unknown>;
const binding = (key: string, source: string, extra: Loose = {}) => ({ key, source, companyIds: [1], ...extra });

function issues(sections: Loose[], bindings: Loose[] = [], extra: { origin?: string; formatting?: Loose } = {}) {
  const found: string[] = [];
  const definition = { origin: extra.origin ?? "imported", bindings } as unknown as TemplateDefinition;
  const sheet = { sections, formatting: extra.formatting } as unknown as TemplateWorksheet;
  validateWorksheet(definition, sheet, (message) => found.push(message));
  return found;
}

const at = (row: number) => ({ anchor: { row, column: 1 } });
const table = (key: string, overrides: Loose = {}): Loose => ({
  key,
  kind: "table",
  ...at(1),
  bindingKey: "rows",
  columns: [{ field: "label" }, { field: "amount" }],
  filters: [],
  totals: [],
  ...overrides,
});

describe("report template worksheet checks", () => {
  it("accepts a consistent table worksheet", () => {
    expect(issues([table("t1", { totals: [{ targetField: "amount" }] })], [binding("rows", "erp-sales")])).toEqual([]);
  });

  it("reports repeated sections, shared fixed anchors and broken placement chains", () => {
    const pending = (key: string, extra: Loose = {}) => ({ key, kind: "pending", ...at(1), ...extra });
    expect(issues([pending("a"), pending("a")])).toEqual(["Duplicate section", "Duplicate fixed section anchor"]);
    expect(issues([pending("a", { placement: { relativeTo: "missing" } })])).toEqual([
      "Missing or cyclic section dependency",
    ]);
    expect(
      issues([
        pending("a", { placement: { relativeTo: "b" } }),
        pending("b", { ...at(2), placement: { relativeTo: "a" } }),
      ])
    ).toEqual(["Missing or cyclic section dependency", "Missing or cyclic section dependency"]);
  });

  it("reports formatting that names an unknown section, field or condition", () => {
    const financial = {
      key: "fin",
      kind: "financial",
      ...at(5),
      financial: { columns: [{ field: "balance" }], groups: [] },
    };
    const formatting = {
      imported: { samples: [{ sectionKey: "gone" }] },
      overrides: [
        { sectionKey: "nowhere" },
        { sectionKey: "pend" },
        { sectionKey: "t1", field: "missing" },
        { sectionKey: "fin", field: "balance" },
      ],
      rules: [{ sectionKey: "t1", field: "amount", conditionField: "absent" }],
    };
    expect(
      issues([table("t1"), financial, { key: "pend", kind: "pending", ...at(9) }], [binding("rows", "erp-sales")], {
        origin: "blank",
        formatting,
      })
    ).toEqual([
      "Native template cannot reference imported styles",
      "Unknown style sample section",
      "Unknown formatting section",
      "Unknown formatting section",
      "Unknown formatting field",
      "Unknown condition field",
    ]);
  });

  it("requires account balance and intercompany link bindings in financial analysis", () => {
    const financial = {
      key: "fin",
      kind: "financial",
      ...at(1),
      financial: { columns: [], groups: [{ bindingKey: "sales" }], elimination: { bindingKey: "sales" } },
    };
    expect(issues([financial], [binding("sales", "erp-sales")])).toEqual([
      "Financial analysis requires account balance bindings",
      "Elimination requires explicit intercompany link binding",
    ]);
  });

  it("reports a table without its binding, with a repeated field, filter or total, or totalling its label", () => {
    expect(issues([table("t1", { bindingKey: "absent" })])).toEqual(["Invalid table binding or duplicate field"]);
    expect(
      issues(
        [
          table("t1", {
            columns: [{ field: "label" }, { field: "label" }],
            filters: [{ field: "label" }, { field: "label" }],
            totals: [{ targetField: "label" }, { targetField: "label" }, { targetField: "ghost" }],
          }),
        ],
        [binding("rows", "erp-sales")]
      )
    ).toEqual([
      "Invalid table binding or duplicate field",
      "Duplicate table filter",
      "Invalid total target",
      "First column is reserved for the footer label",
    ]);
  });

  it("checks statement enrichment bindings, company scope and visible provenance", () => {
    const statement = { containerBindingKey: "containers", dueDateBindingKey: "due" };
    expect(
      issues(
        [table("t1", { statement, columns: [{ field: "label" }, { field: "mappingBasis" }] })],
        [
          binding("rows", "account-statement"),
          binding("containers", "erp-containers"),
          binding("due", "transporter-due-dates"),
        ]
      )
    ).toEqual([]);
    expect(
      issues(
        [table("t1", { statement, columns: [{ field: "label" }, { field: "dueDate" }] })],
        [
          binding("rows", "erp-sales"),
          binding("containers", "erp-containers", { companyIds: [2] }),
          binding("due", "erp-containers"),
        ]
      )
    ).toEqual([
      "Invalid statement enrichment binding",
      "Statement enrichment requires matching company scope",
      "Statement enrichment requires matching company scope",
      "Statement enrichment requires visible provenance",
    ]);
    expect(
      issues(
        [
          table("t1", {
            statement: { containerBindingKey: "rows" },
            operational: { mode: "status", additionalBindingKeys: [], deadlineOverrides: [] },
            columns: [{ field: "label" }, { field: "mappingBasis" }, { field: "dueDate" }],
          }),
        ],
        [binding("rows", "account-statement", { companyIds: [1, 2] })]
      )
    ).toEqual(
      expect.arrayContaining([
        "Invalid statement enrichment binding",
        "Statement enrichment requires matching company scope",
        "Statement enrichment requires visible provenance",
      ])
    );
  });

  it("checks operational logistics cohorts, overrides and visible amount basis", () => {
    const operational = {
      mode: "status",
      additionalBindingKeys: ["rows", "sales"],
      deadlineOverrides: [{ transporter: "Acme " }, { transporter: "acme" }],
    };
    expect(
      issues(
        [table("t1", { operational, columns: [{ field: "label" }, { field: "storedAmount" }] })],
        [binding("rows", "erp-logistics"), binding("sales", "erp-sales")]
      )
    ).toEqual([
      "Duplicate operational binding",
      "Operational table requires logistics sources",
      "Duplicate deadline override",
      "Stored container amounts require visible source basis",
    ]);
  });

  it("requires complete cohorts, a balance mapping and visible basis for duty estimates", () => {
    const duties = (extra: Loose) => ({
      mode: "duties",
      additionalBindingKeys: ["sp"],
      deadlineOverrides: [],
      balanceBindingKey: "balances",
      agents: [{ companyId: 1 }],
      ...extra,
    });
    const allocated = [{ field: "label" }, { field: "allocationBasis" }];
    expect(
      issues(
        [table("t1", { operational: duties({}), columns: allocated })],
        [binding("rows", "erp-logistics"), binding("sp", "sp-logistics"), binding("balances", "account-balances")]
      )
    ).toEqual([]);
    expect(
      issues(
        [table("t1", { operational: duties({ agents: [{ companyId: 1 }, { companyId: 1 }] }), columns: allocated })],
        [
          binding("rows", "erp-logistics", { recordIds: [4] }),
          binding("sp", "sp-logistics"),
          binding("balances", "account-balances"),
        ]
      )
    ).toEqual([
      "Duty allocation requires complete unfiltered source cohorts",
      "Duty estimates require explicit balance mappings and visible allocation basis",
    ]);
    expect(
      issues(
        [table("t1", { operational: duties({ additionalBindingKeys: ["gone"] }) })],
        [binding("rows", "erp-logistics", { companyRecords: {} }), binding("balances", "erp-sales")]
      )
    ).toEqual([
      "Operational table requires logistics sources",
      "Duty allocation requires complete unfiltered source cohorts",
      "Duty estimates require explicit balance mappings and visible allocation basis",
    ]);
  });
});
