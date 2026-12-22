import { describe, expect, it } from "vitest";
import type { ReportSourceId, ReportSourceResult, ReportSourceRow } from "@shared/reportBuilder/dataSources";
import type { TemplateBinding } from "@shared/reportBuilder/templateDefinition";
import { checkSelection } from "../server/services/reportBuilder/report-generation/selectionReconciliation";

const TEMPLATE = "00000000-0000-4000-8000-000000000005";
const binding = (fields: Partial<TemplateBinding>) => ({ companyIds: [1, 2], ...fields }) as TemplateBinding;
const row = (fields: Partial<ReportSourceRow>) => ({ companyId: 1, ...fields }) as ReportSourceRow;
const data = (source: ReportSourceId, rows: Partial<ReportSourceRow>[], companyIds = [2, 1]): ReportSourceResult => ({
  source,
  companyIds,
  rows: rows.map(row),
  columns: [],
  emptyCompanyIds: [],
  basis: "current-state",
  from: null,
  asOf: null,
  consistency: "single-read-transaction",
});

const passes = (b: TemplateBinding, d: ReportSourceResult) => expect(() => checkSelection(b, d)).not.toThrow();
const fails = (b: TemplateBinding, d: ReportSourceResult) =>
  expect(() => checkSelection(b, d)).toThrow("Reconciliation failed");

describe("report selection reconciliation scope", () => {
  it("refuses another source, other companies or rows outside the captured companies", () => {
    const b = binding({ source: "account-balances" });
    passes(b, data("account-balances", []));
    fails(b, data("erp-logistics", []));
    fails(b, data("account-balances", [], [1]));
    fails(b, data("account-balances", [{ companyId: 3 }]));
  });
});

describe("manual inputs", () => {
  const manual = binding({
    source: "manual-inputs",
    manualInputs: {
      templateId: TEMPLATE,
      entries: [
        { key: "cash", kind: "money", currency: "USD" },
        { key: "bales", kind: "quantity", unit: "bale" },
        { key: "note", kind: "text" },
      ],
    },
  });
  const rows = [
    { inputKey: "cash", templateId: TEMPLATE, kind: "money", currency: "USD", revision: 1 },
    { inputKey: "bales", templateId: TEMPLATE, kind: "quantity", unit: "bale", revision: 2 },
    { inputKey: "note", templateId: TEMPLATE, kind: "text", revision: 3 },
  ] as Partial<ReportSourceRow>[];

  it("accepts exactly one current revision per configured input", () => {
    passes(manual, data("manual-inputs", rows));
  });

  it("refuses missing, duplicated, foreign or mistyped inputs", () => {
    fails(binding({ source: "manual-inputs" }), data("manual-inputs", rows));
    fails(manual, data("manual-inputs", rows.slice(1)));
    fails(manual, data("manual-inputs", [rows[0], rows[0], rows[2]]));
    fails(manual, data("manual-inputs", [{ ...rows[0], inputKey: "other" }, rows[1], rows[2]]));
    fails(manual, data("manual-inputs", [{ ...rows[0], templateId: 6 }, rows[1], rows[2]]));
    fails(manual, data("manual-inputs", [{ ...rows[0], kind: "text" }, rows[1], rows[2]]));
    fails(manual, data("manual-inputs", [{ ...rows[0], revision: 1.5 }, rows[1], rows[2]]));
    fails(manual, data("manual-inputs", [{ ...rows[0], revision: 0 }, rows[1], rows[2]]));
    fails(manual, data("manual-inputs", [{ ...rows[0], currency: "EUR" }, rows[1], rows[2]]));
    fails(manual, data("manual-inputs", [rows[0], { ...rows[1], unit: "kg" }, rows[2]]));
  });
});

