// Extracted from ./useDaybookRows.ts: voucher filtering, Daybook row ordering and the edit-form values.
import { searchAny } from "@shared/searchNormalization";
import type { DaybookRow, EditVoucherForm } from "./types";
import { VOUCHER_TYPE_ORDER } from "./constants";
import type { useDaybookFiltersModel } from "./DaybookFiltersModel";

type FiltersModel = ReturnType<typeof useDaybookFiltersModel>;
type DaybookFilters = FiltersModel["filters"];
type VoucherRow = Extract<DaybookRow, { _type: "voucher" }>["data"];

function withinAmountRange(v: VoucherRow, filters: DaybookFilters): boolean {
  if (filters.minAmount && parseFloat(v.totalAmount) < parseFloat(filters.minAmount)) return false;
  if (filters.maxAmount && parseFloat(v.totalAmount) > parseFloat(filters.maxAmount)) return false;
  return true;
}

export function isGcOffload(v: Pick<VoucherRow, "voucherNumber" | "voucherType">) {
  return v.voucherType === "Journal" && /^GC-C8-.*-O$/.test(v.voucherNumber);
}

function voucherMatchesFilters(v: VoucherRow, filters: DaybookFilters): boolean {
  const transferType = (type: string) => ["Stock Transfer", "StockTransfer", "Transfer"].includes(type);
  if (filters.voucherType !== "all" && v.voucherType !== filters.voucherType &&
    !(filters.voucherType === "Offload" && isGcOffload(v)) &&
    !(transferType(filters.voucherType) && transferType(v.voucherType))) return false;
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

const rowDate = (row: DaybookRow) =>
  row._type === "voucher" ? row.data.voucherDate : row.data.offloadedAt.slice(0, 10);

const rowTypeOrder = (row: DaybookRow) =>
  row._type === "voucher" ? (VOUCHER_TYPE_ORDER[row.data.voucherType] ?? 99) : 99;

type OffloadRow = Extract<DaybookRow, { _type: "offload" }>;

function compareOffloadContainers(a: OffloadRow, b: OffloadRow): number {
  return (
    (a.data.containerNumber ?? "").localeCompare(b.data.containerNumber ?? "", undefined, {
      numeric: true,
      sensitivity: "base",
    }) || a.data.id - b.data.id
  );
}

/** Row order: offloads A–Z by container under the Offload filter; otherwise date, voucher type, then id. */
export function compareDaybookRows(a: DaybookRow, b: DaybookRow, voucherType: string, sortOrder: string): number {
  // Daybook > Offload is a container-number list, not a date/record-ID list.
  // Sort the entire selected date range A–Z before display limits are applied.
  if (voucherType === "Offload" && a._type === "offload" && b._type === "offload") {
    return compareOffloadContainers(a, b);
  }
  const da = rowDate(a);
  const db = rowDate(b);
  if (da !== db) return sortOrder === "asc" ? da.localeCompare(db) : db.localeCompare(da);
  const typeA = rowTypeOrder(a);
  const typeB = rowTypeOrder(b);
  if (typeA !== typeB) return typeA - typeB;
  const idA = a._type === "voucher" ? ((a.data.retailTransferId || a.data.retailPurchaseId) ? -a.data.id : a.data.id) : a.data.id,
    idB = b._type === "voucher" ? ((b.data.retailTransferId || b.data.retailPurchaseId) ? -b.data.id : b.data.id) : b.data.id;
  return sortOrder === "asc" ? idA - idB : idB - idA;
}

/** Form values for editing a voucher with its loaded entries. */
export function editVoucherFormValues(
  voucherToEdit: NonNullable<FiltersModel["voucherToEdit"]>,
  voucherEntries: FiltersModel["voucherEntries"]
) {
  return {
    voucherType: voucherToEdit.voucherType as
      "Journal" | "Payment" | "Receipt" | "Stock Transfer" | "Sales" | "Purchase" | "Contra" | undefined,
    voucherDate: voucherToEdit.voucherDate,
    description: voucherToEdit.description || "",
    optional: voucherToEdit.optional,
    entries: voucherEntries.map((e) => ({
      // NOTE: /api/vouchers/:id/entries can also return "factorySupplier"
      // and "customer" account types, which the edit form's enum does not
      // offer. The raw value is passed through unchanged (historical
      // behavior) rather than being silently remapped.
      accountType: e.accountType as EditVoucherForm["entries"][number]["accountType"],
      accountId: e.accountId,
      accountName: e.accountName,
      debitAmount: e.debitAmount || "0",
      creditAmount: e.creditAmount || "0",
      narration: e.narration || "",
    })),
  };
}
