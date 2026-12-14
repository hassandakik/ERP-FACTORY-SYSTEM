import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DispatchDashboardSummary } from "@/pages/factory/loading-dispatch/DispatchDashboardSummary";
import { DispatchDashboardPoFiles } from "@/pages/factory/loading-dispatch/DispatchDashboardPoFiles";
import { DispatchDashboardCharges } from "@/pages/factory/loading-dispatch/DispatchDashboardCharges";
import type { Overview } from "@/pages/factory/loading-dispatch/FactoryDispatchOrderDashboardTypes";

const value: Overview = {
  generatedAt: "2026-01-01",
  schemaReady: false,
  companyId: 1,
  order: {
    id: 1,
    status: "OPEN",
    containerNumber: "C1",
    customerName: "Customer",
    invoiceNumber: null,
    grandTotal: "0",
    deleted: false,
  },
  summary: {
    tripCount: 1,
    closedTrips: 0,
    openTrips: 1,
    originalLoadingBales: 1,
    scannedBales: 0,
    uniqueScannedBales: 0,
    unshippedBales: 1,
    unexpectedScannedBales: 0,
    goodsSubtotal: null,
    billableCharges: "2",
    discounts: "1",
    tripCustomerTotal: null,
    originalOrderCharges: "3",
    invoiceTotal: null,
    internalExpenses: "4",
    generatedPoFiles: 1,
    signed: false,
    finalized: false,
    invoiceConsistent: true,
  },
  invoice: null,
  notices: [],
  trips: [
    {
      id: "7",
      dispatchNumber: 1,
      status: "CLOSED",
      notes: null,
      closedAt: null,
      scannedBales: 1,
      scannedWeightKg: "10",
      financialStatus: "POSTED",
      postingRevision: 1,
      postingId: "9",
      goodsSubtotal: "10",
      billableCharges: "2",
      discounts: "1",
      customerTotal: "11",
      postedAt: null,
      exportedAt: "2026-01-01",
      poNumber: "PO1",
      erpContainerNumber: "C1",
      supplierCode: "S1",
      erpImportStatus: "NOT_TRACKED_MANUAL",
    },
  ],
  charges: [],
};
const label = (status: string) => status;
describe("dispatch dashboard extracted presentation panels", () => {
  it("does not display unavailable financial totals as zero", () => {
    render(<DispatchDashboardSummary value={value} label={label} />);
    expect(screen.getByText("Not installed")).toBeTruthy();
    expect(screen.getByText("Not finalized")).toBeTruthy();
    expect(screen.getByText("Customer")).toBeTruthy();
  });
  it("retains manual import disclaimer and opens the selected trip", () => {
    const onOpenTrip = vi.fn();
    render(
      <DispatchDashboardPoFiles
        value={value}
        filterScope="all"
        canFilter={false}
        date={(v) => v ?? "—"}
        onOpenTrip={onOpenTrip}
      />
    );
    expect(screen.getByText(/Not confirmed by Factory/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Open PO export/ }));
    expect(onOpenTrip).toHaveBeenCalledWith(7);
  });
  it("retains empty charges and separate accounting categories", () => {
    render(<DispatchDashboardCharges value={value} label={label} filterScope="all" canFilter={false} />);
    expect(screen.getByText("No charges recorded.")).toBeTruthy();
    expect(screen.getByText("Trip discounts")).toBeTruthy();
    expect(screen.getByText("Posted internal expenses")).toBeTruthy();
  });
});
