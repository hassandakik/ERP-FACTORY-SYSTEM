import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OfflinePreparationScopeSelector } from "@/components/OfflinePreparationScopeSelector";
import { loadOfflinePreparationSelections } from "@/lib/offline/offlinePreparationSelections";
import * as offlineReadCache from "@/lib/offline/offlineReadCache";
import * as inventoryPages from "@/lib/offline/prepareSelectedInventoryPages";
import * as daybookPages from "@/lib/offline/prepareSelectedDaybookPages";
import * as stockItemPages from "@/lib/offline/prepareSelectedStockItemPages";
import * as salesDetailPages from "@/lib/offline/prepareSelectedSalesDetailPages";
import * as singleCaptures from "@/lib/offline/prepareSelectedSingleCaptures";

const actor = { companyId: 7, userId: "actor-a" };

describe("offline preparation scope selector", () => {
  beforeEach(() => {
    localStorage.clear();
    // The selector's default dates come from the app date: 2026-12-11.
    vi.setSystemTime(new Date(2026, 11, 11, 12, 0, 0));
    vi.spyOn(offlineReadCache, "getVerifiedOfflineReadScope").mockReturnValue(actor);
    // Prepared pages live in IndexedDB; report none prepared, and three single captures ready.
    vi.spyOn(inventoryPages, "readPreparedInventorySelection").mockResolvedValue(null);
    vi.spyOn(daybookPages, "readPreparedDaybookSelection").mockResolvedValue(null);
    vi.spyOn(stockItemPages, "readPreparedStockItemSelection").mockResolvedValue(null);
    vi.spyOn(salesDetailPages, "readPreparedSalesDetailSelection").mockResolvedValue(null);
    vi.spyOn(singleCaptures, "readPreparedSingleCaptures").mockResolvedValue([
      "salesSummary",
      "openingStock",
      "transferHistory",
    ]);
  });
  afterEach(() => vi.restoreAllMocks());

  it("persists the exact Sales Summary dates and supported filters", async () => {
    render(<OfflinePreparationScopeSelector disabled={false} />);
    await screen.findByText("Sales Summary ready");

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
    await waitFor(() => expect(screen.getByText("Sales Summary ready")).toBeTruthy());
  });

  it("persists one exact Opening Stock location set", async () => {
    render(<OfflinePreparationScopeSelector disabled={false} />);
    await screen.findByText("Opening Stock ready");

    fireEvent.click(screen.getByLabelText("Save Opening Stock summary and grouped detail"));
    fireEvent.change(screen.getByLabelText("Opening Stock location IDs"), { target: { value: "61,62" } });
    fireEvent.click(screen.getByRole("button", { name: "Save preparation scope" }));

    expect(loadOfflinePreparationSelections(actor)?.singleCapture.openingStockLocationIds).toEqual([61, 62]);
  });

  it("persists one exact Stock Transfer History date range", async () => {
    render(<OfflinePreparationScopeSelector disabled={false} />);
    await screen.findByText("Stock Transfer History ready");

    fireEvent.click(screen.getByLabelText("Save exact Stock Transfer History"));
    fireEvent.change(screen.getByLabelText("Transfer History start date"), { target: { value: "2026-12-02" } });
    fireEvent.change(screen.getByLabelText("Transfer History end date"), { target: { value: "2026-12-09" } });
    fireEvent.click(screen.getByRole("button", { name: "Save preparation scope" }));

    expect(loadOfflinePreparationSelections(actor)?.singleCapture.transferHistory).toEqual({
      startDate: "2026-12-02",
      endDate: "2026-12-09",
    });
  });
});
