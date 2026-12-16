/**
 * ERP Suppliers: the directory filters Supplier, Status and Containers after
 * search, and its export follows the visible suppliers; the summary keeps every
 * supplier. The opened supplier's Transactions tab filters Date, Company,
 * Destination, Type and Ref while each row keeps its own running balance.
 */
import { defined } from "@shared/defined";
import React from "react";
import { screen, within } from "@testing-library/react";
import { renderPage } from "./pageHarness";
import Suppliers from "@/pages/suppliers/Suppliers";
import { SupplierDetailDialogTabsSection } from "@/pages/suppliers/SupplierDetailDialogTabsSection";
import type { SupplierLedgerRow, SupplierWithStats } from "@/pages/suppliers/supplierDisplay";

async function keepOnly(page: ReturnType<typeof renderPage>, testId: string, dialog: string, value: string) {
  await page.user.click(screen.getByTestId(testId));
  const filter = await screen.findByRole("dialog", { name: dialog });
  await page.user.click(within(filter).getByRole("button", { name: "Deselect all" }));
  await page.user.click(within(filter).getByRole("checkbox", { name: value }));
  await page.user.click(within(filter).getByRole("button", { name: "Apply" }));
}

const supplier = (id: number, legalName: string, active: boolean, containerCount: number): SupplierWithStats => ({
  id,
  code: `S${id}`,
  legalName,
  email: "",
  phone: null,
  address: null,
  taxId: null,
  paymentTerms: null,
  active,
  containerCount,
  balance: 100 * id,
});

it("filters the supplier directory by status", async () => {
  const page = renderPage(<Suppliers />, {
    route: "/suppliers",
    api: (api) => api.get("/api/suppliers/stats", [supplier(1, "Acme", true, 2), supplier(2, "Beta", false, 0)]),
  });
  await screen.findByTestId("row-supplier-2");
  expect(screen.queryByTestId("suppliers-desktop-balance")).toBeNull();

  await keepOnly(page, "suppliers-desktop-status", "Status column filter", "Active");
  expect(screen.getByTestId("row-supplier-1")).toBeInTheDocument();
  expect(screen.queryByTestId("row-supplier-2")).toBeNull();
  expect(screen.getByTestId("suppliers-filtered")).toHaveTextContent(/1.*2/);
});

const ledgerRow = (overrides: Partial<SupplierLedgerRow>): SupplierLedgerRow => ({
  type: "voucher",
  date: "2026-10-01",
  companyId: 1,
  companyName: "Alpha Co",
  destinationCompanyName: "Alpha Co",
  docNumber: "PV-1",
  voucherId: 1,
  description: "",
  voucherType: "Purchase",
  debit: 0,
  credit: 100,
  balance: 100,
  ...overrides,
});

it("filters supplier transactions by type and keeps each row's balance", async () => {
  const rows = [
    ledgerRow({}),
    ledgerRow({ docNumber: "PAY-2", voucherId: 2, voucherType: "Payment", debit: 40, credit: 0, balance: 60 }),
    ledgerRow({ docNumber: "PV-3", voucherId: 3, date: "2026-11-01", credit: 25, balance: 85 }),
  ];
  const page = renderPage(
    <SupplierDetailDialogTabsSection
      destinationFilter="all"
      dialogTab="transactions"
      displayedRows={rows}
      filteredLedgerRows={rows}
      formatAmount={(amount) => `$${amount}`}
      grandTotal={0}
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
      sortedPOs={[]}
      supplier={supplier(7, "Supplier", true, 0)}
      companyFilter="all"
      dateFilter="all"
    />,
    { appMode: "erp" }
  );
  expect(screen.queryByTestId("supplier-ledger-desktop-debit")).toBeNull();
  expect(screen.queryByTestId("supplier-ledger-desktop-balance")).toBeNull();

  await keepOnly(page, "supplier-ledger-desktop-type", "Type column filter", "Purchase");
  expect(screen.queryByText("PAY-2")).toBeNull();
  const kept = defined(screen.getByText("PV-3").closest("tr"), "getByText('PV-3').closest('tr')");
  expect(kept).toHaveTextContent("$85");
  expect(screen.getByText("PV-1").closest("tr")).toHaveTextContent("$100");
});
