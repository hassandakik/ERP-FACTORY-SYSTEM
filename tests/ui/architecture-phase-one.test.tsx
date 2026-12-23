import React from "react";
import { waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { FactorySupplierStatementBranch } from "@/pages/factory/factory-suppliers/FactorySupplierStatementBranch";
import { RentalUnitCards } from "@/pages/properties/property-rental/components/RentalUnitCards";

import { renderPage } from "./pageHarness";
import * as supplierView from "@/pages/factory/factory-suppliers/SupplierStatement";
import * as rates from "@/pages/factory/factory-suppliers/useSupplierSystemRates";
import * as display from "@/pages/properties/property-rental/rentalDisplayCurrency";
import { useFactorySuppliersModel } from "@/pages/factory/factory-suppliers/useFactorySuppliersModel";
import { afterEach } from "vitest";
afterEach(() => {
  vi.restoreAllMocks();
});
function StatementFixture() {
  const model = useFactorySuppliersModel();
  const { setStatementSupplierId } = model;
  React.useEffect(() => {
    setStatementSupplierId(1);
  }, [setStatementSupplierId]);
  if (!model.statementData) return null;
  return (
    <FactorySupplierStatementBranch
      model={{ ...model, today: "2026-12-05", statDateFilter: "all", canChangeExistingRecords: false }}
    />
  );
}

it("uses posted USD values for running balances and keeps optional payments out of totals", async () => {
  const statement = vi.spyOn(supplierView, "SupplierStatement").mockImplementation(() => <></>);
  vi.spyOn(rates, "useSupplierSystemRates").mockReturnValue(new Map([["EUR", 1.2]]));
  const data = {
    supplier: { companyId: 1 },
    statement: [{ id: 1, date: "2026-12-01", value: "100" }],
    obCommissions: [{ rawStockId: 2, date: "2026-12-02", amount: "8", amountUsd: "10" }],
    voucherPayments: [
      { id: 3, voucherDate: "2026-12-03", voucherNumber: "A", currency: "EUR", debitAmount: 20, exchangeRate: 1.1 },
      { id: 4, voucherDate: "2026-12-04", voucherNumber: "B", optional: true, debitAmount: 60 },
    ],
    fxTransfers: [{ id: 5, date: "2026-12-05", toAmountUsd: "5" }],
  };
  renderPage(<StatementFixture />, {
    appMode: "factory",
    api(api) {
      api.get("/api/factory/suppliers/1/statement", data);
      api.get("/api/factory/suppliers/with-balances", []);
    },
  });
  await waitFor(() => expect(statement).toHaveBeenCalled());
  expect(statement.mock.calls[0]).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        sfTotalPayments: 22,
        currencyTotals: { USD: 83 },
        balanceByKey: {
          "c-1": { bal: 100, cc: "USD" },
          "o-2": { bal: 110, cc: "USD" },
          "vp-3": { bal: 88, cc: "USD" },
          "vp-4": { bal: 88, cc: "USD" },
          "f-5": { bal: 83, cc: "USD" },
        },
        displayedRows: expect.arrayContaining([
          expect.objectContaining({ key: "o-2", onEdit: undefined, onDelete: undefined }),
        ]),
      }),
    ])
  );
});

it("distinguishes tenant payments from landlord credit and held guarantees", () => {
  const unit = {
    id: 1,
    unitNumber: "1A",
    unitType: "Shop",
    locationGroup: "North",
    size: null,
    dimensions: null,
    notes: null,
    outstanding: 0,
    totalPaid: 100,
    prepaidCredit: 20,
    guaranteeRemaining: 50,
    contract: {
      id: 1,
      unitId: 1,
      guaranteePeriod: null,
      status: "ACTIVE",
      notes: null,
      statementNote: null,
      isInternal: false,
      startDate: "2026-01-01",
      rentalAmount: "100",
      currency: "USD",
      tenantName: "Tenant",
      guaranteePostedToStatement: true,
      guaranteePostedAmount: "50",
      guaranteeAmount: "50",
    },
  };
  const props = {
    grouped: [["North", [unit]]],
    selectedContractIds: new Set<number>(),
    onToggleSelect: vi.fn(),
    onOpenUnit: vi.fn(),
    onDeleteUnit: vi.fn(),
  } satisfies React.ComponentProps<typeof RentalUnitCards>;
  vi.spyOn(display, "useRentalDisplayMoney").mockReturnValue((amount, currency) => currency + " " + amount);
  const view = renderPage(<RentalUnitCards {...props} />);
  expect(view.getByText("Paid")).toBeTruthy();
  expect(view.getByText("Paid · USD 50")).toBeTruthy();
  view.rerender(<RentalUnitCards {...props} landlordView />);
  expect(view.getByText("Owed to tenant")).toBeTruthy();
  expect(view.getByText("Guarantee held")).toBeTruthy();
  expect(view.queryByText("Paid · USD 50")).toBeNull();
});
