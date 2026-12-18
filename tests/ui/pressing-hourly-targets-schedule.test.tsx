import { defined } from "@shared/defined";
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PressingHourlyTargets from "@/pages/factory/bale-stock-entry/PressingHourlyTargets";
import { localHour, resultStatus } from "@/pages/factory/bale-stock-entry/usePressingHourlyTargetsState";

const harness = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: harness.toast }) }));
vi.mock("@/contexts/ApplicationLanguageContext", () => ({
  useApplicationLanguage: () => ({ language: "en" }),
  useOptionalApplicationLanguage: () => ({ language: "en" }),
}));

const ENDPOINT = "/api/factory/pressing-machines/report/hourly-targets";
const HOURS = [7, 8, 9, 10, 11, 12, 13, 14, 15, 16];
const allHours = (kg: number) => Object.fromEntries(HOURS.map((hour) => [String(hour), kg]));

function snapshot(canEdit: boolean) {
  return {
    day: "2026-11-09",
    serverNow: "2026-11-09T08:30:00.000Z", // Monday, Beirut
    canEdit,
    workers: [{ userId: "p1", slot: "P1", name: "P1", targetKgPerHour: 850 }],
    hours: [],
    hourlyTargetsKg: allHours(850),
    editableWeeklySchedulesKg: Object.fromEntries([1, 2, 3, 4, 5, 6].map((day) => [String(day), allHours(850)])),
    scheduledWorkday: true,
  };
}

let fetchMock: ReturnType<typeof vi.fn>;
function mockServer(canEdit: boolean) {
  fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === "PUT") return new Response(JSON.stringify({ saved: true }), { status: 200 });
    return new Response(JSON.stringify(snapshot(canEdit)), { status: 200 });
  });
  vi.stubGlobal("fetch", fetchMock);
}

function renderTargets() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return render(<PressingHourlyTargets active companyId={1} serverToday="2026-11-09" />, { wrapper });
}

