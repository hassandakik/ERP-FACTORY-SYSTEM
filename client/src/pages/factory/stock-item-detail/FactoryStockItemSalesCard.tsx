import { formatNumber } from "@/lib/format";
// Extracted from ./FactoryStockItemDetail.tsx
import type { SaleEntry } from "@/pages/factory/stock-item-detail/FactoryStockItemCurrentStockCard";
import type { DataTableColumn } from "@/components/ui/data-table";
import { factorySaleColumns, useFactoryDetailRules } from "./factoryStockItemColumnHeaders";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable } from "@/components/ui/data-table";

import { TrendingUp } from "lucide-react";
import { type BaleProductDetail } from "./FactoryStockItemCurrentStockCard";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog, FactoryStockMessage, factoryStockText } from "@/i18n/catalog/factory-stock";

type StockItemSalesRow = { row: SaleEntry; i: number };

const CUSTOMER_TO_INVOICE_COLUMNS: DataTableColumn<StockItemSalesRow>[] = [
  {
    id: "customer",
    header: <FactoryStockMessage k="factory-stock.customer" />,
    className: "text-sm",
    cell: ({ row }) => row.customerName,
  },
  {
    id: "invoice",
    header: <FactoryStockMessage k="factory-stock.invoice" />,
    className: "text-sm font-mono",
    cell: ({ row }) => row.invoiceNumber,
  },
];

const PRICE_BALE_COLUMN: DataTableColumn<StockItemSalesRow> = {
  id: "priceBale",
  header: <FactoryStockMessage k="factory-stock.priceBale2" />,
  numeric: true,
  className: "font-mono text-sm",
  cell: ({ row }) => formatNumber(parseFloat(row.pricePerBale)),
};

export function FactoryStockItemSalesCard({
  data,
  formatDisplayDate,
}: {
  data: BaleProductDetail;
  formatDisplayDate: (date: Date | string) => string;
}) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  const sales = useFactoryDetailRules(data.sales, factorySaleColumns, data.product.id, "sales");
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center gap-2">
          <TrendingUp className="h-4 w-4" />
          {t("factory-stock.sales2")}
        </CardTitle>
      </CardHeader>
      <CardContent>
        {data.sales.length === 0 ? (
          <div className="py-6 text-center text-muted-foreground text-sm">{t("factory-stock.noSalesRecorded")}</div>
        ) : (
          <div className="table-responsive">
            {sales.controls}
            <DataTable
              stickyFooter
              footerWhenEmpty
              columns={[
                {
                  id: "date",
                  header: t("factory-stock.date"),
                  className: "text-sm whitespace-nowrap",
                  cell: ({ row }) => formatDisplayDate(new Date(row.orderDate + "T00:00:00")),
                  footer: factoryStockText("factory-stock.total2"),
                },
                ...CUSTOMER_TO_INVOICE_COLUMNS,
                {
                  id: "qty",
                  header: t("factory-stock.qty"),
                  numeric: true,
                  className: "font-mono text-sm",
                  cell: ({ row }) => row.qty,
                  footer: data.sales.reduce((s, r) => s + r.qty, 0),
                  footerClassName: "font-mono",
                },
                PRICE_BALE_COLUMN,
                {
                  id: "total",
                  header: t("factory-stock.total2"),
                  numeric: true,
                  className: "font-mono text-sm",
                  cell: ({ row }) => formatNumber(parseFloat(row.total)),
                  footer: formatNumber(data.sales.reduce((s, r) => s + parseFloat(r.total), 0)),
                  footerClassName: "font-mono",
                },
              ]}
              rows={sales.filteredRows.map((row) => {
                const i = data.sales.indexOf(row);
                return { row, i };
              })}
              rowKey={({ i }) => i}
              emptyMessage={sales.noMatches ? t("factory-stock.noRowsMatchThe") : undefined}
              rowProps={({ i }) => ({ "data-testid": `row-sale-${i}` })}
            />
          </div>
        )}
      </CardContent>
    </Card>
  );
}
