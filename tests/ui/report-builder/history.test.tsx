/** Report history: filters, paging and the details of one run. */
import { describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { listReportHistorySchema, reportHistoryDetailSchema } from "@shared/reportBuilder/archiveCommands";
import type { FakeApi } from "../fakeApi";
import { definitionWith, SHA, STAMP, titleLabel, uuid } from "./reportFixtures";
import { click, command, lastSent, openEditor, refused, region, set, storedTemplate } from "./reportBuilderWorld";

const run = (n: number, changes = {}) => ({
  id: uuid(n),
  templateId: uuid(1),
  versionId: uuid(101),
  mode: "manual",
  state: "validated",
  reportingDate: "2026-05-31" as string | null,
  timezone: "UTC",
  scheduledFor: null,
  createdAt: STAMP,
  finishedAt: STAMP as string | null,
  artifact: { state: "expired", sizeBytes: 10, sha256: SHA, expiresAt: STAMP } as object | null,
  ...changes,
});
const FAILURE = /History or file unavailable/;
const panel = () => region("Report history and archive");
const cursor = { createdAt: STAMP, id: uuid(500) };
const open = (api: (api: FakeApi) => void) => openEditor(storedTemplate(1, definitionWith([titleLabel])), { api });

describe("report history", () => {
  it("filters on the server and follows the cursor", async () => {
    const page = await open((api) =>
      command(api, "history/list", listReportHistorySchema, (input) =>
        input.after
          ? {
              items: [run(501, { mode: input.mode, state: input.state, reportingDate: null, artifact: null })],
              next: null,
            }
          : { items: [], next: cursor }
      )
    );
    set(panel(), "Run type", "scheduled");
    set(panel(), "Run state", "failed");
    await click(page, "Refresh history", panel());
    expect(await within(panel()).findByText(/No authorized runs on this page. More pages are available/)).toBeVisible();
    await click(page, "Next page", panel());
    expect(await within(panel()).findByText("Unknown reporting date · scheduled · failed")).toBeVisible();
    expect(within(panel()).getByText("File: No accessible artifact")).toBeVisible();
    expect(lastSent(page, "history/list")).toEqual({
      input: { templateId: uuid(1), mode: "scheduled", state: "failed", after: cursor, limit: 50 },
    });
    set(panel(), "Run type", "");
    expect(within(panel()).queryByText(/Unknown reporting date/)).not.toBeInTheDocument();
  });

  it("shows a run's findings and delivery counts, and no download for an expired file", async () => {
    const detail = {
      issues: [
        { code: "STALE_RATE", severity: "warning", worksheetKey: "sheet1" },
        { code: "ROUNDING", severity: "warning", worksheetKey: null },
      ],
      deliveryCounts: { delivered: 3 },
    };
    const page = await open((api) => {
      command(api, "history/list", listReportHistorySchema, () => ({ items: [run(500), run(501)], next: null }));
      command(api, "history/detail", reportHistoryDetailSchema, (input) =>
        input.runId === uuid(500)
          ? { ...run(500), ...detail }
          : { ...run(501), artifact: null, finishedAt: null, issues: [], deliveryCounts: {} }
      );
    });
    await click(page, "Refresh history", panel());
    const [first, second] = await within(panel()).findAllByRole("button", { name: "View details" });
    expect(within(panel()).queryByRole("button", { name: "Download original XLSX" })).not.toBeInTheDocument();
    await page.user.click(first);
    expect(await within(panel()).findByText("warning: STALE_RATE · sheet1")).toBeVisible();
    expect(within(panel()).getByText("warning: ROUNDING")).toBeVisible();
    expect(within(panel()).getByText("delivered: 3")).toBeVisible();
    await waitFor(() => expect(second).toBeEnabled());
    await page.user.click(second);
    expect(await within(panel()).findByText("No delivery records.")).toBeVisible();
    expect(within(panel()).getByText("Finished: Not finished")).toBeVisible();
  });

  it("refuses details that belong to another run", async () => {
    const page = await open((api) => {
      command(api, "history/list", listReportHistorySchema, () => ({ items: [run(500)], next: null }));
      command(api, "history/detail", reportHistoryDetailSchema, () => ({
        ...run(501),
        issues: [],
        deliveryCounts: {},
      }));
    });
    await click(page, "Refresh history", panel());
    await click(page, "View details", panel());
    expect(await within(panel()).findByText(FAILURE)).toBeVisible();
    expect(screen.queryByRole("heading", { name: /Run details/ })).not.toBeInTheDocument();
  });

  it("says when the history cannot be read, and recovers on refresh", async () => {
    let up = false;
    const page = await open((api) =>
      command(api, "history/list", listReportHistorySchema, () =>
        up ? { items: [], next: null } : refused(500, "REPORT_BUILDER_FAILED")
      )
    );
    await click(page, "Refresh history", panel());
    expect(await within(panel()).findByText(FAILURE)).toBeVisible();
    up = true;
    await click(page, "Refresh history", panel());
    expect(await within(panel()).findByText("No authorized runs on this page.")).toBeVisible();
    expect(within(panel()).queryByText(FAILURE)).not.toBeInTheDocument();
  });
});
