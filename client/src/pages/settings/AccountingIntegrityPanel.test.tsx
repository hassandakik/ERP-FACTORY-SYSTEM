import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { getSystemDiagnosticsCopy } from "@/i18n/systemDiagnosticsTranslations";
import { AccountingIntegrityPanel } from "./AccountingIntegrityPanel";
import type { AccountingIntegritySummary } from "@shared/accountingIntegritySummary";

const harness = vi.hoisted(() => ({ downloadBlob: vi.fn() }));
vi.mock("@/lib/downloadBlob", () => ({ downloadBlob: harness.downloadBlob }));

const report: AccountingIntegritySummary = {
  schemaVersion: 1,
  companyId: 7,
  generatedAt: "2026-11-27T10:00:00.000Z",
  status: "fail",
  trialBalanceBalanced: false,
  counts: { pass: 1, warn: 0, fail: 1 },
  checks: [{ key: "unbalanced_vouchers", status: "fail", count: 2 }],
};

function mount(companyId: number) {
  const fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({ integritySummary: report }) }));
  vi.stubGlobal("fetch", fetchMock);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <AccountingIntegrityPanel companyId={companyId} copy={getSystemDiagnosticsCopy("en")} />
    </QueryClientProvider>
  );
  return fetchMock;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("accounting integrity diagnostics", () => {
  it("runs only on demand and exports the scoped summary", async () => {
    const fetchMock = mount(7);
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Run accounting checks" }));
    await screen.findByText("unbalanced_vouchers");
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/accounting/integrity?format=diagnostic",
      expect.objectContaining({ credentials: "include", cache: "no-store" })
    );
    fireEvent.click(screen.getByRole("button", { name: "Download integrity report" }));
    expect(harness.downloadBlob).toHaveBeenCalledWith(expect.any(Blob), "accounting-integrity-company-7.json");
  });

  it("rejects the wrong company's result without displaying it", async () => {
    mount(8);
    fireEvent.click(screen.getByRole("button", { name: "Run accounting checks" }));
    await screen.findByRole("alert");
    expect(screen.queryByText("unbalanced_vouchers")).toBeNull();
    expect(screen.queryByRole("button", { name: "Download integrity report" })).toBeNull();
  });
});
