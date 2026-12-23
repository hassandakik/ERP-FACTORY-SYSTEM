/** Factory KPIs: production per day, per worker and per mix, and who may see each. */
import { beforeEach, describe, expect, it } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { DEFAULT_EXCEL_APPEARANCE_SETTINGS } from "@shared/universal-excel/appearanceSettings";
import FactoryKpis from "@/pages/factory/kpis/FactoryKpis";
import { renderPage, respond, type RenderedPage, type RenderPageOptions } from "../../pageHarness";
import { captureDownloads, workbookRows } from "../downloads";
import { rowCells } from "../pickers";

const KPIS = "/api/factory/kpis";
const mix = (mixBatchId: number, wasteKg: number, wastePct: number) => ({
  mixBatchId,
  batchCode: `MB-${mixBatchId}`,
  name: "Morning mix",
  totalInputKg: 1000,
  outputBalesCount: 12,
  totalOutputKg: 1000 - wasteKg,
  wasteKg,
  wastePct,
});
beforeEach(() => window.history.replaceState(null, "", "/"));
const openKpis = ({ api, ...options }: RenderPageOptions = {}) =>
  renderPage(<FactoryKpis />, {
    appMode: "factory",
    company: { companyType: "factory" },
    ...options,
    api: (fake) => {
      fake.get("/api/factory/settings", { companyId: 1 });
      fake.get(`${KPIS}/daily`, [{ date: "2026-06-10", balesProduced: 40, kgPressed: 1800.5, wasteKg: 12.5 }]);
      fake.get(`${KPIS}/workers`, [
        { workerId: 2, workerName: "Alice Uwase", balesCount: 30, totalKg: 1350 },
        { workerId: 3, workerName: "Bruno Keza", balesCount: 10, totalKg: 450.5 },
      ]);
      fake.get(`${KPIS}/mixes`, [mix(1, 20, 2), mix(2, 70, 7), mix(3, 125, 12.5)]);
      fake.get("/api/excel-export/appearance", {
        appearance: DEFAULT_EXCEL_APPEARANCE_SETTINGS,
        companyName: "Test Co",
      });
      api?.(fake);
    },
  });
const access = (...hiddenCostFields: string[]) => ({
  companyId: 1,
  hasFactoryAccess: true,
  fullAccess: false,
  pageKeys: [],
  hiddenCostFields,
});
async function exportRows(page: RenderedPage, files: ReturnType<typeof captureDownloads>) {
  const before = files.length;
  await page.user.click(screen.getByRole("button", { name: /export/i }));
  await page.user.click(await screen.findByRole("menuitem", { name: /excel/i }));
  await waitFor(() => expect(files).toHaveLength(before + 1));
  return workbookRows(files[before]);
}

describe("factory KPIs", () => {
  it("shows production per day, workers in rank order and the waste of each mix", async () => {
    const page = openKpis();
    await screen.findByTestId("row-daily-0");
    expect(rowCells("row-daily-0")).toEqual(["10/06/2026", "40", "1800.5", "12.5"]);
    expect(page.api.callsTo("GET", `${KPIS}/daily`)[0]?.query.toString()).toBe("from=2026-05-16&to=2026-06-15");
    await page.user.click(await screen.findByTestId("tab-workers"));
    expect(await screen.findByTestId("row-worker-1")).toHaveTextContent("2Bruno Keza10450.5");
    await page.user.click(screen.getByTestId("tab-mixes"));
    await screen.findByTestId("row-mix-0");
    expect(rowCells("row-mix-1")).toEqual(["2", "1000", "930", "70", "7.0%"]);
    expect(screen.getByTestId("text-waste-percent-0")).toHaveClass("text-success-soft-foreground");
    expect(screen.getByTestId("text-waste-percent-1")).toHaveClass("text-warning-soft-foreground");
    expect(screen.getByTestId("text-waste-percent-2")).toHaveClass("text-destructive-soft-foreground");
  });

  it("exports the table that is open", async () => {
    const files = captureDownloads();
    const page = openKpis();
    await screen.findByTestId("row-daily-0");
    expect(await exportRows(page, files)).toContainEqual(["10/06/2026", 40, 1800.5, 12.5]);
    await page.user.click(await screen.findByTestId("tab-workers"));
    expect(await exportRows(page, files)).toContainEqual([1, "Alice Uwase", 30, 1350]);
    await page.user.click(screen.getByTestId("tab-mixes"));
    expect(await exportRows(page, files)).toContainEqual([3, 1000, 875, 125, "12.5%"]);
  });

  it("offers another try for each table that cannot load, and says when it is empty", async () => {
    const down = respond(500, { message: "Down" });
    const page = openKpis({
      api: (api) => {
        for (const name of ["daily", "workers", "mixes"]) api.get(`${KPIS}/${name}`, down);
      },
    });
    for (const [name, empty] of [
      ["daily", "No daily production data for selected range"],
      ["workers", "No worker performance data for selected range"],
      ["mixes", "No mix efficiency data for selected range"],
    ]) {
      await page.user.click(await screen.findByTestId(`tab-${name}`));
      page.api.get(`${KPIS}/${name}`, []);
      await page.user.click(await screen.findByRole("button", { name: "Try again" }));
      expect(await screen.findByText(empty)).toBeVisible();
    }
  });

  it("waits for the settings before showing the optional tabs", async () => {
    const page = openKpis({ api: (api) => api.get("/api/factory/settings", respond(500, { message: "Down" })) });
    expect(await screen.findByText("Factory settings could not be loaded")).toBeVisible();
    expect(screen.queryByTestId("tab-workers")).not.toBeInTheDocument();
    page.api.get("/api/factory/settings", {
      companyId: 1,
      kpisTabWorkerPerformanceEnabled: false,
      kpisTabMixEfficiencyEnabled: true,
    });
    await page.user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByTestId("tab-mixes")).toBeVisible();
    expect(screen.queryByTestId("tab-workers")).not.toBeInTheDocument();
  });

  it("shows only the tabs a user may open", async () => {
    const page = openKpis({ factoryAccess: access("hide_tab_kpis_daily", "hide_tab_kpis_mix_efficiency") });
    await screen.findByTestId("row-worker-0");
    expect(screen.queryByTestId("tab-daily")).not.toBeInTheDocument();
    expect(page.api.callsTo("GET", `${KPIS}/daily`)).toHaveLength(0);
    page.unmount();
    openKpis({
      factoryAccess: access("hide_tab_kpis_daily", "hide_tab_kpis_worker_performance", "hide_tab_kpis_mix_efficiency"),
    });
    expect(await screen.findByText(/no.*(tabs|sections|pages)|not available|restricted/i)).toBeVisible();
  });
});
