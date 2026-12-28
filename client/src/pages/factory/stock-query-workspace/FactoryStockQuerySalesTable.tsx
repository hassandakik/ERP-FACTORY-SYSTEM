import { CalendarDays } from "lucide-react";
import { DataTable } from "@/components/ui/data-table";
import { factoryStockCatalog } from "@/i18n/catalog/factory-stock";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { formatNumber } from "@/lib/format";
import { sumRows } from "@/lib/sumRows";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { workspaceItemSaleColumns } from "./factoryStockQueryColumnHeaders";
import { money, type useFactoryStockQueryWorkspaceState } from "./useFactoryStockQueryWorkspaceState";

export function FactoryStockQuerySalesTable({
  dateDisplay,
  itemSales,
  filterScope,
}: Pick<ReturnType<typeof useFactoryStockQueryWorkspaceState>, "dateDisplay" | "itemSales"> & { filterScope: string }) {
  const { t } = useModuleTranslation(factoryStockCatalog);
  const itemRules = useToolbarColumnRules(
    itemSales,
    workspaceItemSaleColumns,
    filterScope,
    "factory-stock-query-item-sales",
    t("factory-stock.itemSalesColumnFilters")
  );
  return (
    <div>
      <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold">
        <CalendarDays className="h-4 w-4" /> {t("factory-stock.salesDetailsForThis")}
      </h3>
      {itemRules.controls}
      <DataTable
        maxHeight="18rem"
        minimumWidth="680px"
        wrapperClassName="rounded-xl"
        columns={[
          { id: "date", header: t("factory-stock.date"), cell: (s) => dateDisplay(s.date) },
          { id: "customer", header: t("factory-stock.customer"), cell: (s) => s.customerName },
          { id: "invoice", header: t("factory-stock.invoice"), className: "font-mono", cell: (s) => s.invoiceNumber },
          {
            id: "qty",
            header: t("factory-stock.qty"),
            numeric: true,
            cell: (s) => formatNumber(s.qty),
            total: (rows) => formatNumber(sumRows(rows, (s) => s.qty)),
          },
          { id: "price", header: t("factory-stock.priceBale"), numeric: true, cell: (s) => money(s.pricePerBale) },
          {
            id: "total",
            header: t("factory-stock.total2"),
            numeric: true,
            className: "font-semibold",
            cell: (s) => money(s.total),
            total: (rows) => money(sumRows(rows, (s) => s.total)),
          },
        ]}
        rows={itemRules.filteredRows}
        rowKey={(s) => s.orderId}
        emptyMessage={itemRules.noMatches ? t("factory-stock.noRowsMatchThe") : t("factory-stock.noFinalizedSales")}
      />
    </div>
  );
}
