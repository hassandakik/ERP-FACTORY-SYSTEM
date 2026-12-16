import { describe, it, expect } from "vitest";
import JSZip from "jszip";
import { qualityMatches, publicationPreviewEligible, type QualityEvidence } from "../shared/reportBuilder/quality";
import { publishTemplateSchema } from "../shared/reportBuilder/templateCommands";
import { templateDefinitionSchema } from "../shared/reportBuilder/templateDefinition";
import type { ReportSourceResult, ReportSourceRow } from "../shared/reportBuilder/dataSources";
import { planReportWorksheets } from "../server/services/reportBuilder/report-generation/worksheetPlanner";
import { renderFormattedWorkbook } from "../server/services/reportBuilder/automation-grant/formattedWorkbook";
import { verifyGeneratedWorkbook } from "../server/services/reportBuilder/report-generation/qualityWorkbook";
import { reconcileDataset } from "../server/services/reportBuilder/report-generation/qualityReconciliation";
import { validateReportOutput } from "../server/services/reportBuilder/report-generation/reportQualityGate";
import { artifactDigest } from "../server/services/reportBuilder/automation-grant/generatedArtifact";
import { defined } from "@shared/defined";
const id = "00000000-0000-4000-8000-000000000001",
  version = "00000000-0000-4000-8000-000000000002",
  run = "00000000-0000-4000-8000-000000000003";
