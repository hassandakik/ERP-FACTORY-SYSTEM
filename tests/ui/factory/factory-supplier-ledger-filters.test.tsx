import React from "react";
import { screen, within } from "@testing-library/react";
import { renderPage } from "../pageHarness";
import { SupplierStatementTransfers } from "@/pages/factory/factory-suppliers/SupplierStatementTransfers";
import type { SupplierStatementProps } from "@/pages/factory/factory-suppliers/SupplierStatement";
import type { StatementDisplayRow, StatementResponse } from "@/pages/factory/factory-suppliers/factorySupplierTypes";

async function keepOnly(page: ReturnType<typeof renderPage>, testId: string, dialog: string, value: string) {
  await page.user.click(screen.getByTestId(testId));
  const picker = await screen.findByRole("dialog", { name: dialog });
  await page.user.click(within(picker).getByRole("button", { name: "Deselect all" }));
  await page.user.click(within(picker).getByRole("checkbox", { name: value }));
  await page.user.click(within(picker).getByRole("button", { name: "Apply" }));
}

const fxTransfers = [
  {
    id: 31,
    fromSupplierId: 7,
    toSupplierId: 9,
    date: "2026-03-01",
    fromCurrencyCode: "ZMW",
    fromAmount: "2500",
    fxRateToUsd: "25",
    toAmountUsd: "100",
    notes: null,
    sourceType: "supplier",
  },
  {
    id: 32,
    fromSupplierId: 9,
    toSupplierId: 12,
    date: "2026-03-05",
    fromCurrencyCode: "EUR",
    fromAmount: "90",
    fxRateToUsd: "0.9",
    toAmountUsd: "100",
    notes: null,
    sourceType: null,
  },
];

// Newest first, as the statement branch sorts them; balances come from the whole ledger.
const rows: StatementDisplayRow[] = [
  {
    key: "p-2",
    date: "2026-03-10",
    type: "payment",
    ref: "Payment #2 (ZMW 2,500 @ 25.0000)",
    filterRef: "Payment #2",
    amount: "2,500",
    amountVal: 100,
    rowCc: "USD",
  },
  {
    key: "c-1",
    date: "2026-02-01",
    type: "purchase",
    ref: "CONT-1",
    status: "OTW",
    amount: "400",
    amountVal: 400,
    rowCc: "USD",
  },
];
const balanceByKey = { "c-1": { bal: 400, cc: "USD" }, "p-2": { bal: 300, cc: "USD" } };

function renderLedger() {
  const noop = () => {};
  const props = {
    statementData: { supplier: { id: 9, name: "Supplier Nine" }, fxTransfers } as unknown as StatementResponse,
    toggleStmtSection: noop,
    collapsedStmtSections: new Set<string>(),
    statementSupplierId: 9,
    formatDate: (date: string) => date,
    formatNum: (value: string) => value,
    canChangeExistingRecords: false,
    wrapAdminAction: noop,
    deleteFxTransferMutation: {
      mutate: noop,
      isPending: false,
    } as unknown as SupplierStatementProps["deleteFxTransferMutation"],
    primaryCc: "USD",
    sfTotalPurchases: 400,
    sfTotalPayments: 100,
    sfPurchasesQty: 1,
    sfTxCount: 2,
    currencyTotals: { USD: 300 },
    statDateFilter: "all" as const,
    setStatDateFilter: noop,
    displayedRows: rows,
    balanceByKey,
    typeBadge: (type: string) => <span>{type}</span>,
    statusDisplayLabel: (status: string) => (status === "OTW" ? "On the way" : status),
    onEditPayment: noop,
    onDeletePayment: noop,
  };
  return renderPage(<SupplierStatementTransfers {...props} />, {
    company: { id: 1, companyType: "factory" },
    appMode: "factory",
  });
}

describe("Factory supplier statement Account Ledger", () => {
  it("filters ledger rows by type, keeps full-ledger running balances and totals, and offers no amount facets", async () => {
    const page = renderLedger();
    for (const field of ["date", "type", "reference", "status", "detail"]) {
      expect(screen.getByTestId(`factory-supplier-ledger-desktop-${field}`)).toBeInTheDocument();
    }
    expect(screen.queryByTestId("factory-supplier-ledger-desktop-amount")).toBeNull();
    expect(screen.queryByTestId("factory-supplier-ledger-desktop-balance")).toBeNull();

    // The Reference facet lists the bare payment reference, never its amount and rate.
    await page.user.click(screen.getByTestId("factory-supplier-ledger-desktop-reference"));
    const picker = await screen.findByRole("dialog", { name: "Reference column filter" });
    expect(within(picker).getByRole("checkbox", { name: "Payment #2" })).toBeInTheDocument();
    expect(within(picker).queryByText(/@/)).toBeNull();
    await page.user.keyboard("{Escape}");

    await keepOnly(page, "factory-supplier-ledger-desktop-type", "Type column filter", "PURCHASE");
    expect(screen.queryByTestId("row-ledger-p-2")).toBeNull();
    // The purchase keeps the running balance computed over the whole ledger.
    expect(screen.getByTestId("row-ledger-c-1")).toHaveTextContent("$400.00 CR");
    expect(screen.getByTestId("factory-supplier-ledger-filtered")).toHaveTextContent("Showing 1 of 2");
    expect(screen.getByTestId("text-supplier-ledger-total-payments")).toHaveTextContent("$100.00");
    expect(screen.getByTestId("text-supplier-ledger-balance")).toHaveTextContent("$300.00 CR");
    expect(screen.getByText("USD Net Balance").closest("tr")).toHaveTextContent("$300.00 CR");

    await keepOnly(page, "factory-supplier-ledger-desktop-status", "Status column filter", "On the way");
    expect(screen.getByTestId("row-ledger-c-1")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });
});

describe("Factory supplier statement FX Settlement Log", () => {
  it("filters transfers by currency and direction without offering amount, rate or USD facets", async () => {
    const page = renderLedger();
    expect(screen.getByTestId("factory-supplier-fx-log-desktop-currency")).toBeInTheDocument();
    for (const field of ["fromAmount", "fxRateToUsd", "toAmountUsd"]) {
      expect(screen.queryByTestId(`factory-supplier-fx-log-desktop-${field}`)).toBeNull();
    }

    await keepOnly(page, "factory-supplier-fx-log-desktop-currency", "Currency column filter", "EUR");
    expect(screen.queryByTestId("row-fx-transfer-31")).toBeNull();
    expect(screen.getByTestId("row-fx-transfer-32")).toHaveTextContent("Transfer Out");
    expect(screen.getByTestId("factory-supplier-fx-log-filtered")).toHaveTextContent("Showing 1 of 2");

    await page.user.click(
      within(screen.getByTestId("factory-supplier-fx-log-filtered")).getByRole("button", {
        name: "Clear column filters",
      })
    );
    await keepOnly(page, "factory-supplier-fx-log-desktop-type", "Type column filter", "Transfer In");
    expect(screen.getByTestId("row-fx-transfer-31")).toBeInTheDocument();
    expect(screen.queryByTestId("row-fx-transfer-32")).toBeNull();
    expect(page.writes()).toEqual([]);
  });
});
