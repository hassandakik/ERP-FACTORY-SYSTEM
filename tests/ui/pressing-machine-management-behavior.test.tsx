/**
 * The Pressing Scan page, rendered: Admin/Owner/Developer get the full scanner
 * (typed scan, camera, sync panel, history with export), workers get only the
 * camera action plus their team totals with the hourly targets directly below,
 * View Only sees a read-only notice and history without any station setup, and
 * a scanning user's station is activated once, automatically. Scans go to the
 * offline-safe submitter, never straight to the confirmation endpoint.
 */
import { defined } from "@shared/defined";
import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  access: null as Record<string, unknown> | null,
  apiRequest: vi.fn(async () => ({ json: async () => ({}) })),
  submit: vi.fn(async () => ({ kind: "confirmed", message: "Server confirmed: 10:00:01" })),
  retryNow: vi.fn(),
  syncActor: [] as unknown[],
  snapshot: { pending: 0, syncing: 0, rejected: 0, confirmed: 0, rows: [] as unknown[] },
  scannerProps: [] as Array<Record<string, unknown>>,
}));

vi.mock("@/contexts/CompanyContext", () => ({ useCompany: () => ({ selectedCompany: { id: 7 } }) }));
vi.mock("@/contexts/ApplicationLanguageContext", () => ({
  useApplicationLanguage: () => ({ language: "en", t: (text: string) => text }),
}));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/lib/queryClient", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/queryClient")>()),
  apiRequest: h.apiRequest,
}));
vi.mock("@/pages/factory/pressing-scanner/usePressingOfflineSync", () => ({
  usePressingOfflineSync: (actor: unknown) => {
    h.syncActor.push(actor);
    return { submit: h.submit, retryNow: h.retryNow, snapshot: h.snapshot };
  },
}));
vi.mock("@/pages/factory/bale-stock-entry/ContinuousPressingScanner", () => ({
  ContinuousPressingScanner: (props: Record<string, unknown>) => {
    h.scannerProps.push(props);
    return <div data-testid="camera-scanner" />;
  },
}));
vi.mock("@/pages/factory/bale-stock-entry/PressingHistoryReport", () => ({
  default: (props: { companyId: number; userId: string }) => (
    <div data-testid="history-report">{`${props.companyId}:${props.userId}`}</div>
  ),
}));
vi.mock("@/pages/factory/bale-stock-entry/PressingWorkerTotals", () => ({
  default: () => <div data-testid="worker-totals" />,
}));
vi.mock("@/pages/factory/bale-stock-entry/PressingHourlyTargets", () => ({
  default: () => <div data-testid="hourly-targets" />,
}));
vi.mock("@/pages/factory/bale-stock-entry/PressingOfflineQueueStatus", () => ({
  default: () => <div data-testid="offline-queue-status" />,
}));

import PressingMachineManagement from "@/pages/factory/bale-stock-entry/PressingMachineManagement";
import { queryClient } from "@/lib/queryClient";

const ASSIGNMENT = { assignmentId: 3, machineId: 4, machineCode: "PRESSING-SCAN", machineName: "Pressing Scan" };

function access(overrides: Record<string, unknown>) {
  h.access = { companyId: 7, userId: "u1", canManage: false, canScan: true, assignment: ASSIGNMENT, ...overrides };
}

function mount(active = true) {
  return render(
    <QueryClientProvider client={queryClient}>
      <PressingMachineManagement active={active} />
    </QueryClientProvider>
  );
}

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: true, json: async () => h.access }))
  );
});

afterEach(() => {
  cleanup();
  queryClient.clear();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  h.syncActor.length = 0;
  h.scannerProps.length = 0;
});

describe("Pressing Scan page", () => {
  it("gives Admin the full scanner, sync panel and the history report", async () => {
    access({ canManage: true });
    mount();
    const input = await screen.findByTestId("input-pressing-scan");
    expect(screen.getByText("Recorded by logged-in user")).toBeInTheDocument();
    expect(await screen.findByTestId("history-report")).toHaveTextContent("7:u1");
    expect(screen.queryByTestId("worker-totals")).not.toBeInTheDocument();

    fireEvent.change(input, { target: { value: " ab-12 " } });
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(h.submit).toHaveBeenCalledTimes(1));
    expect(h.submit).toHaveBeenCalledWith(
      expect.objectContaining({ barcode: "AB-12", machineId: 4, assignmentId: 3, deviceCapturedAt: expect.any(String) })
    );
    expect(h.apiRequest).not.toHaveBeenCalledWith("POST", "/api/factory/pressing-machines/confirm", expect.anything());
    expect(await screen.findByText(/Server confirmed: 10:00:01/)).toBeInTheDocument();
    expect(h.syncActor.at(-1)).toEqual({ companyId: 7, userId: "u1" });

    fireEvent.click(screen.getByRole("button", { name: /Scan sync/ }));
    expect(screen.getByTestId("offline-queue-status")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("button-pressing-camera"));
    expect(screen.getByTestId("button-pressing-camera")).toHaveTextContent("Close Camera");
    expect(h.scannerProps.at(-1)).toMatchObject({ simpleControls: false, assignment: ASSIGNMENT });
  });

  it("gives a worker only the camera, then team totals with the hourly targets directly below", async () => {
    access({});
    mount();
    const camera = await screen.findByTestId("button-pressing-camera");
    expect(screen.queryByTestId("input-pressing-scan")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Scan sync/ })).not.toBeInTheDocument();
    expect(screen.queryByTestId("history-report")).not.toBeInTheDocument();
    const totals = await screen.findByTestId("worker-totals");
    const hourly = screen.getByTestId("hourly-targets");
    expect(totals.compareDocumentPosition(hourly) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    fireEvent.click(camera);
    expect(h.scannerProps.at(-1)).toMatchObject({ simpleControls: true });
    const onBarcode = defined(h.scannerProps.at(-1), "h.scannerProps.at(-1)").onBarcode as (
      capture: unknown
    ) => Promise<unknown>;
    await act(async () => {
      await onBarcode({ barcode: "XY-1", machineId: 4, assignmentId: 3, deviceCapturedAt: "2026-11-10T07:00:00Z" });
    });
    expect(h.submit).toHaveBeenCalledWith(expect.objectContaining({ barcode: "XY-1" }));
  });

  it("activates a scanning user's station once, automatically", async () => {
    access({ assignment: null });
    mount();
    expect(await screen.findByText("Preparing your pressing scanner…")).toBeInTheDocument();
    await waitFor(() =>
      expect(h.apiRequest).toHaveBeenCalledWith("POST", "/api/factory/pressing-machines/activate", {})
    );
    expect(h.apiRequest).toHaveBeenCalledTimes(1);
  });

  it("keeps View Only read-only: a notice and the history, no station setup or scanning", async () => {
    access({ canScan: false, assignment: null });
    mount();
    expect(await screen.findByTestId("pressing-view-only-notice")).toBeInTheDocument();
    expect(await screen.findByTestId("history-report")).toBeInTheDocument();
    expect(screen.queryByTestId("button-pressing-camera")).not.toBeInTheDocument();
    expect(h.apiRequest).not.toHaveBeenCalled();
    expect(h.syncActor.every((actor) => actor === null)).toBe(true);
  });

  it("does not load anything while its tab is inactive", async () => {
    access({ canManage: true });
    mount(false);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(fetch).not.toHaveBeenCalled();
    expect(screen.queryByTestId("history-report")).not.toBeInTheDocument();
  });
});
