import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import type { SalesReportItem } from "./types";
import { salesReportText } from "@/i18n/catalog/sales-report";

type SaleLineField = "item" | "code" | "location" | "voucher" | "date" | "customer" | "qty" | "company";
const text = (value: string | null | undefined) => (value && value.trim() ? value.trim() : null);
const day = (value: string | null | undefined) =>
  value && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : null;

/*
 * /sales-report/detail reads every sale line for the chosen period from
 * /api/sales-report (non-POS, active company, no row limit) or
 * /api/dashboard/sales-report-all. Rules run on the lines after the credit and
 * search scope from the report, before the P/L filter and before grouping, so
 * the item view, the by-sale view, the summary cards and the footers all follow
 * the same lines. Selling, cost and profit amounts are not facets.
 */
export function salesReportDetailColumns(allCompanies: boolean) {
  const fields: readonly SaleLineField[] = allCompanies
    ? ["item", "code", "company", "location", "voucher", "date", "customer", "qty"]
    : ["item", "code", "location", "voucher", "date", "customer", "qty"];
  return defineLoadedTableColumns<SalesReportItem, SaleLineField>(
    fields,
    {
      item: salesReportText("sales-report.item"),
      code: salesReportText("sales-report.code"),
      location: salesReportText("sales-report.location"),
      voucher: salesReportText("sales-report.voucher"),
      date: salesReportText("sales-report.date"),
      customer: salesReportText("sales-report.customer"),
      qty: salesReportText("sales-report.qty"),
      company: salesReportText("sales-report.company"),
    },
    {
      item: "text",
      code: "text",
      location: "text",
      voucher: "text",
      date: "date",
      customer: "text",
      qty: "number",
      company: "text",
    },
    {
      item: (row) => text(row.stockItemName),
      code: (row) => text(row.stockItemCode),
      location: (row) => text(row.locationName),
      voucher: (row) => text(row.voucherNumber),
      date: (row) => day(row.voucherDate),
      customer: (row) => text(row.customerName?.replace(/ - Customer Account$/i, "")),
      qty: (row) => {
        const qty = parseFloat(row.quantity);
        return Number.isFinite(qty) ? String(qty) : null;
      },
      company: (row) => text(row.companyName ?? row.companyCode),
    }
  );
}
