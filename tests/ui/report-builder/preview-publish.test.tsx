/** Generating a preview, reading its pages, publishing the draft and downloading the checked file. */
import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import {
  generateReportSchema,
  reportPreviewPageSchema,
  reportRunReadSchema,
  type ReportGenerationResult,
  type ReportPreviewPage,
} from "@shared/reportBuilder/generationCommands";
import { publishTemplateSchema } from "@shared/reportBuilder/templateCommands";
import { respond } from "../pageHarness";
import type { FakeApi } from "../fakeApi";
import { definitionWith, previewPage, previewRun, SHA, titleLabel, uuid } from "./reportFixtures";
import {
  click,
  command,
  lastSent,
  openEditor,
  refused,
  region,
  sentCount,
  set,
  storedTemplate,
  type PilotPage,
} from "./reportBuilderWorld";

const FAILURE = "Report request failed or access is no longer available.";
const panel = () => region("Report preview and download");
const cells = (row: string) =>
  within(within(panel()).getByRole("row", { name: new RegExp("^" + row + "\\b") }))
    .getAllByRole("cell")
    .map((c) => c.textContent);

interface World {
  run?: Partial<ReportGenerationResult>;
  page?: Partial<ReportPreviewPage>;
  api?: (api: FakeApi) => void;
  state?: string;
}
async function open({ run, page: changes, api, state = "draft" }: World = {}) {
  const template = storedTemplate(1, definitionWith([titleLabel]));
  template.versions[0].state = state;
  const page = await openEditor(template, {
    api: (fake) => {
      command(fake, "runs/generate", generateReportSchema, (input) => previewRun({ ...input, ...run }));
      command(fake, "runs/preview", reportPreviewPageSchema, (input) => previewPage({ ...input, ...changes }));
      command(fake, "templates/publish", publishTemplateSchema, (input) => {
        template.versions[0].state = "published";
        return { id: input.expectedLatestVersionId, state: "published" };
      });
      api?.(fake);
    },
  });
  return { template, page };
}
async function generate(page: PilotPage, button = "Generate preview") {
  set(panel(), "Reporting date", "2026-05-31");
  set(panel(), "Time zone", "Asia/Beirut");
  await click(page, button, panel());
  await waitFor(() => expect(screen.queryByText("Processing report…")).not.toBeInTheDocument());
}

describe("preview", () => {
  it("needs a date, then shows the stored values and the checks that passed", async () => {
    const { page } = await open();
    expect(within(panel()).getByRole("button", { name: "Generate preview" })).toBeDisabled();
    await generate(page);
    expect(lastSent(page, "runs/generate")).toEqual({
      input: {
        templateId: uuid(1),
        versionId: uuid(101),
        reportingDate: "2026-05-31",
        timezone: "Asia/Beirut",
        mode: "preview",
      },
    });
    expect(within(panel()).getByText("Preview only — not approved for delivery")).toBeVisible();
    expect(within(panel()).getByText(/42 cells · 3 datasets · 0 warnings/)).toBeVisible();
    expect(cells("1")[0]).toBe("Rent roll");
    expect(cells("2")[1]).toBe("1250.5");
    expect(cells("3")[0]).toBe("A very long note…");
    expect(cells("4")[0]).toBe("");
    set(panel(), "Reporting date", "2026-05-30");
    expect(within(panel()).queryByRole("table")).not.toBeInTheDocument();
  });

  it("moves through rows, columns and worksheets without leaving the report", async () => {
    const { page } = await open();
    await generate(page);
    const at = () => lastSent(page, "runs/preview");
    const moves: Array<[string, object]> = [
      ["Next rows", { row: 26, column: 1 }],
      ["Next rows", { row: 51, column: 1 }],
      ["Next columns", { row: 51, column: 13 }],
      ["Previous rows", { row: 26, column: 13 }],
      ["Previous columns", { row: 26, column: 1 }],
    ];
    for (const [button, position] of moves) {
      await click(page, button, panel());
      await within(panel()).findByRole("table");
      expect(at()).toEqual({ input: { runId: uuid(90), sheetIndex: 0, ...position } });
    }
    await click(page, "Next rows", panel());
    await within(panel()).findByRole("table");
    expect(within(panel()).getByRole("button", { name: "Next rows" })).toBeDisabled();
    set(panel(), "Worksheet", "1");
    await waitFor(() => expect(at()).toEqual({ input: { runId: uuid(90), sheetIndex: 1, row: 1, column: 1 } }));
    await waitFor(() => expect(within(panel()).getByLabelText("Worksheet")).toHaveValue("1"));
  });

  it("lists why generation was blocked and offers no file", async () => {
    const { page } = await open({
      run: {
        previewReady: false,
        artifactSha256: null,
        quality: null,
        issues: [
          { code: "SECTION_NOT_MAPPED", severity: "error", sheetKey: "sheet1", sectionKey: "title" },
          { code: "STALE_RATE", severity: "warning" },
        ],
      },
    });
    await generate(page);
    expect(within(panel()).getByText("Generation blocked")).toBeVisible();
    expect(within(panel()).getByText("SECTION_NOT_MAPPED · sheet1 · title")).toBeVisible();
    expect(within(panel()).getByText("STALE_RATE")).toBeVisible();
    expect(within(panel()).queryByRole("button", { name: "Download same XLSX" })).not.toBeInTheDocument();
    expect(within(panel()).queryByRole("button", { name: "Publish validated draft" })).not.toBeInTheDocument();
    expect(sentCount(page, "runs/preview")).toBe(0);
  });

  it("names a run that failed", async () => {
    const { page } = await open({ run: { state: "failed", previewReady: false, artifactSha256: null, quality: null } });
    await generate(page);
    expect(within(panel()).getByText("Generation failed")).toBeVisible();
  });

  it.each<[string, World]>([
    ["the server refuses", { api: (api) => api.post("/api/report-builder/runs/generate", refused(429, "BUSY")) }],
    ["the run is for another date", { run: { reportingDate: "2026-04-30" } }],
    ["the page belongs to another file", { page: { artifactSha256: "d".repeat(64) } }],
  ])("shows no values when %s", async (_what, world) => {
    const { page } = await open(world);
    await generate(page);
    expect(await within(panel()).findByText(FAILURE)).toBeVisible();
    expect(within(panel()).queryByRole("table")).not.toBeInTheDocument();
  });
});

