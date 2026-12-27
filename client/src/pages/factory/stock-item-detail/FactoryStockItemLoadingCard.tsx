import { formatNumber } from "@/lib/format";
// Extracted from ./FactoryStockItemDetail.tsx
import { factoryLoadedColumns, useFactoryDetailRules } from "./factoryStockItemColumnHeaders";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable } from "@/components/ui/data-table";

import { Ship } from "lucide-react";
import { type BaleProductDetail } from "./FactoryStockItemCurrentStockCard";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog, factoryStockText } from "@/i18n/catalog/factory-stock";

export function FactoryStockItemLoadingCard({ data }: { data: BaleProductDetail }) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  const loaded = useFactoryDetailRules(data.loaded, factoryLoadedColumns, data.product.id, "loaded");
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center gap-2">
          <Ship className="h-4 w-4" />
          {t("factory-stock.loadedInContainersOn")}
        </CardTitle>
      </CardHeader>
      <CardContent>
        {data.loaded.length === 0 ? (
          <div className="py-6 text-center text-muted-foreground text-sm">{t("factory-stock.noBalesCurrentlyIn2")}</div>
        ) : (
          <div className="table-responsive">
            {loaded.controls}
            <DataTable
              stickyFooter
              footerWhenEmpty
              columns={[
                {
                  id: "invoice",
                  header: t("factory-stock.invoice"),
                  className: "text-sm font-mono",
                  cell: ({ row }) => row.invoiceNumber,
                  footer: factoryStockText("factory-stock.total2"),
                },
                {
                  id: "customer",
                  header: t("factory-stock.customer"),
                  className: "text-sm",
                  cell: ({ row }) => row.customerName,
                },
                {
                  id: "container",
                  header: t("factory-stock.container"),
                  className: "text-sm font-mono",
                  cell: ({ row }) => row.containerNumber || "—",
                },
                {
                  id: "qty",
                  header: t("factory-stock.qty"),
                  numeric: true,
                  className: "font-mono text-sm",
                  cell: ({ row }) => row.qty,
                  footer: data.loaded.reduce((s, r) => s + r.qty, 0),
                  footerClassName: "font-mono",
                },
                {
                  id: "total",
                  header: t("factory-stock.total2"),
                  numeric: true,
                  className: "font-mono text-sm",
                  cell: ({ row }) => formatNumber(parseFloat(row.total)),
                  footer: formatNumber(data.loaded.reduce((s, r) => s + parseFloat(r.total), 0)),
                  footerClassName: "font-mono",
                },
              ]}
              rows={loaded.filteredRows.map((row) => {
                const i = data.loaded.indexOf(row);
                return { row, i };
              })}
              rowKey={({ i }) => i}
              emptyMessage={loaded.noMatches ? t("factory-stock.noRowsMatchThe") : undefined}
              rowProps={({ i }) => ({ "data-testid": `row-loaded-${i}` })}
            />
          </div>
        )}
      </CardContent>
    </Card>
  );
}
