import { useQuery } from "@tanstack/react-query";
import { Package, ShoppingCart, Tag, TrendingDown } from "lucide-react";
import { BLUE_HEAD_CLASS, SURFACE_CLASS } from "@/components/pageLook";
import { StatCard } from "@/components/StatCard";
import { Button } from "@/components/ui/button";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/page-state";
import { useCompany } from "@/contexts/CompanyContext";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { useDateFormat } from "@/contexts/DateFormatContext";
import { stockQueryCatalog } from "@/i18n/catalog/stock-query";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { API } from "@/lib/api/endpoints";
import { formatQuantity } from "@/lib/format";
import { sumRows } from "@/lib/sumRows";
import { cn } from "@/lib/utils";
import { fetchStockItemDetails } from "@/pages/stockItemDetailRequests";
import type { InventoryLocation, StockItemDetails } from "@/pages/useStockItemDetailStateTypes";
import type { StockQueryItem } from "./savedStockQuery";

type Purchase = StockItemDetails["purchases"][number];
const LATEST_PURCHASES = 5;

/** The chosen stock item's stock, purchases and sales, beside the list on a computer. */
export function StockQueryDetailPanel({ item, onView }: { item: StockQueryItem | null; onView: () => void }) {
  const { t } = useModuleTranslation(stockQueryCatalog);
  const { selectedCompany } = useCompany();
  const details = useQuery<StockItemDetails | null>({
    queryKey: [API.stockItems.list.path, item?.id, "details", "", "", selectedCompany?.id, selectedCompany?.role],
    queryFn: () => fetchStockItemDetails(item?.id ?? null, "", ""),
    enabled: item !== null,
  });

  if (!item) {
    return (
      <div className={SURFACE_CLASS}>
        <EmptyState icon={Package} title={t("stock-query.chooseItem")} className="py-20" />
      </div>
    );
  }
  return (
    <section className="min-w-0 space-y-4" aria-label={item.name} data-testid="stock-query-details">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold">{item.name}</h2>
          <p className="text-sm text-muted-foreground">{item.code}</p>
        </div>
        <Button variant="outline" onClick={onView} data-testid="button-view-stock-item">
          {t("stock-query.viewItem")}
        </Button>
      </div>
      {details.isLoading && <LoadingState title={t("stock-query.loadingItem")} />}
      {!details.isLoading && !details.data && (
        <ErrorState
          title={t("stock-query.itemNotLoaded")}
          actionLabel={t("stock-query.tryAgain")}
          onAction={() => void details.refetch()}
          actionPending={details.isFetching}
        />
      )}
      {details.data && <ItemDetails details={details.data} />}
    </section>
  );
}

function ItemDetails({ details }: { details: StockItemDetails }) {
  return (
    <>
      <ItemFigures details={details} />
      <LocationsTable rows={details.inventoryLocations} />
      <PurchasesTable rows={details.purchases} />
    </>
  );
}

function ItemFigures({ details }: { details: StockItemDetails }) {
  const { t } = useModuleTranslation(stockQueryCatalog);
  const { formatAmount } = useCurrencyContext();
  const sold = sumRows(details.sales, (row) => row.quantity);
  const sales = sumRows(details.sales, (row) => row.totalSales);
  const bales = t("stock-query.bales");
  return (
    <div className="grid grid-cols-2 gap-3 2xl:grid-cols-4">
      <StatCard
        filled
        icon={Package}
        title={t("stock-query.inHand")}
        value={formatQuantity(sumRows(details.inventoryLocations, (row) => row.quantity))}
        hint={bales}
      />
      <StatCard
        filled
        tone="info"
        icon={ShoppingCart}
        title={t("stock-query.bought")}
        value={formatQuantity(sumRows(details.purchases, (row) => row.quantity))}
        hint={bales}
      />
      <StatCard
        filled
        tone="warning"
        icon={TrendingDown}
        title={t("stock-query.sold")}
        value={formatQuantity(sold)}
        hint={bales}
      />
      <StatCard
        filled
        tone="success"
        icon={Tag}
        title={t("stock-query.averageSale")}
        value={sold > 0 ? formatAmount(sales / sold) : "—"}
        hint={t("stock-query.perBale")}
      />
    </div>
  );
}

function DetailTable<Row>({
  title,
  columns,
  rows,
  rowKey,
  emptyMessage,
}: {
  title: string;
  columns: DataTableColumn<Row>[];
  rows: Row[];
  rowKey: (row: Row, index: number) => string | number;
  emptyMessage: string;
}) {
  return (
    <div className={cn(SURFACE_CLASS, BLUE_HEAD_CLASS)}>
      <h3 className="p-4 text-sm font-semibold">{title}</h3>
      <DataTable columns={columns} rows={rows} rowKey={rowKey} emptyMessage={emptyMessage} />
    </div>
  );
}

function LocationsTable({ rows }: { rows: InventoryLocation[] }) {
  const { t } = useModuleTranslation(stockQueryCatalog);
  const { formatAmount } = useCurrencyContext();
  return (
    <DetailTable
      title={t("stock-query.stockByLocation")}
      emptyMessage={t("stock-query.notInStock")}
      rows={rows}
      rowKey={(row) => row.locationId}
      columns={[
        {
          id: "location",
          header: t("stock-query.location"),
          className: "font-medium",
          cell: (row) => row.locationName,
          footer: t("stock-query.total"),
        },
        {
          id: "quantity",
          header: t("stock-query.quantity"),
          numeric: true,
          cell: (row) => formatQuantity(row.quantity),
          total: (all) => formatQuantity(sumRows(all, (row) => row.quantity)),
        },
        {
          id: "cost",
          header: t("stock-query.averageCost"),
          numeric: true,
          cell: (row) => formatAmount(row.averageRate),
        },
        {
          id: "value",
          header: t("stock-query.value"),
          numeric: true,
          className: "font-semibold",
          cell: (row) => formatAmount(row.totalValue),
          total: (all) => formatAmount(sumRows(all, (row) => row.totalValue)),
        },
      ]}
    />
  );
}

function PurchasesTable({ rows }: { rows: Purchase[] }) {
  const { t } = useModuleTranslation(stockQueryCatalog);
  const { formatAmount } = useCurrencyContext();
  const { formatDisplayDate } = useDateFormat();
  const latest = [...rows].sort((a, b) => b.poDate.localeCompare(a.poDate)).slice(0, LATEST_PURCHASES);
  return (
    <DetailTable
      title={t("stock-query.latestPurchases")}
      emptyMessage={t("stock-query.noPurchases")}
      rows={latest}
      rowKey={(row, index) => `${row.poNumber}:${index}`}
      columns={[
        { id: "date", header: t("stock-query.date"), cell: (row) => formatDisplayDate(row.poDate) },
        {
          id: "container",
          header: t("stock-query.container"),
          className: "font-medium",
          cell: (row) => row.containerNumber || row.supplierName || "—",
        },
        {
          id: "quantity",
          header: t("stock-query.quantity"),
          numeric: true,
          cell: (row) => formatQuantity(row.quantity),
        },
        { id: "price", header: t("stock-query.price"), numeric: true, cell: (row) => formatAmount(row.rate) },
      ]}
    />
  );
}
