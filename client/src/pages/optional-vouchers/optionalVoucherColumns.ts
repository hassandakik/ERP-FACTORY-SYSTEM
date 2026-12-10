import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import type { Voucher } from "../daybook/types";

const text = (value: string | null | undefined) => (value && value.trim() ? value.trim() : null);

/*
 * /api/vouchers/optional returns every optional (draft) voucher of the active
 * company for the type, date and search toolbar, with no row limit, and the
 * pagination bridge does not slice it. Date, Type and Description filter those
 * rows. Total is not a facet: it is a money amount, and drafts of different
 * types are summed without a currency field. Finalize, edit and delete stay
 * per-row actions on the rows a rule keeps.
 */
export const optionalVoucherColumns = defineLoadedTableColumns(
  ["date", "type", "description"] as const,
  { date: "Date", type: "Type", description: "Description" },
  { date: "date", type: "text", description: "text" },
  {
    date: (row: Voucher) => text(row.voucherDate),
    type: (row: Voucher) => text(row.voucherType),
    description: (row: Voucher) => text(row.description),
  }
);
