import { formatDate } from "@/lib/format";
import type { RowsExportSheet } from "@/components/export/RowsExportMenu";
import type { DashboardRow } from "./RetailDashboardRankingTable";
import { retailText } from "@/i18n/catalog/retail";

export function rankingSheet(
  name: string,
  rows: DashboardRow[],
  label: (row: DashboardRow) => string,
  showProfit = false,
  projection?: { currencyCode: string; amount: (value: number | undefined) => number | null }
): RowsExportSheet<DashboardRow> {
  return {
    name,
    rows,
    columns: [
      { header: retailText("retail.name"), value: label },
      { header: retailText("retail.qty"), value: (row) => row.quantity, type: "number" },
      {
        header: retailText("retail.revenue"),
        value: (row) => (projection ? projection.amount(row.revenue) : row.revenue),
        type: "money",
        numberFormatOptions: { currencyCode: projection?.currencyCode ?? "USD" },
      },
      ...(showProfit
        ? [
            {
              header: retailText("retail.profit"),
              value: (row: DashboardRow) => (projection ? projection.amount(row.profit) : row.profit),
              type: "money" as const,
              numberFormatOptions: { currencyCode: projection?.currencyCode ?? "USD" },
            },
          ]
        : []),
    ],
  };
}

export function stockSheet(
  name: string,
  rows: DashboardRow[],
  mode: "low" | "out" | "slow"
): RowsExportSheet<DashboardRow> {
  return {
    name,
    rows,
    columns: [
      { header: retailText("retail.product"), value: (row) => row.name ?? row.product_name },
      { header: retailText("retail.code"), value: (row) => row.code ?? row.product_code ?? row.barcode },
      { header: retailText("retail.color"), value: (row) => row.color },
      { header: retailText("retail.size"), value: (row) => row.size },
      ...(mode === "low"
        ? [{ header: retailText("retail.location"), value: (row: DashboardRow) => row.location_name }]
        : []),
      { header: retailText("retail.qty"), value: (row) => row.quantity, type: "number" },
      ...(mode === "low"
        ? [{ header: retailText("retail.lowAt"), value: (row: DashboardRow) => row.threshold, type: "number" as const }]
        : []),
      ...(mode === "slow"
        ? [
            {
              header: retailText("retail.lastSale"),
              value: (row: DashboardRow) =>
                row.last_sale_at ? formatDate(row.last_sale_at) : retailText("retail.never"),
            },
          ]
        : []),
    ],
  };
}

export const productLabel = (row: DashboardRow) => row.product_name ?? row.name ?? "—";
export const brandLabel = (row: DashboardRow) => row.name ?? row.brand_name ?? row.brand ?? "—";
export const sizeLabel = (row: DashboardRow) => row.name ?? row.size ?? "—";
export const locationLabel = (row: DashboardRow) => row.name ?? row.location_name ?? "—";
