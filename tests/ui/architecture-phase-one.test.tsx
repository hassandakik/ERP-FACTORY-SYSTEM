import { screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import {
  buildSupplierStatement,
  type SupplierStatementSource,
} from "@/pages/factory/factory-suppliers/buildSupplierStatement";
import { RentalUnitCards } from "@/pages/properties/property-rental/components/RentalUnitCards";
import type { Contract, Unit } from "@/pages/properties/property-rental/types";
import { renderWithProviders, stubFetch } from "./helpers";

type StatementData = NonNullable<SupplierStatementSource["statementData"]>;

it("uses posted USD values for running balances and keeps optional payments out of totals", () => {
  const statementData = {
    supplier: { companyId: 1 },
    payments: [],
    statement: [{ id: 1, date: "2026-12-01", value: "100" }],
    obCommissions: [{ rawStockId: 2, date: "2026-12-02", amount: "8", amountUsd: "10" }],
    voucherPayments: [
      { id: 3, voucherDate: "2026-12-03", voucherNumber: "A", currency: "EUR", debitAmount: 20, exchangeRate: 1.1 },
      { id: 4, voucherDate: "2026-12-04", voucherNumber: "B", optional: true, debitAmount: 60 },
    ],
    fxTransfers: [{ id: 5, date: "2026-12-05", toAmountUsd: "5" }],
  } as Partial<Record<keyof StatementData, unknown>> as StatementData;
  const source: Pick<
    SupplierStatementSource,
    "statementData" | "today" | "statDateFilter" | "formatNum" | "canChangeExistingRecords"
  > = {
    statementData,
    today: "2026-12-05",
    statDateFilter: "all",
    formatNum: String,
    canChangeExistingRecords: false,
  };
  const statement = buildSupplierStatement(source as SupplierStatementSource, new Map([["EUR", 1.2]]));
  expect(statement).toMatchObject({
    totalPurchases: 100,
    totalPayments: 22,
    purchaseCount: 1,
    runningBalance: 83,
    balanceByKey: {
      "c-1": { bal: 100, cc: "USD" },
      "o-2": { bal: 110, cc: "USD" },
      "vp-3": { bal: 88, cc: "USD" },
      "vp-4": { bal: 88, cc: "USD" },
      "f-5": { bal: 83, cc: "USD" },
    },
  });
  expect(statement.displayedRows.map((row) => row.key)).toEqual(["f-5", "vp-4", "vp-3", "o-2", "c-1"]);
  expect(statement.displayedRows.find((row) => row.key === "o-2")).toMatchObject({
    onEdit: undefined,
    onDelete: undefined,
  });
});

const contract: Contract = {
  id: 1,
  unitId: 1,
  startDate: "2026-01-01",
  rentalAmount: "100",
  currency: "USD",
  tenantName: "Tenant",
  guaranteePeriod: null,
  guaranteePostedToStatement: true,
  guaranteePostedAmount: "50",
  guaranteeAmount: "50",
  status: "ACTIVE",
  notes: null,
  statementNote: null,
  isInternal: false,
};
const unit: Unit = {
  id: 1,
  unitType: "SHOP",
  locationGroup: "North",
  unitNumber: "1A",
  size: null,
  dimensions: null,
  notes: null,
  outstanding: 0,
  totalPaid: 100,
  prepaidCredit: 20,
  guaranteeRemaining: 50,
  contract,
};

function openCards(landlordView: boolean) {
  stubFetch();
  return renderWithProviders(
    <RentalUnitCards
      grouped={[["North", [unit]]]}
      selectedContractIds={new Set<number>()}
      onToggleSelect={vi.fn()}
      onOpenUnit={vi.fn()}
      onDeleteUnit={vi.fn()}
      landlordView={landlordView}
    />
  );
}

it("shows a tenant's paid rent and paid guarantee", () => {
  openCards(false);
  expect(screen.getByText("Paid")).toBeInTheDocument();
  expect(screen.getByText(/^Paid · \$50/)).toBeInTheDocument();
});

it("shows a landlord the credit owed to the tenant and the guarantee held", () => {
  openCards(true);
  expect(screen.getByText("Owed to tenant")).toBeInTheDocument();
  expect(screen.getByText("Guarantee held")).toBeInTheDocument();
  expect(screen.queryByText(/^Paid · /)).toBeNull();
});
