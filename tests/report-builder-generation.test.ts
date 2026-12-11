import { describe, expect, it } from "vitest";
import { generateReportSchema, reportPreviewPageSchema } from "../shared/reportBuilder/generationCommands";
import { templateDefinitionSchema } from "../shared/reportBuilder/templateDefinition";
import { planReportWorksheets } from "../server/services/reportBuilder/report-generation/worksheetPlanner";
import {
  renderReportArtifact,
  verifyArtifactBytes,
  artifactDigest,
  generatedStorageKey,
} from "../server/services/reportBuilder/automation-grant/generatedArtifact";
import { readGeneratedPreview, openGeneratedPreview } from "../server/services/reportBuilder/report-run-read/reportPreviewReader";
const id = "00000000-0000-4000-8000-000000000001";
const command = {
  templateId: id,
  versionId: id,
  reportingDate: "2026-11-24",
  timezone: "Asia/Beirut",
  mode: "preview",
};
const definition = templateDefinitionSchema.parse({
  version: 1,
  origin: "blank",
  importReview: "not-required",
  bindings: [],
  worksheets: [
    {
      key: "first",
      name: "First",
      sections: [
        { key: "label", kind: "label", anchor: { row: 1, column: 1 }, text: "=1+2 _x0041_" },
        {
          key: "amount",
          kind: "formula",
          anchor: { row: 2, column: 2 },
          formula: {
            unit: { kind: "currency", code: "USD" },
            instructions: [{ key: "x", op: "constant", value: "12.50", unit: { kind: "currency", code: "USD" } }],
            result: "x",
          },
        },
        { key: "far", kind: "label", anchor: { row: 100, column: 20 }, text: "Far" },
      ],
    },
    {
      key: "second",
      name: "Second",
      sections: [{ key: "label", kind: "label", anchor: { row: 1, column: 1 }, text: "Another" }],
    },
  ],
});
describe("report generation contract", () => {
  it("requires pinned version, valid date and zone and rejects scheduled requests or client scope", () => {
    expect(generateReportSchema.safeParse(command).success).toBe(true);
    for (const change of [
      { versionId: "bad" },
      { reportingDate: "2026-02-30" },
      { timezone: "invalid" },
      { mode: "scheduled" },
      { companyId: 1 },
    ])
      expect(generateReportSchema.safeParse({ ...command, ...change }).success).toBe(false);
  });
  it("bounds requested preview pages", () => {
    expect(reportPreviewPageSchema.parse({ runId: id, sheetIndex: 0 })).toMatchObject({ row: 1, column: 1 });
    expect(reportPreviewPageSchema.safeParse({ runId: id, sheetIndex: 32 }).success).toBe(false);
    expect(reportPreviewPageSchema.safeParse({ runId: id, sheetIndex: 0, row: 50001 }).success).toBe(false);
  });
  it("renders once and previews exact file values without executing text", async () => {
    const output = await renderReportArtifact(planReportWorksheets(definition, null));
    const page = readGeneratedPreview(output.bytes, { runId: id, sheetIndex: 0, row: 1, column: 1 });
    expect(page.artifactSha256).toBe(output.sha256);
    expect(page.sheetNames).toEqual(["First", "Second"]);
    expect(page.cells.find((c) => c.row === 1 && c.column === 1)?.value).toBe("=1+2 _x0041_");
    expect(page.cells.find((c) => c.row === 2 && c.column === 2)?.value).toBe(12.5);
  });
  it("pages sparse coordinates and other sheets from same artifact", async () => {
    const output = await renderReportArtifact(planReportWorksheets(definition, null));
    const preview = openGeneratedPreview(output.bytes);
    const far = preview({ runId: id, sheetIndex: 0, row: 100, column: 20 });
    expect(far.cells).toMatchObject([{ row: 100, column: 20, value: "Far" }]);
    expect(preview({ runId: id, sheetIndex: 1, row: 1, column: 1 }).cells[0].value).toBe("Another");
    expect(() => preview({ runId: id, sheetIndex: 2, row: 1, column: 1 })).toThrow();
  });
  it("rejects corrupt or mismatched stored bytes", async () => {
    const output = await renderReportArtifact(planReportWorksheets(definition, null));
    const expected = { sizeBytes: output.bytes.length, sha256: output.sha256 };
    expect(verifyArtifactBytes(output.bytes, expected)).toBe(output.bytes);
    const changed = Buffer.from(output.bytes);
    changed[0] ^= 1;
    expect(() => verifyArtifactBytes(changed, expected)).toThrow();
    expect(() => verifyArtifactBytes(output.bytes, { ...expected, sizeBytes: 0 })).toThrow();
    expect(artifactDigest(output.bytes)).toBe(output.sha256);
  });
  it("uses company/run/artifact-qualified private key", () => {
    expect(generatedStorageKey(3, id, id)).toBe("reports/3/runs/" + id + "/" + id + ".xlsx");
  });
});
