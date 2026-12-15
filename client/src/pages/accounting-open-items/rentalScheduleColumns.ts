import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import type { RentalView } from "./accountingOpenItemsTypes";

type RentalRow = RentalView["items"][number];

/** Due month as displayed (YYYY-MM). */
export function rentalDueMonth(row: RentalRow): string {
  return `${row.year}-${String(row.month).padStart(2, "0")}`;
}

/**
 * Rental due schedule of one contract: the complete company-checked month list
 * up to the as-of date. Expected, Paid and Unpaid are amounts and are never
 * filter options; the contract totals above the table keep the full schedule.
 */
export const rentalScheduleColumns = defineLoadedTableColumns(
  ["dueMonth", "dueDate", "status"] as const,
  { dueMonth: "Due month", dueDate: "Due date", status: "Status" },
  { dueMonth: "text", dueDate: "date", status: "text" },
  {
    dueMonth: (r: RentalRow) => rentalDueMonth(r),
    dueDate: (r: RentalRow) => (r.dueDate ? String(r.dueDate).slice(0, 10) : null),
    status: (r: RentalRow) => r.status || null,
  }
);
