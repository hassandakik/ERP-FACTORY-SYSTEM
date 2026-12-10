import React from "react";
import { screen, within } from "@testing-library/react";
import { renderPage } from "../pageHarness";
import { OffloadDetailItemsAndCharges } from "@/pages/offload-detail/OffloadDetailItemsAndCharges";
import { SupplierDetailDialogTabsSection } from "@/pages/suppliers/SupplierDetailDialogTabsSection";
import { supplierReturnsCopy } from "@/i18n/supplierReturnsTranslations";

async function keepOnly(page: ReturnType<typeof renderPage>, testId: string, dialog: string, value: string) {
  await page.user.click(screen.getByTestId(testId));
  const picker = await screen.findByRole("dialog", { name: dialog });
  await page.user.click(within(picker).getByRole("button", { name: "Deselect all" }));
  await page.user.click(within(picker).getByRole("checkbox", { name: value }));
  await page.user.click(within(picker).getByRole("button", { name: "Apply", exact: true }));
}

describe("posted offload and supplier PO column rules", () => {
  it("filters complete posted offload items while preserving posted quantity and financial totals", async () => {
    const items = [
      {
        id: 1,
        stockItemId: 11,
        stockItemName: "Alpha Bale",
        stockItemCode: "A",
        quantity: "10",
        rate: "5",
        totalValue: "50",
      },
      {
        id: 2,
        stockItemId: 12,
        stockItemName: "Zulu Bale",
        stockItemCode: "Z",
        quantity: "5",
        rate: "24",
        totalValue: "120",
      },
    ];
    const offload = {
      id: 9,
      companyId: 1,
      containerId: 4,
      containerNumber: "CONT-4",
      locationId: 2,
      locationName: "Main",
      duties: "0",
      officeCharges: "0",
      transferCharges: "0",
      transportFees: "0",
      totalCharges: "0",
      totalBales: "15",
      netTotalBales: "15",
      additionalCostPerBale: "0",
      offloadedAt: "2026-11-20",
      containerChargesTotal: "0",
      optional: false,
      items,
      poCharges: {
        freight: 0,
        surcharge: 0,
        fumigation: 0,
        documentCharges: 0,
        discount: 0,
        otherCharges: 0,
        total: 0,
      },
      additionalCharges: [],
    };
    const page = renderPage(
      <OffloadDetailItemsAndCharges
        offload={offload}
        copy={supplierReturnsCopy.en}
        sortedItems={items}
        itemsTotal={170}
        hasSupplierReturns={false}
        live={undefined}
        displayDuties={0}
        storedDuties={0}
        displayOfficeCharges={0}
        storedOfficeCharges={0}
        displayTransferCharges={0}
        storedTransferCharges={0}
        displayTransportFees={0}
        storedTransportFees={0}
        displayAddlCharges={0}
        displayOffloadTotal={0}
        navigate={() => undefined}
      />,
      { appMode: "erp" }
    );

    expect(screen.getByTestId("offload-detail-items-mobile-item")).toBeInTheDocument();
    await keepOnly(page, "offload-detail-items-desktop-item", "Item column filter", "Zulu Bale");
    expect(screen.queryByText("Alpha Bale")).toBeNull();
    expect(screen.getByText("Zulu Bale")).toBeInTheDocument();
    expect(screen.getByText(/Showing 1 of 2 posted items/)).toBeInTheDocument();
    expect(screen.getByText("15")).toBeInTheDocument();
    expect(screen.getAllByText("$170").length).toBeGreaterThan(0);
  });

  it("filters the complete authorized supplier PO list without changing its selected-scope grand total", async () => {
    const purchaseOrders = [
      {
        id: 1,
        companyId: 1,
        containerId: 11,
        containerNumber: "CONT-11",
        companyName: "Alpha Co",
        destinationCompanyId: 1,
        destinationCompanyName: "Alpha Co",
        importDate: "2026-10-01",
        createdAt: "2026-10-01",
        itemsTotal: 100,
        freight: 0,
        surcharge: 0,
        fumigation: 0,
        documentCharges: 0,
        discount: 0,
        otherCharges: 0,
        totalAmount: 100,
      },
      {
        id: 2,
        companyId: 2,
        containerId: 12,
        containerNumber: "CONT-12",
        companyName: "Beta Co",
        destinationCompanyId: 3,
        destinationCompanyName: "Depot Co",
        importDate: "2026-11-01",
        createdAt: "2026-11-01",
        itemsTotal: 200,
        freight: 0,
        surcharge: 0,
        fumigation: 0,
        documentCharges: 0,
        discount: 0,
        otherCharges: 0,
        totalAmount: 200,
      },
    ];
    const page = renderPage(
      <SupplierDetailDialogTabsSection
        destinationFilter="all"
        dialogTab="purchase-orders"
        displayedRows={[]}
        filteredLedgerRows={[]}
        formatAmount={(amount) => `$${amount}`}
        grandTotal={300}
        hiddenCount={0}
        hidePayments={false}
        ledgerLoading={false}
        onContainerClick={() => undefined}
        onDialogTabChange={() => undefined}
        onPOClick={() => undefined}
        onToggleHidePayments={() => undefined}
        onTransactionClick={() => undefined}
        openingEntry={undefined}
        posLoading={false}
        runningDestinationNet={new Map()}
        sortedPOs={purchaseOrders}
        supplier={{
          id: 7,
          code: "SUP-7",
          legalName: "Supplier",
          email: "",
          phone: null,
          address: null,
          taxId: null,
          paymentTerms: null,
          active: true,
          containerCount: 2,
          balance: 300,
        }}
        companyFilter="all"
        dateFilter="all"
      />,
      { appMode: "erp" }
    );

    expect(screen.getByTestId("supplier-pos-mobile-company")).toBeInTheDocument();
    await keepOnly(page, "supplier-pos-desktop-company", "Company column filter", "Beta Co");
    expect(screen.queryByText("CONT-11")).toBeNull();
    expect(screen.getByText("CONT-12")).toBeInTheDocument();
    expect(screen.getByText(/Showing 1 of 2 purchase orders/)).toBeInTheDocument();
    expect(screen.getByText("2 POs · Grand Total")).toBeInTheDocument();
    expect(screen.getByText("$300")).toBeInTheDocument();
  });
});
