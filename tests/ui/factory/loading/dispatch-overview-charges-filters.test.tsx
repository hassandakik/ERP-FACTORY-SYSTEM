/**
 * Dispatch overview Charges tab: column rules over the complete order-overview
 * charge list. Amount is never a filter; the summary cards keep every charge.
 */
import { screen, within } from "@testing-library/react";
import { useQuery } from "@tanstack/react-query";
import { FactoryLoadingDispatchOverviewTabs } from "@/pages/factory/loading-dispatch/FactoryLoadingDispatchOverviewTabs";
import type { Overview } from "@/pages/factory/loading-dispatch/FactoryDispatchOrderDashboardTypes";
import type { DispatchList } from "@/pages/factory/loading-dispatch/FactoryLoadingDispatchTripEditor";
import { renderPage } from "../../pageHarness";

const charge = (id: string, name: string, dispatchNumber: number | null, status: "POSTED" | "DRAFT") => ({
  id,
  dispatchId: dispatchNumber === null ? null : `d${dispatchNumber}`,
  dispatchNumber,
  name,
  kind: "BILLABLE" as const,
  amount: "25.00",
  accountCode: "4100",
  accountName: "Freight income",
  offsetAccountCode: null,
  postedVoucherId: null,
  status,
});

const overview: Overview = {
  generatedAt: "2026-07-01T00:00:00.000Z",
  schemaReady: true,
  companyId: 1,
  order: {
    id: 7,
    status: "LOADING",
    containerNumber: null,
    customerName: null,
    invoiceNumber: null,
    grandTotal: "0",
    deleted: false,
  },
  summary: {
    tripCount: 1,
    closedTrips: 0,
    openTrips: 1,
    originalLoadingBales: 0,
    scannedBales: 0,
    uniqueScannedBales: 0,
    unshippedBales: 0,
    unexpectedScannedBales: 0,
    goodsSubtotal: null,
    billableCharges: "50.00",
    discounts: "0",
    tripCustomerTotal: null,
    originalOrderCharges: "0",
    invoiceTotal: null,
    internalExpenses: "0",
    generatedPoFiles: 0,
    signed: false,
    finalized: false,
    invoiceConsistent: true,
  },
  invoice: null,
  trips: [],
  charges: [charge("1", "Freight", 1, "POSTED"), charge("2", "Handling", null, "DRAFT")],
  notices: [],
};
const noTrips: DispatchList = { orderId: 7, containerNumber: null, dispatches: [] };

/** Supplies real react-query results (already holding their data) to the tabs. */
function ChargesTabs() {
  const tripsQuery = useQuery({ queryKey: ["dispatch-trips-test"], queryFn: () => noTrips, initialData: noTrips });
  const finance = useQuery({ queryKey: ["dispatch-overview-test"], queryFn: () => overview, initialData: overview });
  return (
    <FactoryLoadingDispatchOverviewTabs
      activeTab="charges"
      setTab={() => undefined}
      trips={[]}
      canViewFinancialDashboard
      canCreate={false}
      filter="all"
      formatDisplayDateTime={String}
      navigate={() => undefined}
      openTrips={0}
      orderId={7}
      setCreateOpen={() => undefined}
      setFilter={() => undefined}
      tripsQuery={tripsQuery}
      visibleTrips={[]}
      finance={finance}
      financialProblem={false}
      compare={() => undefined}
    />
  );
}

function openCharges() {
  return renderPage(<ChargesTabs />);
}

describe("Dispatch overview charges column filters", () => {
  it("filters the charge rows but keeps the summary cards and offers no amount menu", async () => {
    const page = openCharges();
    expect(screen.getByText("Handling")).toBeInTheDocument();
    expect(screen.queryByTestId("dispatch-simple-charges-desktop-amount")).toBeNull();
    await page.user.click(screen.getByTestId("dispatch-simple-charges-desktop-appliesTo"));
    const picker = await screen.findByRole("dialog", { name: "Applies to column filter" });
    await page.user.click(within(picker).getByRole("button", { name: "Deselect all" }));
    await page.user.click(await within(picker).findByRole("checkbox", { name: "Trip #1" }));
    await page.user.click(within(picker).getByRole("button", { name: "Apply" }));
    expect(screen.queryByText("Handling")).toBeNull();
    expect(screen.getByText("Freight")).toBeInTheDocument();
    expect(screen.getByTestId("dispatch-simple-charges-filtered")).toHaveTextContent("Showing 1 of 2");
    expect(screen.getByText("$ 50.00")).toBeInTheDocument();
  });
});
