/** Comparing chosen cells of the original workbook with the generated report. */
import { describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { BaselineCheckResult, BaselineComparisonResult } from "@shared/reportBuilder/baselineCommands";
import { generateReportSchema, reportPreviewPageSchema } from "@shared/reportBuilder/generationCommands";
import { decodeBaselineEnvelope } from "../../../server/routes/report-builder/reportBaselineEnvelope";
import { definitionWith, previewPage, previewRun, SHA, titleLabel, uuid } from "./reportFixtures";
import {
  click,
  command,
  openEditor,
  refused,
  region,
  rowOf,
  sentCount,
  set,
  storedTemplate,
  type PilotPage,
} from "./reportBuilderWorld";

const PATH = "/api/report-builder/runs/compare-original";
const panel = () => region("Report preview and download");
const check = (changes: Partial<BaselineCheckResult> = {}): BaselineCheckResult => ({
  key: "check1",
  state: "match",
  unit: { kind: "currency", code: "USD" },
  tolerance: "0",
  originalState: "numeric",
  generatedState: "numeric",
  originalWasFormula: true,
  originalValue: "1250.5",
  generatedValue: "1250.5",
  difference: "0",
  ...changes,
});
const comparison = (changes: Partial<BaselineComparisonResult> = {}): BaselineComparisonResult => ({
  runId: uuid(90),
  originalSha256: "f".repeat(64),
  artifactSha256: SHA,
  reportingDate: "2026-05-31",
  timezone: "UTC",
  counts: { match: 1, difference: 0, unavailable: 0 },
  checks: [check()],
  basis: "stored-excel-values-no-recalculation",
  ...changes,
});

async function open(answer: object = comparison()) {
  const page = await openEditor(storedTemplate(1, definitionWith([titleLabel])), {
    api: (api) => {
      command(api, "runs/generate", generateReportSchema, (input) => previewRun(input));
      command(api, "runs/preview", reportPreviewPageSchema, (input) => previewPage(input));
      api.post(PATH, answer);
    },
  });
  set(panel(), "Reporting date", "2026-05-31");
  set(panel(), "Time zone", "UTC");
  await click(page, "Generate preview", panel());
  await within(panel()).findByRole("heading", { name: "Reconcile original Excel values" });
  await waitFor(() => expect(screen.queryByText("Processing report…")).not.toBeInTheDocument());
  return page;
}
async function addPair(page: PilotPage, original: string, generated: string) {
  set(panel(), "Original worksheet", "Rent 2025");
  set(panel(), "Original cell", original);
  set(panel(), "Generated worksheet", "Summary");
  set(panel(), "Generated cell", generated);
  await click(page, "Add comparison pair", panel());
}
async function compare(page: PilotPage, file = new File(["PK original"], "Rent.xlsx")) {
  fireEvent.change(within(panel()).getByLabelText("Original baseline Excel workbook"), { target: { files: [file] } });
  await page.user.click(within(panel()).getByRole("checkbox", { name: /I confirm the original baseline/ }));
  await click(page, "Compare original to generated XLSX", panel());
}
const FAILURE = /Comparison unavailable. Check the workbook/;

describe("reconciling original Excel values", () => {
  it("sends the pairs and the workbook in the envelope the server decodes, and shows each result", async () => {
    const page = await open(
      comparison({
        counts: { match: 1, difference: 0, unavailable: 1 },
        checks: [
          check(),
          check({
            key: "check2",
            state: "unavailable",
            originalState: "hidden",
            originalWasFormula: false,
            originalValue: null,
            generatedValue: null,
            generatedState: "missing",
            difference: null,
          }),
        ],
      })
    );
    set(panel(), "Unit", "usd");
    await addPair(page, " b12 ", "c4");
    set(panel(), "Comparison unit", "quantity");
    set(panel(), "Unit", "keys");
    await addPair(page, "B13", "C5");
    expect(within(panel()).getByText("Rent 2025!B12 → Summary!C4")).toBeVisible();
    await compare(page);
    expect(await within(panel()).findByText("1 matched · 0 different · 1 unavailable")).toBeVisible();
    const cells = (name: string) =>
      within(within(panel()).getByRole("row", { name: new RegExp(name) }))
        .getAllByRole("cell")
        .map((c) => c.textContent);
    expect(cells("check1")).toEqual(["check1", "match", "1250.5 (cached)", "1250.5", "0"]);
    expect(cells("check2")).toEqual(["check2", "unavailable", "hidden", "missing", "—"]);
    const { body } = page.api.callsTo("POST", PATH)[0];
    if (!(body instanceof Blob)) throw new Error("Expected binary upload");
    const { command: sent, bytes } = decodeBaselineEnvelope(Buffer.from(await body.arrayBuffer()));
    expect(bytes.toString()).toBe("PK original");
    expect(sent).toEqual({
      runId: uuid(90),
      reportingDate: "2026-05-31",
      timezone: "UTC",
      confirmSameScopeAndBasis: true,
      checks: [
        {
          key: "check1",
          original: { sheet: "Rent 2025", address: "B12" },
          generated: { sheet: "Summary", address: "C4" },
          unit: { kind: "currency", code: "USD" },
          tolerance: "0",
        },
        {
          key: "check2",
          original: { sheet: "Rent 2025", address: "B13" },
          generated: { sheet: "Summary", address: "C5" },
          unit: { kind: "quantity", label: "keys" },
          tolerance: "0",
        },
      ],
    });
  });

  it("refuses a repeated cell or a loose tolerance, and asks for confirmation again after a change", async () => {
    const page = await open();
    set(panel(), "Comparison unit", "scalar");
    expect(within(panel()).queryByLabelText("Unit")).not.toBeInTheDocument();
    await addPair(page, "B12", "C4");
    await addPair(page, "B12", "C5");
    expect(within(panel()).getByRole("alert")).toHaveTextContent(/Invalid cell pair, duplicate mapping or tolerance/);
    set(panel(), "Absolute tolerance", "5");
    await addPair(page, "B13", "C5");
    expect(within(panel()).getAllByRole("button", { name: "Remove" })).toHaveLength(1);
    await compare(page);
    expect(await within(panel()).findByText(/1 matched/)).toBeVisible();
    await click(page, "Remove", rowOf(panel(), "Rent 2025!B12 → Summary!C4"));
    expect(within(panel()).queryByText(/1 matched/)).not.toBeInTheDocument();
    expect(within(panel()).getByRole("checkbox", { name: /I confirm/ })).not.toBeChecked();
    expect(within(panel()).getByRole("button", { name: /Compare original/ })).toBeDisabled();
  });

  it("imports pairs as JSON and refuses anything else", async () => {
    const page = await open();
    await page.user.click(within(panel()).getByText(/Import explicit comparison pairs/));
    set(panel(), "Comparison pair JSON", "[{]");
    await click(page, "Replace pairs", panel());
    expect(within(panel()).getByRole("alert")).toHaveTextContent("Invalid comparison pair JSON.");
    const pair = {
      key: "rent",
      original: { sheet: "Old", address: "A1" },
      generated: { sheet: "Summary", address: "A1" },
      unit: { kind: "scalar" },
    };
    set(panel(), "Comparison pair JSON", JSON.stringify([pair]));
    await click(page, "Replace pairs", panel());
    expect(within(panel()).getByText("Old!A1 → Summary!A1")).toBeVisible();
    expect(within(panel()).queryByRole("alert")).not.toBeInTheDocument();
  });

  it.each([
    ["the server refuses the workbook", refused(400, "UNSUPPORTED_WORKBOOK")],
    ["the answer is for another run", comparison({ runId: uuid(91) })],
    ["the answer is for another generated file", comparison({ artifactSha256: "d".repeat(64) })],
    ["the answer names other checks", comparison({ checks: [check({ key: "other" })] })],
  ])("shows no result when %s", async (_what, answer) => {
    const page = await open(answer);
    await addPair(page, "B12", "C4");
    await compare(page);
    expect(await within(panel()).findByText(FAILURE)).toBeVisible();
    expect(within(panel()).queryByText(/matched ·/)).not.toBeInTheDocument();
  });

  it("does not upload a file that is not an Excel workbook", async () => {
    const page = await open();
    await addPair(page, "B12", "C4");
    await compare(page, new File(["a,b"], "Rent.csv"));
    expect(await within(panel()).findByText(FAILURE)).toBeVisible();
    expect(sentCount(page, "runs/compare-original")).toBe(0);
  });
});
