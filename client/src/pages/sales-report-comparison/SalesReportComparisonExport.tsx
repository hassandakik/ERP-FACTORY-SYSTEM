import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { useUsdReportProjection } from "@/hooks/use-usd-report-projection";
import { getAiResult, type Company, type ItemRow } from "./salesReportComparisonModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { salesReportCatalog } from "@/i18n/catalog/sales-report";

/** Excel export of the company comparison table: per company qty sold, average price and profit. */
export function SalesReportComparisonExport({
  rows,
  companies,
  from,
  to,
}: {
  rows: ItemRow[];
  companies: Company[];
  from: string;
  to: string;
}) {
  const { t } = useModuleTranslation(salesReportCatalog);
  const projection = useUsdReportProjection();
  return (
    <RowsExportMenu
      title={t("sales-report.companySalesComparison")}
      period={{ from, to }}
      rows={rows}
      columns={[
        { header: t("sales-report.item"), value: (row) => row.stockItemName },
        { header: t("sales-report.group"), value: (row) => row.stockGroupName },
        ...companies.flatMap((c) => [
          {
            header: t("sales-report.qtySold3", { name: c.name }),
            value: (row: ItemRow) => row.byCompany[c.code]?.totalQty ?? null,
            type: "number" as const,
          },
          {
            header: t("sales-report.avgPriceOf", { name: c.name }),
            value: (row: ItemRow) => {
              const entry = row.byCompany[c.code];
              return entry && entry.totalQty ? projection.amount(entry.totalSales / entry.totalQty) : null;
            },
            type: "unit-price" as const,
            numberFormatOptions: { currencyCode: projection.currencyCode },
          },
          {
            header: t("sales-report.profitOf", { name: c.name }),
            value: (row: ItemRow) => projection.amount(row.byCompany[c.code]?.costProfit),
            type: "money" as const,
            numberFormatOptions: { currencyCode: projection.currencyCode },
          },
        ]),
        { header: t("sales-report.aiResult"), value: (row) => getAiResult(row, companies) },
      ]}
      resource="erp.sales"
      data-testid="button-export-sales-comparison"
    />
  );
}
