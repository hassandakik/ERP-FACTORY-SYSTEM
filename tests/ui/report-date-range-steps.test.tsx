/**
 * The previous / next arrows around a report's date range: both ends move
 * together and the report is asked for again with the shifted dates.
 */
import { useState } from "react";
import { defined } from "@shared/defined";
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  EMPTY_RECEIPT_FILTERS,
  RetailReceiptFilterFields,
  appendReceiptFilters,
  type ReceiptFilterValues,
} from "@/pages/retail/RetailReceiptFilterFields";
import { RetailVariantReports } from "@/pages/retail/RetailVariantReports";
import { ProductionBonusHistoryPanel } from "@/pages/factory/productiontargets/ProductionBonusHistoryPanel";
import { renderPage, type RenderedPage } from "./pageHarness";
import { FACTORY_AXE, choose } from "./factory/invoices/factoryTestKit";
import { dayQuery, mountTargets, pinClock, ready, trackingQueries } from "./factory/targets/productionTargetsPage";
import { DASHBOARD_URL, openDashboard, registerPanels } from "./retail/retail-dashboard-page";

const SALES = "/api/retail/reporting/variant-sales";
const BONUS_REPORT = "/api/factory/production-target-bonuses/report";

beforeEach(pinClock);
afterEach(() => vi.useRealTimers());

const step = (page: RenderedPage, name: RegExp) => page.user.click(screen.getByRole("button", { name }));

function lastQuery(page: RenderedPage, url: string) {
  return defined(page.api.callsTo("GET", url).at(-1), `last GET ${url}`).query;
}

describe("Report date range arrows", () => {
  it("moves the Retail dashboard period back one day, keeping its length", async () => {
    const page = openDashboard();
    await screen.findByText("12,345.60");
    const from = screen.getByLabelText("From");
    const to = screen.getByLabelText("To");
    expect([from, to].map((input) => (input as HTMLInputElement).value)).toEqual(["2026-10-19", "2026-11-18"]);
    await step(page, /^Previous/);
    expect(from).toHaveValue("2026-10-18");
    expect(to).toHaveValue("2026-11-17");
    await waitFor(() =>
      expect(lastQuery(page, DASHBOARD_URL).get("from")).toBe(new Date("2026-10-18T00:00:00").toISOString())
    );
    expect(lastQuery(page, DASHBOARD_URL).get("to")).toBe(new Date("2026-11-17T23:59:59.999").toISOString());
  });

  it("moves the variant sales period", async () => {
    const page = renderPage(<RetailVariantReports companyKey={1} />, {
      company: { companyType: "retail" },
      api: registerPanels,
    });
    await page.user.click(screen.getByRole("button", { name: "Sales by variant" }));
    const from = await screen.findByLabelText("From");
    const start = (from as HTMLInputElement).value;
    await step(page, /^Previous/);
    expect((from as HTMLInputElement).value < start).toBe(true);
    await waitFor(() =>
      expect(lastQuery(page, SALES).get("from")).toBe(
        new Date(`${(from as HTMLInputElement).value}T00:00:00`).toISOString()
      )
    );
    await step(page, /^Next/);
    expect(from).toHaveValue(start);
  });

  it("moves the bonus history period", async () => {
    const page = renderPage(<ProductionBonusHistoryPanel />, {
      appMode: "factory",
      axe: FACTORY_AXE,
      api: (api) =>
        api.get(BONUS_REPORT, {
          start: "2026-10-20",
          end: "2026-11-18",
          rows: [],
          generatedAt: "2026-11-18T09:00:00Z",
        }),
    });
    await screen.findByText("No production bonus awards match these dates and filters.");
    await step(page, /^Previous/);
    expect(screen.getByTestId("bonus-report-from")).toHaveValue("2026-10-19");
    expect(screen.getByTestId("bonus-report-to")).toHaveValue("2026-11-17");
    await waitFor(() => expect(lastQuery(page, BONUS_REPORT).toString()).toBe("start=2026-10-19&end=2026-11-17"));
  });

  it("moves Production Targets one whole week at a time, and Reset returns to this week", async () => {
    const page = mountTargets();
    await ready();
    await choose(page, "Period", "Weekly");
    await waitFor(() => expect(trackingQueries(page)).toContain(dayQuery("2026-11-16", "2026-11-22", "weekly")));
    await waitFor(() => expect(screen.getByRole("button", { name: "Previous week" })).toBeEnabled());
    await step(page, /^Previous week$/);
    await waitFor(() => expect(trackingQueries(page)).toContain(dayQuery("2026-11-09", "2026-11-15", "weekly")));
    expect(screen.getByTestId("button-production-targets-date-range")).toHaveTextContent("2026-11-09 — 2026-11-15");
    await waitFor(() => expect(screen.getByTestId("button-reset-production-targets-date-range")).toBeEnabled());
    await page.user.click(screen.getByTestId("button-reset-production-targets-date-range"));
    expect(screen.getByTestId("button-production-targets-date-range")).toHaveTextContent("2026-11-16 — 2026-11-22");
  });
});

describe("Retail receipt filters", () => {
  function openFilters(initial: ReceiptFilterValues) {
    const applied = vi.fn();
    function Host() {
      const [value, setValue] = useState(initial);
      return (
        <RetailReceiptFilterFields
          value={value}
          onChange={(next) => {
            applied(next);
            setValue(next);
          }}
        />
      );
    }
    return { page: renderPage(<Host />, { company: { companyType: "retail" } }), applied };
  }

  it("holds shifted dates as a draft until Apply, then clears everything", async () => {
    const { page, applied } = openFilters({ receivedFrom: "2026-11-02", receivedTo: "2026-11-04", sack: "" });
    await step(page, /^Next/);
    expect(applied).not.toHaveBeenCalled();
    await page.user.type(screen.getByRole("textbox"), " SACK-9 ");
    await page.user.click(screen.getByRole("button", { name: "Apply" }));
    expect(applied).toHaveBeenLastCalledWith({ receivedFrom: "2026-11-03", receivedTo: "2026-11-05", sack: "SACK-9" });
    await page.user.click(screen.getByRole("button", { name: "Clear" }));
    expect(applied).toHaveBeenLastCalledWith(EMPTY_RECEIPT_FILTERS);
  });

  it("picks and clears a date, and refuses a range that ends before it starts", async () => {
    const { page, applied } = openFilters({ receivedFrom: "2026-11-10", receivedTo: "2026-11-12", sack: "" });
    const pick = async (name: string) => {
      await page.user.click(screen.getByRole("button", { name }));
      return screen.findByRole("dialog", { name });
    };
    await page.user.click(within(await pick("Received to")).getByRole("button", { name: /November 3rd, 2026/ }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Apply" })).toBeDisabled();
    await page.user.click(within(await pick("Received to")).getByRole("button", { name: "Clear date" }));
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
    await page.user.click(within(await pick("Received from")).getByRole("button", { name: /November 9th, 2026/ }));
    await page.user.click(screen.getByRole("button", { name: "Apply" }));
    expect(applied).toHaveBeenLastCalledWith({ receivedFrom: "2026-11-09", receivedTo: "", sack: "" });
  });

  it("sends only the filters that are filled in", () => {
    const params = appendReceiptFilters(new URLSearchParams({ page: "1" }), {
      receivedFrom: "2026-11-02",
      receivedTo: "",
      sack: " SACK-9 ",
    });
    expect(params.toString()).toBe("page=1&receivedFrom=2026-11-02&sack=SACK-9");
  });
});
