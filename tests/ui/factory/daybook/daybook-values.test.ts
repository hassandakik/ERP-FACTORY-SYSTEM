/** Factory daybook: how amounts, balances, descriptions and filters are worked out. */
import { describe, expect, it } from "vitest";
import {
  expandBaleEntries,
  formatDaybookDescription,
  withLiveLoadingAmounts,
} from "@/pages/factory/daybook/daybookUtils";
import { resolveContainerImportTotals } from "@/pages/factory/daybook/entry-views/containerImportAmounts";
import {
  factoryVoucherBalanceEntries,
  factoryVoucherBalanceUrl,
} from "@/pages/factory/daybook/entry-views/voucherBalances";
import { filterDaybookEntries } from "@/pages/factory/daybook/factoryDaybookEntryFilters";
import { voucherSideMoney } from "@/pages/factory/daybook/voucherViewMoney";
import { entry } from "./daybookWorld";

const bale = (ref: string, changes = {}) => ({ id: 1, ref, productName: "Dress", weightKg: "45", ...changes });
const withBales = (bales: unknown[], more = {}) => ({ metaJson: JSON.stringify({ bales, ...more }) });

describe("daybook rows", () => {
  it("shows the live total of an order being loaded, only on its own dollar row", () => {
    const rows = [
      entry(1, "LOADING_CREATED", { referenceId: 12 }),
      entry(2, "LOADING_CREATED", { referenceId: 13 }),
      entry(3, "LOADING_CREATED", { referenceId: 12, currencyCode: "EUR" }),
      entry(4, "EXPENSE", { referenceId: 12 }),
    ];
    const live = withLiveLoadingAmounts(rows, { "12": "500.00" });
    expect(live.map((row) => row.amountUsd)).toEqual(["500.00", "120.00", "120.00", "120.00"]);
    expect(live[1]).toBe(rows[1]);
    expect(withLiveLoadingAmounts(rows)).toBe(rows);
  });

  it("gives every bale of a stock entry its own price, or an equal share when none was kept", () => {
    const [priced, shared, plain] = [
      entry(1, "BALE_STOCK_ENTRY", withBales([bale("R1", { productionPrice: "100" }), bale("R2")])),
      entry(2, "BALE_STOCK_ENTRY", {
        ...withBales([bale("R3"), bale("R4")]),
        currencyCode: "EUR",
        amountUsd: "130.00",
      }),
      entry(3, "EXPENSE"),
    ];
    expect(expandBaleEntries([priced, shared, plain]).map((row) => [row.amountCurrency, row.amountUsd])).toEqual([
      ["100.00", "100.00"],
      ["60.00", "60.00"],
      ["60.00", "65.00"],
      ["60.00", "65.00"],
      ["120.00", "120.00"],
    ]);
  });

  it("describes bale entries by what they hold", () => {
    const describeRow = (txType: string, changes: object) => formatDaybookDescription(entry(1, txType, changes));
    expect(describeRow("BALE_STOCK_ENTRY", withBales([bale("R1")]))).toBe("Dress");
    expect(describeRow("BALE_STOCK_ENTRY", withBales([bale("R1"), bale("R2")]))).toBe("2 bales");
    expect(describeRow("BALE_STOCK_ENTRY", { description: "Stock entry: Shirt - REF12, REF13" })).toBe("Shirt");
    const removed = withBales([bale("R1")], { actorName: "Bruno", reason: "Torn" });
    const text = describeRow("BALE_REMOVAL", removed);
    for (const part of ["R1", "Bruno", "Torn"]) expect(text).toContain(part);
    expect(describeRow("BALE_REMOVAL", { metaJson: "not json", description: "Old row" })).toBe("Old row");
  });

  it("narrows by amount and by owner, newest or oldest first", () => {
    const rows = [
      entry(1, "EXPENSE", { amountCurrency: "50.00" }),
      entry(2, "EXPENSE", { amountCurrency: "150.00", createdBy: 2 }),
      entry(3, "EXPENSE", { amountCurrency: "250.00", effectiveDate: "2026-06-01" }),
    ];
    const ids = (changes: object) =>
      filterDaybookEntries(rows, {
        isAdminOrOwner: true,
        role: "Admin",
        userId: 1,
        statusFilter: "all",
        debouncedSearchQuery: "",
        minAmount: "",
        maxAmount: "",
        sortOrder: "desc",
        ...changes,
      }).map((row) => row.id);
    expect(ids({})).toEqual([2, 1, 3]);
    expect(ids({ sortOrder: "asc" })).toEqual([3, 1, 2]);
    expect(ids({ minAmount: "100", maxAmount: "200" })).toEqual([2]);
    expect(ids({ isAdminOrOwner: false, role: "Manager" })).toEqual([1, 3]);
    expect(ids({ isAdminOrOwner: false, role: "View Only" })).toHaveLength(3);
  });
});

