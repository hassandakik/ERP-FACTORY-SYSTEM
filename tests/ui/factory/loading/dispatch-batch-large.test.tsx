/**
 * Dispatch batch ride scanner and batch detail with a full truck (800 bales):
 * the scanned-bale lists mount every live scan, typing in the scan field or a
 * detail-page dialog does not re-render the list, and the totals and proforma
 * progress still cover every live scan, mounted or not.
 */
import React from "react";
import { act, fireEvent, screen } from "@testing-library/react";
import { vi } from "vitest";
import FactoryDispatchBatchScan from "@/pages/factory/dispatch-batch-scan/FactoryDispatchBatchScan";
import FactoryDispatchBatchDetail from "@/pages/factory/factorydispatchbatchdetail/FactoryDispatchBatchDetail";
import * as directoryChunks from "@/components/DirectoryChunks";
import { renderPage } from "../../pageHarness";
import type { FakeApi } from "../../fakeApi";

const renders = vi.hoisted(() => ({ lists: 0 }));
// A spy on the real component (no vi.mock): each scanned-bale list render renders it once.
const realDirectoryChunks = directoryChunks.DirectoryChunks;
vi.spyOn(directoryChunks, "DirectoryChunks").mockImplementation((props) => {
  renders.lists++;
  return realDirectoryChunks(props);
});

class OffscreenIntersectionObserver implements IntersectionObserver {
  readonly root = null;
  readonly rootMargin = "0px";
  readonly scrollMargin = "0px";
  readonly thresholds: readonly number[] = [];
  constructor(private callback: IntersectionObserverCallback) {}
  observe(target: Element) {
    this.callback(
      [
        {
          isIntersecting: target.hasAttribute("data-rendered"),
          target,
          boundingClientRect: { height: 0 },
        } as IntersectionObserverEntry,
      ],
      this
    );
  }
  unobserve = vi.fn();
  disconnect = vi.fn();
  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }
}

const SCANS = 800;
const BATCH = "/api/factory/dispatch-batches/3";
// Ride 5 holds SCANS live scans plus removed ones; ride 6 holds 30 more.
const audit = Array.from({ length: SCANS + 40 }, (_, i) => ({
  id: 1 + i,
  truckRideId: i < SCANS + 10 ? 5 : 6,
  rideNumber: i < SCANS + 10 ? 1 : 2,
  baleId: 10_000 + i,
  baleReference: `BL-${String(i + 1).padStart(5, "0")}`,
  articleCode: `A${i % 4}`,
  productName: `Article ${i % 4}`,
  weightKg: "50.25",
  priceUsed: "40",
  amount: "40",
  scannedBy: "loader",
  scannedAt: "2026-12-01T08:00:00Z",
  removedAt: i >= SCANS && i < SCANS + 10 ? "2026-12-01T09:00:00Z" : null,
}));
const ride = (id: number, rideNumber: number, status: string) => ({
  id,
  rideNumber,
  truckPlate: `ABZ ${id}`,
  driverName: "Mwila",
  destination: null,
  notes: null,
  status,
  loadedAt: null,
  dispatchedAt: null,
  reopenedAt: null,
  reopenReason: null,
  createdBy: "loader",
  createdAt: "2026-12-01T08:00:00Z",
  baleCount: String(SCANS),
  totalWeightKg: "40200",
  totalAmount: "32000",
});
const detail = {
  batch: {
    id: 3,
    batchNumber: "DB-0003",
    batchDate: "2026-12-01",
    status: "OPEN",
    currency: "USD",
    priceMode: "PROFORMA",
    destination: null,
    notes: null,
    customerId: 8,
    proformaId: 9,
    finalOrderId: null,
  },
  customerName: "Lusaka Traders",
  proforma: { id: 9, name: "PF-9 Lusaka", status: "ACTIVE" },
  proformaLines: [0, 1, 2, 3].map((i) => ({
    id: 1 + i,
    articleCode: `A${i}`,
    productName: `Article ${i}`,
    quantity: 205,
    pricePerBale: "40",
  })),
  rides: [ride(5, 1, "LOADING"), ride(6, 2, "DISPATCHED")],
  articleTotals: [0, 1, 2, 3].map((i) => ({
    articleCode: `A${i}`,
    productName: `Article ${i}`,
    scannedQty: "207",
    scannedWeightKg: "10401.75",
    scannedAmount: "8280",
  })),
  finalInvoice: null,
};
const api = (fake: FakeApi) => {
  fake.get(BATCH, detail);
  fake.get(`${BATCH}/audit`, audit);
};
const mountedRows = () => document.querySelectorAll('[data-testid^="row-scan-"]').length;

beforeEach(() => {
  renders.lists = 0;
  vi.stubGlobal("IntersectionObserver", OffscreenIntersectionObserver);
});
afterEach(() => vi.unstubAllGlobals());

describe("Dispatch ride scanner with 800 bales", () => {
  it("mounts all rows, keeps scan typing off the list and totals every live scan", async () => {
    const page = renderPage(<FactoryDispatchBatchScan />, {
      appMode: "factory",
      route: "/factory/dispatch-batches/3/rides/5/scan",
      api,
    });
    await screen.findByTestId("row-scan-1");
    expect(mountedRows()).toBe(SCANS);
    expect(screen.getByTestId("text-scan-bale-count")).toHaveTextContent(String(SCANS));
    expect(screen.getByTestId("text-scan-weight")).toHaveTextContent("40,200");
    expect(screen.getByTestId("text-scan-value")).toHaveTextContent("USD 32,000");
    expect(screen.getByTestId("sidebar-progress-A0")).toHaveTextContent("+2 over");

    const input = screen.getByTestId("input-scan-barcode");
    const before = renders.lists;
    let value = "";
    for (const ch of "BL-99999") {
      value += ch;
      act(() => {
        fireEvent.change(input, { target: { value } });
      });
    }
    expect(input).toHaveValue("BL-99999");
    expect(renders.lists - before).toBe(0);

    expect(screen.queryByRole("button", { name: /^(Show all \d+ rows|Show nearby rows)$/ })).toBeNull();
    expect(mountedRows()).toBe(SCANS);
    expect(screen.queryByTestId(`row-scan-${SCANS + 1}`)).toBeNull();
    expect(screen.queryByTestId(`row-scan-${SCANS + 11}`)).toBeNull();
  });
});

describe("Dispatch batch detail with 800 bales", () => {
  it("mounts all scan rows and keeps dialog typing off the list", async () => {
    const page = renderPage(<FactoryDispatchBatchDetail />, {
      appMode: "factory",
      route: "/factory/dispatch-batches/3",
      user: { role: "Developer" },
      api,
    });
    await page.user.click(await screen.findByTestId("button-toggle-bales"));
    await screen.findByTestId("row-scan-1");
    expect(mountedRows()).toBe(SCANS + 30);

    await page.user.click(screen.getByTestId("button-add-truck-ride"));
    const plate = await screen.findByTestId("input-truck-plate");
    const before = renders.lists;
    await page.user.type(plate, "ABZ 99");
    expect(plate).toHaveValue("ABZ 99");
    expect(renders.lists - before).toBe(0);
    await page.user.keyboard("{Escape}");

    // Live scans across both rides: SCANS on ride 1 and 30 on ride 2.
    expect(screen.queryByRole("button", { name: /^(Show all \d+ rows|Show nearby rows)$/ })).toBeNull();
    expect(mountedRows()).toBe(SCANS + 30);
  });
});