describe("Pressing weekly KG schedule editor", () => {
  beforeEach(() => harness.toast.mockReset());
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("saves one Monday–Saturday weekday with a 0 KG hour to the daily-schedule endpoint", async () => {
    mockServer(true);
    renderTargets();
    fireEvent.click(await screen.findByTestId("pressing-open-daily-schedule"));

    expect(await screen.findByText("Sunday · off")).toBeTruthy();
    expect(screen.getByText(/Use 0 KG for an hour with no required target/)).toBeTruthy();
    expect(screen.queryByRole("radio", { name: "Sunday" })).toBeNull();

    fireEvent.click(screen.getByRole("radio", { name: "Wednesday" }));
    fireEvent.change(screen.getByLabelText("Wednesday target for 11:00–12:00"), { target: { value: "0" } });
    fireEvent.click(screen.getByRole("button", { name: "Save Wednesday schedule" }));

    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([, init]) => (init as RequestInit | undefined)?.method === "PUT")).toBe(true)
    );
    const [url, init] = defined(
      fetchMock.mock.calls.find(([, call]) => (call as RequestInit | undefined)?.method === "PUT"),
      "...tInit | undefined)?.method === 'PUT')"
    );
    expect(url).toBe(ENDPOINT + "/daily-schedule");
    const targetsKg = HOURS.map((hour) => (hour === 11 ? 0 : 850));
    expect(JSON.parse(String((init as RequestInit).body))).toEqual({ weekday: 3, targetsKg });
  });

  it("does not accept a negative hourly value", async () => {
    mockServer(true);
    renderTargets();
    fireEvent.click(await screen.findByTestId("pressing-open-daily-schedule"));
    const field = await screen.findByLabelText("Monday target for 09:00–10:00");
    // The KG field is a NumericInput with min 0: the minus sign is dropped as it is typed.
    fireEvent.change(field, { target: { value: "-1" } });
    expect(field).toHaveValue("1");
    expect(fetchMock.mock.calls.some(([, init]) => (init as RequestInit | undefined)?.method === "PUT")).toBe(false);
  });

  it("shows an hour with a 0 KG target as No target, without a percentage", async () => {
    fetchMock = vi.fn(async () => {
      const data = {
        ...snapshot(false),
        // 07:00 Beirut has finished by 10:30 Beirut; its target is 0 KG.
        hours: [{ hourStart: "2026-11-09T05:00:00.000Z", userId: "p1", kg: "120", bales: 3 }],
        hourlyTargetsKg: { ...allHours(850), "7": 0 },
      };
      return new Response(JSON.stringify(data), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);
    renderTargets();
    expect(await screen.findByText("No target")).toBeTruthy();
    expect(screen.queryByText(/^\d+%$/)).toBeNull();
    expect(screen.getAllByText("—").length).toBeGreaterThan(0);
  });

  it("does not offer the weekly schedule to someone who cannot edit targets", async () => {
    mockServer(false);
    renderTargets();
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    await screen.findByText(/confirmed scans only/);
    expect(screen.queryByTestId("pressing-open-daily-schedule")).toBeNull();
  });

  it("rates an hour as upcoming, in progress, no scans, met, above or below its target", () => {
    expect(resultStatus(100, 0, 1, true, true)).toBe("zero");
    expect(resultStatus(0, 850, 0, false, false)).toBe("upcoming");
    expect(resultStatus(400, 850, 5, true, false)).toBe("progress");
    expect(resultStatus(0, 850, 0, true, true)).toBe("none");
    expect(resultStatus(850, 850, 20, true, true)).toBe("met");
    expect(resultStatus(900, 850, 20, true, true)).toBe("above");
    expect(resultStatus(800, 850, 20, true, true)).toBe("below");
    // Beirut wall-clock hour of a UTC instant (UTC+2 in November).
    expect(localHour("2026-11-09T07:00:00.000Z")).toBe(9);
  });

  it("shows the ten Beirut production hours, caps progress at 100% and saves one hour for the shown day", async () => {
    const hours = [4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14].map((utc) => ({
      hourStart: `2026-11-09T${String(utc).padStart(2, "0")}:00:00.000Z`,
      userId: "p1",
      kg: utc === 7 ? "1000" : "0",
      bales: utc === 7 ? 25 : 0,
    }));
    fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "PUT") return new Response(JSON.stringify({ saved: true }), { status: 200 });
      return new Response(JSON.stringify({ ...snapshot(true), hours }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);
    renderTargets();

    const nine = await screen.findByRole("progressbar", { name: /P1 at 09:00/ });
    expect(nine).toHaveAttribute("aria-valuenow", "100");
    expect(nine.closest("td")).toHaveAttribute("data-mobile-cell", "wide");
    expect(screen.getByLabelText(/Hourly target for 09:00/).closest("td")).toHaveAttribute("data-mobile-cell", "wide");
    // 06:00 Beirut is outside the 07:00–17:00 production day.
    expect(screen.queryByRole("progressbar", { name: /P1 at 06:00/ })).toBeNull();
    expect(screen.getAllByRole("progressbar")).toHaveLength(10);
    expect(screen.getAllByText("No scans").length).toBeGreaterThan(0);

    fireEvent.change(screen.getByLabelText(/Hourly target for 09:00/), { target: { value: "700" } });
    fireEvent.click(screen.getByRole("button", { name: /Save target for 09:00/ }));
    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([, init]) => (init as RequestInit | undefined)?.method === "PUT")).toBe(true)
    );
    const [url, init] = defined(
      fetchMock.mock.calls.find(([, call]) => (call as RequestInit | undefined)?.method === "PUT"),
      "...tInit | undefined)?.method === 'PUT')"
    );
    expect(url).toBe(ENDPOINT);
    expect(JSON.parse(String((init as RequestInit).body))).toEqual({
      day: "2026-11-09",
      hour: 9,
      targetKgPerHour: 700,
    });
  });

  it("keeps hour targets read-only for someone who cannot edit them, and loads nothing while hidden", async () => {
    fetchMock = vi.fn(async () => {
      const data = {
        ...snapshot(false),
        hours: [{ hourStart: "2026-11-09T07:00:00.000Z", userId: "p1", kg: "100", bales: 2 }],
      };
      return new Response(JSON.stringify(data), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);
    renderTargets();
    const target = await screen.findByLabelText(/Hourly target for 09:00/);
    expect(target).toHaveAttribute("readonly");
    expect(target.closest("td")).toHaveAttribute("data-mobile-cell", "wide");
    expect(screen.queryByRole("button", { name: /Save target for/ })).toBeNull();
    cleanup();

    mockServer(true);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <PressingHourlyTargets active={false} companyId={1} serverToday="2026-11-09" />
      </QueryClientProvider>
    );
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