describe("voucher money", () => {
  it.each([
    [{ ledgerAccountId: 4, customerId: 5 }, "/api/accounts/ledger/4/balance?balanceBasis=book"],
    [{ bankAccountId: 6 }, "/api/accounts/ledger/6/balance?balanceBasis=book"],
    [{ customerId: 5 }, "/api/customers/5/balance"],
    [{ employeeId: 7 }, "/api/employees/7/balance"],
    [{ supplierId: 8 }, "/api/suppliers/8/balance"],
    [{ factorySupplierId: 9 }, "/api/factory/suppliers/9/balance"],
    [{ customerId: 0 }, null],
  ])("reads the balance of %o from its own ledger", (account, url) => {
    expect(factoryVoucherBalanceUrl({ id: 1, ...account })).toBe(url);
  });

  it("takes a receipt from its credit lines into its debit line", () => {
    const debit = { id: 1, debitAmount: "120", creditAmount: "0" };
    const credit = { id: 2, debitAmount: "0", creditAmount: "120" };
    expect(factoryVoucherBalanceEntries("RECEIPT", [debit, credit])).toEqual({
      sourceEntry: debit,
      displayEntries: [credit],
    });
  });

  it("keeps the currency a line was written in apart from its booked dollars", () => {
    const money = (row: object, header = "EUR") => voucherSideMoney({ id: 1, ...row }, "debit", header);
    const euro = { debitAmount: "110", transactionCurrency: "EUR", transactionDebitAmount: "100" };
    expect(money({ ...euro, baseDebitAmount: "110" })).toEqual({
      currencyCode: "EUR",
      amountCurrency: "100",
      amountUsd: "110",
    });
    expect(money(euro).amountUsd).toBeUndefined();
    expect(money({ ...euro, transactionCurrency: "USD" }).amountUsd).toBe("100");
    expect(money({ debitAmount: "110", baseDebitAmount: "111" }).currencyCode).toBe("USD");
    expect(money({ debitAmount: "110" })).toEqual({ currencyCode: "EUR", amountCurrency: "110", amountUsd: undefined });
    expect(money({ debitAmount: "0", baseDebitAmount: "111" }).amountUsd).toBe("0");
  });

  it("never adds container charges of different currencies, nor uses an unconfirmed rate", () => {
    const container = { currencyCode: "EUR", totalKg: "100", ratePerKg: "2", freight: "50", fxRateToUsd: "1.1" };
    const confirmed = { ...container, fxRateConfirmed: true };
    expect(resolveContainerImportTotals(confirmed)).toEqual({ currencyCode: "EUR", native: 250, bookedUsd: 275 });
    expect(resolveContainerImportTotals(container).bookedUsd).toBeNull();
    expect(resolveContainerImportTotals({ ...confirmed, freightCurrencyCode: "USD" })).toEqual({
      currencyCode: "EUR",
      native: null,
      bookedUsd: null,
    });
    expect(resolveContainerImportTotals({ ...container, currencyCode: null }).bookedUsd).toBe(250);
  });
});