const definition = templateDefinitionSchema.parse({
  version: 1,
  origin: "blank",
  importReview: "not-required",
  bindings: [],
  worksheets: [
    {
      key: "sheet",
      name: "Summary",
      sections: [
        { key: "title", kind: "label", text: "=1+2 _x0041_", span: 2, anchor: { row: 1, column: 1 } },
        {
          key: "amount",
          kind: "formula",
          anchor: { row: 40, column: 20 },
          formula: {
            unit: { kind: "currency", code: "USD" },
            instructions: [{ key: "x", op: "constant", value: "12.50", unit: { kind: "currency", code: "USD" } }],
            result: "x",
          },
        },
      ],
    },
  ],
});
const makeData = (source: ReportSourceResult["source"], rows: ReportSourceRow[]): ReportSourceResult => ({
  source,
  companyIds: [1],
  columns: [],
  rows,
  emptyCompanyIds: [],
  basis: "posted-ledger-usd",
  from: null,
  asOf: "2026-11-24",
  consistency: "single-read-transaction",
});
const account = {
  companyId: 1,
  recordId: 1,
  currency: "USD",
  opening: "100",
  periodDebit: "25",
  periodCredit: "5",
  closing: "120",
};
const evidence: QualityEvidence = {
  version: 1,
  artifactSha256: "a".repeat(64),
  definitionSha256: "b".repeat(64),
  snapshotSha256: null,
  checkedCells: 2,
  checkedDatasets: 0,
  warningCount: 0,
};
const metadata = {
  quality: evidence,
  artifactSha256: evidence.artifactSha256,
  definitionSha256: evidence.definitionSha256,
  capture: null,
  previewReady: true,
};
const now = new Date("2026-11-24T12:00:00Z");
const proofInput = {
  templateId: id,
  versionId: version,
  previewRunId: run,
  definitionSha256: evidence.definitionSha256,
  acknowledgeWarnings: false,
  actorId: "pilot",
};
const preview = {
  templateId: id,
  versionId: version,
  mode: "preview",
  state: "blocked",
  principalUserId: "pilot",
  finishedAt: new Date("2026-11-24T11:00:00Z"),
  metadata,
};
async function alter(bytes: Buffer, edit: (xml: string) => string) {
  const zip = await JSZip.loadAsync(bytes);
  const path = "xl/worksheets/sheet1.xml";
  const xml = await defined(zip.file(path), "zip.file(path)").async("string");
  const changed = edit(xml);
  expect(changed).not.toBe(xml);
  zip.file(path, changed);
  return zip.generateAsync({ type: "nodebuffer" });
}
describe("mandatory report quality gate", () => {
  it("requires preview ID and explicit warning acknowledgement contract", () => {
    expect(publishTemplateSchema.safeParse({ templateId: id, expectedLatestVersionId: version }).success).toBe(false);
    expect(
      publishTemplateSchema.parse({ templateId: id, expectedLatestVersionId: version, previewRunId: run })
        .acknowledgeWarnings
    ).toBe(false);
  });
  it("rejects missing or mismatched artifact, definition and snapshot evidence", () => {
    expect(qualityMatches(metadata, evidence.artifactSha256)).toBe(true);
    expect(qualityMatches({ ...metadata, quality: undefined }, evidence.artifactSha256)).toBe(false);
    expect(qualityMatches({ ...metadata, capture: undefined }, evidence.artifactSha256)).toBe(false);
    expect(qualityMatches({ ...metadata, definitionSha256: "c".repeat(64) }, evidence.artifactSha256)).toBe(false);
    expect(qualityMatches({ ...metadata, capture: { sha256: "d".repeat(64) } }, evidence.artifactSha256)).toBe(false);
    expect(qualityMatches(metadata, "c".repeat(64))).toBe(false);
  });
  it("binds approval to creator, draft version and fresh preview", () => {
    expect(publicationPreviewEligible(preview, proofInput, now)).toBe(true);
    expect(publicationPreviewEligible({ ...preview, mode: "manual" }, proofInput, now)).toBe(false);
    expect(publicationPreviewEligible({ ...preview, principalUserId: "other" }, proofInput, now)).toBe(false);
    expect(publicationPreviewEligible({ ...preview, versionId: id }, proofInput, now)).toBe(false);
    expect(
      publicationPreviewEligible({ ...preview, finishedAt: new Date("2026-11-23T12:00:00Z") }, proofInput, now)
    ).toBe(false);
  });
  it("requires warning acknowledgement for publication", () => {
    const warned = { ...preview, metadata: { ...metadata, quality: { ...evidence, warningCount: 1 } } };
    expect(publicationPreviewEligible(warned, proofInput, now)).toBe(false);
    expect(publicationPreviewEligible(warned, { ...proofInput, acknowledgeWarnings: true }, now)).toBe(true);
  });
  it("reconciles posted balances and refuses wrong or negative movement", () => {
    expect(() => reconcileDataset(makeData("account-balances", [account]))).not.toThrow();
    expect(() => reconcileDataset(makeData("account-balances", [{ ...account, closing: "121" }]))).toThrow();
    expect(() =>
      reconcileDataset(makeData("account-balances", [{ ...account, periodDebit: "-5", closing: "90" }]))
    ).toThrow();
  });
  it("reconciles statement boundaries and running balances", () => {
    const common = { companyId: 1, accountId: 1, accountKind: "ledger", currency: "USD" };
    const rows = [
      { ...common, recordId: 1, rowKind: "opening", entryId: null, debit: "0", credit: "0", runningBalance: "100" },
      {
        ...common,
        recordId: 2,
        rowKind: "posted",
        entryId: 9,
        bookedDate: "2026-11-24",
        debit: "20",
        credit: "0",
        runningBalance: "120",
      },
      { ...common, recordId: 3, rowKind: "closing", entryId: null, debit: "0", credit: "0", runningBalance: "120" },
    ];
    expect(() => reconcileDataset(makeData("account-statement", rows))).not.toThrow();
    expect(() =>
      reconcileDataset(
        makeData(
          "account-statement",
          rows.map((r, i) => (i === 1 ? { ...r, runningBalance: "121" } : r))
        )
      )
    ).toThrow();
  });
  it("recomputes FX from native amounts and recorded direction", () => {
    const fx = {
      companyId: 1,
      recordId: 1,
      bookCurrency: "USD",
      currency: "USD",
      valuationMode: "translated-usd",
      valuationDate: "2026-11-24",
      closing: "110.000000",
      bookClosingUsd: "100",
      historicalBaseUsd: "100",
      nativeBalances: JSON.stringify({ USD: "10", EUR: "200" }),
      rateEvidence: JSON.stringify([
        {
          currency: "EUR",
          baseCurrency: "USD",
          effectiveDate: "2026-11-24",
          source: "DIRECT_RECORDED",
          rateId: 1,
          rateUnitPerBase: "2",
          rateBasePerUnit: "0.5",
        },
      ]),
    };
    expect(() => reconcileDataset(makeData("account-fx-closing", [fx]))).not.toThrow();
    expect(() => reconcileDataset(makeData("account-fx-closing", [{ ...fx, closing: "410" }]))).toThrow();
  });
  it("checks every stored cell, including a distant formula result and merges", async () => {
    const plan = planReportWorksheets(definition, null),
      output = await renderFormattedWorkbook(plan);
    expect(verifyGeneratedWorkbook(output.bytes, plan)).toBe(2);
    const result = validateReportOutput({
      definition,
      snapshot: null,
      plan,
      ...output,
      reportingDate: "2026-11-24",
      timezone: "UTC",
    });
    expect(result.ok).toBe(true);
    expect(result.evidence?.checkedCells).toBe(2);
    const altered = await alter(output.bytes, (xml) => xml.replace("<v>12.5</v>", "<v>13.5</v>"));
    expect(() => verifyGeneratedWorkbook(altered, plan)).toThrow();
    const gate = validateReportOutput({
      definition,
      snapshot: null,
      plan,
      bytes: altered,
      sha256: artifactDigest(altered),
      reportingDate: "2026-11-24",
      timezone: "UTC",
    });
    expect(gate.ok).toBe(false);
    expect(gate.evidence).toBeNull();
  });
  it("rejects hidden rows, executable formulas and merge changes", async () => {
    const plan = planReportWorksheets(definition, null),
      output = await renderFormattedWorkbook(plan);
    for (const edit of [
      (x: string) => x.replace('<row r="1"', '<row r="1" hidden="1"'),
      (x: string) => x.replace("<v>12.5</v>", "<f>1+1</f><v>12.5</v>"),
      (x: string) => x.replace('ref="A1:B1"', 'ref="A1:C1"'),
    ]) {
      const bytes = await alter(output.bytes, edit);
      expect(() => verifyGeneratedWorkbook(bytes, plan)).toThrow();
    }
  });
});
