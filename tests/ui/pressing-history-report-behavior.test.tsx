/**
 * The pressing history report, rendered: supervisors see per-worker KPI cards
 * named by Factory display name with an approximate 40 KG count, the all-scans
 * card for the Beirut production window, the hourly targets for the server's
 * day, and filters (Today / This Month / All Time, Beirut minute range, user,
 * KG) that drive the server request; an impossible range sends nothing; the
 * condensed history lists product names and exports every matching row;
 * corrections open only for target editors. Workers see none of the team tools.
 */
import { defined } from "@shared/defined";
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  options: {} as Record<string, unknown>,
  exportReport: vi.fn(async () => undefined),
  hourlyProps: [] as Array<Record<string, unknown>>,
  completeRows: 1,
  optionsFail: false,
}));

vi.mock("@/contexts/ApplicationLanguageContext", () => ({
  useApplicationLanguage: () => ({ language: "en", t: (text: string) => text }),
  useOptionalApplicationLanguage: () => ({ language: "en" }),
}));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("@/pages/factory/pressing-scanner/pressingReportClient", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/pages/factory/pressing-scanner/pressingReportClient")>()),
  exportPressingReport: h.exportReport,
}));
vi.mock("@/pages/factory/bale-stock-entry/PressingCorrectionReview", () => ({
  default: () => <div data-testid="correction-review" />,
}));
vi.mock("@/pages/factory/bale-stock-entry/PressingHourlyTargets", async () => {
  const { useEffect } = await import("react");
  function HourlyTargetsStub(props: {
    companyId: number;
    serverToday?: string;
    selectedDay?: string;
    onDataChange?: (data: unknown, companyId: number) => void;
  }) {
    {
      h.hourlyProps.push(props);
      const { onDataChange, selectedDay, companyId } = props;
      useEffect(() => {
        if (!selectedDay) return;
        onDataChange?.(
          {
            day: selectedDay,
            workers: [
              { userId: "p1", slot: "P1", name: "Ali", targetKgPerHour: 850 },
              { userId: "p2", slot: "P2", name: "Display name not set", targetKgPerHour: 850 },
            ],
            // 09:00 Beirut (07:00Z): Ali pressed 2 bales, 85 KG.
            hours: [{ hourStart: "2026-11-10T07:00:00.000Z", userId: "p1", kg: "85", bales: 2 }],
          },
          companyId
        );
      }, [onDataChange, selectedDay, companyId]);
      return <div data-testid="hourly-targets" />;
    }
  }
  return { default: HourlyTargetsStub };
});

import PressingHistoryReport from "@/pages/factory/bale-stock-entry/PressingHistoryReport";
import { queryClient } from "@/lib/queryClient";

const requests: URL[] = [];

function server(supervisor: boolean) {
  h.options = {
    operators: [
      { userId: "p1", username: "P1", displayName: "Ali", isPressingWorker: true },
      { userId: "p2", username: "P2", displayName: null, isPressingWorker: true },
    ],
    canViewAll: supervisor,
    canCorrect: supervisor,
    serverToday: "2026-11-10",
    timeZone: "Asia/Beirut",
    weightsKg: ["40", "45.5"],
  };
  requests.length = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string) => {
      const url = new URL(input, "http://local");
      requests.push(url);
      if (url.pathname.endsWith("/options")) {
        return h.optionsFail
          ? new Response(JSON.stringify({ message: "Options unavailable" }), { status: 503 })
          : new Response(JSON.stringify(h.options), { status: 200 });
      }
      const body = {
        rows: [
          {
            productionDate: "2026-11-10",
            operatorUserId: "p1",
            operatorName: "Ali",
            articleCode: "ART-1",
            productName: "Summer shirts",
            bales: 2,
            weightKg: "85.000",
            firstScanAt: "2026-11-10T07:00:00Z",
            lastScanAt: "2026-11-10T07:30:00Z",
            voided: false,
          },
        ],
        total: 1,
        summary: { totalBales: 2, totalKg: "85.000", voidedBales: 0, byOperator: [] },
        overview: { totalBales: 3, totalKg: "125.000", voidedBales: 0, byOperator: [] },
        page: 1,
        limit: 50,
        mode: "condensed",
        asOf: "2026-11-10T10:00:00Z",
      };
      const { rows, ...metadata } = body;
      const items = Array.from({ length: h.completeRows }, (_, index) => ({
        ...rows[0],
        articleCode: `ART-${index + 1}`,
      }));
      const result =
        url.searchParams.get("history") === "complete"
          ? {
              companyId: 7,
              snapshotToken: "pressing-test",
              offset: 0,
              total: items.length,
              items,
              nextOffset: null,
              metadata: { ...metadata, total: items.length },
            }
          : body;
      return new Response(JSON.stringify(result), { status: 200 });
    })
  );
}

