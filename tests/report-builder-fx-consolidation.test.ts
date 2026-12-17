import { describe, expect, it } from "vitest";
import {
  reportSourceRequestSchema,
  type ReportSourceResult,
  type ReportSourceRow,
} from "../shared/reportBuilder/dataSources";
import {
  templateDefinitionSchema,
  type TemplateFinancial,
  type TemplateTable,
} from "../shared/reportBuilder/templateDefinition";
import { validateDatedQuote, translateClosing } from "../server/services/reportBuilder/source-engine/fxClosingMath";
import type { MonetaryRate } from "../server/services/accounting/monetary-fx/monetaryFxRates";
import { prepareFinancialAnalysis } from "../server/services/reportBuilder/financial-amounts/financialAnalysisEngine";
import { prepareLayoutTable } from "../server/services/reportBuilder/report-generation/layoutTable";
import { normalizeSourceRequest, sha256 } from "../server/services/reportBuilder/automation-grant/snapshotProvenance";

const day = "2026-11-24";
const rate: MonetaryRate = {
  currency: "CFA",
  baseCurrency: "USD",
  effectiveDate: "2026-11-23",
  rateBasePerUnit: "0.0016666667",
  rateUnitPerBase: "600.0000000000",
  source: "DIRECT_RECORDED",
  rateId: 9,
};
const inverse: MonetaryRate = {
  currency: "EUR",
  baseCurrency: "USD",
  effectiveDate: day,
  rateBasePerUnit: "1.1000000000",
  rateUnitPerBase: "0.9090909091",
  source: "INVERSE_RECORDED",
  rateId: 10,
};

describe("dated FX monetary closing", () => {
  const base = {
    source: "account-fx-closing",
    companyIds: [1],
    asOf: day,
    accountSelections: [{ companyId: 1, accountKind: "bank", accountId: 1 }],
  };
  it("requires explicit closing scope and normalizes the CFA alias", () => {
    const request = reportSourceRequestSchema.parse({ ...base, fxClosing: { mode: "native", currency: "XOF" } });
    expect(request.fxClosing).toEqual({ mode: "native", currency: "CFA" });
    expect(
      reportSourceRequestSchema.safeParse({
        ...base,
        fxClosing: { mode: "native", currency: "EUR" },
        from: "2026-11-01",
      }).success
    ).toBe(false);
    expect(
      reportSourceRequestSchema.safeParse({
        ...base,
        accountSelections: [{ companyId: 1, accountKind: "supplier", accountId: 1 }],
        fxClosing: { mode: "translated-usd" },
      }).success
    ).toBe(false);
  });
  it("keeps native and translated request identities separate", () => {
    const native = reportSourceRequestSchema.parse({ ...base, fxClosing: { mode: "native", currency: "EUR" } });
    const converted = reportSourceRequestSchema.parse({ ...base, fxClosing: { mode: "translated-usd" } });
    expect(sha256(JSON.stringify(normalizeSourceRequest(native)))).not.toBe(
      sha256(JSON.stringify(normalizeSourceRequest(converted)))
    );
  });
  it("uses the actual stored direction rather than a rounded inverse", () => {
    expect(
      translateClosing(
        { CFA: "600000", EUR: "-100", USD: "50" },
        new Map([
          ["CFA", rate],
          ["EUR", inverse],
        ])
      )
    ).toBe("940.000000");
  });
  it("rejects stale, future, missing and invalid rates", () => {
    expect(validateDatedQuote(rate, "CFA", day, 1)).toEqual(rate);
    for (const quote of [
      null,
      { ...rate, effectiveDate: "2026-11-01" },
      { ...rate, effectiveDate: "2026-11-25" },
      { ...rate, rateUnitPerBase: "0" },
      { ...rate, rateId: null },
    ]) {
      expect(() => validateDatedQuote(quote, "CFA", day, 2)).toThrow();
    }
  });
  it("does not invent a missing FX quote", () => {
    expect(() => translateClosing({ EUR: "50" }, new Map())).toThrow();
    expect(translateClosing({ USD: "12.25" }, new Map())).toBe("12.250000");
  });
  it("requires both authorized company scopes and explicit intercompany IDs", () => {
    expect(
      reportSourceRequestSchema.safeParse({ source: "intercompany-links", companyIds: [1, 2], recordIds: [5] }).success
    ).toBe(true);
    expect(
      reportSourceRequestSchema.safeParse({ source: "intercompany-links", companyIds: [1], recordIds: [5] }).success
    ).toBe(false);
    expect(reportSourceRequestSchema.safeParse({ source: "intercompany-links", companyIds: [1, 2] }).success).toBe(
      false
    );
  });
});

