import type { DataTableColumn } from "@/components/ui/data-table";
import type { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";
import { factoryStaffText } from "@/i18n/catalog/factory-staff";
import { sumRows } from "@/lib/sumRows";
import type { StatementRow } from "./FactoryEmployeeDetailTypes";
import type { useFactoryEmployeeDetailState } from "./useFactoryEmployeeDetailState";

export function statementTableColumns(
  fmt: ReturnType<typeof useDisplayUsdFormatter>,
  formatDate: ReturnType<typeof useFactoryEmployeeDetailState>["formatDate"]
): DataTableColumn<StatementRow>[] {
  return [
    {
      id: "date",
      header: factoryStaffText("factory-staff.date2"),
      className: "text-sm",
      cell: (row) => formatDate(row.voucherDate),
    },
    {
      id: "voucher",
      header: factoryStaffText("factory-staff.voucher2"),
      className: "font-mono text-xs text-muted-foreground",
      cell: (row) => row.voucherNumber,
    },
    {
      id: "description",
      header: factoryStaffText("factory-staff.description"),
      className: "text-sm",
      cellProps: () => ({ dir: "ltr" }),
      cell: (row) => row.narration || row.description || "—",
    },
    {
      id: "deposit",
      header: factoryStaffText("factory-staff.deposit"),
      numeric: true,
      className: "font-mono text-sm",
      cell: (row) => (row.credit > 0 ? <span className="text-success-soft-foreground">{fmt(row.credit)}</span> : "—"),
      total: (rows) => fmt(sumRows(rows, (row) => row.credit)),
    },
    {
      id: "withdrawal",
      header: factoryStaffText("factory-staff.withdrawal"),
      numeric: true,
      className: "font-mono text-sm",
      cell: (row) => (row.debit > 0 ? <span className="text-destructive-soft-foreground">{fmt(row.debit)}</span> : "—"),
      total: (rows) => fmt(sumRows(rows, (row) => row.debit)),
    },
    {
      id: "balance",
      header: factoryStaffText("factory-staff.balance"),
      numeric: true,
      className: (row) =>
        `font-mono text-sm font-semibold ${row.balance < 0 ? "text-destructive-soft-foreground" : ""}`,
      cell: (row) => fmt(row.balance),
    },
  ];
}
