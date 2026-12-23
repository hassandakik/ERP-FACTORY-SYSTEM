/** Report Builder data in the shapes server/services/reportBuilder returns. */
import type { ReportSourceDescriptor } from "@shared/reportBuilder/dataSources";
import type { ReportGenerationResult, ReportPreviewPage } from "@shared/reportBuilder/generationCommands";
import { templateDefinitionSchema, type TemplateDefinition } from "@shared/reportBuilder/templateDefinition";
import { RECORD_SOURCES } from "../../../server/services/reportBuilder/source-engine/sourceCatalog";

export const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
export const SHA = "a".repeat(64);
export const STAMP = "2026-06-01T10:00:00.000Z";

const integer = (key: string) => ({ key, type: "integer" as const, nullable: false });
const text = (key: string) => ({ key, type: "text" as const, nullable: false });
const decimal = (key: string) => ({ key, type: "decimal" as const, nullable: false });
// The account sources are declared beside their database readers; these copy their ids and columns.
const accountSources: ReportSourceDescriptor[] = [
  {
    id: "account-balances",
    label: "Canonical posted account balances",
    basis: "posted-ledger-usd",
    notes: "Debit positive. USD posted ledger basis.",
    columns: [
      integer("companyId"),
      integer("recordId"),
      text("name"),
      text("currency"),
      decimal("opening"),
      decimal("closing"),
    ],
  },
  {
    id: "account-statement",
    label: "Canonical posted account statement",
    basis: "posted-ledger-usd",
    notes: "One account.",
    columns: [integer("companyId"), integer("recordId"), text("currency"), decimal("debit"), decimal("credit")],
  },
  {
    id: "manual-inputs",
    label: "Versioned report-only manual inputs",
    basis: "report-manual-input",
    notes: "Explicit typed keys.",
    columns: [integer("companyId"), integer("recordId"), text("inputKey")],
  },
  {
    id: "account-fx-closing",
    label: "Monetary closing balances (native or dated USD)",
    basis: "monetary-closing",
    notes: "Closing only.",
    columns: [integer("companyId"), integer("recordId"), text("currency"), decimal("closing")],
  },
  {
    id: "intercompany-links",
    label: "Explicit reciprocal account links",
    basis: "current-state",
    notes: "Active configured ledger links only.",
    columns: [integer("companyId"), integer("recordId"), integer("sourceAccountId")],
  },
];
export const catalog = {
  companies: [
    { companyId: 1, name: "Test Co", appMode: "erp" },
    { companyId: 2, name: "Sister Co", appMode: null },
  ],
  sources: [...accountSources, ...RECORD_SOURCES.map((source) => source.descriptor)],
  validatedOutputEnabled: true,
};

export const balancesBinding = {
  key: "source1",
  source: "account-balances",
  companyIds: [1],
  accountSelections: [{ companyId: 1, accountKind: "ledger", accountId: 7 }],
  period: { mode: "month-to-date" },
  maxRows: 1,
};
export const linksBinding = {
  key: "source2",
  source: "intercompany-links",
  companyIds: [1, 2],
  recordIds: [4],
  period: { mode: "current" },
};
export const contractsBinding = {
  key: "source3",
  source: "property-contracts",
  companyIds: [1],
  period: { mode: "current" },
};
const bindings = [balancesBinding, linksBinding, contractsBinding];

export const contractsTable = {
  key: "contracts",
  kind: "table",
  anchor: { row: 3, column: 1 },
  bindingKey: "source3",
  columns: [
    { field: "status", header: "Status" },
    { field: "currency", header: "Currency" },
    { field: "rentalAmount", header: "Rent" },
  ],
};
export const titleLabel = {
  key: "title",
  kind: "label",
  anchor: { row: 1, column: 1 },
  text: "Rent roll",
  span: 2,
};
export function definitionWith(sections: unknown[], extra: Record<string, unknown> = {}): TemplateDefinition {
  return templateDefinitionSchema.parse({
    version: 1,
    origin: "blank",
    importReview: "not-required",
    bindings,
    worksheets: [{ key: "sheet1", name: "Summary", sections }],
    ...extra,
  });
}

/** What runs/generate answers for a preview that passed every check. */
export function previewRun(changes: Partial<ReportGenerationResult> = {}): ReportGenerationResult {
  return {
    runId: uuid(90),
    templateId: uuid(1),
    versionId: uuid(101),
    mode: "preview",
    state: "blocked",
    previewReady: true,
    artifactSha256: SHA,
    reportingDate: "2026-05-31",
    timezone: "UTC",
    issues: [],
    quality: {
      version: 1,
      definitionSha256: "b".repeat(64),
      snapshotSha256: "c".repeat(64),
      artifactSha256: SHA,
      checkedCells: 42,
      checkedDatasets: 3,
      warningCount: 0,
    },
    ...changes,
  };
}
export function previewPage(changes: Partial<ReportPreviewPage> = {}): ReportPreviewPage {
  return {
    runId: uuid(90),
    artifactSha256: SHA,
    sheetIndex: 0,
    sheetNames: ["Summary", "Detail"],
    row: 1,
    column: 1,
    lastRow: 60,
    lastColumn: 14,
    cells: [
      { row: 1, column: 1, value: "Rent roll", styleId: 1, truncated: false },
      { row: 2, column: 2, value: 1250.5, styleId: 2, truncated: false },
      { row: 3, column: 1, value: "A very long note", styleId: 0, truncated: true },
      { row: 4, column: 1, value: null, styleId: 0, truncated: false },
    ],
    ...changes,
  };
}