describe("account statements", () => {
  const statement = binding({
    source: "account-statement",
    recordIds: [44],
    accountKind: "ledger",
  });

  it("accepts only lines of the selected account and kind", () => {
    passes(statement, data("account-statement", [{ accountId: 44, accountKind: "ledger" }]));
    fails(statement, data("account-statement", [{ accountId: 45, accountKind: "ledger" }]));
    fails(statement, data("account-statement", [{ accountId: 44, accountKind: "bank" }]));
    fails(
      binding({ source: "account-statement", accountKind: "ledger" }),
      data("account-statement", [{ accountId: 44, accountKind: "ledger" }])
    );
  });
});

describe("account selections", () => {
  const selected = binding({
    source: "account-balances",
    accountSelections: [
      { companyId: 1, accountKind: "ledger", accountId: 10 },
      { companyId: 2, accountKind: "bank", accountId: 20 },
    ],
  });

  it("accepts each selected account exactly once", () => {
    passes(
      selected,
      data("account-balances", [
        { companyId: 2, kind: "bank", recordId: 20 },
        { companyId: 1, kind: "ledger", recordId: 10 },
      ])
    );
  });

  it("refuses unknown kinds, unselected, repeated or missing accounts", () => {
    fails(selected, data("account-balances", [{ companyId: 1, kind: "voucher", recordId: 10 }]));
    fails(selected, data("account-balances", [{ companyId: 1, kind: "ledger", recordId: 11 }]));
    fails(
      selected,
      data("account-balances", [
        { companyId: 1, kind: "ledger", recordId: 10 },
        { companyId: 1, kind: "ledger", recordId: 10 },
      ])
    );
    fails(selected, data("account-balances", [{ companyId: 1, kind: "ledger", recordId: 10 }]));
  });
});

describe("intercompany links", () => {
  const links = binding({ source: "intercompany-links", recordIds: [7, 8] });

  it("accepts each selected link whose destination is a captured company", () => {
    passes(
      links,
      data("intercompany-links", [
        { recordId: 7, destinationCompanyId: 2 },
        { recordId: 8, destinationCompanyId: "1" },
      ])
    );
  });

  it("refuses other links, outside destinations and missing links", () => {
    fails(links, data("intercompany-links", [{ recordId: 9, destinationCompanyId: 2 }]));
    fails(
      links,
      data("intercompany-links", [
        { recordId: 7, destinationCompanyId: 3 },
        { recordId: 8, destinationCompanyId: 2 },
      ])
    );
    fails(links, data("intercompany-links", [{ recordId: 7, destinationCompanyId: 2 }]));
    fails(
      binding({ source: "intercompany-links" }),
      data("intercompany-links", [{ recordId: 7, destinationCompanyId: 2 }])
    );
  });
});

describe("record selections", () => {
  it("accepts the shared record list for every selected company", () => {
    const shared = binding({ source: "erp-containers", recordIds: [3] });
    passes(
      shared,
      data("erp-containers", [
        { companyId: 1, recordId: 3 },
        { companyId: 2, recordId: 3 },
      ])
    );
    fails(shared, data("erp-containers", [{ companyId: 1, recordId: 3 }]));
    fails(
      shared,
      data("erp-containers", [
        { companyId: 1, recordId: 3 },
        { companyId: 2, recordId: 4 },
      ])
    );
  });

  it("uses per-company records, falls back to the shared list and checks the account kind", () => {
    const perCompany = binding({
      source: "account-balances",
      companyRecords: [{ companyId: 1, recordIds: [5] }],
      accountKind: "supplier",
    });
    passes(perCompany, data("account-balances", [{ companyId: 1, recordId: 5, kind: "supplier" }]));
    fails(perCompany, data("account-balances", [{ companyId: 1, recordId: 5, kind: "ledger" }]));
    const mixed = binding({
      source: "account-balances",
      recordIds: [9],
      companyRecords: [{ companyId: 2, recordIds: [6] }],
    });
    passes(
      mixed,
      data("account-balances", [
        { companyId: 1, recordId: 9, kind: "ledger" },
        { companyId: 2, recordId: 6, kind: "ledger" },
      ])
    );
  });

  it("does not check records when the binding selects none", () => {
    passes(binding({ source: "account-balances" }), data("account-balances", [{ companyId: 1, recordId: 1 }]));
  });
});
