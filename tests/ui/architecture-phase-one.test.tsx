import React from "react";
import { render } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { FactorySupplierStatementBranch } from "@/pages/factory/factory-suppliers/FactorySupplierStatementBranch";
import type {
  FxTransfer,
  ObCommission,
  StatementEntry,
  StatementResponse,
} from "@/pages/factory/factory-suppliers/factorySupplierTypes";
import type { Contract, Unit } from "@/pages/properties/property-rental/types";
import { RentalUnitCards } from "@/pages/properties/property-rental/components/RentalUnitCards";

vi.mock("@/contexts/ApplicationLanguageContext", () => ({
  useApplicationLanguage: () => ({ t: (key: string) => key }),
}));
const statement = vi.hoisted(() => vi.fn(() => null));
vi.mock("@/pages/factory/factory-suppliers/SupplierStatement", () => ({ SupplierStatement: statement }));
vi.mock("@/pages/factory/factory-suppliers/FactorySuppliersMoveContainerDialog", () => ({
  FactorySuppliersMoveContainerDialog: () => null,
}));
vi.mock("@/pages/factory/factory-suppliers/useSupplierSystemRates", () => ({
  useSupplierSystemRates: () => new Map([["EUR", 1.2]]),
}));
vi.mock("@/pages/properties/property-rental/rentalDisplayCurrency", () => ({
  useRentalDisplayMoney: () => (amount: number, currency: string) => currency + " " + amount,
}));
vi.mock("@/hooks/useExistingRecordChangeAccess", () => ({
  useExistingRecordChangeAccess: () => ({ reason: "Read only" }),
}));
vi.mock("@/pages/properties/property-rental/components/NoteCell", () => ({ NoteCell: () => null }));

it("uses posted USD values for running balances and keeps optional payments out of totals", () => {
  const model = {
    statementSupplierId: 1,
    today: "2026-12-05",
    statDateFilter: "all",
    formatNum: (value: string) => value,
    canChangeExistingRecords: false,
    statementData: {
      supplier: { companyId: 1 } as StatementResponse["supplier"],
      statement: [{ id: 1, date: "2026-12-01", value: "100" } as StatementEntry],
      obCommissions: [{ rawStockId: 2, date: "2026-12-02", amount: "8", amountUsd: "10" } as ObCommission],
      voucherPayments: [
        { id: 3, voucherDate: "2026-12-03", voucherNumber: "A", currency: "EUR", debitAmount: 20, exchangeRate: 1.1 },
        { id: 4, voucherDate: "2026-12-04", voucherNumber: "B", optional: true, debitAmount: 60 },
      ],
      fxTransfers: [{ id: 5, date: "2026-12-05", toAmountUsd: "5" } as FxTransfer],
    } as StatementResponse,
  } as React.ComponentProps<typeof FactorySupplierStatementBranch>["model"];
  render(<FactorySupplierStatementBranch model={model} />);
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
    outstanding: 0,
    totalPaid: 100,
    prepaidCredit: 20,
    guaranteeRemaining: 50,
    contract: {
      id: 1,
      startDate: "2026-01-01",
      rentalAmount: "100",
      currency: "USD",
      tenantName: "Tenant",
      guaranteePostedToStatement: true,
      guaranteePostedAmount: "50",
      guaranteeAmount: "50",
    } as Contract,
  } as Unit;
  const props: React.ComponentProps<typeof RentalUnitCards> = {
    grouped: [["North", [unit]]],
    selectedContractIds: new Set<number>(),
    onToggleSelect: vi.fn(),
    onOpenUnit: vi.fn(),
    onDeleteUnit: vi.fn(),
  };
  const view = render(<RentalUnitCards {...props} />);
  expect(view.getByText("Paid")).toBeTruthy();
  expect(view.getByText("Paid · USD 50")).toBeTruthy();
  view.rerender(<RentalUnitCards {...props} landlordView />);
  expect(view.getByText("Owed to tenant")).toBeTruthy();
  expect(view.getByText("Guarantee held")).toBeTruthy();
  expect(view.queryByText("Paid · USD 50")).toBeNull();
});
