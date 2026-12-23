/** The dashboard's activity by company: day by day containers, imports and offload charges. */
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CountryActivityKPI } from "@/components/CountryActivityKPI";
import { formatDayShort, formatRange } from "@/components/CountryActivityKPIContainerChargesDialog";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";

const ACTIVITY = "/api/stats/country-activity";
const day = {
  date: "2026-06-15",
  offloads: 2,
  purchases: 1,
  locations: [],
  containers: [
    { id: 31, containerNumber: "MSKU1", supplierCode: "ALP", locationName: "Main Store" },
    { id: 32, containerNumber: "", supplierCode: null, locationName: null },
  ],
  importedContainers: [{ id: 41, containerNumber: "TGHU2", supplierCode: "BET", shopName: "Shop A" }],
};
const companies = [
  { id: 1, name: "Trading", code: "T", totalOffloads: 2, totalPurchases: 1, days: [day] },
  { id: 2, name: "Quiet", code: "Q", totalOffloads: 0, totalPurchases: 0, days: [] },
];
const charges = {
  containerNumber: "MSKU1",
  offloadedAt: "2026-06-15",
  locationName: "Main Store",
  charges: [
    { label: "Customs", amount: 400, accountName: "Duty payable" },
    { label: "Transport", amount: 100, accountName: null },
  ],
  totalCharges: 500,
};

function renderActivity(options: RenderPageOptions = {}) {
  return renderPage(<CountryActivityKPI />, {
    ...options,
    api: (api) => {
      api.get(ACTIVITY, { companies });
      options.api?.(api);
    },
  });
}
async function openTrading(page: ReturnType<typeof renderPage>) {
  await page.user.click(screen.getByTestId("button-country-activity-expand"));
  await page.user.click(await screen.findByTestId("button-country-expand-1"));
  return within(screen.getByTestId("row-activity-day-2026-06-15"));
}

describe("Activity by company", () => {
  it("totals the day, lists its containers and shows one container's offload charges", async () => {
    const page = renderActivity({ api: (api) => api.get("/api/containers/31/offload-charges", charges) });
    expect(await screen.findByTestId("badge-total-offloads")).toHaveTextContent("2 offloaded");
    expect(screen.getByTestId("badge-total-purchases")).toHaveTextContent("1 imported");
    const row = await openTrading(page);
    expect(row.getByTestId("tag-imported-41")).toHaveTextContent("TGHU2·BET");
    expect(row.getByText("Shop A")).toBeInTheDocument();
    await page.user.click(row.getByTestId("tag-container-31"));
    const dialog = within(await screen.findByRole("dialog"));
    expect(await dialog.findByText("Customs")).toBeInTheDocument();
    expect(dialog.getByText("Duty payable")).toBeInTheDocument();
    expect(dialog.getByText("Total").nextElementSibling).toHaveTextContent("500");
    await page.user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    await page.user.click(screen.getByTestId("button-country-expand-2"));
    expect(screen.getByText("No activity in this period.")).toBeInTheDocument();
  });

  it("says when an offload has no charges or they cannot be read", async () => {
    const page = renderActivity({
      api: (api) => {
        api.get("/api/containers/31/offload-charges", respond(500, { message: "down" }));
        api.get("/api/containers/32/offload-charges", { ...charges, charges: [], locationName: null });
      },
    });
    const row = await openTrading(page);
    await page.user.click(row.getByTestId("tag-container-31"));
    expect(await screen.findByText("Could not load offload charges.")).toBeInTheDocument();
    await page.user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await page.user.click(row.getByTestId("tag-container-32"));
    expect(await screen.findByText("No charges recorded for this offload.")).toBeInTheDocument();
  });

  it("steps back a day at a time and never past today", async () => {
    const page = renderActivity();
    expect(screen.getByTestId("button-activity-next")).toBeDisabled();
    await page.user.click(screen.getByTestId("button-activity-prev"));
    await waitFor(() =>
      expect(Object.fromEntries(page.api.callsTo("GET", ACTIVITY).at(-1)?.query ?? [])).toEqual({
        startDate: "2026-06-14",
        endDate: "2026-06-14",
      })
    );
    expect(screen.getByText("Yesterday")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-activity-next"));
    expect(screen.getByText("Today")).toBeInTheDocument();
  });

  it("says when there are no companies", async () => {
    const page = renderActivity({ api: (api) => api.get(ACTIVITY, { companies: [] }) });
    await page.user.click(screen.getByTestId("button-country-activity-expand"));
    expect(await screen.findByText("No ERP companies found.")).toBeInTheDocument();
  });
});

describe("Day and range labels", () => {
  it("names today and yesterday and spells out other dates", () => {
    expect([formatDayShort("2026-06-15"), formatDayShort("2026-06-14"), formatDayShort("2026-06-01")]).toEqual([
      "Today",
      "Yesterday",
      "Jun 1",
    ]);
    expect(formatRange("2026-06-01", "2026-06-01")).toBe("Jun 1, 2026");
    expect(formatRange("2026-06-01", "2026-06-07")).toBe("Jun 1 – Jun 7, 2026");
    expect(formatRange("2025-12-30", "2026-01-02")).toBe("Dec 30, 2025 – Jan 2, 2026");
  });
});
