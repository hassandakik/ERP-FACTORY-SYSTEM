/**
 * The previous / next arrows beside a report's date range move both ends of the
 * range together, and the report is read again for the range shown.
 */
import { useState } from "react";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { defined } from "@shared/defined";
import { ProductionBonusHistoryPanel } from "@/pages/factory/productiontargets/ProductionBonusHistoryPanel";
import { RetailReceiptFilterFields, type ReceiptFilterValues } from "@/pages/retail/RetailReceiptFilterFields";
import { RetailVariantReports } from "@/pages/retail/RetailVariantReports";
import { FACTORY_AXE, choose } from "./factory/invoices/factoryTestKit";
import { dayQuery, mountTargets, pinClock, ready, trackingQueries } from "./factory/targets/productionTargetsPage";
import { renderPage, type RenderedPage } from "./pageHarness";
import { DASHBOARD_URL, openDashboard, registerPanels } from "./retail/retail-dashboard-page";

const startOf = (day: string) => new Date(`${day}T00:00:00`).toISOString();
const endOf = (day: string) => new Date(`${day}T23:59:59.999`).toISOString();

function lastRange(page: RenderedPage, url: string) {
  const { query } = defined(page.api.callsTo("GET", url).at(-1), `a request to ${url}`);
  return [query.get("from"), query.get("to")];
}

describe("Report date arrows", () => {
  it("moves the Retail receipt range in the draft, and sends it only on Apply", async () => {
    const applied: ReceiptFilterValues[] = [];
    function Filters() {
      const [value, setValue] = useState({ receivedFrom: "2026-11-10", receivedTo: "2026-11-12", sack: "" });
      return (
        <RetailReceiptFilterFields
          value={value}
          onChange={(next) => {
            applied.push(next);
            setValue(next);
          }}
        />
      );
    }
    const page = renderPage(<Filters />, { company: { companyType: "retail" } });
    await page.user.type(screen.getByRole("textbox"), " S-1 ");
    await page.user.click(screen.getByTestId("button-next-day"));
    expect(applied).toEqual([]);
    await page.user.click(screen.getByRole("button", { name: "Apply" }));
    expect(applied).toHaveLength(1);
    expect(applied[0].sack).toBe("S-1");
    expect(applied[0].receivedFrom > "2026-11-10").toBe(true);
    // Stepping back returns to the first range: both ends moved by the same amount.
    await page.user.click(screen.getByTestId("button-prev-day"));
    await page.user.click(screen.getByRole("button", { name: "Apply" }));
    expect(applied[1]).toEqual({ receivedFrom: "2026-11-10", receivedTo: "2026-11-12", sack: "S-1" });
  });

  it("reads the Retail dashboard again for the stepped range, and on Refresh", async () => {
    const page = openDashboard();
    await screen.findByTestId("button-export-retail-dashboard");
    const [from] = screen.getAllByLabelText("From");
    const [to] = screen.getAllByLabelText("To");
    fireEvent.change(from, { target: { value: "2026-11-01" } });
    fireEvent.change(to, { target: { value: "2026-11-01" } });
    await waitFor(() => expect(lastRange(page, DASHBOARD_URL)).toEqual([startOf("2026-11-01"), endOf("2026-11-01")]));
    await page.user.click(screen.getAllByTestId("button-next-day")[0]);
    await waitFor(() => expect(lastRange(page, DASHBOARD_URL)).toEqual([startOf("2026-11-02"), endOf("2026-11-02")]));

    const refresh = await screen.findByRole("button", { name: "Refresh" });
    await waitFor(() => expect(refresh).toBeEnabled());
    const before = page.api.callsTo("GET", DASHBOARD_URL).length;
    await page.user.click(refresh);
    await waitFor(() => expect(page.api.callsTo("GET", DASHBOARD_URL)).toHaveLength(before + 1));
  });

  it("reads the Retail variant sales again for the stepped range", async () => {
    const SALES = "/api/retail/reporting/variant-sales";
    const page = renderPage(<RetailVariantReports companyKey={1} />, {
      company: { companyType: "retail" },
      api: registerPanels,
    });
    await page.user.click(await screen.findByRole("button", { name: "Sales by variant" }));
    fireEvent.change(await screen.findByLabelText("From"), { target: { value: "2026-11-05" } });
    fireEvent.change(screen.getByLabelText("To"), { target: { value: "2026-11-05" } });
    await page.user.click(screen.getByTestId("button-prev-day"));
    await waitFor(() => expect(lastRange(page, SALES)).toEqual([startOf("2026-11-04"), endOf("2026-11-04")]));
  });
});

describe("Factory date arrows", () => {
  beforeEach(pinClock);
  afterEach(() => vi.useRealTimers());

  it("moves the bonus history range back and returns to it", async () => {
    const REPORT = "/api/factory/production-target-bonuses/report";
    const page = renderPage(<ProductionBonusHistoryPanel />, {
      appMode: "factory",
      axe: FACTORY_AXE,
      api: (api) => api.get(REPORT, { rows: [], workers: [], currencies: [] }),
    });
    const range = () => [
      screen.getByTestId<HTMLInputElement>("bonus-report-from").value,
      screen.getByTestId<HTMLInputElement>("bonus-report-to").value,
    ];
    await waitFor(() => expect(page.api.callsTo("GET", REPORT)).toHaveLength(1));
    expect(range()).toEqual(["2026-10-20", "2026-11-18"]);
    await page.user.click(screen.getByTestId("button-prev-day"));
    const [start, end] = range();
    expect(start < "2026-10-20" && end < "2026-11-18").toBe(true);
    await waitFor(() => {
      const request = defined(page.api.callsTo("GET", REPORT).at(-1), "a bonus report request");
      expect(Object.fromEntries(request.query)).toEqual({ start, end });
    });
    await page.user.click(screen.getByTestId("button-next-day"));
    expect(range()).toEqual(["2026-10-20", "2026-11-18"]);
  });

  it("moves the weekly production targets by a whole week", async () => {
    const page = mountTargets();
    await ready();
    await choose(page, screen.getByTestId("select-production-period-type"), "Weekly");
    await waitFor(() => expect(trackingQueries(page)).toContain(dayQuery("2026-11-16", "2026-11-22", "weekly")));
    const previous = screen.getByTestId("button-prev-day");
    await waitFor(() => expect(previous).toBeEnabled());
    await page.user.click(previous);
    await waitFor(() => expect(trackingQueries(page)).toContain(dayQuery("2026-11-09", "2026-11-15", "weekly")));
    expect(screen.getByTestId("button-production-targets-date-range")).toHaveTextContent("2026-11-09 — 2026-11-15");
    // Weekly figures are sums, so editing goes back to the daily view first.
    const edit = await screen.findByRole("button", { name: "Edit Daily Targets" });
    await waitFor(() => expect(edit).toBeEnabled());
    await page.user.click(edit);
    expect(await screen.findByLabelText("Reference date", { selector: "input" })).toBeInTheDocument();
    expect(screen.queryByTestId("button-production-targets-date-range")).toBeNull();
  });
});
