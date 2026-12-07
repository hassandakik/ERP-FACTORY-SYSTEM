import { useMemo } from "react";
import { normalizeSearchText } from "@shared/searchNormalization";
import type { Customer } from "./types";
import { summarizeFactoryCustomerBalances } from "../useFactoryCustomersStateTotals";

/** Keep the directory's search, filtering and totals stable across unrelated input edits. */
export function useCustomerDirectoryProjection(
  customers: Customer[],
  search: string,
  showZeroBalance: boolean,
  balanceFilter: "all" | "Dr" | "Cr"
) {
  const needle = normalizeSearchText(search);
  const searching = Boolean(needle);
  const searchIndex = useMemo(
    () =>
      searching
        ? customers.map((customer) => ({
            customer,
            fields: [customer.legalName, customer.code, customer.phone].map(normalizeSearchText),
          }))
        : [],
    [customers, searching]
  );
  const filtered = useMemo(
    () =>
      needle
        ? searchIndex.filter((row) => row.fields.some((field) => field.includes(needle))).map((row) => row.customer)
        : customers,
    [customers, searchIndex, needle]
  );
  const zeroBalanceCount = useMemo(
    () => filtered.filter((customer) => Math.abs(customer.balance ?? 0) <= 0.001).length,
    [filtered]
  );
  const visibleCustomers = useMemo(
    () =>
      (showZeroBalance ? filtered : filtered.filter((customer) => Math.abs(customer.balance ?? 0) > 0.001)).filter(
        (customer) => balanceFilter === "all" || customer.balanceSide?.toUpperCase() === balanceFilter.toUpperCase()
      ),
    [filtered, showZeroBalance, balanceFilter]
  );
  const { totalDebit, totalCredit } = useMemo(() => summarizeFactoryCustomerBalances(customers), [customers]);
  return { visibleCustomers, zeroBalanceCount, totalDebit, totalCredit };
}
