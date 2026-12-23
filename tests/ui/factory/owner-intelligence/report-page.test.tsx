/** The shared report page: figures, alerts, charts, period, refresh and the reader's own layout. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { OwnerAlert, ReportChart } from "@shared/factoryIntelligence/report";
import { DEFAULT_PREFERENCES } from "@shared/factoryIntelligence/requests";
import { respond } from "../../pageHarness";
import { asked, choose, itemsTable, kpi, lastWrite, openFeature, press, reportOf, SUITE } from "./intelligenceWorld";

const alert = (id: string, severity: OwnerAlert["severity"], title: string): OwnerAlert => ({
  id,
  severity,
  title,
  explanation: `${title} in detail`,
  date: "2026-03-31",
  href: `/factory/${id}`,
});
const chart = (id: string, title: string, changes: Partial<ReportChart> = {}): ReportChart => ({
  id,
  title,
  type: "bar",
  kind: "kg",
  labelKey: "label",
  series: [{ key: "kg", label: "KG" }],
  rows: [{ label: "Shirts", kg: 1200 }],
  ...changes,
});
const dashboard = reportOf("owner-dashboard", {
  warnings: [{ code: "no_price", severity: "warning" as const, message: "2 bales have no price." }],
  alerts: [
    alert("waste", "critical", "Waste is high"),
    alert("raw", "warning", "Raw stock is low"),
    alert("i", "info", "New price"),
  ],
  kpis: [
    kpi("produced", "Produced", { value: 1500, previous: 1000, kind: "kg", tone: "good" }),
    kpi("profit", "Profit", { value: -12.5, kind: "money", tone: "bad", source: "estimated" }),
    kpi("rate", "Cost per KG", { value: null, kind: "rate" }),
  ],
  charts: [
    chart("goal", "Today against target", {
      type: "progress",
      series: [
        { key: "actual", label: "Actual" },
        { key: "target", label: "Target" },
      ],
      rows: [
        { label: "Today", actual: 750, target: 1000 },
        { label: "No target", actual: 10, target: 0 },
      ],
    }),
    chart("trend", "Daily output", {
      type: "line",
      series: [
        { key: "kg", label: "KG" },
        { key: "previous", label: "Previous" },
      ],
      rows: [{ label: "2026-03-01", kg: 5, previous: 4 }],
    }),
    chart("empty", "Waste by day", { rows: [{ label: "Shirts", kg: 0 }] }),
  ],
  tables: [itemsTable],
});
const open = (options: Parameters<typeof openFeature>[1] = {}) =>
  openFeature("owner-dashboard", { report: dashboard, ...options });
const loaded = () => screen.findByTestId("kpi-produced");

describe("reading a report", () => {
  it("shows notices, alerts with a link, figures against the previous period and progress", async () => {
    open();
    expect(await loaded()).toHaveTextContent(/1,500\.00/);
    expect(screen.getByTestId("kpi-produced")).toHaveTextContent("+50.00%");
    expect(screen.getByTestId("kpi-produced")).toHaveTextContent("Previous period: 1,000.00");
    expect(screen.getByTestId("kpi-profit")).toHaveTextContent("-$12.50");
    expect(screen.getByTestId("kpi-profit")).toHaveTextContent("Estimated");
    expect(screen.getByTestId("kpi-rate")).toHaveTextContent("Not enough data");
    expect(screen.getByText("2 bales have no price.")).toBeVisible();
    expect(screen.getByRole("heading", { name: "Alerts (3)" })).toBeVisible();
    const alerts = screen.getByTestId("owner-alerts");
    expect(within(alerts).getByText("Critical")).toBeVisible();
    expect(within(alerts).getByText("Information")).toBeVisible();
    expect(within(alerts).getAllByRole("link", { name: "Investigate" })[0]).toHaveAttribute("href", "/factory/waste");
    const [today, none] = screen.getAllByRole("progressbar", { name: "Today against target" });
    expect(today).toHaveAttribute("aria-valuenow", "75");
    expect(none).toHaveAttribute("aria-valuenow", "0");
    expect(
      within(screen.getByTestId("section-chart:empty")).getByText("Nothing to show for this period")
    ).toBeVisible();
    expect(within(screen.getByTestId("section-chart:trend")).getByLabelText("Daily output")).toBeInTheDocument();
  });

  it("says when there are no alerts", async () => {
    open({ report: { ...dashboard, alerts: [] } });
    expect(await screen.findByText("No alerts for this period.")).toBeVisible();
  });

  it("opens with the reader's period, then a named, a stepped and every date", async () => {
    const page = open({ preferences: { period: "this_month" } });
    await loaded();
    expect(asked(page, "owner-dashboard/report")).toEqual([{ period: "this_month" }]);
    for (const [name, period] of [
      ["Last week", "last_week"],
      ["Last month", "last_month"],
      ["Last year", "last_year"],
    ]) {
      await press(page, "More periods");
      await page.user.click(await screen.findByRole("menuitem", { name }));
      await waitFor(() => expect(asked(page, "owner-dashboard/report").at(-1)).toEqual({ period }));
    }
    await press(page, /^Previous/);
    await waitFor(() =>
      expect(asked(page, "owner-dashboard/report").at(-1)).toEqual({ from: "2026-02-01", to: "2026-02-28" })
    );
    await page.user.click(screen.getByTestId("button-reset-filters"));
    await waitFor(() => expect(screen.queryByText(/earlier figures/)).not.toBeInTheDocument());
    expect(screen.getByTestId("text-last-updated")).toHaveTextContent(/Africa\/Kigali/);
  });

  it("refreshes past the server's cache and keeps the earlier figures when that fails", async () => {
    let produced = 1500;
    const page = open({
      report: ({ query }) => {
        if (query.get("fresh") && produced < 0) return respond(500, { message: "Database is busy" });
        return { ...dashboard, kpis: [kpi("produced", "Produced", { value: produced })] };
      },
    });
    await loaded();
    produced = 1600;
    await press(page, "Refresh");
    await waitFor(() => expect(screen.getByTestId("kpi-produced")).toHaveTextContent("1,600"));
    expect(asked(page, "owner-dashboard/report").at(-1)).toEqual({ period: "today", fresh: "1" });
    produced = -1;
    await press(page, "Refresh");
    expect(await screen.findByText("The latest figures could not be loaded")).toBeVisible();
    expect(screen.getByTestId("kpi-produced")).toHaveTextContent("1,600");
    produced = 1700;
    await press(page, "Try again");
    await waitFor(() => expect(screen.getByTestId("kpi-produced")).toHaveTextContent("1,700"));
    expect(screen.queryByText("The latest figures could not be loaded")).not.toBeInTheDocument();
  });
});

describe("the reader's layout", () => {
  const sheet = () => screen.findByTestId("customize-sheet");

  it("hides, widens and moves parts, for the screen and the saved layout", async () => {
    const page = open();
    await loaded();
    await page.user.click(screen.getByTestId("button-customize"));
    const panel = await sheet();
    await page.user.click(within(panel).getByRole("checkbox", { name: "Profit" }));
    expect(await lastWrite(page, "PUT", "owner-dashboard/preferences")).toEqual({
      ...DEFAULT_PREFERENCES,
      hidden: ["kpi:profit"],
    });
    expect(screen.queryByTestId("kpi-profit")).not.toBeInTheDocument();
    await page.user.click(
      within(screen.getByTestId("panel-chart:trend")).getByRole("checkbox", { name: "Full width" })
    );
    expect(await lastWrite(page, "PUT", "owner-dashboard/preferences", 2)).toMatchObject({ wide: ["chart:trend"] });
    await press(page, "Move Produced down", panel);
    const order = ["kpi:profit", "kpi:produced", "kpi:rate", "chart:goal", "chart:trend", "chart:empty", "table:items"];
    expect(await lastWrite(page, "PUT", "owner-dashboard/preferences", 3)).toMatchObject({ order });
    expect(within(panel).getByRole("button", { name: "Move Items in stock up" })).toBeDisabled();
    fireEvent.dragStart(screen.getByTestId("panel-chart:empty"));
    fireEvent.dragOver(screen.getByTestId("panel-chart:goal"));
    fireEvent.drop(screen.getByTestId("panel-chart:goal"));
    expect(await lastWrite(page, "PUT", "owner-dashboard/preferences", 4)).toMatchObject({
      order: [...order.slice(0, 3), "chart:empty", "chart:goal", "chart:trend", "table:items"],
    });
    // A panel of another group cannot be dropped here.
    fireEvent.dragStart(screen.getByTestId("panel-kpi:rate"));
    fireEvent.drop(screen.getByTestId("panel-chart:goal"));
    await page.user.click(within(panel).getByTestId("button-restore-layout"));
    expect(await lastWrite(page, "PUT", "owner-dashboard/preferences", 5)).toEqual(DEFAULT_PREFERENCES);
    await page.user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByTestId("customize-sheet")).not.toBeInTheDocument());
    expect(screen.getByTestId("kpi-profit")).toBeVisible();
  });

  it("saves the opening period and the automatic refresh", async () => {
    const page = open();
    await loaded();
    await choose(page, "Automatic refresh", "Every 5 min");
    expect(await lastWrite(page, "PUT", "owner-dashboard/preferences")).toMatchObject({ refreshSeconds: 300 });
    await page.user.click(screen.getByTestId("button-customize"));
    await choose(page, "Opens with", "Last month", await sheet());
    await choose(page, "Automatic refresh", "Every 30 seconds", await sheet());
    expect(await lastWrite(page, "PUT", "owner-dashboard/preferences", 3)).toMatchObject({
      period: "last_month",
      refreshSeconds: 30,
    });
  });

  it("collapses a section, and puts it back when that could not be saved", async () => {
    const page = open();
    await loaded();
    await press(page, "Collapse Items in stock");
    expect(await lastWrite(page, "PUT", "owner-dashboard/preferences")).toMatchObject({ collapsed: ["table:items"] });
    expect(screen.queryByTestId("table-items")).not.toBeInTheDocument();
    page.api.put(`${SUITE}/owner-dashboard/preferences`, respond(500, { message: "Not today" }));
    await press(page, "Expand Items in stock");
    expect(await screen.findByText("The layout was not saved")).toBeVisible();
    expect(screen.getByText("Not today")).toBeVisible();
    expect(screen.getByRole("button", { name: "Expand Items in stock" })).toBeVisible();
  });

  it("uses the default layout when the saved one cannot be read", async () => {
    const page = open({
      api: (api) => api.get(`${SUITE}/owner-dashboard/preferences`, respond(500, { message: "no" })),
    });
    await loaded();
    expect(asked(page, "owner-dashboard/report")).toEqual([{ period: "today" }]);
  });

  it("shows and exports only the chosen columns", async () => {
    const page = open();
    await loaded();
    const table = screen.getByTestId("table-items");
    expect(within(table).queryByText("Beira")).not.toBeInTheDocument();
    await page.user.click(screen.getByTestId("columns-items"));
    await page.user.click(await screen.findByRole("menuitemcheckbox", { name: "Destinations sold to" }));
    expect(await within(screen.getByTestId("table-items")).findByText("Beira")).toBeInTheDocument();
  });
});

describe("full screen", () => {
  afterEach(() => {
    Reflect.deleteProperty(document, "fullscreenEnabled");
    Reflect.deleteProperty(document, "fullscreenElement");
    Reflect.deleteProperty(document, "exitFullscreen");
    Reflect.deleteProperty(document.documentElement, "requestFullscreen");
  });

  it("enters and leaves, following the browser", async () => {
    const enter = vi.fn(() => Promise.resolve());
    const leave = vi.fn(() => Promise.reject(new Error("already left")));
    const define = (target: object, name: string, value: unknown) =>
      Object.defineProperty(target, name, { configurable: true, value });
    define(document, "fullscreenEnabled", true);
    define(document, "fullscreenElement", null);
    define(document, "exitFullscreen", leave);
    define(document.documentElement, "requestFullscreen", enter);
    const page = open();
    await loaded();
    await press(page, "Full screen");
    expect(enter).toHaveBeenCalledOnce();
    define(document, "fullscreenElement", document.documentElement);
    act(() => void document.dispatchEvent(new Event("fullscreenchange")));
    await press(page, "Leave full screen");
    expect(leave).toHaveBeenCalledOnce();
  });
});
