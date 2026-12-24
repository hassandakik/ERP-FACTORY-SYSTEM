/**
 * Pressing history filters: the period, time, worker, weight, status and
 * barcode a supervisor picks are what the server is asked for, and clearing a
 * date also drops the time that depended on it.
 */
import { fireEvent, screen, waitFor } from "@testing-library/react";
import PressingHistoryReport from "@/pages/factory/bale-stock-entry/PressingHistoryReport";
import { renderPage } from "../../pageHarness";
import { choose, FACTORY_AXE } from "../invoices/factoryTestKit";

const ROOT = "/api/factory/pressing-machines/report";
const EMPTY = {
  total: 0,
  summary: { totalBales: 0, totalKg: "0", byOperator: [] },
  page: 1,
  limit: 50,
  asOf: "2026-11-10T10:00:00Z",
};
const TODAY = "2026-11-10";
const NO_HOURS = {
  day: "2026-11-10",
  serverNow: "2026-11-10T08:30:00Z",
  canEdit: false,
  workers: [],
  hours: [],
  hourlyTargetsKg: {},
};

async function open(voidedBales = 0) {
  const page = renderPage(<PressingHistoryReport active companyId={1} userId="boss" />, {
    appMode: "factory",
    axe: FACTORY_AXE,
    api: (api) => {
      api.get(`${ROOT}/options`, {
        operators: [
          { userId: "p1", username: "P1", displayName: "Ali", isPressingWorker: true },
          { userId: "p2", username: "P2", displayName: "", isPressingWorker: true },
        ],
        canViewAll: true,
        canCorrect: false,
        serverToday: TODAY,
        timeZone: "Asia/Beirut",
        weightsKg: ["45", "27.5"],
      });
      api.get(`${ROOT}/hourly-targets`, NO_HOURS);
      api.get(ROOT, ({ query }) => {
        const report = { ...EMPTY, mode: query.get("mode"), summary: { ...EMPTY.summary, voidedBales } };
        if (query.get("history") !== "complete") return { ...report, rows: [] };
        // The whole history comes as a snapshot around the same report.
        return { companyId: 1, snapshotToken: "s", offset: 0, total: 0, items: [], nextOffset: null, metadata: report };
      });
    },
  });
  await page.user.click(await screen.findByRole("button", { name: /^Scanned Items/ }));
  await waitFor(() => expect(screen.getByLabelText("From date")).toHaveValue(TODAY));
  return page;
}

/** The history request the filters lead to (the KPI requests carry their own fixed period). */
async function expectAsked(page: Awaited<ReturnType<typeof open>>, wanted: Record<string, string | null>) {
  await waitFor(() => {
    const asked = page.api
      .callsTo("GET", ROOT)
      .map(({ query }) => Object.fromEntries(Object.keys(wanted).map((key) => [key, query.get(key)])));
    expect(asked).toContainEqual(wanted);
  });
}
const set = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe("Pressing history filters", () => {
  it("asks for the typed period and times, and forgets a time once its date is cleared", async () => {
    const page = await open();
    set("From date", "2026-11-01");
    set("From time (Beirut)", "08:00");
    set("To time (Beirut)", "12:30");
    await expectAsked(page, { from: "2026-11-01", to: TODAY, fromTime: "08:00", toTime: "12:30" });
    set("To time (Beirut)", "");
    await expectAsked(page, { from: "2026-11-01", to: TODAY, fromTime: "08:00", toTime: null });
    set("From time (Beirut)", "");
    set("From time (Beirut)", "09:00");
    set("From date", "");
    await expectAsked(page, { from: null, to: TODAY, fromTime: null, toTime: null });
    expect(screen.getByLabelText("From time (Beirut)")).toBeDisabled();
    set("To time (Beirut)", "10:00");
    set("To date", "");
    await expectAsked(page, { from: null, to: null, fromTime: null, toTime: null });
    expect(screen.getByLabelText("To time (Beirut)")).toBeDisabled();
    expect(screen.getByLabelText("To time (Beirut)")).toHaveValue("");
  });

  it("offers today, this month and all time in the server's calendar", async () => {
    const page = await open();
    await page.user.click(screen.getByRole("button", { name: "This Month" }));
    await expectAsked(page, { from: "2026-11-01", to: TODAY });
    await page.user.click(screen.getByRole("button", { name: "All Time" }));
    await expectAsked(page, { from: null, to: null });
    await page.user.click(screen.getByRole("button", { name: "Today" }));
    expect(screen.getByLabelText("From date")).toHaveValue(TODAY);
    expect(screen.getByLabelText("To date")).toHaveValue(TODAY);
  });

  it("refuses a period that ends before it starts, without asking for it", async () => {
    const page = await open();
    set("To date", "2026-11-05");
    expect(await screen.findByText("From date/time cannot exceed To date/time.")).toBeInTheDocument();
    expect(page.api.callsTo("GET", ROOT).some(({ query }) => query.get("to") === "2026-11-05")).toBe(false);
  });

  it("narrows by worker, weight, status and barcode, and widens again", async () => {
    const page = await open(3);
    expect(await screen.findByText("3 voided scans excluded from KPI totals.")).toBeInTheDocument();
    await choose(page, "Pressing user filter", "Ali");
    await expectAsked(page, { userId: "p1", weightKg: null });
    await choose(page, "Pressing KG filter", "27.5 KG");
    await expectAsked(page, { userId: "p1", weightKg: "27.5" });
    expect(screen.getByRole("combobox", { name: "Pressing KG filter" })).toHaveTextContent("27.5 KG");
    await choose(page, "Pressing user filter", "All users");
    await choose(page, "Pressing confirmation status", "Voided");
    await expectAsked(page, { userId: null, weightKg: "27.5", status: "voided" });
    expect(screen.getByText(/KPI totals count confirmed items only/)).toBeInTheDocument();
    await choose(page, "Pressing KG filter", "All KG");
    await page.user.type(screen.getByLabelText("Pressing barcode or article search"), "R9");
    await expectAsked(page, { userId: null, weightKg: null, status: "voided", search: "R9" });
    await page.user.clear(screen.getByLabelText("Pressing barcode or article search"));
    await expectAsked(page, { userId: null, weightKg: null, status: "voided", search: null });
  });

  it("names a worker whose display name was never set", async () => {
    const page = await open();
    await page.user.click(screen.getByRole("combobox", { name: "Pressing user filter" }));
    expect(await screen.findByRole("option", { name: "Display name not set" })).toBeInTheDocument();
  });
});
