import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import type { VoucherItem } from "./VoucherDetailParts";
import { voucherListsText } from "@/i18n/catalog/voucher-lists";

/*
 * /api/voucher-detail/:voucherId returns every line of a voucher of the active
 * company. Item and Quantity rules narrow the lines on screen; Rate and Amount
 * are prices and costs and are not facets. The totals row is the document's
 * own server total and never follows a rule.
 */
export const voucherItemColumns = defineLoadedTableColumns(
  ["item", "qty"] as const,
  {
    get item() {
      return voucherListsText("voucher-lists.nameOfItem");
    },
    get qty() {
      return voucherListsText("voucher-lists.quantity");
    },
  },
  { item: "text", qty: "number" },
  {
    item: (row: VoucherItem) => (row.stockItemName?.trim() ? row.stockItemName.trim() : null),
    qty: (row: VoucherItem) => (Number.isFinite(row.quantity) ? String(row.quantity) : null),
  }
);