describe("publishing", () => {
  it("publishes the previewed version after confirmation and then offers the validated report", async () => {
    const { page } = await open();
    await generate(page);
    expect(within(panel()).queryByRole("button", { name: "Generate validated report" })).not.toBeInTheDocument();
    await click(page, "Publish validated draft", panel());
    await click(page, "Cancel", await screen.findByRole("alertdialog"));
    await waitFor(() => expect(within(panel()).getByRole("button", { name: "Publish validated draft" })).toBeEnabled());
    expect(sentCount(page, "templates/publish")).toBe(0);
    await click(page, "Publish validated draft", panel());
    await click(page, "Confirm", await screen.findByRole("alertdialog"));
    expect(await within(panel()).findByText("Draft published.")).toBeVisible();
    expect(lastSent(page, "templates/publish")).toEqual({
      input: {
        templateId: uuid(1),
        expectedLatestVersionId: uuid(101),
        previewRunId: uuid(90),
        acknowledgeWarnings: false,
      },
    });
    expect(await screen.findByRole("option", { name: "Version 1 · published" })).toBeInTheDocument();
    expect(within(panel()).getByRole("button", { name: "Generate validated report" })).toBeEnabled();
    expect(within(panel()).queryByRole("button", { name: "Publish validated draft" })).not.toBeInTheDocument();
  });

  it("requires warnings to be acknowledged", async () => {
    const quality = previewRun().quality;
    const { page } = await open({ run: { quality: quality && { ...quality, warningCount: 2 } } });
    await generate(page);
    expect(within(panel()).getByRole("button", { name: "Publish validated draft" })).toBeDisabled();
    await page.user.click(within(panel()).getByRole("checkbox", { name: /I reviewed the validation warnings/ }));
    await click(page, "Publish validated draft", panel());
    await click(page, "Confirm", await screen.findByRole("alertdialog"));
    expect(await within(panel()).findByText("Draft published.")).toBeVisible();
    expect(lastSent(page, "templates/publish")).toMatchObject({ input: { acknowledgeWarnings: true } });
  });

  it("does not claim publication when the server refuses it", async () => {
    const { page } = await open({
      api: (api) => api.post("/api/report-builder/templates/publish", refused(409, "NOT_READY")),
    });
    await generate(page);
    await click(page, "Publish validated draft", panel());
    await click(page, "Confirm", await screen.findByRole("alertdialog"));
    expect(await within(panel()).findByText(FAILURE)).toBeVisible();
    expect(within(panel()).queryByText("Draft published.")).not.toBeInTheDocument();
  });

  it("offers the validated report, not publishing, for a published version", async () => {
    const { page } = await open({ state: "published", run: { state: "validated", previewReady: false } });
    await generate(page, "Generate validated report");
    expect(lastSent(page, "runs/generate")).toMatchObject({ input: { mode: "manual" } });
    expect(within(panel()).getByText("Validated report")).toBeVisible();
    expect(within(panel()).getByRole("heading", { name: "WhatsApp report delivery" })).toBeVisible();
    expect(within(panel()).queryByRole("button", { name: "Publish validated draft" })).not.toBeInTheDocument();
  });
});

describe("download", () => {
  const saved: string[] = [];
  const originalCreate = URL.createObjectURL;
  afterEach(() => {
    vi.restoreAllMocks();
    URL.createObjectURL = originalCreate;
    saved.length = 0;
  });
  // The fake sends its body as JSON text, so that text is the file.
  const file = "PK workbook";
  const sha256 = createHash("sha256").update(JSON.stringify(file)).digest("hex");

  async function download(headers: Record<string, string>, artifactSha256 = sha256) {
    URL.createObjectURL = () => "blob:report";
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      saved.push(this.download);
    });
    const { page } = await open({
      run: { artifactSha256 },
      page: { artifactSha256 },
      api: (api) => command(api, "runs/download", reportRunReadSchema, () => respond(200, file, headers)),
    });
    await generate(page);
    await click(page, "Download same XLSX", panel());
    return page;
  }

  it("saves the file under the server's name once its checksum matches", async () => {
    const page = await download({
      "X-Report-Sha256": sha256,
      "Content-Disposition": 'attachment; filename="report-2026-05-31.xlsx"',
    });
    await waitFor(() => expect(saved).toEqual(["report-2026-05-31.xlsx"]));
    expect(lastSent(page, "runs/download")).toEqual({ input: { runId: uuid(90) } });
  });

  it("uses a neutral name when the server's is unexpected", async () => {
    await download({ "X-Report-Sha256": sha256, "Content-Disposition": 'attachment; filename="../evil.xlsm"' });
    await waitFor(() => expect(saved).toEqual(["report.xlsx"]));
  });

  it.each([
    ["no checksum", {}, sha256],
    ["the checksum of another file", { "X-Report-Sha256": "e".repeat(64) }, sha256],
    ["bytes that do not match the announced checksum", { "X-Report-Sha256": SHA }, SHA],
  ])("saves nothing for %s", async (_what, headers, expected) => {
    await download(headers, expected);
    expect(await within(panel()).findByText(FAILURE)).toBeVisible();
    expect(saved).toEqual([]);
  });
});
