import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getSystemDiagnosticsCopy } from "@/i18n/systemDiagnosticsTranslations";
import { ConvergenceIntegrityPanel } from "./ConvergenceIntegrityPanel";

const download = vi.hoisted(() => vi.fn());
vi.mock("@/lib/downloadBlob", () => ({ downloadBlob: download }));

const report = {
  schemaVersion: 1,
  companyId: 7,
  generatedAt: "2026-11-28T00:00:00.000Z",
  clean: false,
  accountingSnapshots: 8,
  stockSnapshots: 5,
  discrepancyCount: 2,
  checks: [{ domain: "inventory", code: "STOCK_VALUE_MISMATCH", count: 2 }],
};

function renderPanel(companyId: number) {
  const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ convergenceSummary: report }) });
  vi.stubGlobal("fetch", fetchMock);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ConvergenceIntegrityPanel companyId={companyId} copy={getSystemDiagnosticsCopy("en")} />
    </QueryClientProvider>
  );
  return fetchMock;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("convergence diagnostic panel", () => {
  it("runs only after explicit request and exports scoped evidence", async () => {
    const fetchMock = renderPanel(7);
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Run reconciliation checks" }));
    await screen.findByText("STOCK_VALUE_MISMATCH");
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/admin/convergence-reconciliation?format=diagnostic",
      expect.objectContaining({ credentials: "include", cache: "no-store" })
    );
    fireEvent.click(screen.getByRole("button", { name: "Download reconciliation report" }));
    expect(download).toHaveBeenCalledWith(expect.any(Blob), "reconciliation-company-7.json");
  });

  it("rejects another company without showing or exporting its results", async () => {
    renderPanel(8);
    fireEvent.click(screen.getByRole("button", { name: "Run reconciliation checks" }));
    await screen.findByRole("alert");
    expect(screen.queryByText("STOCK_VALUE_MISMATCH")).toBeNull();
    expect(screen.queryByRole("button", { name: "Download reconciliation report" })).toBeNull();
  });
});
