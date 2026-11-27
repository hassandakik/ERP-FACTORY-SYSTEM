/**
 * Report Builder history panel: a historical download is handed to the browser
 * only when the received bytes hash to the archived digest, and responses for
 * another template are refused instead of rendered.
 */
import React from "react";
import { createHash } from "node:crypto";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

const downloadBlob = vi.hoisted(() => vi.fn());
vi.mock("@/lib/downloadBlob", () => ({ downloadBlob }));

import { ReportHistoryPanel, type ReportHistoryAdapter } from "@/components/report-builder/ReportHistoryPanel";
import type { ReportHistoryItem } from "@shared/reportBuilder/archiveCommands";

const templateId = "00000000-0000-4000-8000-000000000001";
const bytes = new TextEncoder().encode("PK synthetic workbook bytes");
const sha256 = createHash("sha256").update(bytes).digest("hex");
const row: ReportHistoryItem = {
  id: "00000000-0000-4000-8000-000000000002",
  templateId,
  versionId: "00000000-0000-4000-8000-000000000003",
  mode: "preview",
  state: "blocked",
  reportingDate: "2026-11-24",
  timezone: "Asia/Beirut",
  scheduledFor: null,
  createdAt: "2026-11-24T10:00:00.000Z",
  finishedAt: "2026-11-24T10:00:01.000Z",
  artifact: { state: "available", sizeBytes: bytes.length, sha256, expiresAt: null },
};

function adapter(download: ReportHistoryAdapter["download"], items: ReportHistoryItem[] = [row]): ReportHistoryAdapter {
  return {
    list: vi.fn(async () => ({ items, next: null })),
    detail: vi.fn(),
    download: vi.fn(download),
  };
}

afterEach(() => downloadBlob.mockReset());

describe("ReportHistoryPanel", () => {
  it("downloads the archived file only after verifying its digest", async () => {
    const user = userEvent.setup();
    const api = adapter(async () => ({ blob: new Blob([bytes]), sha256, filename: "report-2026-11-24.xlsx" }));
    render(<ReportHistoryPanel templateId={templateId} adapter={api} disabled={false} />);
    await user.click(screen.getByRole("button", { name: "Refresh history" }));
    await user.click(await screen.findByRole("button", { name: "Download original XLSX" }));
    await waitFor(() => expect(downloadBlob).toHaveBeenCalledTimes(1));
    expect(downloadBlob.mock.calls[0][1]).toBe("report-2026-11-24.xlsx");
  });

  it("refuses bytes that do not match the archived digest and never names a hostile filename", async () => {
    const user = userEvent.setup();
    const tampered = new Uint8Array(bytes);
    tampered[0] = 0x51;
    const api = adapter(async () => ({ blob: new Blob([tampered]), sha256, filename: "../../evil.xlsm" }));
    render(<ReportHistoryPanel templateId={templateId} adapter={api} disabled={false} />);
    await user.click(screen.getByRole("button", { name: "Refresh history" }));
    await user.click(await screen.findByRole("button", { name: "Download original XLSX" }));
    expect(await screen.findByText(/History or file unavailable/)).toBeTruthy();
    expect(downloadBlob).not.toHaveBeenCalled();
  });

  it("does not render history rows that belong to another template", async () => {
    const user = userEvent.setup();
    const api = adapter(
      async () => ({ blob: new Blob([bytes]), sha256, filename: "report.xlsx" }),
      [{ ...row, templateId: "00000000-0000-4000-8000-000000000009" }]
    );
    render(<ReportHistoryPanel templateId={templateId} adapter={api} disabled={false} />);
    await user.click(screen.getByRole("button", { name: "Refresh history" }));
    expect(await screen.findByText(/History or file unavailable/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Download original XLSX" })).toBeNull();
  });

  it("makes no request while disabled", async () => {
    const user = userEvent.setup();
    const api = adapter(async () => ({ blob: new Blob([bytes]), sha256, filename: "report.xlsx" }));
    render(<ReportHistoryPanel templateId={templateId} adapter={api} disabled />);
    await user.click(screen.getByRole("button", { name: "Refresh history" })).catch(() => undefined);
    expect(api.list).not.toHaveBeenCalled();
  });
});
