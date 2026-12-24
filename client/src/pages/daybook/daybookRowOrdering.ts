// Extracted from ./useDaybookRows.ts: voucher filtering.
import { searchAny } from "@shared/searchNormalization";
import type { DaybookRow } from "./types";
import type { useDaybookFiltersModel } from "./DaybookFiltersModel";

type FiltersModel = ReturnType<typeof useDaybookFiltersModel>;
type DaybookFilters = FiltersModel["filters"];
type VoucherRow = Extract<DaybookRow, { _type: "voucher" }>["data"];

function withinAmountRange(v: VoucherRow, filters: DaybookFilters): boolean {
  if (filters.minAmount && parseFloat(v.totalAmount) < parseFloat(filters.minAmount)) return false;
  if (filters.maxAmount && parseFloat(v.totalAmount) > parseFloat(filters.maxAmount)) return false;
  return true;
}

function voucherMatchesFilters(v: VoucherRow, filters: DaybookFilters): boolean {
  const transferType = (type: string) => ["Stock Transfer", "StockTransfer", "Transfer"].includes(type);
  if (
    filters.voucherType !== "all" &&
    v.voucherType !== filters.voucherType &&
    !(transferType(filters.voucherType) && transferType(v.voucherType))
  )
    return false;
  if (filters.statusFilter === "active" && v.optional) return false;
  if (filters.statusFilter === "optional" && !v.optional) return false;
  if (!withinAmountRange(v, filters)) return false;
  if (filters.searchQuery) {
    return searchAny(
      filters.searchQuery,
      v.voucherNumber,
      v.description,
      (v as { locationName?: string }).locationName
    );
  }
  return true;
}

export function filterDaybookVouchers(vouchers: VoucherRow[], filters: DaybookFilters): VoucherRow[] {
  return vouchers
    .filter((v) => voucherMatchesFilters(v, filters))
    .sort((a, b) => (filters.sortOrder === "asc" ? a.id - b.id : b.id - a.id));
}
