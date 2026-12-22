import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { OfflinePreparationScopeSelector } from "@/components/OfflinePreparationScopeSelector";
import { loadOfflinePreparationSelections } from "@/lib/offline/offlinePreparationSelections";
import { prepareSelectedSingleCaptures } from "@/lib/offline/prepareSelectedSingleCaptures";
import {
  offlineReadHeaders,
  verifiedOfflineWorkspace,
  type OfflinePreparationWorld,
} from "./offline/offlinePreparationWorld";

// The selector runs on the real verified offline scope, selection storage and
// prepared-page reads. "ready" appears only once the saved scope has really
// been prepared and published.
const actor = { companyId: 7, userId: "actor-a" };
let world: OfflinePreparationWorld;

/** What the server answers for each exact offline report the saved scope asks for. */
function liveOfflineReport(input: RequestInfo | URL): unknown {
  const url = new URL(String(input), "https://erp.invalid");
  const query = url.searchParams;
  const ids = (key: string) => (query.get(key) ? String(query.get(key)).split(",").map(Number) : []);
  const capturedAt = "2026-12-11T12:00:00.000Z";
  if (url.pathname === "/api/offline-reports/sales-summary") {
    return {
      basisVersion: "sales-summary-exact-v1",
      companyId: actor.companyId,
      capturedAt,
      complete: true,
      scope: {
        startDate: query.get("startDate"),
        endDate: query.get("endDate"),
        grouping: query.get("grouping"),
        mergeView: query.get("mergeView") === "true",
        profitFilter: query.get("profitFilter"),
        search: query.get("search") ?? "",
        locationIds: ids("locationIds"),
        stockGroupIds: ids("stockGroupIds"),
      },
      groups: [],
      totals: { itemCount: 0, totalQty: 0, totalSales: 0, totalCost: 0, costProfit: 0 },
    };
  }
  if (url.pathname === "/api/offline-reports/opening-stock") {
    return {
      basisVersion: "opening-stock-atomic-v1",
      companyId: actor.companyId,
      locationIds: ids("locationIds"),
      capturedAt,
      revision: "901:901:",
      complete: true,
      totalGroups: 1,
      totalItems: 1,
      grandTotal: { opening: { quantity: 2 }, closing: { quantity: 5 } },
      groups: [
        {
          id: 4,
          code: "G4",
          name: "Group four",
          itemCount: 1,
          opening: { quantity: 2 },
          closing: { quantity: 5 },
          items: [{ id: 41, code: "A", name: "Alpha", uom: "EA", opening: { quantity: 2 }, closing: { quantity: 5 } }],
        },
      ],
    };
  }
  if (url.pathname === "/api/stock-transfers/list") return [];
  throw new Error(`unexpected offline report ${url.pathname}`);
}

/** Prepare the saved scope, then mount the selector again as a later visit would. */
async function prepareSavedScopeAndReopen() {
  world.transport.mockImplementation(
    async (input) =>
      new Response(JSON.stringify(liveOfflineReport(input)), { status: 200, headers: offlineReadHeaders(actor) })
  );
  await prepareSelectedSingleCaptures(actor);
  cleanup();
  render(<OfflinePreparationScopeSelector disabled={false} />);
}

describe("offline preparation scope selector", () => {
  beforeEach(async () => {
    world = await verifiedOfflineWorkspace(actor, null);
  });

  it("persists the exact Sales Summary dates and supported filters", async () => {
    render(<OfflinePreparationScopeSelector disabled={false} />);

    fireEvent.click(screen.getByLabelText("Save exact Sales Summary"));
    fireEvent.change(screen.getByLabelText("Sales Summary start date"), { target: { value: "2026-12-01" } });
    fireEvent.change(screen.getByLabelText("Sales Summary end date"), { target: { value: "2026-12-10" } });
    fireEvent.change(screen.getByLabelText("Sales Summary grouping"), { target: { value: "monthly" } });
    fireEvent.click(screen.getByLabelText("Merge cash and credit sales"));
    fireEvent.change(screen.getByLabelText("Sales Summary profit filter"), { target: { value: "positive" } });
    fireEvent.change(screen.getByLabelText("Sales Summary search"), { target: { value: "fabric" } });
    fireEvent.change(screen.getByLabelText("Sales Summary location IDs"), { target: { value: "61,62" } });
    fireEvent.change(screen.getByLabelText("Sales Summary stock group IDs"), { target: { value: "4,5" } });
    fireEvent.click(screen.getByRole("button", { name: "Save preparation scope" }));

    expect(screen.getByText("Exact preparation scope saved.")).toBeTruthy();
    expect(screen.queryByText("Sales Summary ready")).toBeNull();
    expect(loadOfflinePreparationSelections(actor)?.singleCapture.salesSummary).toEqual({
      startDate: "2026-12-01",
      endDate: "2026-12-10",
      grouping: "monthly",
      mergeView: true,
      profitFilter: "positive",
      search: "fabric",
      locationIds: [61, 62],
      stockGroupIds: [4, 5],
    });

    await prepareSavedScopeAndReopen();
    expect(await screen.findByText("Sales Summary ready")).toBeTruthy();
    expect(world.transport.mock.calls.map(([url]) => url)).toEqual([
      "/api/offline-reports/sales-summary?startDate=2026-12-01&endDate=2026-12-10&grouping=monthly&mergeView=true&profitFilter=positive&search=fabric&locationIds=61%2C62&stockGroupIds=4%2C5",
    ]);
  });

  it("persists one exact Opening Stock location set", async () => {
    render(<OfflinePreparationScopeSelector disabled={false} />);

    fireEvent.click(screen.getByLabelText("Save Opening Stock summary and grouped detail"));
    fireEvent.change(screen.getByLabelText("Opening Stock location IDs"), { target: { value: "61,62" } });
    fireEvent.click(screen.getByRole("button", { name: "Save preparation scope" }));

    expect(loadOfflinePreparationSelections(actor)?.singleCapture.openingStockLocationIds).toEqual([61, 62]);

    await prepareSavedScopeAndReopen();
    expect(await screen.findByText("Opening Stock ready")).toBeTruthy();
  });

  it("persists one exact Stock Transfer History date range", async () => {
    render(<OfflinePreparationScopeSelector disabled={false} />);

    fireEvent.click(screen.getByLabelText("Save exact Stock Transfer History"));
    fireEvent.change(screen.getByLabelText("Transfer History start date"), { target: { value: "2026-12-02" } });
    fireEvent.change(screen.getByLabelText("Transfer History end date"), { target: { value: "2026-12-09" } });
    fireEvent.click(screen.getByRole("button", { name: "Save preparation scope" }));

    expect(loadOfflinePreparationSelections(actor)?.singleCapture.transferHistory).toEqual({
      startDate: "2026-12-02",
      endDate: "2026-12-09",
    });

    await prepareSavedScopeAndReopen();
    expect(await screen.findByText("Stock Transfer History ready")).toBeTruthy();
  });
});