function definition() {
  return templateDefinitionSchema.parse({
    version: 1,
    origin: "blank",
    importReview: "not-required",
    bindings: [
      {
        key: "accounts",
        source: "account-balances",
        companyIds: [1, 2],
        accountSelections: [
          { companyId: 1, accountKind: "ledger", accountId: 1 },
          { companyId: 2, accountKind: "ledger", accountId: 2 },
          { companyId: 2, accountKind: "bank", accountId: 3 },
        ],
        period: { mode: "month-to-date" },
      },
      { key: "links", source: "intercompany-links", companyIds: [1, 2], recordIds: [5], period: { mode: "current" } },
    ],
    worksheets: [
      {
        key: "summary",
        name: "Summary",
        sections: [
          {
            key: "financial",
            kind: "financial",
            anchor: { row: 1, column: 1 },
            financial: {
              groups: [{ key: "group", label: "Group", bindingKey: "accounts" }],
              presentation: "combined",
              columns: [
                { field: "label", header: "Label" },
                { field: "closing", header: "Closing USD" },
              ],
              grandTotal: true,
              elimination: { mode: "matched-full-account-pairs", bindingKey: "links" },
            },
          },
        ],
      },
    ],
  });
}
const account = (
  companyId: number,
  recordId: number,
  kind: string,
  opening: string,
  debit: string,
  credit: string,
  closing: string
): ReportSourceRow => ({
  companyId,
  recordId,
  kind,
  name: "Synthetic",
  currency: "USD",
  openingSideAssumed: false,
  opening,
  periodDebit: debit,
  periodCredit: credit,
  closing,
});
const accounts = [
  account(1, 1, "ledger", "100", "20", "5", "115"),
  account(2, 2, "ledger", "-100", "5", "20", "-115"),
  account(2, 3, "bank", "30", "10", "0", "40"),
];
const link: ReportSourceRow = {
  companyId: 1,
  recordId: 5,
  sourceAccountId: 1,
  destinationCompanyId: 2,
  destinationAccountId: 2,
};
function dataset(source: ReportSourceResult["source"], rows: ReportSourceRow[]): ReportSourceResult {
  return {
    source,
    companyIds: [1, 2],
    columns: [],
    rows,
    consistency: "single-read-transaction",
    basis: source === "intercompany-links" ? "current-state" : "posted-ledger-usd",
    from: source === "intercompany-links" ? null : "2026-11-01",
    asOf: source === "intercompany-links" ? null : day,
    emptyCompanyIds: [],
  };
}
function prepare(def = definition(), rows = accounts, links = [link], reportingDate = day) {
  return prepareFinancialAnalysis(def.worksheets[0].sections[0] as TemplateFinancial, "summary", {
    bindings: new Map(def.bindings.map((b) => [b.key, b])),
    datasets: new Map([
      ["accounts", dataset("account-balances", rows)],
      ["links", dataset("intercompany-links", links)],
    ]),
    consume: () => undefined,
    reportingDate,
  });
}
describe("explicit reciprocal full-account consolidation", () => {
  it("retains gross group values and records before, adjustment and after", () => {
    const p = prepare();
    expect(p.result.groups[0].values).toMatchObject({
      closing: "40.00",
      debit: "35.00",
      credit: "25.00",
      debitBalance: "155.00",
      creditBalance: "115.00",
    });
    expect(p.result.grandTotal?.values).toMatchObject({
      closing: "40.00",
      debit: "10.00",
      credit: "0.00",
      debitBalance: "40.00",
      creditBalance: "0.00",
    });
    expect(p.result.grandTotal?.members).toHaveLength(1);
    expect(p.result.elimination?.linkIds).toEqual([5]);
    expect(p.result.elimination?.adjustment).toMatchObject({ debit: "-25.00", credit: "-25.00", closing: "0.00" });
    expect(p.rows.some((r) => r.rowType === "elimination-adjustment")).toBe(true);
  });
  it("keeps all accounts when elimination is disabled", () => {
    const def = definition();
    (def.worksheets[0].sections[0] as TemplateFinancial).financial.elimination = undefined;
    expect(prepare(def).result.grandTotal?.members).toHaveLength(3);
  });
  it("rejects incomplete or mismatched pairs", () => {
    expect(() => prepare(definition(), accounts, [])).toThrow();
    expect(() => prepare(definition(), accounts, [{ ...link, destinationAccountId: 99 }])).toThrow();
    expect(() =>
      prepare(definition(), [accounts[0], account(2, 2, "ledger", "-100", "5", "21", "-116"), accounts[2]])
    ).toThrow();
  });
  it("does not eliminate a pair with equal net but mismatched gross movements", () => {
    expect(() =>
      prepare(definition(), [accounts[0], account(2, 2, "ledger", "-100", "6", "21", "-115"), accounts[2]])
    ).toThrow();
  });
  it("rejects reusing the same accounts under two link IDs", () => {
    const def = definition();
    def.bindings[1].recordIds = [5, 6];
    expect(() => prepare(def, accounts, [link, { ...link, recordId: 6 }])).toThrow();
  });
  it("rejects using current links for a historical closing", () => {
    expect(() => prepare(definition(), accounts, [link], "2026-11-25")).toThrow(
      expect.objectContaining({ code: "FINANCIAL_PERIOD" })
    );
  });
});
describe("FX table totals", () => {
  it("requires basis labels and rejects mixed-currency totals", () => {
    const def = templateDefinitionSchema.parse({
      version: 1,
      origin: "blank",
      importReview: "not-required",
      bindings: [
        {
          key: "fx",
          source: "account-fx-closing",
          companyIds: [1],
          accountSelections: [{ companyId: 1, accountKind: "bank", accountId: 1 }],
          fxClosing: { mode: "native", currency: "EUR" },
          period: { mode: "report-date" },
        },
      ],
      worksheets: [
        {
          key: "s",
          name: "FX",
          sections: [
            {
              kind: "table",
              key: "t",
              anchor: { row: 1, column: 1 },
              bindingKey: "fx",
              columns: ["name", "currency", "valuationMode", "valuationDate", "closing"].map((field) => ({
                field,
                header: field,
              })),
              totals: [
                {
                  operation: "sum",
                  targetField: "closing",
                  unit: { kind: "currency", code: "EUR", currencyField: "currency" },
                },
              ],
            },
          ],
        },
      ],
    });
    const table = def.worksheets[0].sections[0] as TemplateTable;
    const data: ReportSourceResult = {
      source: "account-fx-closing",
      basis: "monetary-closing",
      companyIds: [1],
      columns: [
        { key: "name", type: "text", nullable: false },
        { key: "currency", type: "text", nullable: false },
        { key: "valuationMode", type: "text", nullable: false },
        { key: "valuationDate", type: "date", nullable: false },
        { key: "closing", type: "decimal", nullable: false },
      ],
      rows: [
        {
          companyId: 1,
          recordId: 1,
          name: "Synthetic",
          currency: "EUR",
          valuationMode: "native",
          valuationDate: day,
          closing: "123.456",
        },
      ],
      emptyCompanyIds: [],
      from: null,
      asOf: day,
      consistency: "single-read-transaction",
    };
    expect(prepareLayoutTable(table, data).totals.get("closing")).toBe("123.456");
    expect(() => prepareLayoutTable(table, { ...data, rows: [{ ...data.rows[0], currency: "USD" }] })).toThrow();
    expect(() =>
      prepareLayoutTable({ ...table, columns: table.columns.filter((c) => c.field !== "valuationMode") }, data)
    ).toThrow();
  });
});
