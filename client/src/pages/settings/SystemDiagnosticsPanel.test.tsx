import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { OperationalDiagnosticReport } from "@shared/operationalDiagnosticReport";
import { OwnerSystemDiagnosticsPanel } from "./SystemDiagnosticsPanel";

const harness = vi.hoisted(() => ({ downloadBlob: vi.fn(), toast: vi.fn() }));
vi.mock("@/contexts/ApplicationLanguageContext", () => ({ useApplicationLanguage: () => ({ language: "en" }) }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: harness.toast }) }));
vi.mock("@/lib/downloadBlob", () => ({ downloadBlob: harness.downloadBlob }));

const report: OperationalDiagnosticReport = {
  schemaVersion: 1,
  scope: "current-process",
  eventScopeCompanyId: 7,
  generatedAt: "2026-11-27T10:00:00.000Z",
  buildVersion: "123abcd",
  status: "degraded",
  summary: {
    uptimeSeconds: 100,
    serverErrorPercent: 5,
    slowRequestPercent: 6,
    activeRequests: 2,
    databasePoolWaiting: 1,
    databasePoolUtilizationPercent: 60,
    heapUsedMb: 90,
    recentCriticalEvents: 0,
  },
  alerts: [],
  frequentErrors: [{ status: 409, message: "Bale … is taken", count: 3, lastSeenAt: "2026-12-26T00:00:00.000Z" }],
  recentEvents: [
    {
      category: "error",
      code: "request_failed",
      severity: "warning",
      timestamp: "2026-11-27T10:00:00.000Z",
      companyId: 7,
    },
  ],
};

function mount(role: string, companyId = 7, response = report) {
  const fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({ diagnosticReport: response }) }));
  vi.stubGlobal("fetch", fetchMock);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const component = (activeRole: string, activeCompanyId: number) => (
    <QueryClientProvider client={client}>
      <OwnerSystemDiagnosticsPanel role={activeRole} companyId={activeCompanyId} />
    </QueryClientProvider>
  );
  const view = render(component(role, companyId));
  return { fetchMock, rerender: (activeRole: string, id: number) => view.rerender(component(activeRole, id)) };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("owner system diagnostics", () => {
  it("loads only after an owner opens diagnostics and downloads the scoped report", async () => {
    const view = mount("Admin");
    expect(screen.queryByTestId("system-diagnostics-panel")).toBeNull();
    expect(view.fetchMock).not.toHaveBeenCalled();
    view.rerender("Owner", 7);
    expect(view.fetchMock).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Open diagnostics" }));
    await screen.findByText("request_failed");
    expect(screen.getByText("Bale … is taken")).toBeInTheDocument();
    expect(view.fetchMock).toHaveBeenCalledWith(
      "/api/admin/operational-monitoring?format=diagnostic",
      expect.objectContaining({ credentials: "include", cache: "no-store" })
    );
    fireEvent.click(screen.getByRole("button", { name: "Download diagnostic report" }));
    expect(harness.downloadBlob).toHaveBeenCalledWith(expect.any(Blob), "diagnostics-company-7.json");
    view.rerender("Admin", 7);
    expect(screen.queryByTestId("system-diagnostics-panel")).toBeNull();
  });

  it("rejects a response from a different company without showing or exporting its incidents", async () => {
    mount("Owner", 8, report);
    fireEvent.click(screen.getByRole("button", { name: "Open diagnostics" }));
    await screen.findByRole("alert");
    expect(screen.queryByText("request_failed")).toBeNull();
    expect(screen.queryByRole("button", { name: "Download diagnostic report" })).toBeNull();
  });
});