const reportRequests = () => requests.filter((url) => url.pathname === "/api/factory/pressing-machines/report");
const lastReport = () => defined(reportRequests().at(-1), "reportRequests().at(-1)").searchParams;

function mount() {
  return render(
    <QueryClientProvider client={queryClient}>
      <PressingHistoryReport active companyId={7} userId="admin" />
    </QueryClientProvider>
  );
}

afterEach(() => {
  cleanup();
  queryClient.clear();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  h.hourlyProps.length = 0;
  h.completeRows = 1;
  h.optionsFail = false;
});

describe("Pressing history report", () => {
  it("shows display-named worker KPIs, the all-scans window and the server day's hourly targets", async () => {
    server(true);
    mount();
    await waitFor(() => expect(screen.getByTestId("pressing-kpi-display-name-p1")).toHaveTextContent("Ali"));
    await waitFor(() => expect(screen.getByTestId("pressing-kpi-p1")).toHaveTextContent("85"));
    // A missing display name never falls back to the login name.
    expect(screen.getByTestId("pressing-kpi-display-name-p2")).toHaveTextContent("Worker 2 (display name not set)");
    expect(screen.getByTestId("pressing-kpi-display-name-p2")).not.toHaveTextContent("P2");
    // 85 KG is about two 40 KG bales.
    expect(screen.getByTestId("pressing-kpi-approx-p1")).toHaveTextContent("2");
    expect(screen.getByTestId("pressing-kpi-all")).toHaveTextContent("2");
    expect(h.hourlyProps.at(-1)).toMatchObject({ companyId: 7, serverToday: "2026-11-10", selectedDay: "2026-11-10" });

    await waitFor(() =>
      expect(
        reportRequests().some(
          (url) => url.searchParams.get("fromTime") === "07:00" && url.searchParams.get("toTime") === "16:59"
        )
      ).toBe(true)
    );
    expect(await screen.findByTestId("pressing-all-confirmed-scans")).toHaveTextContent("2 items");
    await waitFor(() => expect(lastReport().get("from")).toBe("2026-11-10"));
    expect(lastReport().get("to")).toBe("2026-11-10");
  });

  it("drives the server request from the date presets and Beirut minute range, and never sends an impossible range", async () => {
    server(true);
    mount();
    await waitFor(() => expect(lastReport().get("from")).toBe("2026-11-10"));

    fireEvent.click(screen.getByRole("button", { name: "This Month" }));
    await waitFor(() => expect(lastReport().get("from")).toBe("2026-11-01"));
    expect(lastReport().get("to")).toBe("2026-11-10");

    fireEvent.click(screen.getByRole("button", { name: "All Time" }));
    await waitFor(() => expect(lastReport().get("from")).toBeNull());
    expect(lastReport().get("to")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Today" }));
    fireEvent.change(screen.getByLabelText("From time (Beirut)"), { target: { value: "08:05" } });
    fireEvent.change(screen.getByLabelText("To time (Beirut)"), { target: { value: "14:30" } });
    await waitFor(() => expect(lastReport().get("toTime")).toBe("14:30"));
    expect(lastReport().get("fromTime")).toBe("08:05");

    const before = reportRequests().length;
    fireEvent.change(screen.getByLabelText("From time (Beirut)"), { target: { value: "15:00" } });
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(reportRequests().length).toBe(before);
  });

  it("lists condensed history by product name, exports every matching row and opens corrections for editors", async () => {
    server(true);
    mount();
    fireEvent.click(await screen.findByRole("button", { name: /Scanned Items/ }));
    const table = await screen.findByRole("table");
    expect(within(table).getByRole("button", { name: "Filter Product" })).toBeInTheDocument();
    expect(await within(table).findByText("Summer shirts")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Export Excel/ }));
    await waitFor(() => expect(h.exportReport).toHaveBeenCalledTimes(1));
    expect(h.exportReport).toHaveBeenCalledWith(
      expect.objectContaining({ mode: "condensed", from: "2026-11-10", to: "2026-11-10" }),
      ["productionDate", "operatorName", "productName", "bales", "weightKg", "firstScanAt", "lastScanAt"],
      undefined,
      expect.objectContaining({
        total: 1,
        rows: expect.arrayContaining([expect.objectContaining({ productName: "Summer shirts" })]),
      })
    );

    fireEvent.click(screen.getByRole("button", { name: "Manage scans" }));
    expect(screen.getByTestId("correction-review")).toBeInTheDocument();
  });

  it("filters by one worker from the user filter and KPI card", async () => {
    server(true);
    mount();
    const card = await screen.findByTestId("pressing-kpi-p1");
    await waitFor(() => expect(card).not.toBeDisabled());
    fireEvent.click(card);
    await waitFor(() => expect(lastReport().get("userId")).toBe("p1"));
    expect(card).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText("Pressing user filter")).toBeInTheDocument();
    expect(screen.getByLabelText("Pressing KG filter")).toBeInTheDocument();
  });

  it("keeps team tools from workers", async () => {
    server(false);
    mount();
    await waitFor(() => expect(reportRequests().length).toBeGreaterThan(0));
    await screen.findByTestId("pressing-kpi-p1");
    expect(screen.queryByTestId("hourly-targets")).not.toBeInTheDocument();
    expect(screen.queryByTestId("pressing-all-confirmed-scans")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Pressing user filter")).not.toBeInTheDocument();
    expect(screen.getByTestId("pressing-kpi-p1")).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: /Scanned Items/ }));
    expect(screen.queryByRole("button", { name: "Manage scans" })).not.toBeInTheDocument();
  });

  it("re-reads the complete history for a column filter or sort, back from the first page, and clears it", async () => {
    server(true);
    h.completeRows = 60;
    mount();
    fireEvent.click(await screen.findByRole("button", { name: /Scanned Items/ }));
    expect(await screen.findByText(/Showing 1–50 of 60 groups/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Load more" }));
    expect(await screen.findByText(/Showing 1–60 of 60 groups/)).toBeInTheDocument();

    fireEvent.click(within(await screen.findByRole("table")).getByRole("button", { name: "Filter Product" }));
    fireEvent.click(await screen.findByRole("button", { name: "Z to A" }));
    await waitFor(() =>
      expect(
        requests.some((url) => url.searchParams.get("history") === "complete" && url.searchParams.get("headerFilters"))
      ).toBe(true)
    );
    expect(await screen.findByText(/Showing 1–50 of 60 groups/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Clear column filters" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Clear column filters" })).not.toBeInTheDocument());
  });

  it("shows what is left when the complete history shrinks", async () => {
    server(true);
    h.completeRows = 60;
    mount();
    fireEvent.click(await screen.findByRole("button", { name: /Scanned Items/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Load more" }));
    expect(await screen.findByText(/Showing 1–60 of 60 groups/)).toBeInTheDocument();
    h.completeRows = 10;
    await queryClient.invalidateQueries();
    await waitFor(() => expect(within(screen.getByRole("table")).getAllByRole("row")).toHaveLength(11));
  });

  it("still loads the report when its filter options cannot be read", async () => {
    server(true);
    h.optionsFail = true;
    mount();
    await waitFor(() => expect(reportRequests().length).toBeGreaterThan(0));
    expect(requests.some((url) => url.pathname.endsWith("/options"))).toBe(true);
    expect(screen.queryByLabelText("Pressing user filter")).not.toBeInTheDocument();
  });
});
