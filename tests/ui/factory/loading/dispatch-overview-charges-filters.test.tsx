/**
 * Dispatch overview Charges tab: column rules over the complete order-overview
 * charge list. Amount is never a filter; the summary cards keep every charge.
 */
import { screen, within } from "@testing-library/react";
import type { UseQueryResult } from "@tanstack/react-query";
import { FactoryLoadingDispatchOverviewTabs } from "@/pages/factory/loading-dispatch/FactoryLoadingDispatchOverviewTabs";
import type { Overview } from "@/pages/factory/loading-dispatch/FactoryDispatchOrderDashboardTypes";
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

const overview = {
  summary: { billableCharges: "50.00", discounts: "0", originalOrderCharges: "0", internalExpenses: "0" },
  charges: [charge("1", "Freight", 1, "POSTED"), charge("2", "Handling", null, "DRAFT")],
} as unknown as Overview;

function openCharges() {
  return renderPage(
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
      tripsQuery={{ isPending: false, isSuccess: true } as never}
      visibleTrips={[]}
      finance={{ data: overview, isPending: false, isError: false } as UseQueryResult<Overview, Error>}
      financialProblem={false}
      compare={() => undefined}
    />
  );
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
